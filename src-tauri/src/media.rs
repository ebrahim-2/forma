//! Standalone local media library. The same tables are used by Codex and the
//! browser server. Desktop editing and export do not require an installed skill.
use crate::library::slug;
use anyhow::{ensure, Context, Result};
use base64::prelude::{Engine as _, BASE64_STANDARD};
use rusqlite::{Connection, OpenFlags, OptionalExtension, TransactionBehavior};
use serde::Deserialize;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
#[cfg(unix)]
use std::os::unix::fs::{DirBuilderExt, MetadataExt, OpenOptionsExt};
use std::{
    fs,
    io::{ErrorKind, Write},
    path::Path,
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use uuid::Uuid;

#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "lowercase")]
enum Operation {
    List,
    History { id: String },
    Read { id: String, version: Option<i64> },
    Save { id: String, base: i64, doc: Value },
    Export { name: String, base64: String },
    Reveal { path: String },
}

fn database(root: &Path) -> Result<Connection> {
    for suffix in ["", "-journal", "-wal", "-shm"] {
        let meta = match root
            .join(format!("media.sqlite{suffix}"))
            .symlink_metadata()
        {
            Ok(meta) => meta,
            Err(e) if e.kind() == ErrorKind::NotFound => continue,
            Err(e) => return Err(e.into()),
        };
        ensure!(meta.is_file(), "Invalid media library file");
        #[cfg(unix)]
        ensure!(meta.nlink() == 1, "Invalid media library file");
    }
    let db = Connection::open_with_flags(
        root.join("media.sqlite"),
        OpenFlags::default() | OpenFlags::SQLITE_OPEN_NOFOLLOW,
    )?;
    db.busy_timeout(Duration::from_secs(4))?;
    db.execute_batch(include_str!("../../src/media.sql"))?;
    Ok(db)
}

fn card(row: &rusqlite::Row<'_>) -> rusqlite::Result<Value> {
    Ok(json!({
        "id": row.get::<_, String>("id")?,
        "title": row.get::<_, String>("title")?,
        "version": row.get::<_, i64>("version")?,
        "updated": row.get::<_, i64>("updated")?,
        "width": row.get::<_, i64>("width")?,
        "height": row.get::<_, i64>("height")?,
        "duration": row.get::<_, f64>("duration")?,
    }))
}

fn metadata(db: &Connection, id: Option<&str>) -> Result<Value> {
    let query = if id.is_some() {
        "SELECT * FROM media_cards WHERE id=? ORDER BY seq DESC"
    } else {
        "SELECT * FROM media_latest ORDER BY seq DESC"
    };
    let mut statement = db.prepare(query)?;
    let rows = statement.query_map(rusqlite::params_from_iter(id), card)?;
    Ok(Value::Array(rows.collect::<rusqlite::Result<Vec<_>>>()?))
}

const DOCUMENT_LIMIT: usize = 10 * 1024 * 1024;

struct Image {
    index: i64,
    digest: String,
    src: String,
}

fn digest(src: &str) -> String {
    Sha256::digest(src.as_bytes())
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

// Count the original size without serializing megabytes of base64 into every
// version. ASCII data URLs have no extra JSON escapes in either runtime.
fn pack(mut doc: Value) -> Result<(String, Vec<Image>)> {
    let mut images = Vec::new();
    let mut bytes = 0;
    if let Some(layers) = doc.get_mut("layers").and_then(Value::as_array_mut) {
        for (index, layer) in layers.iter_mut().enumerate() {
            if layer["kind"] != "image" {
                continue;
            }
            let Some(Value::String(src)) = layer.get_mut("src") else {
                continue;
            };
            let Some((mime, data)) = src.split_once(";base64,") else {
                continue;
            };
            if !matches!(
                mime,
                "data:image/png" | "data:image/jpeg" | "data:image/webp"
            ) || data.is_empty()
                || !data
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'+' | b'/' | b'='))
            {
                continue;
            }
            bytes += src.len();
            ensure!(
                images.len() < 256 && bytes <= DOCUMENT_LIMIT,
                "Too much embedded image data"
            );
            images.push(Image {
                index: index as i64,
                digest: digest(src),
                src: std::mem::take(src),
            });
        }
    }
    let text = serde_json::to_string(&doc)?;
    ensure!(
        text.len() + bytes <= DOCUMENT_LIMIT,
        "Composition exceeds 10 MiB"
    );
    Ok((text, images))
}

