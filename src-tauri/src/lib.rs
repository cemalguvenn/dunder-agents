use notify::{Event, EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs::{self, File, OpenOptions};
use std::io::{BufRead, BufReader, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, State};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OfficeEvent {
    pub ts: Option<String>,
    pub run_id: Option<String>,
    pub task_name: Option<String>,
    pub host: Option<String>,
    pub agent: Option<String>,
    pub model: Option<String>,
    pub review_agent: Option<String>,
    pub review_model: Option<String>,
    pub stage: String,
    pub status: Option<String>,
    pub summary: Option<String>,
    pub files: Option<Vec<String>>,
    pub critical_count: Option<u32>,
    pub important_count: Option<u32>,
    pub minor_count: Option<u32>,
    pub tokens: Option<String>,
    pub usage: Option<String>,
    pub run_dir: Option<String>,
    pub from_agent: Option<String>,
    pub to_agent: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct RoastPayload {
    pub speaker: String,
    pub line: String,
}

pub struct SharedFlags {
    pub auto_summon: AtomicBool,
    pub do_not_disturb: AtomicBool,
    pub auto_hide_idle: AtomicBool,
    pub ai_roast: AtomicBool,
    pub roast_in_flight: AtomicBool,
    pub activity_epoch: AtomicU64,
    pub active_runs: Mutex<HashMap<String, Instant>>,
}

impl Default for SharedFlags {
    fn default() -> Self {
        Self {
            auto_summon: AtomicBool::new(true),
            do_not_disturb: AtomicBool::new(false),
            auto_hide_idle: AtomicBool::new(true),
            ai_roast: AtomicBool::new(false),
            roast_in_flight: AtomicBool::new(false),
            activity_epoch: AtomicU64::new(0),
            active_runs: Mutex::new(HashMap::new()),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
struct PersistedSettings {
    ai_roast: bool,
}

impl Default for PersistedSettings {
    fn default() -> Self {
        Self { ai_roast: false }
    }
}

fn settings_file_path() -> PathBuf {
    let home = dirs::home_dir().unwrap_or_else(|| PathBuf::from("."));
    home.join(".external-agent").join("dunder-agents-settings.json")
}

fn load_persisted_settings() -> PersistedSettings {
    let path = settings_file_path();
    fs::read_to_string(&path)
        .ok()
        .and_then(|raw| serde_json::from_str::<PersistedSettings>(&raw).ok())
        .unwrap_or_default()
}

fn save_persisted_settings(settings: &PersistedSettings) {
    let path = settings_file_path();
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    if let Ok(json) = serde_json::to_string_pretty(settings) {
        let _ = fs::write(&path, json);
    }
}

#[tauri::command]
fn get_ai_roast(state: State<'_, Arc<SharedFlags>>) -> bool {
    state.ai_roast.load(Ordering::Relaxed)
}

#[tauri::command]
fn set_ai_roast(enabled: bool, state: State<'_, Arc<SharedFlags>>) {
    state.ai_roast.store(enabled, Ordering::Relaxed);
    save_persisted_settings(&PersistedSettings { ai_roast: enabled });
}

#[tauri::command]
fn get_events_path() -> String {
    events_file_path().to_string_lossy().to_string()
}

#[tauri::command]
fn request_roast(app: AppHandle, speaker: String, context: String, state: State<'_, Arc<SharedFlags>>) {
    if state.ai_roast.load(Ordering::Relaxed) {
        spawn_mini_roast(app, Arc::clone(&state), speaker, context);
    }
}

fn events_file_path() -> PathBuf {
    let home = dirs::home_dir().unwrap_or_else(|| PathBuf::from("."));
    home.join(".external-agent").join("office-events.jsonl")
}

fn position_bottom_right(window: &tauri::WebviewWindow) {
    if let Ok(Some(monitor)) = window.primary_monitor() {
        let m_size = monitor.size();
        let m_pos = monitor.position();
        if let Ok(w_size) = window.outer_size() {
            let margin = 24;
            let x = m_pos.x + (m_size.width as i32) - (w_size.width as i32) - margin;
            let y = m_pos.y + (m_size.height as i32) - (w_size.height as i32) - margin - 40;
            let _ = window.set_position(PhysicalPosition::new(x.max(0), y.max(0)));
        }
    }
}

fn summon_window_non_activating(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        if !win.is_visible().unwrap_or(false) {
            position_bottom_right(&win);
            let _ = win.show();
        }
        let _ = app.emit("office-visible", true);
    }
}

fn hide_window_cleanly(app: &AppHandle) {
    let _ = app.emit("office-visible", false);
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.hide();
    }
}

/// Ultra-cheap (~50 tokens) background roast generator using `agy` (gemini-4-hydrogen-low)
/// or `claude -p --model sonnet` as fallback. Never blocks UI and fails silently if offline.
fn run_hidden_command(program: &str, args: &[&str], path_env: Option<&str>, strip_claudecode: bool) -> Option<std::process::Output> {
    let mut cmd = Command::new(program);
    if let Some(p) = path_env {
        cmd.env("PATH", p);
    }
    if strip_claudecode {
        cmd.env_remove("CLAUDECODE");
    }
    cmd.args(args);
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd.output().ok().filter(|o| o.status.success())
}

fn spawn_mini_roast(app: AppHandle, flags: Arc<SharedFlags>, speaker: String, context: String) {
    // Allow at most 1 concurrent roast CLI process so rapid events never pile up
    if flags
        .roast_in_flight
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .is_err()
    {
        return;
    }

    let safe_context: String = context.chars().take(180).collect();

    std::thread::spawn(move || {
        let prompt = format!(
            "You are a coworker in 'The Office' TV show. Write ONE short, dry, sarcastic workplace quip (max 14 words, no quotes, no markdown) reacting to: {}",
            safe_context
        );

        #[cfg(not(target_os = "windows"))]
        let path_env = Some(format!(
            "/opt/homebrew/bin:/usr/local/bin:{}/.local/bin:{}",
            dirs::home_dir()
                .map(|p| p.to_string_lossy().to_string())
                .unwrap_or_default(),
            std::env::var("PATH").unwrap_or_default()
        ));
        #[cfg(target_os = "windows")]
        let path_env: Option<String> = None;

        let path_ref = path_env.as_deref();

        // Try cheapest fast model first: agy gemini-4-hydrogen-low
        let out = run_hidden_command(
            "agy",
            &["chat", "--model", "gemini-4-hydrogen-low", "--no-tools", &prompt],
            path_ref,
            false,
        )
        .or_else(|| {
            run_hidden_command(
                "claude",
                &["-p", "--model", "sonnet", "--disable-slash-commands", &prompt],
                path_ref,
                true,
            )
        });

        if let Some(output) = out {
            let raw = String::from_utf8_lossy(&output.stdout);
            let cleaned = raw
                .lines()
                .map(|l| l.trim().trim_matches('"'))
                .find(|l| !l.is_empty() && l.len() > 4)
                .unwrap_or("")
                .chars()
                .take(120)
                .collect::<String>();

            if !cleaned.is_empty() {
                let _ = app.emit(
                    "roast-line",
                    RoastPayload {
                        speaker,
                        line: cleaned,
                    },
                );
            }
        }
        flags.roast_in_flight.store(false, Ordering::SeqCst);
    });
}

fn ensure_events_file(path: &Path) {
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    if !path.exists() {
        let _ = OpenOptions::new().create(true).append(true).open(path);
    }
}

fn parse_event_line(line: &str) -> Option<OfficeEvent> {
    let trimmed = line.trim().trim_start_matches('\u{feff}');
    if trimmed.is_empty() {
        return None;
    }
    serde_json::from_str::<OfficeEvent>(trimmed).ok()
}

fn start_events_watcher(app: AppHandle, flags: Arc<SharedFlags>) {
    let path = events_file_path();
    ensure_events_file(&path);

    std::thread::spawn(move || {
        let mut offset: u64 = fs::metadata(&path).map(|m| m.len()).unwrap_or(0);
        let (tx, rx) = std::sync::mpsc::channel::<notify::Result<Event>>();

        let mut watcher: RecommendedWatcher = match notify::recommended_watcher(tx) {
            Ok(w) => w,
            Err(e) => {
                eprintln!("[dunder-agents] watcher init failed: {e}");
                return;
            }
        };

        let watch_dir = path.parent().unwrap_or(&path);
        if let Err(e) = watcher.watch(watch_dir, RecursiveMode::NonRecursive) {
            eprintln!("[dunder-agents] watch failed: {e}");
            return;
        }

        loop {
            // Pure event-driven sleep (0% CPU) via OS FSEvents / ReadDirectoryChangesW,
            // with a gentle 5s fallback check in case of atomic file replacement.
            match rx.recv_timeout(Duration::from_secs(5)) {
                Ok(Ok(ev)) => {
                    if !matches!(ev.kind, EventKind::Modify(_) | EventKind::Create(_)) {
                        continue;
                    }
                }
                Ok(Err(_)) => continue,
                Err(std::sync::mpsc::RecvTimeoutError::Timeout) => {}
                Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => break,
            }

            let file_len = fs::metadata(&path).map(|m| m.len()).unwrap_or(0);
            if file_len < offset {
                offset = 0;
            }
            if file_len == offset {
                continue;
            }

            if let Ok(mut f) = File::open(&path) {
                if f.seek(SeekFrom::Start(offset)).is_ok() {
                    let mut reader = BufReader::new(f);
                    let mut line = String::new();
                    while let Ok(bytes) = reader.read_line(&mut line) {
                        if bytes == 0 {
                            break;
                        }
                        offset += bytes as u64;
                        if let Some(parsed) = parse_event_line(&line) {
                            handle_incoming_event(&app, &flags, parsed);
                        }
                        line.clear();
                    }
                }
            }
        }
    });
}

fn handle_incoming_event(app: &AppHandle, flags: &Arc<SharedFlags>, ev: OfficeEvent) {
    let epoch = flags.activity_epoch.fetch_add(1, Ordering::SeqCst) + 1;
    let run_key = ev.run_id.clone().unwrap_or_else(|| "default".to_string());
    let stage_lower = ev.stage.to_lowercase();
    let status_upper = ev.status.clone().unwrap_or_default().to_uppercase();
    let is_final = stage_lower == "final";

    // Track concurrent runs (auto-expiring stale runs > 30m so killed CLIs never leak)
    let now = Instant::now();
    let stale_cutoff = Duration::from_secs(30 * 60);
    let all_done = if let Ok(mut runs) = flags.active_runs.lock() {
        runs.retain(|_, started| now.duration_since(*started) < stale_cutoff);
        if is_final {
            runs.remove(&run_key);
        } else {
            runs.insert(run_key.clone(), now);
        }
        runs.is_empty()
    } else {
        is_final
    };

    // Rotate office-events.jsonl when idle and > 256 KB so disk usage never grows unbounded
    if is_final && all_done {
        let path = events_file_path();
        if let Ok(meta) = fs::metadata(&path) {
            if meta.len() > 256 * 1024 {
                let _ = fs::write(&path, "");
            }
        }
    }

    // Auto-summon window without stealing focus when real agent work starts
    if flags.auto_summon.load(Ordering::Relaxed) && !flags.do_not_disturb.load(Ordering::Relaxed) {
        summon_window_non_activating(app);
    }

    let _ = app.emit("office-event", &ev);

    // Optional live mini-LLM Roast on juicy moments (review FAIL, verify FAIL, fix-2, fallback, final)
    let is_roastable = (stage_lower == "review" && status_upper == "FAIL")
        || (stage_lower == "verify" && status_upper == "FAIL")
        || stage_lower == "fix-2"
        || stage_lower == "fallback"
        || is_final;

    if is_roastable && flags.ai_roast.load(Ordering::Relaxed) {
        let speaker = ev
            .review_model
            .clone()
            .or_else(|| ev.review_agent.clone())
            .or_else(|| ev.host.clone())
            .unwrap_or_else(|| "carbon".to_string());
        let summary = ev
            .summary
            .clone()
            .unwrap_or_else(|| format!("stage {} ended with {}", ev.stage, status_upper));
        spawn_mini_roast(app.clone(), Arc::clone(flags), speaker, summary);
    }

    // Auto-hide 12s after the final event completes (if no new work started)
    if is_final && all_done && flags.auto_hide_idle.load(Ordering::Relaxed) {
        let app_clone = app.clone();
        let flags_clone = Arc::clone(flags);
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_secs(12));
            let still_idle = flags_clone
                .active_runs
                .lock()
                .map(|r| r.is_empty())
                .unwrap_or(true);
            if still_idle
                && flags_clone.activity_epoch.load(Ordering::SeqCst) == epoch
                && flags_clone.auto_hide_idle.load(Ordering::Relaxed)
            {
                hide_window_cleanly(&app_clone);
            }
        });
    }
}

