#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod client_review;
mod layout;
mod library;
mod media;
mod review;
mod studio;
#[cfg(test)]
mod tests;

use library::{Library, Request};
use serde_json::Value;
use tauri::{http::Response, Manager, WebviewUrl, WebviewWindowBuilder};

fn authorize(lib: &Library, session: &str) -> Result<(), String> {
    if lib.session == session {
        Ok(())
    } else {
        Err("Open the trusted review window.".into())
    }
}

#[tauri::command]
async fn review_request(
    lib: tauri::State<'_, Library>,
    session: String,
    request: Request,
) -> Result<Value, String> {
    authorize(&lib, &session)?;
    let store = lib.inner().clone();
    tauri::async_runtime::spawn_blocking(move || store.request(request))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())
}
#[tauri::command]
async fn review_image(
    lib: tauri::State<'_, Library>,
    session: String,
    request: Request,
) -> Result<tauri::ipc::Response, String> {
    authorize(&lib, &session)?;
    let store = lib.inner().clone();
    tauri::async_runtime::spawn_blocking(move || store.image(request))
        .await
        .map_err(|e| e.to_string())?
        .map(tauri::ipc::Response::new)
        .map_err(|e| e.to_string())
}
// Measure existing synced previews in the original nonce-bearing script. Never
// interpolate query data into a document or write back to the stored preview.
fn preview_document(mut bytes: Vec<u8>, query: &str) -> anyhow::Result<Vec<u8>> {
    let mut flags = query.split('&').filter(|p| p.starts_with("measure="));
    if flags.next() == Some("measure=1") && flags.next().is_none() {
        const END: &[u8] = b"</script></body></html>";
        const PROBE: &str = include_str!("../../src/system-probe.js");
        anyhow::ensure!(bytes.ends_with(END), "Missing preview runtime");
        bytes.truncate(bytes.len() - END.len());
        bytes.extend_from_slice(PROBE.as_bytes());
        bytes.extend_from_slice(END);
    }
    Ok(bytes)
}

#[test]
fn measures_only_opted_in_portable_previews() -> anyhow::Result<()> {
    let start = r#"<script nonce="sample">mount();"#;
    let end = "</script></body></html>";
    let original = format!("{start}{end}").into_bytes();
    for query in ["", "other=measure=1", "measure=10", "measure=1&measure=0"] {
        assert_eq!(preview_document(original.clone(), query)?, original);
    }
    let measured = preview_document(original, "key=review&measure=1&theme=dark")?;
    let probe = include_str!("../../src/system-probe.js");
    assert!(!probe.to_lowercase().contains("</script"));
    assert_eq!(measured, format!("{start}{probe}{end}").into_bytes());
    assert!(preview_document(b"<html></html>".to_vec(), "measure=1").is_err());
    Ok(())
}

fn preview_response(result: anyhow::Result<Vec<u8>>) -> Response<Vec<u8>> {
    const UNAVAILABLE: &[u8] =
        b"<!doctype html><p>Preview unavailable. Ask the agent to run desktop-sync.</p>";
    const POLICY: &str = "sandbox allow-scripts; connect-src 'none'; form-action 'none'; object-src 'none'; base-uri 'none'";
    let (status, body) = match result {
        Ok(bytes) => (200, bytes),
        Err(_) => (404, UNAVAILABLE.to_vec()),
    };
    Response::builder()
        .status(status)
        .header("Content-Type", "text/html; charset=utf-8")
        .header("X-Content-Type-Options", "nosniff")
        .header("Cache-Control", "no-store")
        .header("Content-Security-Policy", POLICY)
        .body(body)
        .expect("Static response headers are valid")
}

#[cfg(feature = "acceptance")]
#[tauri::command]
fn audit_result(app: tauri::AppHandle, result: Value, start: tauri::State<'_, std::time::Instant>) {
    println!(
        "FORMA_RESULT {}",
        serde_json::json!({"elapsedMs":start.elapsed().as_millis(),"result":result})
    );
    app.exit(if result["ok"] == true { 0 } else { 1 });
}

fn main() {
    let builder = tauri::Builder::default();
    #[cfg(feature = "acceptance")]
    let builder =
        builder
            .manage(std::time::Instant::now())
            .invoke_handler(tauri::generate_handler![
                review_request,
                review_image,
                audit_result
            ]);
    #[cfg(not(feature = "acceptance"))]
    let builder = builder.invoke_handler(tauri::generate_handler![review_request, review_image]);
    builder
        .register_asynchronous_uri_scheme_protocol("forma-preview", |ctx, request, responder| {
            let lib = ctx.app_handle().state::<Library>().inner().clone();
            let path = request.uri().path().to_string();
            tauri::async_runtime::spawn_blocking(move || {
                let document = lib.html(&path).and_then(|doc| {
                    preview_document(doc, request.uri().query().unwrap_or_default())
                });
                responder.respond(preview_response(document));
            });
        })
        .setup(setup)
        .run(tauri::generate_context!())
        .expect("Forma could not start");
}

fn setup(app: &mut tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    let external = std::env::var_os("FORMA_HOME")
        .filter(|s| !s.is_empty())
        .map(std::path::PathBuf::from);
    let root = external
        .clone()
        .unwrap_or(app.path().app_data_dir()?.join("Library"));
    #[cfg(feature = "acceptance")]
    assert!(
        external.is_some() && root.join(".acceptance").is_file(),
        "Use an isolated test library"
    );
    let samples = if external.is_some() {
        None
    } else {
        Some(app.path().resource_dir()?.join("seed"))
    };
    let lib = Library::open(root, samples)?;
    // Only the top-level Tauri document receives the session key.
    let session = format!(
        r#"if (window === window.top && location.protocol === 'tauri:' && location.hostname === 'localhost') {{
            Object.defineProperty(window, '__FORMA_SESSION__', {{value:'{}'}});
        }}"#,
        lib.session
    );
    app.manage(lib);
    let window = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
        .title("Forma")
        .inner_size(1376., 870.)
        .min_inner_size(1200., 680.)
        .resizable(true)
        .center()
        .initialization_script(&session)
        .on_navigation(|url| {
            matches!(url.scheme(), "tauri" | "forma-preview" | "about")
                && matches!(url.host_str(), Some("localhost") | None)
        });
    #[cfg(feature = "acceptance")]
    let window = window
        // Never restore the user's camera or save fixture state to their WebKit store.
        .incognito(true)
        // WebKit suspends animation frames when another window covers the probe.
        .always_on_top(true)
        .initialization_script(include_str!("../../scripts/canvas-probe.js"))
        .initialization_script(include_str!("../../scripts/desktop-probe.js"));
    window.build()?;
    Ok(())
}
