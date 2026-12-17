mod mic;
mod model;
mod monitor;
mod security;

use monitor::Shared;
use std::sync::{Arc, Mutex};
use tauri::menu::{CheckMenuItem, Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, WindowEvent};
use tauri_plugin_window_state::StateFlags;

#[tauri::command]
fn get_snapshot(app: AppHandle, state: tauri::State<Shared>) -> Option<model::Snapshot> {
    // Locked (Windows Hello not passed yet): no agent data for the window.
    if security::locked(&app) {
        return None;
    }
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
    // Never the app's own address (or another local one): only the app window may talk to the app.
    let host = parsed.host_str().unwrap_or("").to_ascii_lowercase();
    if host == "localhost"
        || host.ends_with(".localhost")
        || host == "127.0.0.1"
        || host.contains("::1")
    {
        return Err("adresse locale refusée".into());
    }
    // The bar of the browser window is a page of the app (same title bar as the main window); the site is below it.
    let main = app.get_webview_window("main").ok_or("no main window")?;
    let mut bar_url = main.url().map_err(|e| e.to_string())?;
    bar_url.set_path("/");
    bar_url
        .query_pairs_mut()
        .clear()
        .append_pair("window", "webbar")
        .append_pair("url", parsed.as_str());
    bar_url.set_fragment(None);
    if let (Some(w), Some(content), Some(bar)) = (
        app.get_window("web"),
        app.get_webview("webcontent"),
        app.get_webview("webbar"),
    ) {
        content.navigate(parsed).map_err(|e| e.to_string())?;
        let _ = bar.navigate(bar_url);
        let _ = w.unminimize();
        let _ = w.show();
        return w.set_focus().map_err(|e| e.to_string());
    }
    let window = tauri::window::WindowBuilder::new(&app, "web")
        .title("AgenticLab : navigateur")
        .inner_size(1200.0, 800.0)
        .min_inner_size(480.0, 360.0)
        .decorations(false)
        .background_color(tauri::window::Color(13, 16, 23, 255))
        .build()
        .map_err(|e| e.to_string())?;
    let size = window
        .inner_size()
        .map_err(|e| e.to_string())?
        .to_logical::<f64>(window.scale_factor().unwrap_or(1.0));
    window
        .add_child(
            tauri::webview::WebviewBuilder::new("webbar", tauri::WebviewUrl::External(bar_url)),
            tauri::LogicalPosition::new(0.0, 0.0),
            tauri::LogicalSize::new(size.width, WEB_BAR),
        )
        .map_err(|e| e.to_string())?;
    window
        .add_child(
            tauri::webview::WebviewBuilder::new("webcontent", tauri::WebviewUrl::External(parsed)),
            tauri::LogicalPosition::new(0.0, WEB_BAR),
            tauri::LogicalSize::new(size.width, (size.height - WEB_BAR).max(0.0)),
        )
        .map_err(|e| e.to_string())?;
    // Both parts follow the window when it is resized.
    let app2 = app.clone();
    window.on_window_event(move |ev| {
        if let tauri::WindowEvent::Resized(px) = ev {
            let Some(w) = app2.get_window("web") else {
                return;
            };
            let s = px.to_logical::<f64>(w.scale_factor().unwrap_or(1.0));
            if let Some(bar) = app2.get_webview("webbar") {
                let _ = bar.set_size(tauri::LogicalSize::new(s.width, WEB_BAR));
            }
            if let Some(content) = app2.get_webview("webcontent") {
                let _ = content.set_position(tauri::LogicalPosition::new(0.0, WEB_BAR));
                let _ = content.set_size(tauri::LogicalSize::new(
                    s.width,
                    (s.height - WEB_BAR).max(0.0),
                ));
            }
        }
    });
    Ok(())
}

/// Height of the title bar of the browser window, in logical pixels.
const WEB_BAR: f64 = 44.0;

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
            security::security_state,
            security::unlock_hello,
            security::unlock_code,
            security::set_security,
            security::totp_begin,
            security::totp_confirm,
            security::totp_remove,
            mic::mic_auto,
            mic::set_mic_auto,
            mic::mic_windows_status,
            mic::open_mic_settings
        ])
        .setup(move |app| {
            // No unlock survives a restart (the relay reads the same marker).
            security::reset_unlock(app.handle());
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
