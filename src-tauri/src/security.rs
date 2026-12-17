//! Launch lock: the app asks a verification before showing anything. Two methods, both local to this PC:
//! - Windows Hello (fingerprint, face or PIN), checked by Windows itself;
//! - a 6-digit code (TOTP, RFC 6238) from an authenticator app; its secret is kept encrypted for this
//!   Windows user only (DPAPI), never in clear on disk.
//!
//! One method is the main one, the other may be its fallback. While locked, the app gives no agent data.
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;
use tauri::{AppHandle, Manager, WebviewWindow};
use totp_rs::{Algorithm, Secret, TOTP};

static UNLOCKED: AtomicBool = AtomicBool::new(false);

#[derive(Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum Method {
    #[default]
    Hello,
    Totp,
    None,
}

/// What is saved in security.json (no secret in it).
#[derive(Clone, Copy, Serialize, Deserialize)]
struct Prefs {
    #[serde(default)]
    lock: bool,
    #[serde(default)]
    primary: Method,
    #[serde(default = "no_method")]
    fallback: Method,
}
fn no_method() -> Method {
    Method::None
}
const DEFAULT_PREFS: Prefs = Prefs {
    lock: false,
    primary: Method::Hello,
    fallback: Method::None,
};

/// Failed code attempts: after 5, each new try waits longer (30 s, then doubling, up to 15 min).
/// Kept on disk (throttle.json, wall-clock seconds), so that restarting the app does not reset it.
#[derive(Clone, Copy, Serialize, Deserialize, Default)]
struct Throttle {
    fails: u32,
    /// Unix time before which no code is checked.
    until: u64,
    /// Last 30-second step a code was accepted for: the same code cannot be used twice.
    last_step: u64,
}
static THROTTLE: Mutex<Option<Throttle>> = Mutex::new(None);

