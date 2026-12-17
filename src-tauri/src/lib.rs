mod mic;
mod model;
mod monitor;

use monitor::Shared;
use std::sync::{Arc, Mutex};
use tauri::menu::{CheckMenuItem, Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, WindowEvent};
use tauri_plugin_window_state::StateFlags;

#[tauri::command]
fn get_snapshot(state: tauri::State<Shared>) -> Option<model::Snapshot> {
    state.lock().ok().and_then(|g| g.clone())
}

/// Opens a web address in a separate browser window of the app (any site works there, unlike the
/// embedded panel that many sites refuse). The window has no access to the app's commands.
// Async on purpose: on Windows, a window built from a synchronous command freezes (blank, never loads).
#[tauri::command]
async fn open_web(app: AppHandle, url: String) -> Result<(), String> {
    let parsed: tauri::Url = url.parse().map_err(|_| "adresse invalide".to_string())?;
    if parsed.scheme() != "https" && parsed.scheme() != "http" {
        return Err("adresse non web".into());
    }
    if let Some(w) = app.get_webview_window("web") {
        w.navigate(parsed).map_err(|e| e.to_string())?;
        let _ = w.unminimize();
        let _ = w.show();
        return w.set_focus().map_err(|e| e.to_string());
    }
    tauri::WebviewWindowBuilder::new(&app, "web", tauri::WebviewUrl::External(parsed))
        .title("AgenticLab : navigateur")
        .inner_size(1200.0, 800.0)
        .min_inner_size(480.0, 360.0)
        .build()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

/// Opens the settings in a window of their own (to put on another screen), on a given page.
/// Same app, same storage: the main window follows every change.
#[tauri::command]
async fn open_settings(app: AppHandle, page: Option<String>) -> Result<(), String> {
    let page: String = page
        .unwrap_or_default()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .collect();
    if let Some(w) = app.get_webview_window("settings") {
        let _ = w.unminimize();
        let _ = w.show();
        return w.set_focus().map_err(|e| e.to_string());
    }
    // Same address as the main window (dev server or bundled app), with the settings asked in the query.
    let main = app.get_webview_window("main").ok_or("no main window")?;
    let mut url = main.url().map_err(|e| e.to_string())?;
    url.set_path("/");
    url.set_query(Some(&format!("window=settings&page={page}")));
    url.set_fragment(None);
    tauri::WebviewWindowBuilder::new(&app, "settings", tauri::WebviewUrl::External(url))
        .title("AgenticLab : réglages")
        .inner_size(980.0, 700.0)
        .min_inner_size(640.0, 420.0)
        .decorations(false)
        .background_color(tauri::window::Color(13, 16, 23, 255))
        .theme(Some(tauri::Theme::Dark))
        .build()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn set_always_on_top(app: AppHandle, value: bool) -> Result<(), String> {
    let w = app.get_webview_window("main").ok_or("no window")?;
    w.set_always_on_top(value).map_err(|e| e.to_string())
}

fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
        let _ = app.emit("app://visible", true);
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let shared: Shared = Arc::new(Mutex::new(None));
    let shared_setup = shared.clone();
    tauri::Builder::default()
        // Must be registered first: launching the app again brings back the existing window.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_main(app)
        }))
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(StateFlags::all() & !StateFlags::VISIBLE)
                .build(),
        )
        .manage(shared)
        .invoke_handler(tauri::generate_handler![
            get_snapshot,
            set_always_on_top,
            open_web,
            open_settings,
            mic::mic_auto,
            mic::set_mic_auto,
            mic::mic_windows_status,
            mic::open_mic_settings
        ])
        .setup(move |app| {
            // The microphone is granted to the app's own page: no WebView2 prompt at every launch.
            if let Some(w) = app.get_webview_window("main") {
                mic::grant_own_microphone(&w);
            }
            let show = MenuItem::with_id(app, "show", "Afficher AgenticLab", true, None::<&str>)?;
            let top = CheckMenuItem::with_id(
                app,
                "top",
                "Toujours au premier plan",
                true,
                false,
                None::<&str>,
            )?;
            let quit = MenuItem::with_id(app, "quit", "Quitter", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show, &top, &quit])?;
            let top_item = top.clone();
            let mut tray = TrayIconBuilder::with_id("main")
                .tooltip("AgenticLab")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(move |app, ev| match ev.id().as_ref() {
                    "show" => show_main(app),
                    "top" => {
                        let v = top_item.is_checked().unwrap_or(false);
                        if let Some(w) = app.get_webview_window("main") {
                            let _ = w.set_always_on_top(v);
                        }
                        let _ = app.emit("app://always-on-top", v);
                    }
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, ev| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = ev
                    {
                        show_main(tray.app_handle());
                    }
                });
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.build(app)?;
            monitor::spawn(app.handle().clone(), shared_setup.clone());
            Ok(())
        })
        .on_window_event(|w, ev| match ev {
            // Only the main window hides to the tray and reports its state; the browser window closes normally.
            _ if w.label() != "main" => {}
            // Closing hides the window to the system tray. Quit from the tray menu.
            WindowEvent::CloseRequested { api, .. } => {
                api.prevent_close();
                let _ = w.hide();
                let _ = w.emit("app://visible", false);
            }
            WindowEvent::Resized(_) => {
                let min = w.is_minimized().unwrap_or(false);
                let _ = w.emit("app://visible", !min);
            }
            WindowEvent::Focused(f) => {
                let _ = w.emit("app://focused", *f);
            }
            _ => {}
        })
        .run(tauri::generate_context!())
        .expect("error while running AgenticLab");
}
