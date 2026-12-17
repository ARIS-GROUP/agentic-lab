//! Types exchanged with the frontend (serialized as camelCase).
use serde::Serialize;

/// An observed and verified Claude Code session (live PID and consistent start time).
#[derive(Clone, Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SessionInfo {
    pub session_id: String,
    pub pid: u32,
    pub name: Option<String>,
    /// "user" (name chosen with /rename or --name) or "derived" (generated name).
    pub name_source: Option<String>,
    /// Agent started with --agent, if any.
    pub agent: Option<String>,
    pub cwd: Option<String>,
    pub kind: Option<String>,
    pub entrypoint: Option<String>,
    /// Status published by Claude Code: busy | idle | waiting (raw value kept as is).
    pub status: Option<String>,
    pub status_since: Option<u64>,
    pub started_at: Option<u64>,
    pub version: Option<String>,
    /// true if the process creation time matches the one in the registry.
    pub identity_verified: bool,
    pub proc: Option<ProcStats>,
}

#[derive(Clone, Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ProcStats {
    /// Working set of the main process (bytes).
    pub working_set: u64,
    /// Committed private memory of the main process (bytes).
    pub private_bytes: u64,
    /// CPU as a percentage of the whole machine (0–100).
    pub cpu_pct: f32,
}

#[derive(Clone, Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct UnattributedProc {
    pub pid: u32,
    pub name: String,
    pub working_set: u64,
}

#[derive(Clone, Serialize, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct SystemSample {
    pub mem_total: u64,
    /// Memory actually available (includes reclaimable standby cache).
    pub mem_available: u64,
    pub mem_used: u64,
    pub cpu_pct: f32,
    pub cpu_count: usize,
    /// Total private memory of AgenticLab (main process and WebView2 children).
    pub app_private_bytes: u64,
    pub app_cpu_pct: f32,
    pub app_process_count: usize,
}

#[derive(Clone, Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Health {
    /// ok | missing | error
    pub registry: &'static str,
    pub registry_detail: Option<String>,
    pub registry_dir: String,
    /// Registry entries whose process no longer exists.
    pub stale_entries: u32,
}

#[derive(Clone, Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    pub ts: u64,
    pub sessions: Vec<SessionInfo>,
    pub system: SystemSample,
    pub unattributed: Vec<UnattributedProc>,
    pub health: Health,
}
