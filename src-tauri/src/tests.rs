use crate::{authorize, preview_response, Library, Request};
use anyhow::Result;
use rusqlite::{params, Connection};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{fs, path::PathBuf};
use uuid::Uuid;

const FIRST: &str = "1111111111111111111111111111111111111111";
const SECOND: &str = "2222222222222222222222222222222222222222";

struct Scratch(PathBuf);
impl Drop for Scratch {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

fn fixture() -> Result<(Scratch, Library, Connection)> {
    let root = Scratch(std::env::temp_dir().join(format!("forma-test-{}", Uuid::new_v4())));
    let lib = Library::open(root.0.join("library"), None)?;
    let dir = lib.root.join("projects/atlas");
    fs::create_dir(&dir)?;
    let db = Connection::open(dir.join("records.sqlite"))?;
    db.execute_batch("
        CREATE TABLE revisions(seq INTEGER PRIMARY KEY,revision TEXT,project TEXT,parent TEXT,message TEXT,at TEXT,changed TEXT);
        CREATE TABLE events(seq INTEGER PRIMARY KEY,id TEXT,kind TEXT,revision TEXT,data TEXT);
        CREATE TABLE assets(hash TEXT PRIMARY KEY,bytes BLOB);")?;
    let project = json!({"id":"atlas","name":"Atlas","directions":[{"id":"map"}],
        "screens":[{"id":"trip","states":[{"id":"ready"}]}]});
    db.execute(
        "INSERT INTO revisions VALUES(1,?,?,NULL,'Start','now','[]')",
        params![FIRST, project.to_string()],
    )?;
    Ok((root, lib, db))
}

fn request(action: &str, rev: &str, payload: Value) -> Request {
    serde_json::from_value(json!({"action":action,"id":"atlas","revision":rev,"payload":payload}))
        .unwrap()
}

#[test]
fn fresh_library_seeds_once_and_queues_only_valid_briefs() -> Result<()> {
    let (scratch, seed, _db) = fixture()?;
    let root = scratch.0.join("new");
    assert!(Library::open(root.clone(), Some(scratch.0.join("absent"))).is_err());
    let lib = Library::open(root.clone(), Some(seed.root))?;
    assert_eq!(
        lib.request(request("projects", FIRST, Value::Null))?["data"][0]["id"],
        "atlas"
    );
    let mut brief = json!({"name":" City walks ","mode":"new","platforms":["ios"],"role":"Visitors","task":"اختر مسارًا"});
    for (field, value) in [
        ("name", json!(" ")),
        ("mode", json!("other")),
        ("focus", json!(" ")),
        ("preserve", json!(123)),
        ("baseline", json!("x".repeat(1001))),
        ("platforms", json!([])),
        ("platforms", json!(["watch"])),
    ] {
        let mut invalid = brief.clone();
        invalid[field] = value;
        assert!(lib.request(request("intake", FIRST, invalid)).is_err());
    }
    brief["baseline"] = json!("Current project");
    let posted = lib.request(request("intake", FIRST, brief.take()))?;
    let id = posted["data"]["id"].as_str().unwrap();
    let reopened = Library::open(root, Some(scratch.0.join("absent")))?;
    let inbox = reopened.root.join("inbox");
    assert_eq!(fs::read_dir(&inbox)?.count(), 1);
    let saved: Value = serde_json::from_slice(&fs::read(inbox.join(format!("{id}.json")))?)?;
    let retrieved = reopened.request(request("briefs", FIRST, Value::Null))?;
    assert_eq!(retrieved["data"][0], saved);
    assert_eq!(saved["name"], "City walks");
    assert_eq!(saved["baseline"], "Current project");
    assert_eq!(saved["task"], "اختر مسارًا");
    Ok(())
}

#[test]
fn approvals_follow_revision_and_reopened_creative_checkpoint() -> Result<()> {
    let (_scratch, lib, db) = fixture()?;
    let approve = |rev, scope: &str| {
        lib.request(request(
            "approve",
            rev,
            json!({"scope":scope,"note":" Select "}),
        ))
    };
    assert!(approve(FIRST, "handoff").is_err());
    assert!(approve(FIRST, "direction:missing").is_err());
    let choice = approve(FIRST, "direction:map")?;
    assert_eq!(choice["data"]["note"], "Select");
    approve(FIRST, "handoff")?;
    let old = lib.request(request("project", FIRST, Value::Null))?;
    let mut poll = request("project", FIRST, Value::Null);
    poll.etag = old["etag"].as_str().map(String::from);
    assert!(lib.request(poll)?.is_null());
    db.execute("INSERT INTO revisions SELECT 2,?,project,revision,'Retry','later','[]' FROM revisions WHERE seq=1",[SECOND])?;
    assert!(approve(FIRST, "handoff").is_err());
    db.execute(
        "INSERT INTO events(id,kind,revision,data) VALUES('reset','checkpoint',?,'{}')",
        [SECOND],
    )?;
    assert!(approve(SECOND, "handoff").is_err());
    let current = lib.request(request("project", SECOND, Value::Null))?;
    assert!(current["data"]["choice"].is_null());
    assert_eq!(current["data"]["approvals"].as_array().unwrap().len(), 2);
    let historical = lib.request(request("project", FIRST, Value::Null))?;
    assert_eq!(historical["data"]["choice"], choice["data"]);
    assert_eq!(historical["data"]["latest"], SECOND);
    approve(SECOND, "direction:map")?;
    approve(SECOND, "handoff")?;
    let thread = lib.request(request(
        "comment",
        FIRST,
        json!({"body":"Older version","anchor":{"key":"trip/ready"}}),
    ))?;
    let reply = json!({"id":thread["data"]["id"],"body":"Seen"});
    assert!(lib.request(request("reply", FIRST, reply.clone())).is_err());
    assert_eq!(
        lib.request(request("reply", SECOND, reply))?["data"]["resolved"],
        false
    );
    assert!(lib
        .request(request(
            "reply",
            SECOND,
            json!({"id":"missing","body":"Test"})
        ))
        .is_err());
    assert!(lib.request(request("propose", SECOND, json!({}))).is_err());
    Ok(())
}

#[test]
fn feedback_validates_coordinates_and_matches_the_exact_render() -> Result<()> {
    let (_scratch, lib, _db) = fixture()?;
    let base = json!({"key":"trip/ready","locale":"ar","theme":"dark","width":360,"height":760});
    let mut large = base.clone();
    large["fontScale"] = json!(1.5);
    let dir = lib.root.join("reports/atlas").join(FIRST);
    fs::create_dir_all(&dir)?;
    let report = json!({"cases":[{"target":base,"screenshot":"default.png"},{"target":large,"screenshot":"large.png"}]});
    fs::write(dir.join("report.json"), report.to_string())?;
    let comment = |anchor: Value| {
        lib.request(request(
            "comment",
            FIRST,
            json!({"body":"Room for the name","anchor":anchor}),
        ))
    };
    for (field, value) in [
        ("key", json!("trip/missing")),
        ("x", json!(-0.1)),
        ("y", json!(1.1)),
        ("fontScale", json!(2.5)),
        ("width", json!(330.2)),
        ("locale", json!("?")),
        ("theme", json!("other")),
    ] {
        let mut bad = base.clone();
        bad[field] = value;
        assert!(comment(bad).is_err());
    }
    assert_eq!(
        comment(base.clone())?["data"]["anchor"]["reference"],
        "default.png"
    );
    assert_eq!(comment(large)?["data"]["anchor"]["reference"], "large.png");
    let mut unrendered = base;
    unrendered["locale"] = json!("en");
    unrendered["reference"] = json!("fake.png");
    assert!(comment(unrendered)?["data"]["anchor"]["reference"].is_null());
    let snapshot = lib.request(request("project", FIRST, Value::Null))?;
    assert_eq!(snapshot["data"]["pending"].as_array().unwrap().len(), 3);
    Ok(())
}

#[test]
fn session_previews_reports_and_evidence_are_scoped_and_checked() -> Result<()> {
    let (_scratch, lib, db) = fixture()?;
    let next = Library::open(lib.root.clone(), None)?;
    assert!(authorize(&lib, &lib.session).is_ok());
    assert!(authorize(&lib, &next.session).is_err());
    let initial = lib.request(request("project", FIRST, Value::Null))?;
    assert_eq!(initial["data"]["previewVersion"], "0");
    let dir = lib.root.join("previews/atlas").join(FIRST);
    fs::create_dir_all(&dir)?;
    let markup = b"<main>Route</main>";
    fs::write(dir.join("map.html"), markup)?;
    let path = format!("/{}/atlas/{FIRST}/map", lib.token("atlas", FIRST));
    let mut refresh = request("project", FIRST, Value::Null);
    refresh.etag = initial["etag"].as_str().map(String::from);
    let rendered = lib.request(refresh)?;
    assert_ne!(rendered["data"]["previewVersion"], "0");
    assert!(rendered["data"]["previewVersion"].is_string());
    let response = preview_response(lib.html(&path));
    assert_eq!(response.status(), 200);
    assert_eq!(response.body(), markup);
    assert_eq!(response.headers()["cache-control"], "no-store");
    assert_eq!(preview_response(next.html(&path)).status(), 404);
    assert!(lib.html(&path.replace(FIRST, SECOND)).is_err());
    let mut img = request("png", FIRST, Value::Null);
    img.file = Some("../bad.png".into());
    assert!(lib.image(img).is_err());
    let reports = lib.root.join("reports/atlas").join(FIRST);
    fs::create_dir_all(&reports)?;
    let bytes = b"sample image";
    fs::write(reports.join("trip.png"), bytes)?;
    let mut img = request("png", FIRST, Value::Null);
    img.file = Some("trip.png".into());
    assert_eq!(lib.image(img)?, bytes);
    let digest: String = Sha256::digest(bytes)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect();
    db.execute(
        "INSERT INTO assets VALUES(?,?)",
        params![digest, bytes.as_slice()],
    )?;
    let evidence = || {
        let mut req = request("evidence", FIRST, Value::Null);
        req.hash = Some(digest.clone());
        req
    };
    assert_eq!(lib.image(evidence())?, bytes);
    db.execute("UPDATE assets SET bytes=X'00'", [])?;
    assert!(lib.image(evidence()).is_err());
    Ok(())
}

#[test]
fn managed_review_requires_a_current_invitation_for_each_decision() -> Result<()> {
    let (_scratch, lib, db) = fixture()?;
    let report = lib.root.join("reports/atlas").join(FIRST);
    fs::create_dir_all(&report)?;
    let write = |at: &str| {
        fs::write(
            report.join("report.json"),
            json!({"at":at,"ok":true,"scope":"full"}).to_string(),
        )
    };
    write("now")?;
    let record = |id: &str, kind: &str, data: Value| {
        db.execute(
            "INSERT INTO events(id,kind,revision,data) VALUES (?,?,?,?)",
            params![id, kind, FIRST, data.to_string()],
        )
    };
    let vote = |scope: &str| lib.request(request("approve", FIRST, json!({"scope":scope})));
    record(
        "qa",
        "work",
        json!({"data":{"kind":"verification","ok":true,"at":"now"}}),
    )?;
    assert!(vote("direction:map").is_err());
    record(
        "critic",
        "work",
        json!({"data":{"kind":"assessment","decision":"present"}}),
    )?;
    record("first", "review", json!({"workId":"critic"}))?;
    let chosen = vote("direction:map")?;
    let choice = &chosen["data"]["id"];
    assert!(vote("handoff").is_err());
    record(
        "expanded",
        "work",
        json!({"choice":choice,"data":{"kind":"expansion"}}),
    )?;
    record(
        "checked",
        "work",
        json!({"choice":choice,"data":{"kind":"assessment","decision":"present"}}),
    )?;
    assert!(vote("handoff").is_err());
    record("second", "review", json!({"workId":"checked"}))?;
    write("newer")?;
    assert!(vote("handoff").is_err());
    write("now")?;
    record("pin", "comment", json!({}))?;
    assert!(vote("handoff").is_err());
    record(
        "answer",
        "reply",
        json!({"commentId":"pin","resolved":true}),
    )?;
    vote("handoff")?;
    Ok(())
}

#[test]
fn canvas_roundtrip_keeps_design_history_and_review_decisions_independent() -> Result<()> {
    let (_scratch, lib, db) = fixture()?;
    let page = format!("review:{}", Uuid::new_v4());
    let mut draft = json!({"base":null,"pages":[{"id":page,"name":"  Design review  ","keys":["trip/ready"]}],
       "positions":[{"page":page,"key":"trip/ready","x":-120,"y":95},{"page":"all","key":"trip/ready","x":4,"y":20}]});
    let read = |revision| {
        lib.request(request("project", revision, Value::Null))
            .map(|snapshot| snapshot["data"].clone())
    };
    lib.request(request("approve", FIRST, json!({"scope":"direction:map"})))?;
    lib.request(request("approve", FIRST, json!({"scope":"handoff"})))?;
    let before = read(FIRST)?;
    let first = lib.request(request("layout", FIRST, draft.clone()))?["data"].clone();
    assert_eq!(first["pages"][0]["name"], "Design review");
    assert_eq!(first["positions"], draft["positions"]);
    let reopened = Library::open(lib.root.clone(), None)?;
    let snapshot = reopened.request(request("project", FIRST, Value::Null))?;
    assert_eq!(snapshot["data"]["layout"], first);
    for field in [
        "choice",
        "approvals",
        "project",
        "history",
        "pending",
        "work",
    ] {
        assert_eq!(snapshot["data"][field], before[field]);
    }
    assert!(reopened
        .request(request("layout", FIRST, draft.clone()))
        .is_err());
    db.execute("INSERT INTO revisions SELECT 2,?,project,revision,'Retry','later','[]' FROM revisions WHERE seq=1",[SECOND])?;
    draft["base"] = first["id"].clone();
    draft["positions"][0]["x"] = json!(220);
    assert!(lib
        .request(request("layout", FIRST, draft.clone()))
        .is_err());
    assert_eq!(read(SECOND)?["layout"], first);
    let updated = lib.request(request("layout", SECOND, draft))?["data"].clone();
    assert_ne!(first["id"], updated["id"]);
    assert_eq!(read(SECOND)?["layout"], updated);
    assert_eq!(read(FIRST)?["layout"], first);
    Ok(())
}

#[test]
fn canvas_rejects_invalid_coordinates_duplicate_entries_and_orphaned_frames() -> Result<()> {
    let (_scratch, lib, db) = fixture()?;
    let page = format!("review:{}", Uuid::new_v4());
    let item = json!({"id":page,"name":"Compare","keys":["trip/ready"]});
    let pos = json!({"page":page,"key":"trip/ready","x":0,"y":0});
    let save = |pages: Value, positions: Value| {
        lib.request(request(
            "layout",
            FIRST,
            json!({"base":null,"pages":pages,"positions":positions}),
        ))
    };
    assert!(save(json!([item, item]), json!([])).is_err());
    assert!(save(json!([item]), json!([pos, pos])).is_err());
    assert!(save(json!([]), json!([pos])).is_err());
    for (field, value) in [
        ("keys", json!(["trip/ready", "trip/ready"])),
        ("keys", json!(["trip/unknown"])),
        ("id", json!("all")),
        ("name", json!(" ")),
    ] {
        let mut invalid = item.clone();
        invalid[field] = value;
        assert!(save(json!([invalid]), json!([])).is_err());
    }
    for (field, value) in [
        ("x", json!(-10_000_001)),
        ("y", json!(10_000_001)),
        ("x", json!(0.25)),
        ("y", Value::Null),
        ("key", json!("trip/unknown")),
        ("page", json!("not-a-page")),
    ] {
        let mut invalid = pos.clone();
        invalid[field] = value;
        assert!(save(json!([item]), json!([invalid])).is_err());
    }
    assert_eq!(
        db.query_row("SELECT count(*) FROM events", [], |r| r.get::<_, i64>(0))?,
        0
    );
    save(json!([item]), json!([pos]))?;
    Ok(())
}

#[test]
fn client_reviews_export_only_allowed_numbered_screens_and_no_project_data() -> Result<()> {
    let (_scratch, lib, _db) = fixture()?;
    let dir = lib.root.join("reports/atlas").join(FIRST);
    fs::create_dir_all(&dir)?;
    let report = json!({
        "at": "first", "cases": [
            {"screenshot":"chosen.png","key":"secret-project/ok","status":"passed"},
            {"screenshot":"other.png","status":"passed"},
            {"screenshot":"failed.png","status":"failed"}
        ]
    });
    fs::write(dir.join("report.json"), report.to_string())?;
    let save = |file: &str, png: &str, at: &str| {
        lib.request(request(
            "export-review",
            FIRST,
            json!({"at":at,"slides":[{"file":file,"png":png}]}),
        ))
    };
    let png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQQBAxVgYAAAAABJRU5ErkJggg==";
    assert!(save("chosen.png", png, "earlier").is_err());
    assert!(save("failed.png", png, "first").is_err());
    assert!(save("../hidden.png", png, "first").is_err());
    assert!(save("chosen.png", "iVBORw0KGgo\"><script>", "first").is_err());
    let result = save("chosen.png", png, "first")?;
    let file = result["data"]["path"].as_str().unwrap();
    let html = fs::read_to_string(file)?;
    assert_eq!(html.matches("data:image/png").count(), 1);
    for blocked in [
        "secret-project",
        "chosen.png",
        "other.png",
        "atlas",
        "<script",
        "https://",
        FIRST,
    ] {
        assert!(!html.contains(blocked));
    }
    assert!(lib
        .request(request("reveal-review", FIRST, json!({"id":"../hidden"})))
        .is_err());
    Ok(())
}

#[test]
fn failed_targeted_checks_block_a_local_decision() -> Result<()> {
    let (_scratch, lib, _db) = fixture()?;
    let dir = lib.root.join("reports/atlas").join(FIRST);
    fs::create_dir_all(&dir)?;
    let report = dir.join("report.json");
    let vote = || lib.request(request("approve", FIRST, json!({"scope":"direction:map"})));
    fs::write(
        &report,
        json!({"ok":false, "scope":"all", "regressions":[{"status":"failed"}]}).to_string(),
    )?;
    assert!(vote().is_err());
    fs::write(
        &report,
        json!({"ok":true, "scope":"all", "regressions":[]}).to_string(),
    )?;
    assert_eq!(vote()?["data"]["scope"], "direction:map");
    Ok(())
}

#[test]
fn native_viewer_only_acknowledges_matching_window_and_target() -> Result<()> {
    let (_scratch, lib, _db) = fixture()?;
    let queue = Connection::open(lib.root.join("studio.sqlite"))?;
    queue.execute_batch("CREATE TABLE requests(seq INTEGER PRIMARY KEY, id TEXT,token TEXT,kind TEXT,status TEXT, at INTEGER, data TEXT)")?;
    let viewer = Uuid::new_v4().to_string();
    let nonce = Uuid::new_v4().to_string();
    let event = json!({"id":"atlas","window":viewer,"nonce":nonce,"page":"all","key":"trip/ready"});
    queue.execute("INSERT INTO requests(id,token,kind,status,at,data) VALUES ('atlas',?,'focus','queued',unixepoch()*1000,?)",(&nonce,event.to_string()))?;
    let read = |window: &str| lib.request(request("next-focus", FIRST, json!({"window":window})));
    assert!(read(&Uuid::new_v4().to_string())?["data"].is_null());
    assert_eq!(read(&viewer)?["data"], event);
    let ack = |key: &str| {
        lib.request(request(
            "receipt",
            FIRST,
            json!({"window":viewer,"nonce":nonce,"status":"visible","page":"all","key":key}),
        ))
    };
    assert!(ack("wrong/key").is_err());
    assert_eq!(ack("trip/ready")?["data"], "visible");
    assert!(read(&viewer)?["data"].is_null());
    Ok(())
}

#[test]
fn home_shows_the_current_design_even_without_cover_images() -> Result<()> {
    let (_scratch, lib, db) = fixture()?;
    // The minimal fixture normally omits the authoring request field.
    db.execute_batch("ALTER TABLE revisions ADD COLUMN request TEXT")?;
    let project = json!({"id":"atlas","name":"Atlas","platforms":["web"],"brief":"Private",
        "directions":[{"id":"map","start":"trip/ready"},{"id":"list","start":"trips/ready"}],
        "screens":[{"id":"trip"},{"id":"trips"}]});
    db.execute("UPDATE revisions SET project=?", [project.to_string()])?;
    let read = || -> Result<Value> {
        Ok(lib.request(request("home", FIRST, Value::Null))?["data"][0].clone())
    };
    assert_eq!(
        read()?,
        json!({"id":"atlas","name":"Atlas","platforms":["web"],"revision":FIRST,
        "updated":"now","screens":2,"example":false,"briefOnly":false,"covers":[]})
    );
    let folder = lib.root.join("reports/atlas").join(FIRST);
    fs::create_dir_all(&folder)?;
    for file in ["a.png", "b.png"] {
        fs::write(folder.join(file), "image")?;
    }
    let capture = |state: &str, file: &str| {
        json!({"key":state,"status":"passed","screenshot":file,
        "target":{"width":390,"height":780}})
    };
    fs::write(
        folder.join("report.json"),
        json!({"revision":FIRST,"cases":[
            capture("trips/ready","missing.png"), capture("trips/ready","b.png"),
            capture("trip/ready","a.png"),capture("other/screen","a.png")
        ]})
        .to_string(),
    )?;
    assert_eq!(read()?["covers"][0]["file"], "a.png");
    db.execute(
        "INSERT INTO events(kind,revision,data) VALUES('approval',?,?)",
        params![FIRST, json!({"scope":"direction:list"}).to_string()],
    )?;
    assert_eq!(
        read()?["covers"],
        json!([
        {"file":"b.png","width":390,"height":780},
        {"file":"a.png","width":390,"height":780}])
    );
    fs::write(folder.join("report.json"), "{")?;
    assert_eq!(read()?["covers"], json!([]));
    Ok(())
}

fn media(lib: &Library, payload: Value) -> Result<Value> {
    let req = serde_json::from_value(json!({"action":"media","payload":payload}))?;
    Ok(lib.request(req)?["data"].take())
}

#[test]
fn media_history_survives_reopen_and_allows_exactly_one_concurrent_writer() -> Result<()> {
    let root = Scratch(std::env::temp_dir().join(format!("forma-test-{}", Uuid::new_v4())));
    let lib = Library::open(root.0.join("library"), None)?;
    let id = Uuid::new_v4().to_string();
    // Preserve this JS-generated coordinate exactly. A one-bit rounding
    // difference would invalidate a collaborator's base-document digest.
    let doc = json!({"id":id,"title":"صباح الخير","layers":[{"start":0.2,"x":1439.5820189865447}]});
    let save = json!({"op":"save","id":id,"doc":doc,"base":0});
    assert_eq!(media(&lib, json!({"op":"list"}))?, json!([]));
    assert!(!lib.root.join("media.sqlite").exists());
    let first = media(&lib, save.clone())?;
    assert_eq!(first["version"], 1);
    assert!(media(&lib, save)
        .unwrap_err()
        .to_string()
        .contains("conflict"));
    let reopened = Library::open(lib.root.clone(), None)?;
    assert_eq!(media(&reopened, json!({"op":"list"}))?, json!([first]));
    let results = std::thread::scope(|scope| {
        let save = |title: &str| {
            media(
                &reopened,
                json!({"op":"save","id":id,"base":1,"doc":{"id":id,"title":title}}),
            )
        };
        let a = scope.spawn(move || save("Morning"));
        let b = scope.spawn(move || save("Evening"));
        [a.join().unwrap(), b.join().unwrap()]
    });
    assert_eq!(results.iter().filter(|r| r.is_ok()).count(), 1);
    let latest = results.iter().find_map(|r| r.as_ref().ok()).unwrap();
    assert_eq!(latest["version"], 2);
    assert_eq!(
        media(&lib, json!({"op":"history","id":id}))?,
        json!([latest, first])
    );
    assert_eq!(
        media(&lib, json!({"op":"read","id":id,"version":1}))?["doc"],
        doc
    );
    assert_eq!(
        media(&lib, json!({"op":"read","id":id}))?["doc"]["title"],
        latest["title"]
    );
    for invalid in [
        json!({"op":"read","id":id,"version":3}),
        json!({"op":"save","id":id,"base":2,"doc":{"id":"different","title":"Hello"}}),
        json!({"op":"save","id":id,"base":2,"doc":{"id":id,"title":" "}}),
        json!({"op":"save","id":"../outside","base":0,"doc":{"id":"../outside","title":"Test"}}),
    ] {
        assert!(media(&lib, invalid).is_err());
    }
    assert_eq!(media(&lib, json!({"op":"list"}))?, json!([latest]));
    Ok(())
}

#[test]
fn media_cards_show_dimensions_and_fractional_durations_for_each_version() -> Result<()> {
    let (_scratch, lib, _db) = fixture()?;
    let doc = json!({"id":"demo","title":"Demo","width":720,"height":1280,
        "duration":2.75,"layers":[{"kind":"image","src":"data:image/png;base64,AQ=="}]});
    let save = |base, doc| media(&lib, json!({"op":"save","id":"demo","base":base,"doc":doc}));
    let movie = save(0, doc.clone())?;
    assert_eq!(movie["duration"], 2.75);
    assert_eq!(movie["width"], 720);
    assert_eq!(movie["height"], 1280);
    assert!(movie["updated"].as_i64().unwrap() > 1_000_000_000_000);
    assert!(movie.get("doc").is_none());
    let mut graphic = doc;
    graphic["duration"] = json!(0);
    let still = save(1, graphic)?;
    assert_eq!(still["duration"], 0.0);
    assert_eq!(media(&lib, json!({"op":"list"}))?, json!([still]));
    let history = media(&lib, json!({"op":"history","id":"demo"}))?;
    assert_eq!(history, json!([still, movie]));
    assert!(!history.to_string().contains("base64"));
    Ok(())
}

#[test]
fn media_exports_local_bytes_without_overwriting_or_following_links() -> Result<()> {
    let (scratch, lib, _db) = fixture()?;
    let payload = json!({"op":"export","name":"Poster 01.png","base64":"AAH/"});
    let export = || -> Result<PathBuf> {
        let item = media(&lib, payload.clone())?;
        Ok(PathBuf::from(item["path"].as_str().unwrap()))
    };
    let first = export()?;
    let second = export()?;
    assert_ne!(first, second);
    assert!(first.starts_with(lib.root.join("exports")));
    crate::media::validate_export(&lib.root, &first)?;
    assert!(media(
        &lib,
        json!({"op":"reveal","path":lib.root.join("media.sqlite")})
    )
    .is_err());
    assert!(crate::media::validate_export(&lib.root, first.parent().unwrap()).is_err());
    assert_eq!(fs::read(&first)?, [0, 1, 255]);
    assert_eq!(fs::read(second)?, [0, 1, 255]);
    for name in ["../file.png", "a/b.svg", ".hidden.json", "run.command"] {
        assert!(media(&lib, json!({"op":"export","name":name,"base64":"AQ=="})).is_err());
    }
    assert!(media(
        &lib,
        json!({"op":"export","name":"test.mp4","base64":"invalid!!!"})
    )
    .is_err());
    #[cfg(unix)]
    {
        use std::os::unix::fs::symlink;
        let outside = scratch.0.join("outside");
        fs::create_dir(&outside)?;
        fs::rename(lib.root.join("exports"), lib.root.join("prior"))?;
        symlink(&outside, lib.root.join("exports"))?;
        assert!(crate::media::validate_export(&lib.root, &first).is_err());
        symlink(outside.join("new.sqlite"), lib.root.join("media.sqlite"))?;
        assert!(export().is_err());
        assert!(media(&lib, json!({"op":"list"})).is_err());
        assert_eq!(fs::read_dir(outside)?.count(), 0);
    }
    Ok(())
}

#[test]
fn media_interns_images_per_composition_and_keeps_inline_history() -> Result<()> {
    let (_scratch, lib, _db) = fixture()?;
    // Keep in sync with the Node storage fixture and its UTF-8 data URL digest.
    let src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=";
    let digest = "ee125830650c3e8403ff7d5d349db6e8d87fa5cad3fcf422d38de95369c3eff3";
    let image = json!({"kind":"image","id":"photo","src":src});
    let original = json!({"id":"print","title":"Poster","layers":[image]});
    let moved = json!({"id":"print","title":"Poster","layers":[{"kind":"text"},image,{"kind":"image","id":"second","src":src}]});
    let save = |base, doc: Value| {
        media(
            &lib,
            json!({"op":"save","id":doc["id"],"doc":doc,"base":base}),
        )
    };
    save(0, original.clone())?;
    save(1, moved.clone())?;
    let load = |version: i64| media(&lib, json!({"op":"read","id":"print","version":version}));
    assert_eq!(load(1)?["doc"], original);
    assert_eq!(load(2)?["doc"], moved);
    let db = Connection::open(lib.root.join("media.sqlite"))?;
    let assets: (i64, String) =
        db.query_row("SELECT count(*),min(digest) FROM media_assets", [], |row| {
            Ok((row.get(0)?, row.get(1)?))
        })?;
    assert_eq!(assets, (1, digest.to_string()));
    assert_eq!(
        db.query_row("SELECT count(*) FROM media_images", [], |r| r
            .get::<_, i64>(0))?,
        3
    );
    assert_eq!(
        db.query_row(
            "SELECT count(*) FROM media_versions WHERE instr(doc,?)",
            [src],
            |r| r.get::<_, i64>(0)
        )?,
        0
    );
    let other = json!({"id":"foreign","title":"Other","layers":[{"kind":"image","src":"","digest":digest}]});
    save(0, other.clone())?;
    assert_eq!(
        media(&lib, json!({"op":"read","id":"foreign"}))?["doc"],
        other
    );
    db.execute(
        "INSERT INTO media_versions(id,version,title,updated,doc) VALUES('print',3,'Legacy',1,?)",
        [original.to_string()],
    )?;
    assert_eq!(load(3)?["doc"], original);
    db.execute("UPDATE media_assets SET src='damaged'", [])?;
    assert!(load(1).is_err());
    assert_eq!(load(3)?["doc"], original);
    Ok(())
}
