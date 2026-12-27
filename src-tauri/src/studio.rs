// Desktop authoring runs only on an explicit action from the trusted viewer.
// The installed Forma skill is the trust boundary. Projects cannot choose an
// executable, supply arguments, or change the working directory.
use crate::library::{revision, slug, Library, Request};
use anyhow::{ensure, Context, Result};
use rusqlite::{Connection, OpenFlags, OptionalExtension};
use serde_json::{json, Value};
use std::{
    io::Write,
    path::PathBuf,
    process::{Command, Stdio},
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use uuid::Uuid;

fn now() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as i64
}
pub fn next(lib: &Library, payload: &Value) -> Result<Value> {
    let path = lib.root.join("studio.sqlite");
    if !path.exists() {
        return Ok(json!({"data":null}));
    }
    ensure!(path.symlink_metadata()?.is_file(), "Invalid request queue");
    let viewer = Uuid::parse_str(payload["window"].as_str().context("Expected viewer")?)?;
    let db = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY)?;
    db.busy_timeout(Duration::from_secs(1))?;
    db.execute_batch("PRAGMA trusted_schema=OFF")?;
    let item=db.query_row("SELECT data FROM requests WHERE kind='focus' AND status IN ('queued','deferred')
        AND at>=? AND (json_extract(data,'$.window') IS NULL OR json_extract(data,'$.window')=?) ORDER BY seq LIMIT 1",
        (now()-90000,viewer.to_string()),|r|r.get::<_,String>(0)).optional()?;
    Ok(json!({"data":item.map(|s|serde_json::from_str::<Value>(&s)).transpose()?}))
}
pub fn worker(lib: &Library, req: &Request) -> Result<Value> {
    let id = req.id.as_deref().context("Missing project")?;
    let rev = req.revision.as_deref().context("Missing revision")?;
    ensure!(slug(id) && revision(rev), "Invalid project");
    let home = PathBuf::from(std::env::var_os("HOME").context("Expected home folder")?);
    #[cfg(feature = "acceptance")]
    let skill = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../skills/forma")
        .canonicalize()?;
    #[cfg(not(feature = "acceptance"))]
    let skill = home
        .join(".codex/skills/forma")
        .canonicalize()
        .context("Run Connect Forma.command in your trusted Forma source folder first.")?;
    let root = skill
        .parent()
        .and_then(|d| d.parent())
        .context("Invalid skill path")?;
    let worker = root.join("src/studio-worker.ts");
    let loader = root.join("node_modules/tsx/dist/loader.mjs");
    ensure!(
        worker.is_file() && loader.is_file() && root.join("skills/forma") == skill,
        "Update the Forma skill with Connect Forma.command."
    );
    let dirs = [
        home.join(".local/share/fnm/aliases/default/bin"),
        PathBuf::from("/opt/homebrew/bin"),
        PathBuf::from("/usr/local/bin"),
        PathBuf::from(
            "/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS",
        ),
        PathBuf::from("/Applications/ChatGPT.app/Contents/Resources"),
        PathBuf::from("/usr/bin"),
        PathBuf::from("/bin"),
    ];
    let node = dirs
        .iter()
        .map(|dir| dir.join("node"))
        .find(|p| p.is_file())
        .context("Install Node.js 24.13 or newer to enable authoring.")?;
    let body = serde_json::to_vec(
        &json!({"action":req.action,"id":id,"revision":rev,"payload":req.payload}),
    )?;
    ensure!(body.len() <= 2_000_000, "Message too long");
    let mut child = Command::new(node)
        .arg("--import")
        .arg(loader)
        .arg(worker)
        .current_dir(root)
        .env("FORMA_HOME", &lib.root)
        .env("PATH", std::env::join_paths(dirs)?)
        .env_remove("NODE_OPTIONS")
        .env_remove("NODE_PATH")
        .env_remove("FORMA_CODEX_BIN")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()?;
    if let Err(e) = child
        .stdin
        .take()
        .context("No worker pipe")?
        .write_all(&body)
    {
        let _ = child.wait();
        return Err(e.into());
    }
    let result = child.wait_with_output()?;
    ensure!(
        result.status.success(),
        "The Forma skill failed to start. Reconnect the current source and check Node.js."
    );
    let mut out: Value = serde_json::from_slice(&result.stdout)?;
    if let Some(message) = out["error"].as_str() {
        anyhow::bail!("{message}")
    }
    if req.action == "draft" {
        let checksum = out["data"]["checksum"]
            .as_str()
            .context("Missing checksum")?;
        let hash = checksum
            .get(..40)
            .filter(|s| revision(s))
            .context("Invalid draft")?;
        let preview = format!(
            "forma-preview://localhost/{}/{}/{}",
            lib.token(id, hash),
            id,
            hash
        );
        out["data"]["preview"] = json!(preview);
    }
    Ok(out)
}

// Acknowledgement is a viewer operation and works on a Mac without Node.
pub fn acknowledge(lib: &Library, req: &Request) -> Result<Value> {
    let path = lib.root.join("studio.sqlite");
    ensure!(path.symlink_metadata()?.is_file(), "Invalid request queue");
    let id = req.id.as_deref().context("Expected project")?;
    let payload = req.payload.as_ref().context("Missing receipt")?;
    let viewer = payload["window"].as_str().context("Expected viewer")?;
    let token = payload["nonce"].as_str().context("Expected request")?;
    Uuid::parse_str(viewer)?;
    Uuid::parse_str(token)?;
    let mut status = payload["status"].as_str().context("Expected receipt")?;
    ensure!(
        slug(id) && matches!(status, "deferred" | "visible" | "rejected"),
        "Invalid receipt"
    );
    let mut db = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_WRITE)?;
    db.busy_timeout(Duration::from_secs(2))?;
    db.execute_batch("PRAGMA trusted_schema=OFF")?;
    let tx = db.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    let (raw, previous, at): (String, String, i64) = tx.query_row(
        "SELECT data,status,at FROM requests WHERE id=? AND token=? AND kind='focus'",
        (id, token),
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
    )?;
    if previous != "queued" && previous != "deferred" {
        return Ok(json!({"data":previous}));
    }
    let mut item: Value = serde_json::from_str(&raw)?;
    ensure!(
        item["window"].is_null() || item["window"] == viewer,
        "Different viewer"
    );
    if now() - at > 90000 {
        status = "expired";
    }
    item["viewer"] = json!(viewer);
    if status == "visible" {
        for key in ["page", "key"] {
            ensure!(
                item[key].is_null() || item[key] == payload[key],
                "Wrong target"
            );
        }
        item["visible"] = json!({"page":payload["page"],"key":payload["key"]});
    }
    tx.execute(
        "UPDATE requests SET data=?,status=? WHERE id=? AND token=?",
        (item.to_string(), status, id, token),
    )?;
    tx.commit()?;
    Ok(json!({"data":status}))
}