fn unpack(db: &Connection, id: &str, version: i64, text: &str) -> Result<Value> {
    let mut doc: Value = serde_json::from_str(text)?;
    let mut statement = db.prepare(
        "SELECT i.layer_index,i.digest,a.src FROM media_images i
        LEFT JOIN media_assets a ON a.id=i.id AND a.digest=i.digest WHERE i.id=? AND i.version=?",
    )?;
    let mut rows = statement.query((id, version))?;
    let mut bytes = text.len();
    while let Some(row) = rows.next()? {
        let index = usize::try_from(row.get::<_, i64>(0)?)?;
        let expected: String = row.get(1)?;
        let src: String = row.get(2).context("Missing media image")?;
        bytes += src.len();
        let layer = doc
            .get_mut("layers")
            .and_then(|layers| layers.get_mut(index))
            .context("Missing image layer")?;
        ensure!(
            layer["kind"] == "image"
                && layer["src"] == ""
                && bytes <= DOCUMENT_LIMIT
                && digest(&src) == expected,
            "Missing or damaged media image"
        );
        layer["src"] = Value::String(src);
    }
    Ok(doc)
}

fn read(db: &Connection, id: &str, version: Option<i64>) -> Result<Value> {
    let row = |row: &rusqlite::Row<'_>| {
        Ok((
            row.get::<_, i64>(0)?,
            row.get::<_, i64>(1)?,
            row.get::<_, String>(2)?,
        ))
    };
    let record = if let Some(version) = version {
        ensure!(version > 0, "Expected a positive version number");
        db.query_row(
            "SELECT version,updated,doc FROM media_versions WHERE id=? AND version=?",
            (id, version),
            row,
        )
    } else {
        db.query_row("SELECT version,updated,doc FROM media_versions WHERE id=? ORDER BY version DESC LIMIT 1", [id], row)
    };
    let (version, updated, text) = record
        .optional()?
        .context("Composition or version not found")?;
    let mut data = json!({"id":id,"version":version,"updated":updated});
    data["doc"] = unpack(db, id, version, &text)?;
    Ok(data)
}

fn save(db: &mut Connection, id: &str, base: i64, doc: Value) -> Result<Value> {
    ensure!(
        (0..9_007_199_254_740_991).contains(&base),
        "Invalid base version"
    );
    ensure!(doc["id"].as_str() == Some(id), "Composition ID mismatch");
    let title = doc["title"].as_str().context("Expected a title")?;
    ensure!(
        !title.trim().is_empty() && !title.contains('\0') && title.chars().count() <= 256,
        "Enter a title up to 256 characters"
    );
    let title = title.to_owned();
    let (text, images) = pack(doc)?;

    let tx = db.transaction_with_behavior(TransactionBehavior::Immediate)?;
    let latest: Option<i64> = tx.query_row(
        "SELECT max(version) FROM media_versions WHERE id=?",
        [id],
        |row| row.get(0),
    )?;
    ensure!(
        latest.unwrap_or(0) == base,
        "Version conflict. Reload or save a copy."
    );
    let version = base + 1;
    let updated = SystemTime::now().duration_since(UNIX_EPOCH)?.as_millis() as i64;
    tx.execute(
        "INSERT INTO media_versions(id,version,title,updated,doc) VALUES(?,?,?,?,?)",
        (id, version, &title, updated, text),
    )?;
    let seq = tx.last_insert_rowid();
    if !images.is_empty() {
        let mut known = tx.prepare("SELECT 1 FROM media_assets WHERE id=? AND digest=?")?;
        let mut insert = tx.prepare("INSERT INTO media_assets(id,digest,src) VALUES(?,?,?)")?;
        let mut link =
            tx.prepare("INSERT INTO media_images(id,version,layer_index,digest) VALUES(?,?,?,?)")?;
        for image in images {
            if !known.exists((id, &image.digest))? {
                insert.execute((id, &image.digest, image.src))?;
            }
            link.execute((id, version, image.index, image.digest))?;
        }
    }
    let result = tx.query_row(
        "SELECT * FROM media_cards WHERE id=? AND seq=?",
        (id, seq),
        card,
    )?;
    tx.commit()?;
    Ok(result)
}

fn validate_name(name: &str) -> Result<()> {
    ensure!(
        name.len() <= 180
            && !name.starts_with(['.', ' '])
            && name
                .chars()
                .all(|c| c.is_alphanumeric() || matches!(c, ' ' | '_' | '-' | '.'))
            && matches!(
                name.rsplit_once('.'),
                Some((_, "png" | "svg" | "mp4" | "webm" | "json" | "html" | "gif"))
            ),
        "Invalid media filename"
    );
    Ok(())
}

