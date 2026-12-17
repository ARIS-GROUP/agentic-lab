//! Microphone access. The app grants the microphone to its own page itself, so the WebView2
//! "allow microphone?" prompt no longer comes back at every launch. The director can turn this off
//! in the settings (the prompt then decides again). It also reports what Windows allows.
use serde::Serialize;
use std::path::PathBuf;
use tauri::{AppHandle, Manager, WebviewWindow};

/// File holding the setting, in the app's config folder: `{"auto": true}`.
fn pref_file(app: &AppHandle) -> Option<PathBuf> {
    app.path()
        .app_config_dir()
        .ok()
        .map(|d| d.join("micro.json"))
}

/// Whether the app grants its page the microphone without asking. On by default.
pub fn auto_allowed(app: &AppHandle) -> bool {
    pref_file(app)
        .and_then(|f| std::fs::read_to_string(f).ok())
        .and_then(|s| serde_json::from_str::<serde_json::Value>(&s).ok())
        .and_then(|v| v.get("auto").and_then(|a| a.as_bool()))
        .unwrap_or(true)
}

#[tauri::command]
pub fn mic_auto(app: AppHandle) -> bool {
    auto_allowed(&app)
}

#[tauri::command]
pub fn set_mic_auto(app: AppHandle, value: bool) -> Result<(), String> {
    let file = pref_file(&app).ok_or("no config folder")?;
    if let Some(dir) = file.parent() {
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    std::fs::write(file, serde_json::json!({ "auto": value }).to_string())
        .map_err(|e| e.to_string())
}

/// What Windows allows (Settings > Privacy > Microphone). `None`: not set or unreadable.
#[derive(Serialize)]
pub struct WindowsMic {
    /// "Microphone access" for the whole device.
    device: Option<bool>,
    /// "Let apps access your microphone", for this user.
    apps: Option<bool>,
    /// "Let desktop apps access your microphone": AgenticLab is one.
    desktop: Option<bool>,
}

#[tauri::command]
pub fn mic_windows_status() -> WindowsMic {
    #[cfg(windows)]
    {
        use windows::Win32::System::Registry::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE};
        const KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\microphone";
        WindowsMic {
            device: consent(HKEY_LOCAL_MACHINE, KEY),
            apps: consent(HKEY_CURRENT_USER, KEY),
            desktop: consent(HKEY_CURRENT_USER, &format!(r"{KEY}\NonPackaged")),
        }
    }
    #[cfg(not(windows))]
    WindowsMic {
        device: None,
        apps: None,
        desktop: None,
    }
}

/// Reads a consent value ("Allow" / "Deny") from the registry.
#[cfg(windows)]
fn consent(root: windows::Win32::System::Registry::HKEY, key: &str) -> Option<bool> {
    use windows::Win32::Foundation::ERROR_SUCCESS;
    use windows::Win32::System::Registry::{RRF_RT_REG_SZ, RegGetValueW};
    use windows::core::HSTRING;
    let mut buf = [0u16; 32];
    let mut size = (buf.len() * 2) as u32;
    let status = unsafe {
        RegGetValueW(
            root,
            &HSTRING::from(key),
            &HSTRING::from("Value"),
            RRF_RT_REG_SZ,
            None,
            Some(buf.as_mut_ptr().cast()),
            Some(&mut size),
        )
    };
    if status != ERROR_SUCCESS {
        return None;
    }
    let len = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
    match String::from_utf16_lossy(&buf[..len]).as_str() {
        "Allow" => Some(true),
        "Deny" => Some(false),
        _ => None,
    }
}

/// Opens Windows Settings at the microphone privacy page.
#[tauri::command]
pub fn open_mic_settings() -> Result<(), String> {
    #[cfg(windows)]
    {
        std::process::Command::new("explorer.exe")
            .arg("ms-settings:privacy-microphone")
            .spawn()
            .map(|_| ())
            .map_err(|e| e.to_string())
    }
    #[cfg(not(windows))]
    Err("only on Windows".into())
}

/// The app's own page: the dev server or the bundled app. Pages loaded inside it (a video) are not.
fn own_page(uri: &str) -> bool {
    [
        "http://localhost:",
        "http://127.0.0.1:",
        "http://tauri.localhost",
        "https://tauri.localhost",
        "tauri://localhost",
    ]
    .iter()
    .any(|p| uri.starts_with(p))
}

/// Answers the WebView2 microphone requests of the app's own page, when the setting allows it.
pub fn grant_own_microphone(window: &WebviewWindow) {
    #[cfg(windows)]
    {
        let app = window.app_handle().clone();
        let _ = window.with_webview(move |webview| unsafe {
            use webview2_com::Microsoft::Web::WebView2::Win32::{
                COREWEBVIEW2_PERMISSION_KIND, COREWEBVIEW2_PERMISSION_KIND_MICROPHONE,
                COREWEBVIEW2_PERMISSION_STATE_ALLOW,
            };
            use webview2_com::PermissionRequestedEventHandler;
            use windows::core::PWSTR;
            let Ok(core) = webview.controller().CoreWebView2() else {
                return;
            };
            let handler = PermissionRequestedEventHandler::create(Box::new(move |_, args| {
                let Some(args) = args else { return Ok(()) };
                let mut kind = COREWEBVIEW2_PERMISSION_KIND::default();
                args.PermissionKind(&mut kind)?;
                if kind != COREWEBVIEW2_PERMISSION_KIND_MICROPHONE || !auto_allowed(&app) {
                    return Ok(());
                }
                let mut uri = PWSTR::null();
                args.Uri(&mut uri)?;
                if own_page(&webview2_com::take_pwstr(uri)) {
                    args.SetState(COREWEBVIEW2_PERMISSION_STATE_ALLOW)?;
                }
                Ok(())
            }));
            let mut token = Default::default();
            let _ = core.add_PermissionRequested(&handler, &mut token);
        });
    }
    #[cfg(not(windows))]
    let _ = window;
}

#[cfg(test)]
mod tests {
    use super::own_page;

    #[test]
    fn only_the_app_page_is_granted() {
        assert!(own_page("http://localhost:1440/"));
        assert!(own_page("http://tauri.localhost/index.html"));
        assert!(!own_page("https://www.youtube-nocookie.com/embed/x"));
        assert!(!own_page("https://localhost.evil.com/"));
    }
}
