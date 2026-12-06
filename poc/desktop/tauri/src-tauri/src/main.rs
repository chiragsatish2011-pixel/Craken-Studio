// Craken desktop PoC, Tauri shell. NOT compiled: see Cargo.toml.
//
// Tauri's backend is Rust, so the Node-based Local Source Engine runs as a
// sidecar: a bundled node.exe started with the unchanged engine/cli.ts. The
// engine prints its link (engine URL + session token); we read it from stdout
// and point the window at the editor's normal #/source route.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use tauri::Manager;
use tauri_plugin_shell::{process::CommandEvent, ShellExt};

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            let Ok(project) = std::env::var("POC_ENGINE_ROOT") else { return Ok(()) };
            let engine = app.path().resource_dir()?.join("engine-bundle").join("engine").join("cli.ts");
            let (mut rx, child) = app
                .shell()
                .sidecar("node")?
                .args([engine.to_string_lossy().to_string(), project, "--editor".into(), "http://tauri.localhost".into()])
                .spawn()?;
            let window = app.get_webview_window("main").expect("main window");
            tauri::async_runtime::spawn(async move {
                let _keep = child; // dropping the handle does not kill the sidecar; a real shell must kill it on exit
                while let Some(event) = rx.recv().await {
                    if let CommandEvent::Stdout(line) = event {
                        let line = String::from_utf8_lossy(&line);
                        if let Some(i) = line.find("#/source?") {
                            let query = line[i..].trim();
                            let _ = window.eval(&format!("location.hash = {}", serde_json::to_string(&query[1..]).unwrap()));
                        }
                    }
                }
            });
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