// A renderer can reveal one direct export, never an arbitrary local file.
// Re-check the hierarchy when revealing, even if it was valid on creation.
pub(super) fn validate_export(root: &Path, path: &Path) -> Result<()> {
    let folder = path.parent().context("Missing export folder")?;
    let suffix = folder
        .file_name()
        .and_then(|name| name.to_str())
        .and_then(|name| name.strip_prefix("media-"))
        .context("Invalid export folder")?;
    let exports = root.join("exports");
    ensure!(
        folder.parent() == Some(exports.as_path())
            && (Uuid::parse_str(suffix).is_ok()
                || (suffix.len() == 6 && suffix.bytes().all(|b| b.is_ascii_alphanumeric()))),
        "Invalid export location"
    );
    validate_name(
        path.file_name()
            .and_then(|name| name.to_str())
            .context("Expected a filename")?,
    )?;
    ensure!(
        exports.symlink_metadata()?.is_dir() && folder.symlink_metadata()?.is_dir(),
        "Missing export folder"
    );
    let meta = path.symlink_metadata()?;
    ensure!(
        meta.is_file() && path.canonicalize()?.starts_with(folder),
        "Missing media export"
    );
    #[cfg(unix)]
    ensure!(meta.nlink() == 1, "Invalid media export");
    Ok(())
}

fn reveal(root: &Path, path: &Path) -> Result<Value> {
    validate_export(root, path)?;
    #[cfg(target_os = "macos")]
    {
        ensure!(
            std::process::Command::new("/usr/bin/open")
                .arg("-R")
                .arg(path)
                .status()?
                .success(),
            "Could not reveal the media export"
        );
        Ok(Value::Bool(true))
    }
    #[cfg(not(target_os = "macos"))]
    anyhow::bail!("Show in Finder is available on macOS.")
}

fn export(root: &Path, name: &str, encoded: &str) -> Result<Value> {
    validate_name(name)?;
    ensure!(
        !encoded.is_empty() && encoded.len() <= 80 * 1024 * 1024,
        "Export a nonempty file up to 60 MiB"
    );
    let bytes = BASE64_STANDARD
        .decode(encoded)
        .context("Invalid export data")?;
    let exports = root.join("exports");
    let mut dir = fs::DirBuilder::new();
    #[cfg(unix)]
    dir.mode(0o700);
    if let Err(e) = dir.create(&exports) {
        if e.kind() != ErrorKind::AlreadyExists {
            return Err(e.into());
        }
    }
    ensure!(
        exports.symlink_metadata()?.is_dir(),
        "Invalid exports folder"
    );
    let folder = exports.join(format!("media-{}", Uuid::new_v4()));
    dir.create(&folder)?;
    let path = folder.join(name);
    let mut options = fs::OpenOptions::new();
    #[cfg(unix)]
    options.mode(0o600);
    let mut file = options.write(true).create_new(true).open(&path)?;
    if let Err(e) = file.write_all(&bytes).and_then(|_| file.sync_all()) {
        let _ = fs::remove_file(&path);
        let _ = fs::remove_dir(&folder);
        return Err(e.into());
    }
    Ok(json!({"path":path}))
}

pub fn request(root: &Path, payload: Value) -> Result<Value> {
    let op: Operation = serde_json::from_value(payload)?;
    if let Operation::History { id } | Operation::Save { id, .. } | Operation::Read { id, .. } = &op
    {
        ensure!(slug(id) && id.len() <= 64, "Invalid composition ID");
    }
    let data = match op {
        Operation::List => match root.join("media.sqlite").symlink_metadata() {
            Err(e) if e.kind() == ErrorKind::NotFound => json!([]),
            _ => metadata(&database(root)?, None)?,
        },
        Operation::History { id } => metadata(&database(root)?, Some(&id))?,
        Operation::Read { id, version } => read(&database(root)?, &id, version)?,
        Operation::Save { id, base, doc } => save(&mut database(root)?, &id, base, doc)?,
        Operation::Export { name, base64 } => export(root, &name, &base64)?,
        Operation::Reveal { path } => reveal(root, Path::new(&path))?,
    };
    let mut response = json!({});
    response["data"] = data;
    Ok(response)
}