fn setup_tray(app: &tauri::App, flags: Arc<SharedFlags>) -> tauri::Result<()> {
    let show_item = MenuItem::with_id(app, "toggle", "Show / Hide Office", true, None::<&str>)?;
    let sep1 = PredefinedMenuItem::separator(app)?;
    let auto_summon_item = CheckMenuItem::with_id(
        app,
        "auto_summon",
        "Auto-Summon on Agent Work",
        true,
        true,
        None::<&str>,
    )?;
    let auto_hide_item = CheckMenuItem::with_id(
        app,
        "auto_hide",
        "Auto-Hide 12s After Done",
        true,
        true,
        None::<&str>,
    )?;
    let dnd_item = CheckMenuItem::with_id(
        app,
        "dnd",
        "Do Not Disturb",
        true,
        false,
        None::<&str>,
    )?;
    let sep2 = PredefinedMenuItem::separator(app)?;
    let quit_item = MenuItem::with_id(app, "quit", "Quit Dunder Agents", true, None::<&str>)?;

    let menu = Menu::with_items(
        app,
        &[
            &show_item,
            &sep1,
            &auto_summon_item,
            &auto_hide_item,
            &dnd_item,
            &sep2,
            &quit_item,
        ],
    )?;

    let flags_menu = Arc::clone(&flags);
    let tray_icon = tauri::image::Image::from_bytes(include_bytes!("../icons/tray.png"))?;

    TrayIconBuilder::new()
        .icon(tray_icon)
        .tooltip("Dunder Agents — 2.5D AI Office")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                let app = tray.app_handle();
                if let Some(win) = app.get_webview_window("main") {
                    if win.is_visible().unwrap_or(false) {
                        hide_window_cleanly(app);
                    } else {
                        summon_window_non_activating(app);
                    }
                }
            }
        })
        .on_menu_event(move |app, event| match event.id.as_ref() {
            "toggle" => {
                if let Some(win) = app.get_webview_window("main") {
                    if win.is_visible().unwrap_or(false) {
                        hide_window_cleanly(app);
                    } else {
                        summon_window_non_activating(app);
                    }
                }
            }
            "auto_summon" => {
                let prev = flags_menu.auto_summon.load(Ordering::Relaxed);
                flags_menu.auto_summon.store(!prev, Ordering::Relaxed);
            }
            "auto_hide" => {
                let prev = flags_menu.auto_hide_idle.load(Ordering::Relaxed);
                flags_menu.auto_hide_idle.store(!prev, Ordering::Relaxed);
            }
            "dnd" => {
                let prev = flags_menu.do_not_disturb.load(Ordering::Relaxed);
                flags_menu.do_not_disturb.store(!prev, Ordering::Relaxed);
            }
            "quit" => {
                app.exit(0);
            }
            _ => {}
        })
        .build(app)?;

    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let persisted = load_persisted_settings();
    let flags = Arc::new(SharedFlags::default());
    flags.ai_roast.store(persisted.ai_roast, Ordering::Relaxed);

    tauri::Builder::default()
        .manage(Arc::clone(&flags))
        .invoke_handler(tauri::generate_handler![
            get_ai_roast,
            set_ai_roast,
            get_events_path,
            request_roast
        ])
        .setup(move |app| {
            if let Some(win) = app.get_webview_window("main") {
                position_bottom_right(&win);
            }
            setup_tray(app, Arc::clone(&flags))?;
            start_events_watcher(app.handle().clone(), Arc::clone(&flags));
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running Dunder Agents");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn events_file_path_uses_home_dir() {
        let path = events_file_path();
        let expected_home = dirs::home_dir().expect("home_dir should resolve on Windows/macOS");
        assert_eq!(
            path,
            expected_home.join(".external-agent").join("office-events.jsonl")
        );
    }

    #[test]
    fn ensure_events_file_creates_missing_folder_and_file() {
        let base = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("target")
            .join("test-events-dir");
        let _ = fs::remove_dir_all(&base);

        let file_path = base.join(".external-agent").join("office-events.jsonl");
        assert!(!file_path.exists());

        ensure_events_file(&file_path);

        assert!(file_path.parent().unwrap().is_dir());
        assert!(file_path.is_file());

        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn parse_event_line_handles_utf8_bom() {
        let bom_line = "\u{feff}{\"stage\":\"review\",\"status\":\"FAIL\",\"summary\":\"BOM test\"}\r\n";
        let ev = parse_event_line(bom_line).expect("BOM-prefixed JSONL line should parse");
        assert_eq!(ev.stage, "review");
        assert_eq!(ev.status.as_deref(), Some("FAIL"));
    }
}
