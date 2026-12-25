#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod ai;
mod catalog;
#[cfg(windows)]
mod pdf;
mod vault;
use base64::Engine;
use catalog::Catalog;
use notify::{RecommendedWatcher, RecursiveMode, Watcher};
use serde_json::{json, Value};
use std::{fs, path::PathBuf, sync::Mutex};
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_dialog::DialogExt;
use vault::*;
type Result<T> = std::result::Result<T, Box<dyn std::error::Error + Send + Sync>>;

struct Vault {
    root: PathBuf,
    db: rusqlite::Connection,
    _watch: RecommendedWatcher,
    catalog: Catalog,
}
type Active = Mutex<Option<Vault>>;
fn open(app: &AppHandle, root: PathBuf) -> Result<Vault> {
    if !root.is_dir() {
        return Err("Vault folder not found".into());
    }
    let dir = root.join(".jade");
    if let Ok(meta) = fs::symlink_metadata(&dir) {
        if linked(&meta) {
            return Err("Unsafe metadata directory".into());
        }
    }
    fs::create_dir_all(&dir)?;
    for name in [
        "workspace.sqlite",
        "workspace.sqlite-journal",
        "workspace.sqlite-wal",
        "workspace.sqlite-shm",
    ] {
        if fs::symlink_metadata(dir.join(name)).is_ok_and(|m| linked(&m)) {
            return Err("Unsafe workspace file".into());
        }
    }
    let db = rusqlite::Connection::open(dir.join("workspace.sqlite"))?;
    db.execute_batch("PRAGMA trusted_schema=OFF; CREATE TABLE IF NOT EXISTS workspace(id INTEGER PRIMARY KEY,state TEXT NOT NULL);")?;
    let handle = app.clone();
    let base = root.clone();
    let mut watcher = notify::recommended_watcher(move |event: notify::Result<notify::Event>| {
        if let Ok(e) = event {
            if !matches!(e.kind, notify::EventKind::Access(_))
                && e.paths.iter().any(|p| {
                    p.strip_prefix(&base).is_ok_and(|r| {
                        !r.iter().any(|part| part.to_string_lossy().starts_with('.'))
                    })
                })
            {
                let _ = handle.emit("vault-change", ());
            }
        }
    })?;
    watcher.watch(&root, RecursiveMode::Recursive)?;
    Ok(Vault {
        root,
        db,
        _watch: watcher,
        catalog: Catalog::new()?,
    })
}
fn run(app: AppHandle, op: String, args: Value) -> Result<Value> {
    let state = app.state::<Active>();
    if matches!(op.as_str(), "aiRetrieve" | "aiGenerate" | "aiModels") {
        return ai::run(&state, &op, &args);
    }
    let mut active = state.lock().map_err(|_| "Vault unavailable")?;
    let arg = |name: &str| args[name].as_str().unwrap_or("");
    let path = arg("path");
    if matches!(op.as_str(), "resume" | "choose" | "newVault") {
        let dir = app.path().app_config_dir()?;
        fs::create_dir_all(&dir)?;
        let last = dir.join("last-vault");
        let sample =
            cfg!(debug_assertions) && op == "resume" && std::env::args().any(|a| a == "--sample");
        let root = if sample {
            PathBuf::from(env!("CARGO_MANIFEST_DIR"))
                .parent()
                .unwrap()
                .join("sample-vault")
        } else if op == "resume" {
            if !last.exists() {
                return Ok(Value::Null);
            }
            PathBuf::from(fs::read_to_string(&last)?)
        } else {
            let Some(p) = app
                .dialog()
                .file()
                .set_title(if op == "choose" {
                    "Open Markdown vault"
                } else {
                    "Choose parent folder"
                })
                .blocking_pick_folder()
            else {
                return Ok(Value::Null);
            };
            let mut p = p.into_path()?;
            if op == "newVault" {
                p = child(&p, path)?;
                fs::create_dir(&p)?;
            }
            p
        };
        let v = open(&app, root.clone())?;
        let prefs =
            v.db.query_row("SELECT state FROM workspace WHERE id=1", [], |row| {
                row.get::<_, String>(0)
            })
            .optional()?;
        if !sample {
            fs::write(last, root.to_str().ok_or("Invalid path")?)?;
        } else if prefs.is_none() {
            let prefs = json!({"tabs":["Projects/Agent memory.md","Journal/Daily note.md"],"current":"Projects/Agent memory.md","expanded":["Projects"]});
            *active = Some(v);
            return Ok(json!({"root":root,"prefs":prefs.to_string()}));
        }
        *active = Some(v);
        return Ok(json!({"root":root,"prefs":prefs}));
    }
    let v = active.as_mut().ok_or("No open vault")?;
    let root = &v.root;
    if root.to_str() != Some(arg("root")) {
        return Err("Vault changed".into());
    }
    match op.as_str() {
        "workspace" => {
            v.db.execute(
                "INSERT OR REPLACE INTO workspace VALUES(1,?1)",
                [arg("data")],
            )?;
        }
        "search" => return v.catalog.search(arg("query")),
        "scan" => return v.catalog.scan(root),
        "read" => {
            let data = fs::read_to_string(note(root, path)?)?;
            return Ok(json!({"text":data,"base":hash(data.as_bytes())}));
        }
        "save" | "create" => {
            let data = arg("data").as_bytes();
            write_file(
                &note(root, path)?,
                data,
                if op == "save" {
                    Some(arg("base"))
                } else {
                    None
                },
            )?;
            return Ok(json!(hash(data)));
        }
        "folder" => fs::create_dir(child(root, path)?)?,
        "move" => move_entry(root, path, arg("to"))?,
        "trash" => return Ok(json!(trash(root, path)?)),
        "restore" => {
            if !valid(path) {
                return Err("Invalid trash entry".into());
            }
            let trash = child(&root.join(".jade"), "trash")?;
            let dir = child(&trash, path)?;
            if linked(&fs::symlink_metadata(&dir)?)
                || linked(&fs::symlink_metadata(dir.join(".original"))?)
            {
                return Err("Unsafe trash entry".into());
            }
            let rel = fs::read_to_string(dir.join(".original"))?;
            let dest = child(root, &rel)?;
            if dest.try_exists()? {
                return Err("Name already in use".into());
            }
            fs::rename(child(&dir, rel.rsplit('/').next().unwrap())?, dest)?;
            return Ok(json!(rel));
        }
        "import" => {
            let Some(file) = app
                .dialog()
                .file()
                .add_filter("Markdown", &["md"])
                .blocking_pick_file()
            else {
                return Ok(Value::Null);
            };
            let file = file.into_path()?;
            let name = file
                .file_name()
                .and_then(|s| s.to_str())
                .ok_or("Invalid filename")?;
            let rel = format!("{}{}", path, name);
            write_file(
                &note(root, &rel)?,
                fs::read_to_string(&file)?.as_bytes(),
                None,
            )?;
            return Ok(json!(rel));
        }
        "image" => {
            let ext = path.rsplit('.').next().unwrap().to_lowercase();
            if !matches!(
                ext.as_str(),
                "png" | "jpg" | "jpeg" | "gif" | "webp" | "avif"
            ) {
                return Err("Unsupported image".into());
            }
            let bytes = fs::read(child(root, path)?)?;
            let ext = if ext == "jpg" { "jpeg" } else { &ext };
            return Ok(json!(format!(
                "data:image/{};base64,{}",
                ext,
                base64::engine::general_purpose::STANDARD.encode(bytes)
            )));
        }
        "addImage" => {
            let bytes = base64::engine::general_purpose::STANDARD.decode(arg("data"))?;
            return Ok(json!(store_image(root, &bytes)?));
        }
        #[cfg(windows)]
        "exportPdf" => {
            let source = note(root, path)?;
            drop(active);
            return Ok(json!(pdf::export(&app, &source)?));
        }
        _ => return Err("Unknown operation".into()),
    }
    Ok(Value::Null)
}
use rusqlite::OptionalExtension;
#[tauri::command]
async fn vault(app: AppHandle, op: String, args: Value) -> std::result::Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || run(app, op, args).map_err(|e| e.to_string()))
        .await
        .map_err(|e| e.to_string())?
}
fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(Active::default())
        .invoke_handler(tauri::generate_handler![vault])
        .run(tauri::generate_context!())
        .expect("Jade failed to start")
}
