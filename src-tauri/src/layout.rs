//! Reviewer pages contain only references to existing frames, never source code.
use anyhow::{ensure, Context, Result};
use rusqlite::{OptionalExtension, Transaction};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};

fn items<'a>(v: &'a Value, name: &str, limit: usize) -> Result<&'a Vec<Value>> {
    let list = v[name].as_array().context("Expected a list")?;
    ensure!(list.len() <= limit, "Too many entries");
    Ok(list)
}
fn field<'a>(v: &'a Value, name: &str) -> Result<&'a str> {
    v[name].as_str().context("Invalid page field")
}
pub fn validate(tx: &Transaction<'_>, project: &Value, payload: Value) -> Result<Value> {
    let latest: Option<String> = tx
        .query_row(
            "SELECT id FROM events WHERE kind='layout' ORDER BY seq DESC LIMIT 1",
            [],
            |row| row.get(0),
        )
        .optional()?;
    ensure!(
        payload.get("base") == Some(&json!(latest)),
        "The canvas changed in another window. Try again."
    );
    let mut allowed = HashMap::<String, HashSet<String>>::new();
    allowed.entry("all".into()).or_default();
    let multi = project["directions"]
        .as_array()
        .is_some_and(|d| d.len() > 1);
    for screen in items(project, "screens", usize::MAX)? {
        for state in items(screen, "states", usize::MAX)? {
            let key = format!("{}/{}", field(screen, "id")?, field(state, "id")?);
            allowed.entry("all".into()).or_default().insert(key.clone());
            if multi {
                allowed
                    .entry(format!("direction:{}", field(screen, "direction")?))
                    .or_default()
                    .insert(key);
            }
        }
    }
    if let Some(pages) = project["pages"].as_array() {
        for page in pages {
            let keys = items(page, "frames", usize::MAX)?
                .iter()
                .map(|f| field(f, "key").map(String::from))
                .collect::<Result<HashSet<_>>>()?;
            allowed.insert(field(page, "id")?.into(), keys);
        }
    }
    let mut pages = vec![];
    for page in items(&payload, "pages", 250)? {
        let id = field(page, "id")?;
        let name = field(page, "name")?.trim();
        ensure!(
            id.strip_prefix("review:")
                .is_some_and(|s| s.len() == 36 && uuid::Uuid::parse_str(s).is_ok())
                && !allowed.contains_key(id),
            "Invalid review page"
        );
        ensure!(
            !name.is_empty() && name.encode_utf16().count() <= 120,
            "Invalid page name"
        );
        let mut keys = HashSet::new();
        for item in items(page, "keys", 20_000)? {
            let key = item.as_str().context("Invalid frame key")?;
            ensure!(
                allowed["all"].contains(key) && keys.insert(key.to_string()),
                "Unknown or duplicate artboard"
            );
        }
        allowed.insert(id.to_string(), keys);
        pages.push(json!({"id":id,"name":name,"keys":page["keys"]}));
    }
    let mut moved = HashSet::new();
    let mut positions = vec![];
    for pos in items(&payload, "positions", 20_000)? {
        let page = field(pos, "page")?;
        let key = field(pos, "key")?;
        ensure!(
            allowed.get(page).is_some_and(|keys| keys.contains(key)) && moved.insert((page, key)),
            "Invalid artboard position"
        );
        for axis in ["x", "y"] {
            ensure!(
                pos[axis]
                    .as_i64()
                    .is_some_and(|n| (-10_000_000..=10_000_000).contains(&n)),
                "Position is outside canvas bounds"
            );
        }
        positions.push(json!({"page":page,"key":key,"x":pos["x"],"y":pos["y"]}));
    }
    Ok(json!({"pages":pages,"positions":positions}))
}
