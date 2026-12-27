//! Trusted reviewer writes. The prototype never owns a database handle.
use crate::library::{active_choice, managed, Library};
use anyhow::{bail, ensure, Context, Result};
use rusqlite::{params, Transaction};
use serde_json::{json, Value};
use std::{fs, io::Write};
use time::{format_description::well_known::Rfc3339, OffsetDateTime};
use uuid::Uuid;

fn now() -> Result<String> {
    Ok(OffsetDateTime::now_utc().format(&Rfc3339)?)
}
fn text<'a>(v: &'a Value, field: &str, max: usize) -> Result<&'a str> {
    let s = v[field]
        .as_str()
        .context("Enter the required fields")?
        .trim();
    ensure!(!s.is_empty() && s.chars().count() <= max, "Invalid {field}");
    Ok(s)
}
pub fn queue(lib: &Library, body: &Value) -> Result<Value> {
    let id = Uuid::new_v4().to_string();
    let platforms = body["platforms"].as_array().context("Choose a platform")?;
    ensure!(
        !platforms.is_empty()
            && platforms.len() <= 4
            && platforms
                .iter()
                .all(|p| matches!(p.as_str(), Some("web" | "ios" | "android" | "macos"))),
        "Choose at least one platform"
    );
    let mode = text(body, "mode", 12)?;
    ensure!(
        matches!(mode, "new" | "enhance" | "redesign"),
        "Invalid project type"
    );
    let mut brief = json!({"id":id,"at":now()?,"name":text(body,"name",100)?,"role":text(body,"role",240)?,"task":text(body,"task",6000)?,"mode":mode,"platforms":platforms});
    for (field, max) in [("baseline", 1000), ("focus", 500), ("preserve", 2000)] {
        if body.get(field).is_some() {
            let value = text(body, field, max)?;
            ensure!(value.encode_utf16().count() <= max, "Invalid {field}");
            brief[field] = json!(value);
        }
    }
    let dir = lib.root.join("inbox");
    let tmp = dir.join(format!("{id}.part"));
    let mut f = fs::File::create_new(&tmp)?;
    f.write_all(&serde_json::to_vec(&brief)?)?;
    f.sync_all()?;
    fs::rename(tmp, dir.join(format!("{id}.json")))?;
    Ok(json!({"data":brief}))
}
fn valid_direction(project: &Value, scope: &str) -> bool {
    project["directions"].as_array().is_some_and(|dirs| {
        dirs.iter()
            .any(|d| d["id"].as_str() == scope.strip_prefix("direction:"))
    })
}
fn anchor(lib: &Library, project: &Value, id: &str, rev: &str, input: &Value) -> Result<Value> {
    let key = text(input, "key", 161)?;
    let (screen, state) = key.split_once('/').context("Invalid state")?;
    ensure!(
        project["screens"]
            .as_array()
            .is_some_and(|screens| screens.iter().any(|s| s["id"] == screen
                && s["states"]
                    .as_array()
                    .is_some_and(|states| states.iter().any(|t| t["id"] == state)))),
        "Unknown state"
    );
    let mut out = json!({"key":key});
    for (f, low, high) in [
        ("width", 200., 2400.),
        ("height", 200., 2600.),
        ("x", 0., 1.),
        ("y", 0., 1.),
        ("fontScale", 1., 2.),
    ] {
        if let Some(v) = input.get(f) {
            ensure!(
                v.as_f64().is_some_and(|n| (low..=high).contains(&n)),
                "Invalid {f}"
            );
            if f == "width" || f == "height" {
                ensure!(v.is_u64(), "Invalid dimensions")
            }
            out[f] = v.clone()
        }
    }
    for (f, limit) in [
        ("element", 300),
        ("excerpt", 500),
        ("locale", 32),
        ("theme", 5),
    ] {
        if let Some(v) = input.get(f) {
            let s = v.as_str().context("Invalid pin")?;
            ensure!(s.chars().count() <= limit, "Invalid pin");
            if f == "locale" {
                ensure!(
                    s.len() > 1 && s.bytes().all(|c| c == b'-' || c.is_ascii_alphabetic()),
                    "Invalid locale"
                )
            }
            if f == "theme" {
                ensure!(matches!(s, "light" | "dark"), "Invalid theme")
            }
            out[f] = v.clone()
        }
    }
    if let Some(cases) = lib.report(id, rev)?["cases"].as_array() {
        if let Some(c) = cases.iter().find(|c| {
            ["key", "width", "height", "theme", "locale"]
                .iter()
                .all(|f| c["target"][*f] == out[*f])
                && c["target"]["fontScale"].as_f64().unwrap_or(1.)
                    == out["fontScale"].as_f64().unwrap_or(1.)
        }) {
            if c["screenshot"].is_string() {
                out["reference"] = c["screenshot"].clone()
            }
        }
    }
    Ok(out)
}
// Re-check the invitation inside the write transaction. An open dialog can
// outlive a new QA pass, an incoming comment, or a change of direction.
fn ensure_invited(
    lib: &Library,
    tx: &Transaction<'_>,
    id: &str,
    rev: &str,
    seq: i64,
    handoff: bool,
) -> Result<()> {
    let report = lib.report(id, rev)?;
    ensure!(
        report["ok"] != false,
        "Resolve failed design checks before approval."
    );
    if !managed(tx)? {
        return Ok(());
    }
    let choice = active_choice(tx, seq)?;
    let choice_id = choice.as_ref().and_then(|item| item["id"].as_str());
    let at = report["at"]
        .as_str()
        .context("Run the design checks first")?;
    ensure!(
        report["ok"] == true && report["scope"] != "subset",
        "Review needs complete passing checks"
    );
    let open: bool=tx.query_row(
        "SELECT EXISTS(SELECT 1 FROM events c WHERE c.kind='comment' AND NOT COALESCE(
          (SELECT json_extract(r.data,'$.resolved') FROM events r
           WHERE r.kind='reply' AND json_extract(r.data,'$.commentId')=c.id ORDER BY r.seq DESC LIMIT 1),0))",
        [],|r|r.get(0))?;
    ensure!(!open, "Resolve outstanding feedback before review");
    let ready:bool=tx.query_row(
        "WITH qa AS (
            SELECT seq,data FROM events WHERE revision=?1 AND kind='work'
              AND json_extract(data,'$.data.kind')='verification' ORDER BY seq DESC LIMIT 1)
         SELECT EXISTS(SELECT 1 FROM qa
         JOIN events a ON a.revision=?1 AND a.seq>qa.seq AND a.kind='work'
         JOIN events r ON r.revision=?1 AND r.seq>a.seq AND r.kind='review' AND json_extract(r.data,'$.workId')=a.id
         WHERE json_extract(qa.data,'$.data.ok') AND json_extract(qa.data,'$.data.at')=?2
          AND json_extract(a.data,'$.data.kind')='assessment'
          AND json_extract(a.data,'$.data.decision')='present'
          AND (NOT ?3 OR (json_extract(a.data,'$.choice')=?4 AND EXISTS(
            SELECT 1 FROM events x WHERE x.revision=?1 AND x.kind='work' AND x.seq<a.seq
            AND json_extract(x.data,'$.data.kind')='expansion' AND json_extract(x.data,'$.choice')=?4))))",
        params![rev,at,handoff,choice_id],|r|r.get(0))?;
    ensure!(
        ready,
        "Wait for a current review invitation. See Process for details."
    );
    Ok(())
}
pub fn append(
    lib: &Library,
    tx: &Transaction<'_>,
    id: &str,
    rev: &str,
    action: &str,
    payload: Value,
) -> Result<Value> {
    let (seq, raw, current): (i64, String, bool) = tx.query_row(
        "SELECT seq,project,seq=(SELECT max(seq) FROM revisions) FROM revisions WHERE revision=?",
        [rev],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
    )?;
    ensure!(
        current || action == "comment",
        "This revision changed. Review the latest version first."
    );
    let project: Value = serde_json::from_str(&raw)?;
    let (kind, mut data) = match action {
        "layout" => ("layout", crate::layout::validate(tx, &project, payload)?),
        "comment" => (
            "comment",
            json!({"anchor":anchor(lib,&project,id,rev,&payload["anchor"])?,"body":text(&payload,"body",6000)?}),
        ),
        "reply" => {
            let thread = text(&payload, "id", 100)?;
            ensure!(
                tx.query_row(
                    "SELECT EXISTS(SELECT 1 FROM events WHERE id=? AND kind='comment')",
                    [thread],
                    |r| r.get::<_, bool>(0)
                )?,
                "Unknown comment"
            );
            (
                "reply",
                json!({"commentId":thread,"body":text(&payload,"body",6000)?,"resolved":false}),
            )
        }
        "approve" => {
            let scope = text(&payload, "scope", 100)?;
            if scope == "handoff" {
                ensure!(
                    active_choice(tx, seq)?.is_some_and(|a| valid_direction(
                        &project,
                        a["scope"].as_str().unwrap_or("")
                    )),
                    "Select a direction first"
                )
            } else {
                ensure!(valid_direction(&project, scope), "Unknown direction")
            }
            ensure_invited(lib, tx, id, rev, seq, scope == "handoff")?;
            let note = payload["note"].as_str().unwrap_or("").trim();
            ensure!(note.chars().count() <= 6000, "Note too long");
            (
                "approval",
                json!({"scope":scope,"reviewer":"Local reviewer","note":note}),
            )
        }
        _ => bail!("Unknown review operation"),
    };
    let event_id = Uuid::new_v4().to_string();
    data["id"] = json!(event_id);
    data["at"] = json!(now()?);
    data["revision"] = json!(rev);
    tx.execute(
        "INSERT INTO events(id,kind,revision,data) VALUES(?,?,?,?)",
        params![event_id, kind, rev, data.to_string()],
    )?;
    Ok(data)
}