fn unix_now() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn load_throttle(app: &AppHandle) -> Throttle {
    dir(app)
        .and_then(|d| std::fs::read_to_string(d.join("throttle.json")).ok())
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

fn save_throttle(app: &AppHandle, t: Throttle) {
    if let Some(d) = dir(app) {
        let _ = std::fs::create_dir_all(&d);
        let _ = std::fs::write(
            d.join("throttle.json"),
            serde_json::to_string(&t).unwrap_or_default(),
        );
    }
}
/// A secret being set up: shown once as a QR code, kept only in memory until a first code confirms it.
static PENDING: Mutex<Option<Vec<u8>>> = Mutex::new(None);

fn dir(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_config_dir().ok()
}

fn read_prefs(app: &AppHandle) -> Prefs {
    let Some(text) = dir(app).and_then(|d| std::fs::read_to_string(d.join("security.json")).ok())
    else {
        return DEFAULT_PREFS;
    };
    // A settings file that exists but cannot be read keeps the lock on (it never opens by accident).
    let Ok(value) = serde_json::from_str::<serde_json::Value>(&text) else {
        return Prefs {
            lock: true,
            ..DEFAULT_PREFS
        };
    };
    Some(value)
        .map(|v| {
            // Version 0.2 only had {"hello": bool}.
            if let Some(on) = v.get("hello").and_then(|a| a.as_bool()) {
                return Prefs {
                    lock: on,
                    ..DEFAULT_PREFS
                };
            }
            serde_json::from_value(v).unwrap_or(Prefs {
                lock: true,
                ..DEFAULT_PREFS
            })
        })
        .unwrap_or(DEFAULT_PREFS)
}

/// Marks this run as unlocked, for the app and for the relay (unlocked.pid holds this process id).
fn mark_unlocked(app: &AppHandle) {
    UNLOCKED.store(true, Ordering::SeqCst);
    if let Some(d) = dir(app) {
        let _ = std::fs::create_dir_all(&d);
        let _ = std::fs::write(d.join("unlocked.pid"), std::process::id().to_string());
    }
}

/// At start: no unlock survives a restart.
pub fn reset_unlock(app: &AppHandle) {
    if let Some(d) = dir(app) {
        let _ = std::fs::remove_file(d.join("unlocked.pid"));
    }
}

fn write_prefs(app: &AppHandle, p: Prefs) -> Result<(), String> {
    let d = dir(app).ok_or("no config folder")?;
    std::fs::create_dir_all(&d).map_err(|e| e.to_string())?;
    let text = serde_json::to_string(&p).map_err(|e| e.to_string())?;
    std::fs::write(d.join("security.json"), text).map_err(|e| e.to_string())
}

/// The app is locked: the launch lock is on and no method succeeded yet in this run.
pub fn locked(app: &AppHandle) -> bool {
    read_prefs(app).lock && !UNLOCKED.load(Ordering::SeqCst)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SecurityState {
    hello_available: bool,
    totp_set: bool,
    lock: bool,
    primary: Method,
    fallback: Method,
    locked: bool,
    /// Seconds to wait before the next code attempt (too many wrong codes).
    wait_secs: u64,
}

#[tauri::command]
pub async fn security_state(app: AppHandle) -> SecurityState {
    let p = read_prefs(&app);
    SecurityState {
        hello_available: hello_available(),
        totp_set: load_secret(&app).is_some(),
        lock: p.lock,
        primary: p.primary,
        fallback: p.fallback,
        locked: locked(&app),
        wait_secs: wait_left(&app).as_secs(),
    }
}

/// The method is one the person chose for the lock (main or fallback) and is usable.
fn allowed(app: &AppHandle, m: Method) -> bool {
    let p = read_prefs(app);
    (p.primary == m || p.fallback == m)
        && match m {
            Method::Hello => hello_available(),
            Method::Totp => load_secret(app).is_some(),
            Method::None => false,
        }
}

/// Unlocks with Windows Hello.
#[tauri::command]
pub async fn unlock_hello(app: AppHandle, window: WebviewWindow) -> Result<bool, String> {
    if !allowed(&app, Method::Hello) {
        return Err("Windows Hello n'est pas une méthode choisie".into());
    }
    let ok = hello(window, "Unlock AgenticLab").await?;
    if ok {
        mark_unlocked(&app);
    }
    Ok(ok)
}

/// Unlocks with a 6-digit code.
#[tauri::command]
pub async fn unlock_code(app: AppHandle, code: String) -> Result<bool, String> {
    if !allowed(&app, Method::Totp) {
        return Err("Le code à 6 chiffres n'est pas une méthode choisie".into());
    }
    let ok = check_code(&app, &code)?;
    if ok {
        mark_unlocked(&app);
    }
    Ok(ok)
}

/// Settings may only change in an unlocked app (or when the lock is off).
fn require_unlocked(app: &AppHandle) -> Result<(), String> {
    if locked(app) {
        Err("Déverrouille d'abord l'application".into())
    } else {
        Ok(())
    }
}

/// Changes the lock settings. Turning the lock on, changing a method or turning it off asks a verification
/// (the new main method, or the current one to turn it off), so that nobody locks themselves out.
#[tauri::command]
pub async fn set_security(
    app: AppHandle,
    window: WebviewWindow,
    lock: bool,
    primary: Method,
    fallback: Method,
    code: Option<String>,
) -> Result<bool, String> {
    require_unlocked(&app)?;
    if primary == Method::None {
        return Err("Choisis une méthode principale".into());
    }
    let fallback = if fallback == primary {
        Method::None
    } else {
        fallback
    };
    for m in [primary, fallback] {
        match m {
            Method::Hello if !hello_available() => {
                return Err("Windows Hello n'est pas configuré sur ce PC".into());
            }
            Method::Totp if load_secret(&app).is_none() => {
                return Err("Configure d'abord le code à 6 chiffres".into());
            }
            _ => {}
        }
    }
    let before = read_prefs(&app);
    // While the lock is on, any change needs the method in use (an unlocked app left alone must not let
    // someone else take the lock over). Turning the lock on needs the new main method, so it is known to work.
    let proof = if before.lock {
        Some(before.primary)
    } else if lock {
        Some(primary)
    } else {
        None
    };
    if let Some(m) = proof
        && !prove(&app, window, m, code.as_deref()).await?
    {
        return Ok(false);
    }
    write_prefs(
        &app,
        Prefs {
            lock,
            primary,
            fallback,
        },
    )?;
    mark_unlocked(&app);
    Ok(true)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TotpSetup {
    /// QR code to scan with the authenticator app (PNG, base64).
    qr: String,
    /// The same secret as text, to type by hand if the camera is not an option.
    secret: String,
}

/// Starts setting up the 6-digit code: a new secret, shown once. Nothing is saved before confirmation.
#[tauri::command]
pub async fn totp_begin(
    app: AppHandle,
    window: WebviewWindow,
    code: Option<String>,
) -> Result<TotpSetup, String> {
    require_unlocked(&app)?;
    // While the lock is on, the method in use is asked first.
    let p = read_prefs(&app);
    if p.lock && !prove(&app, window, p.primary, code.as_deref()).await? {
        return Err("Vérification refusée".into());
    }
    let raw = Secret::generate_secret()
        .to_bytes()
        .map_err(|e| e.to_string())?;
    let totp = make_totp(raw.clone())?;
    let qr = totp.get_qr_base64().map_err(|e| e.to_string())?;
    let secret = Secret::Raw(raw.clone()).to_encoded().to_string();
    *PENDING.lock().map_err(|_| "busy")? = Some(raw);
    Ok(TotpSetup { qr, secret })
}

/// Confirms the setup with a first code from the app, then keeps the secret, encrypted for this Windows user.
#[tauri::command]
pub async fn totp_confirm(app: AppHandle, code: String) -> Result<bool, String> {
    require_unlocked(&app)?;
    let raw = PENDING
        .lock()
        .map_err(|_| "busy")?
        .clone()
        .ok_or("Recommence la configuration")?;
    let totp = make_totp(raw.clone())?;
    if !totp.check_current(code.trim()).unwrap_or(false) {
        return Ok(false);
    }
    save_secret(&app, &raw)?;
    *PENDING.lock().map_err(|_| "busy")? = None;
    Ok(true)
}

/// Removes the 6-digit code. Not allowed while it is a method of the lock that is on.
#[tauri::command]
pub async fn totp_remove(app: AppHandle) -> Result<(), String> {
    require_unlocked(&app)?;
    let p = read_prefs(&app);
    if p.lock && (p.primary == Method::Totp || p.fallback == Method::Totp) {
        return Err("Le code sert au verrouillage : change d'abord de méthode".into());
    }
    if let Some(d) = dir(&app) {
        let _ = std::fs::remove_file(d.join("totp.bin"));
    }
    Ok(())
}

/// Proves it is the person with method `m`: the Windows Hello prompt, or a 6-digit code.
async fn prove(
    app: &AppHandle,
    window: WebviewWindow,
    m: Method,
    code: Option<&str>,
) -> Result<bool, String> {
    match m {
        Method::Hello => hello(window, "Confirm the AgenticLab security settings").await,
        Method::Totp => check_code(app, code.unwrap_or("")),
        Method::None => Ok(true),
    }
}

/// Windows Hello on a blocking thread: the prompt waits for the person, not the async runtime.
async fn hello(window: WebviewWindow, message: &'static str) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || verify_hello(&window, message))
        .await
        .map_err(|e| e.to_string())?
}

fn make_totp(raw: Vec<u8>) -> Result<TOTP, String> {
    TOTP::new(
        Algorithm::SHA1,
        6,
        1,
        30,
        raw,
        Some("AgenticLab".into()),
        "AgenticLab".into(),
    )
    .map_err(|e| e.to_string())
}

fn wait_left(app: &AppHandle) -> Duration {
    let until = THROTTLE
        .lock()
        .ok()
        .map(|mut g| g.get_or_insert_with(|| load_throttle(app)).until)
        .unwrap_or(0);
    Duration::from_secs(until.saturating_sub(unix_now()))
}

/// Checks a code against the saved secret. The attempt limit and the "used once" rule are checked and updated
/// under one lock (parallel calls get no extra tries), and the step a code matched is the one remembered.
fn check_code(app: &AppHandle, code: &str) -> Result<bool, String> {
    let raw = load_secret(app).ok_or("Aucun code configuré")?;
    let totp = make_totp(raw)?;
    let code = code.trim();
    let now = unix_now();
    let mut guard = THROTTLE.lock().map_err(|_| "busy")?;
    let t = guard.get_or_insert_with(|| load_throttle(app));
    if t.until > now {
        return Err(format!("Trop d'essais : attends {} s", t.until - now));
    }
    let step = now / 30;
    // One step of clock drift either way, each checked on its own, so that the matched step is known.
    let matched = (code.len() == 6 && code.chars().all(|c| c.is_ascii_digit()))
        .then(|| {
            [step.saturating_sub(1), step, step + 1]
                .into_iter()
                .find(|s| totp.generate(s * 30).as_bytes().ct_eq(code.as_bytes()))
        })
        .flatten();
    let ok = matches!(matched, Some(s) if s > t.last_step);
    if let (true, Some(s)) = (ok, matched) {
        t.fails = 0;
        t.until = 0;
        t.last_step = s;
    } else {
        t.fails += 1;
        if t.fails >= 5 {
            t.until = now + (30u64 << (t.fails - 5).min(5)).min(900);
        }
    }
    save_throttle(app, *t);
    Ok(ok)
}

/// Constant-time comparison of two codes.
trait CtEq {
    fn ct_eq(&self, other: &[u8]) -> bool;
}
impl CtEq for [u8] {
    fn ct_eq(&self, other: &[u8]) -> bool {
        self.len() == other.len()
            && self
                .iter()
                .zip(other)
                .fold(0u8, |acc, (a, b)| acc | (a ^ b))
                == 0
    }
}

fn load_secret(app: &AppHandle) -> Option<Vec<u8>> {
    let data = std::fs::read(dir(app)?.join("totp.bin")).ok()?;
    unprotect(&data)
}

fn save_secret(app: &AppHandle, raw: &[u8]) -> Result<(), String> {
    let d = dir(app).ok_or("no config folder")?;
    std::fs::create_dir_all(&d).map_err(|e| e.to_string())?;
    std::fs::write(d.join("totp.bin"), protect(raw)?).map_err(|e| e.to_string())
}

/// DPAPI: the data can only be decrypted by the same Windows user on the same PC.
#[cfg(windows)]
fn protect(data: &[u8]) -> Result<Vec<u8>, String> {
    use windows::Win32::Foundation::{HLOCAL, LocalFree};
    use windows::Win32::Security::Cryptography::{
        CRYPT_INTEGER_BLOB, CRYPTPROTECT_UI_FORBIDDEN, CryptProtectData,
    };
    let input = CRYPT_INTEGER_BLOB {
        cbData: data.len() as u32,
        pbData: data.as_ptr() as *mut u8,
    };
    let mut out = CRYPT_INTEGER_BLOB::default();
    unsafe {
        CryptProtectData(
            &input,
            None,
            None,
            None,
            None,
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut out,
        )
        .map_err(|e| e.to_string())?;
        let bytes = std::slice::from_raw_parts(out.pbData, out.cbData as usize).to_vec();
        let _ = LocalFree(Some(HLOCAL(out.pbData as _)));
        Ok(bytes)
    }
}

#[cfg(windows)]
fn unprotect(data: &[u8]) -> Option<Vec<u8>> {
    use windows::Win32::Foundation::{HLOCAL, LocalFree};
    use windows::Win32::Security::Cryptography::{
        CRYPT_INTEGER_BLOB, CRYPTPROTECT_UI_FORBIDDEN, CryptUnprotectData,
    };
    let input = CRYPT_INTEGER_BLOB {
        cbData: data.len() as u32,
        pbData: data.as_ptr() as *mut u8,
    };
    let mut out = CRYPT_INTEGER_BLOB::default();
    unsafe {
        CryptUnprotectData(
            &input,
            None,
            None,
            None,
            None,
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut out,
        )
        .ok()?;
        let bytes = std::slice::from_raw_parts(out.pbData, out.cbData as usize).to_vec();
        let _ = LocalFree(Some(HLOCAL(out.pbData as _)));
        Some(bytes)
    }
}

#[cfg(not(windows))]
fn protect(_data: &[u8]) -> Result<Vec<u8>, String> {
    Err("le code à 6 chiffres n'est disponible que sous Windows".into())
}

#[cfg(not(windows))]
fn unprotect(_data: &[u8]) -> Option<Vec<u8>> {
    None
}

#[cfg(windows)]
fn hello_available() -> bool {
    use windows::Security::Credentials::UI::{
        UserConsentVerifier, UserConsentVerifierAvailability,
    };
    UserConsentVerifier::CheckAvailabilityAsync()
        .and_then(|op| op.join())
        .map(|a| a == UserConsentVerifierAvailability::Available)
        .unwrap_or(false)
}

#[cfg(not(windows))]
fn hello_available() -> bool {
    false
}

/// The Windows Hello prompt, attached to the app window. True when the person was verified.
#[cfg(windows)]
fn verify_hello(window: &WebviewWindow, message: &str) -> Result<bool, String> {
    use windows::Security::Credentials::UI::{UserConsentVerificationResult, UserConsentVerifier};
    use windows::Win32::Foundation::HWND;
    use windows::Win32::System::WinRT::IUserConsentVerifierInterop;
    use windows::core::HSTRING;
    use windows_future::IAsyncOperation;
    if !hello_available() {
        return Err("Windows Hello n'est pas configuré sur ce PC".into());
    }
    let hwnd = HWND(window.hwnd().map_err(|e| e.to_string())?.0);
    let interop = windows::core::factory::<UserConsentVerifier, IUserConsentVerifierInterop>()
        .map_err(|e| e.to_string())?;
    let op: IAsyncOperation<UserConsentVerificationResult> =
        unsafe { interop.RequestVerificationForWindowAsync(hwnd, &HSTRING::from(message)) }
            .map_err(|e| e.to_string())?;
    let result = op.join().map_err(|e| e.to_string())?;
    Ok(result == UserConsentVerificationResult::Verified)
}

#[cfg(not(windows))]
fn verify_hello(_window: &WebviewWindow, _message: &str) -> Result<bool, String> {
    Err("Windows Hello n'existe que sous Windows".into())
}
