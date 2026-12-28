//! The review process can read projects and append reviewer events.
//! Only the separate authoring tools may change design revisions.
use anyhow::{bail, ensure, Context, Result};
use rusqlite::{Connection, OpenFlags, OptionalExtension, TransactionBehavior};
use serde::Deserialize;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    fs,
    path::{Path, PathBuf},
    time::{Duration, UNIX_EPOCH},
};
use uuid::Uuid;

#[derive(Clone)]
pub struct Library {
    pub root: PathBuf,
    pub session: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Request {
    pub action: String,
    pub id: Option<String>,
    pub revision: Option<String>,
    pub etag: Option<String>,
    pub payload: Option<Value>,
    pub hash: Option<String>,
    pub file: Option<String>,
}

pub fn slug(s: &str) -> bool {
    (1..=80).contains(&s.len())
        && !s.starts_with('-')
        && s.bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}
fn hex(s: &str, n: usize) -> bool {
    s.len() == n && s.bytes().all(|c| c.is_ascii_hexdigit())
}
pub fn revision(s: &str) -> bool {
    hex(s, 40)
}
fn safe_file(root: &Path, path: &Path) -> Result<()> {
    let meta = fs::symlink_metadata(path)?;
    ensure!(
        meta.is_file() && path.canonicalize()?.starts_with(root),
        "Invalid local record"
    );
    Ok(())
}

pub fn stamp(path: &Path) -> u128 {
    fs::metadata(path)
        .and_then(|v| v.modified())
        .ok()
        .and_then(|d| d.duration_since(UNIX_EPOCH).ok())
        .map_or(0, |t| t.as_nanos())
}
fn copy_tree(src: &Path, to: &Path) -> Result<()> {
    fs::create_dir_all(to)?;
    for item in fs::read_dir(src)? {
        let entry = item?;
        let target = to.join(entry.file_name());
        if entry.file_type()?.is_dir() {
            copy_tree(&entry.path(), &target)?
        } else if entry.file_type()?.is_file() {
            fs::copy(entry.path(), target)?;
        }
    }
    Ok(())
}
impl Library {
    pub fn open(root: PathBuf, samples: Option<PathBuf>) -> Result<Self> {
        if !root.exists() {
            let parent = root.parent().context("Expected library directory")?;
            fs::create_dir_all(parent)?;
            let stage = parent.join(format!(".forma-{}", Uuid::new_v4()));
            if let Some(samples) = samples {
                ensure!(
                    samples.join("projects").is_dir(),
                    "Packaged project library is missing"
                );
                copy_tree(&samples, &stage)?;
            } else {
                fs::create_dir_all(&stage)?
            }
            fs::rename(&stage, &root)?;
        }
        for folder in ["projects", "inbox"] {
            fs::create_dir_all(root.join(folder))?;
        }
        Ok(Self {
            root: root.canonicalize()?,
            session: Uuid::new_v4().to_string(),
        })
    }
    fn db_path(&self, id: &str) -> Result<PathBuf> {
        ensure!(slug(id), "Invalid project");
        let file = self.root.join("projects").join(id).join("records.sqlite");
        safe_file(&self.root, &file)?;
        Ok(file)
    }
    fn db(&self, id: &str, write: bool) -> Result<Connection> {
        let flags = if write {
            OpenFlags::SQLITE_OPEN_READ_WRITE
        } else {
            OpenFlags::SQLITE_OPEN_READ_ONLY
        };
        let conn = Connection::open_with_flags(self.db_path(id)?, flags)?;
        conn.busy_timeout(Duration::from_secs(4))?;
        conn.execute_batch("PRAGMA trusted_schema=OFF; PRAGMA foreign_keys=ON")?;
        let valid = conn.query_row(
            "SELECT json_extract(project,'$.id') FROM revisions ORDER BY seq DESC LIMIT 1",
            [],
            |row| row.get::<_, String>(0),
        )?;
        ensure!(valid == id, "Missing or mismatched project");
        Ok(conn)
    }
    fn home_entry(&self, db: &Connection, id: &str) -> Result<Value> {
        let (card, starts): (String, String) =
            db.query_row(include_str!("../../src/home.sql"), [], |r| {
                Ok((r.get(0)?, r.get(1)?))
            })?;
        let mut project: Value = serde_json::from_str(&card)?;
        ensure!(project["id"] == id, "Project ID mismatch");
        let rev = project["revision"].as_str().context("Missing revision")?;
        ensure!(revision(rev), "Invalid revision");
        let mut covers = Vec::new();
        if project["briefOnly"] != true {
            let directory = self.root.join("reports").join(id).join(rev);
            let report = directory.join("report.json");
            // Previews may still be rendering, absent or only partly recovered.
            // Keep the project visible even when no image can be displayed.
            if let Ok(data) =
                safe_file(&self.root, &report).and_then(|_| Ok(fs::read_to_string(&report)?))
            {
                let mut query = db.prepare(include_str!("../../src/home-covers.sql"))?;
                let mut rows = query.query([data.as_str(), rev, starts.as_str()])?;
                let mut states = Vec::new();
                while let Ok(Some(row)) = rows.next() {
                    let file: String = row.get(0)?;
                    let state: String = row.get(3)?;
                    if states.contains(&state)
                        || covers.iter().any(|cover: &Value| cover["file"] == file)
                        || safe_file(&self.root, &directory.join(&file)).is_err()
                    {
                        continue;
                    }
                    states.push(state);
                    covers.push(json!({
                        "file": file,
                        "width": row.get::<_, i64>(1)?,
                        "height": row.get::<_, i64>(2)?,
                    }));
                    if covers.len() == 3 {
                        break;
                    }
                }
            }
        }
        project["covers"] = Value::Array(covers);
        Ok(project)
    }
    fn list(&self, home: bool) -> Result<Value> {
        let mut projects = Vec::new();
        for entry in fs::read_dir(self.root.join("projects"))? {
            let dir = entry?;
            let id = dir.file_name().to_string_lossy().to_string();
            if !slug(&id)
                || !dir.file_type()?.is_dir()
                || !dir.path().join("records.sqlite").exists()
            {
                continue;
            }
            let db = self.db(&id, false)?;
            if home {
                projects.push(self.home_entry(&db, &id)?);
                continue;
            }
            projects.push(db.query_row(
                "SELECT revision, json_extract(project, '$.name')
                 FROM revisions ORDER BY seq DESC LIMIT 1",
                [],
                |row| {
                    let revision: String = row.get(0)?;
                    let name: String = row.get(1)?;
                    Ok(json!({ "id": id, "revision": revision, "name": name }))
                },
            )?);
        }
        projects.sort_by(|a, b| a["id"].as_str().cmp(&b["id"].as_str()));
        Ok(json!({"data":projects}))
    }
    pub fn report(&self, id: &str, rev: &str) -> Result<Value> {
        ensure!(slug(id) && revision(rev), "Invalid report id");
        let path = self
            .root
            .join("reports")
            .join(id)
            .join(rev)
            .join("report.json");
        if !path.exists() {
            return Ok(Value::Null);
        }
        safe_file(&self.root, &path)?;
        Ok(serde_json::from_slice(&fs::read(path)?)?)
    }
    pub fn token(&self, id: &str, rev: &str) -> String {
        sha(format!("{}/{}/{}", self.session, id, rev).as_bytes())
    }
    fn snapshot(&self, id: &str, rev: Option<&str>, known: Option<&str>) -> Result<Value> {
        let file = self.db_path(id)?;
        let mut conn = self.db(id, false)?;
        let db = conn.transaction()?;
        let latest: String = db.query_row(
            "SELECT revision FROM revisions ORDER BY seq DESC LIMIT 1",
            [],
            |r| r.get(0),
        )?;
        let rev = rev.unwrap_or(&latest);
        ensure!(revision(rev), "Invalid revision");
        let report_dir = self.root.join("reports").join(id).join(rev);
        // Git and SQLite are committed before the authoring process finishes
        // compiling HTML. Signal that second change without resetting a live
        // prototype each time a comment or a QA report arrives.
        let preview_version = stamp(&self.root.join("previews").join(id).join(rev));
        let etag = format!(
            "{}:{}:{}:{}:{}",
            rev,
            latest,
            stamp(&file),
            stamp(&report_dir.join("report.json")),
            preview_version
        );
        if Some(etag.as_str()) == known {
            return Ok(Value::Null);
        }
        let (seq, raw): (i64, String) = db.query_row(
            "SELECT seq,project FROM revisions WHERE revision=?",
            [rev],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )?;
        let project: Value = serde_json::from_str(&raw)?;
        let mut rows = db.prepare(
            "SELECT revision,parent,message,at,changed FROM revisions ORDER BY seq DESC",
        )?;
        let mut history = Vec::new();
        let mut cursor = rows.query([])?;
        while let Some(row) = cursor.next()? {
            let changed: Value = serde_json::from_str(&row.get::<_, String>(4)?)?;
            history.push(json!({
                "revision": row.get::<_, String>(0)?,
                "parent": row.get::<_, Option<String>>(1)?,
                "message": row.get::<_, String>(2)?,
                "at": row.get::<_, String>(3)?,
                "changed": changed,
            }));
        }
        let mut data = json!({
            "project": project, "revision": rev, "latest": latest, "history": history,
            "managed": managed(&db)?, "work": [], "approvals": [], "replies": [], "pending": [], "reviews": [], "observations": [],
            "choice": active_choice(&db, seq)?,
            "previewVersion": preview_version.to_string(),
            "preview": format!("forma-preview://localhost/{}/{}/{}", self.token(id,rev), id, rev),
            "report": self.report(id, rev)?,
        });
        let mut records = db.prepare(
            "SELECT e.kind, e.data FROM events e JOIN revisions r ON r.revision = e.revision
             WHERE r.seq <= ? ORDER BY e.seq DESC",
        )?;
        let mut stream = records.query([seq])?;
        while let Some(row) = stream.next()? {
            let name = match row.get::<_, String>(0)?.as_str() {
                "layout" => {
                    if data.get("layout").is_none() {
                        data["layout"] = serde_json::from_str(&row.get::<_, String>(1)?)?;
                    }
                    continue;
                }
                "comment" => "pending",
                "reply" => "replies",
                "evidence" => "observations",
                "review" => "reviews",
                "work" => "work",
                "approval" => "approvals",
                _ => continue,
            };
            data[name]
                .as_array_mut()
                .context("Invalid event index")?
                .push(serde_json::from_str(&row.get::<_, String>(1)?)?);
        }
        Ok(json!({"etag":etag,"data":data}))
    }
    fn briefs(&self) -> Result<Value> {
        let mut briefs = Vec::new();
        for entry in fs::read_dir(self.root.join("inbox"))? {
            let path = entry?.path();
            if path.extension().and_then(|v| v.to_str()) != Some("json") {
                continue;
            }
            safe_file(&self.root, &path)?;
            let brief: Value = serde_json::from_slice(&fs::read(&path)?)?;
            let ticket = brief["id"].as_str().context("Missing brief ID")?;
            ensure!(
                Uuid::parse_str(ticket).is_ok()
                    && path.file_stem().and_then(|v| v.to_str()) == Some(ticket),
                "Invalid brief ID"
            );
            briefs.push(brief);
        }
        briefs.sort_by(|a, b| b["at"].as_str().cmp(&a["at"].as_str()));
        Ok(json!({"data":briefs}))
    }
    pub fn request(&self, req: Request) -> Result<Value> {
        if req.action == "media" {
            let payload = req.payload.context("Missing composition request")?;
            return crate::media::request(&self.root, payload);
        }
        if req.action == "next-focus" {
            return crate::studio::next(self, &req.payload.context("Expected payload")?);
        }
        if req.action == "receipt" {
            return crate::studio::acknowledge(self, &req);
        }
        if matches!(
            req.action.as_str(),
            "share"
                | "cancel"
                | "decide"
                | "draft"
                | "proposals"
                | "library"
                | "studio-export"
                | "google-font"
                | "journey-lab"
                | "product-review"
                | "codex"
                | "request-preview"
                | "connection"
                | "quick-edit"
                | "fork"
        ) {
            return crate::studio::worker(self, &req);
        }
        if req.action == "focus" {
            let path = self.root.join("focus.json");
            if !path.exists() {
                return Ok(json!({"data":null}));
            }
            safe_file(&self.root, &path)?;
            let item: Value = serde_json::from_slice(&fs::read(path)?)?;
            return Ok(json!({"data":item}));
        }
        if req.action == "projects" || req.action == "home" {
            return self.list(req.action == "home");
        }
        if req.action == "briefs" {
            return self.briefs();
        }
        if req.action == "intake" {
            return crate::review::queue(self, &req.payload.context("Missing brief")?);
        }
        let id = req.id.as_deref().context("Expected project id")?;
        if req.action == "project" {
            return self.snapshot(id, req.revision.as_deref(), req.etag.as_deref());
        }
        let rev = req.revision.as_deref().context("Missing revision")?;
        ensure!(revision(rev), "Invalid revision");
        if req.action == "studio-reveal" {
            ensure!(slug(id), "Invalid project");
            let ticket = req
                .payload
                .as_ref()
                .and_then(|p| p["ticket"].as_str())
                .context("Missing ticket")?;
            let ticket = uuid::Uuid::parse_str(ticket)?;
            let folder = self
                .root
                .join("Studio exports")
                .join(id)
                .join(ticket.to_string());
            ensure!(
                folder.canonicalize()? == folder
                    && folder
                        .join("studio-receipt.json")
                        .symlink_metadata()?
                        .is_file(),
                "Missing studio export"
            );
            #[cfg(target_os = "macos")]
            ensure!(
                std::process::Command::new("/usr/bin/open")
                    .arg(&folder)
                    .status()?
                    .success(),
                "Could not open studio folder"
            );
            return Ok(json!({"data":true}));
        }
        if req.action == "export-review" {
            return crate::client_review::save(
                self,
                id,
                rev,
                req.payload.context("Missing review")?,
            );
        }
        if req.action == "reveal-review" {
            return crate::client_review::reveal(self, req.payload.context("Missing review")?);
        }
        let mut conn = self.db(id, true)?;
        let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
        let result = crate::review::append(
            self,
            &tx,
            id,
            rev,
            &req.action,
            req.payload.context("Missing review")?,
        )?;
        tx.commit()?;
        Ok(json!({"data":result}))
    }
    pub fn image(&self, req: Request) -> Result<Vec<u8>> {
        let id = req.id.context("Missing project")?;
        ensure!(slug(&id), "Invalid project");
        match req.action.as_str() {
            "png" => {
                let rev = req.revision.context("Missing revision")?;
                let name = req.file.context("Missing preview")?;
                ensure!(
                    revision(&rev)
                        && name.ends_with(".png")
                        && name.len() <= 200
                        && name
                            .bytes()
                            .all(|b| b.is_ascii_alphanumeric() || b"._-".contains(&b)),
                    "Invalid image"
                );
                let path = self.root.join("reports").join(id).join(rev).join(name);
                safe_file(&self.root, &path)?;
                Ok(fs::read(path)?)
            }
            "evidence" => {
                let hash = req.hash.context("Missing digest")?;
                ensure!(hex(&hash, 64), "Invalid image");
                let bytes: Vec<u8> = self.db(&id, false)?.query_row(
                    "SELECT bytes FROM assets WHERE hash=?",
                    [&hash],
                    |r| r.get(0),
                )?;
                ensure!(sha(&bytes) == hash, "Damaged image");
                Ok(bytes)
            }
            _ => bail!("Invalid image operation"),
        }
    }
    pub fn html(&self, path: &str) -> Result<Vec<u8>> {
        let parts = path.trim_start_matches('/').split('/').collect::<Vec<_>>();
        let [signature, id, rev, direction] = parts.as_slice() else {
            bail!("Invalid preview")
        };
        ensure!(
            slug(id) && revision(rev) && slug(direction) && **signature == self.token(id, rev),
            "Invalid preview"
        );
        let file = self
            .root
            .join("previews")
            .join(id)
            .join(rev)
            .join(format!("{direction}.html"));
        safe_file(&self.root, &file)?;
        Ok(fs::read(file)?)
    }
}
pub fn managed(conn: &Connection) -> Result<bool> {
    Ok(conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM events WHERE kind='work') OR
           (SELECT json_extract(project,'$.directions[0].id')='discovery' FROM revisions ORDER BY seq LIMIT 1)",
        [], |r| r.get(0),
    )?)
}

pub fn active_choice(conn: &Connection, seq: i64) -> Result<Option<Value>> {
    let row: Option<(String, String)> = conn
        .query_row(
            "SELECT e.kind, e.data FROM events e JOIN revisions r ON e.revision = r.revision
         WHERE r.seq <= ? AND (e.kind = 'checkpoint'
           OR (e.kind = 'approval' AND json_extract(e.data, '$.scope') LIKE 'direction:%'))
         ORDER BY e.seq DESC LIMIT 1",
            [seq],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?;
    match row {
        Some((kind, data)) if kind == "approval" => Ok(Some(serde_json::from_str(&data)?)),
        _ => Ok(None),
    }
}

fn sha(bytes: &[u8]) -> String {
    use std::fmt::Write;
    Sha256::digest(bytes)
        .iter()
        .fold(String::with_capacity(64), |mut out, b| {
            write!(out, "{b:02x}").unwrap();
            out
        })
}
