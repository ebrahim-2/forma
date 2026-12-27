//! Local client reviews are static numbered images only. The trusted shell
//! re-rasterizes each selected screenshot and previews these exact pixels.
use crate::library::Library;
use anyhow::{ensure, Context, Result};
use serde::Deserialize;
use serde_json::{json, Value};
use std::{fs, io::Write, path::PathBuf};
use uuid::Uuid;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Slide {
    file: String,
    png: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Export {
    at: String,
    slides: Vec<Slide>,
}

#[derive(Deserialize)]
struct Template {
    start: Vec<String>,
    frame: String,
    end: String,
}

fn path(lib: &Library, id: &Uuid) -> Result<PathBuf> {
    let folder = lib.root.join("Review exports");
    fs::create_dir_all(&folder)?;
    ensure!(
        fs::symlink_metadata(&folder)?.is_dir() && folder.canonicalize()? == folder,
        "Invalid export folder"
    );
    Ok(folder.join(format!("Design review {id}.html")))
}

pub fn save(lib: &Library, id: &str, rev: &str, input: Value) -> Result<Value> {
    let report = lib.report(id, rev)?;
    let export: Export = serde_json::from_value(input)?;
    ensure!(report["at"] == export.at, "Refresh the preview checks");
    let cases = report["cases"].as_array().context("No previews")?;
    let supplemental = report["supplemental"]
        .as_array()
        .map_or(&[][..], Vec::as_slice);
    ensure!(
        (1..=24).contains(&export.slides.len()),
        "Choose between 1 and 24 screenshots"
    );
    let template: Template = serde_json::from_str(include_str!("../../src/client-template.json"))?;
    let mut html = template.start.join("");
    let mut size = 0;
    for (i, slide) in export.slides.iter().enumerate() {
        ensure!(
            cases
                .iter()
                .chain(supplemental.iter())
                .any(|case| case["status"] == "passed" && case["screenshot"] == slide.file),
            "Unknown preview. Refresh and try again."
        );
        size += slide.png.len();
        ensure!(size <= 32 * 1024 * 1024, "Review exceeds 32 MB");
        // Interpolate only a number and the allowlisted data URI payload.
        ensure!(
            slide.png.starts_with("iVBORw0KGgo")
                && slide
                    .png
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b"+/=".contains(&b)),
            "Invalid screenshot"
        );
        html.push_str(
            &template
                .frame
                .replace("{number}", &(i + 1).to_string())
                .replace("{png}", &slide.png),
        );
    }
    html.push_str(&template.end);
    let key = Uuid::new_v4();
    let destination = path(lib, &key)?;
    let mut options = fs::OpenOptions::new();
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    let mut file = options.create_new(true).write(true).open(&destination)?;
    if let Err(error) = file
        .write_all(html.as_bytes())
        .and_then(|()| file.sync_all())
    {
        let _ = fs::remove_file(&destination);
        return Err(error.into());
    }
    Ok(json!({"data":{"path":destination,"id":key.to_string()}}))
}

pub fn reveal(lib: &Library, input: Value) -> Result<Value> {
    let id = Uuid::parse_str(input["id"].as_str().context("Missing review")?)?;
    let file = path(lib, &id)?;
    ensure!(fs::symlink_metadata(&file)?.is_file(), "Missing export");
    #[cfg(target_os = "macos")]
    ensure!(
        std::process::Command::new("/usr/bin/open")
            .arg("-R")
            .arg(file)
            .status()?
            .success(),
        "Could not reveal the export"
    );
    Ok(json!({"data":true}))
}
