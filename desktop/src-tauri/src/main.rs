#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod geometry;
mod hit_test;
mod state_store;
mod timer_alarm;
mod tray;

use geometry::{MonitorInfo, FOOT_BOTTOM_CSS, WINDOW_HEIGHT, WINDOW_WIDTH};
use serde_json::{json, Value};
use state_store::{
    apply_prefs_patch, ensure_prefs_file, normalize_prefs, prefs_path, save_prefs_to_path,
    PetPrefs, PetPrefsPatch, PREFS_LAYOUT_VERSION,
};
use std::io::ErrorKind;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{
    AppHandle, Emitter, Manager, PhysicalPosition, State, WebviewUrl, WebviewWindowBuilder,
    WindowEvent,
};

pub struct AppState {
    pub prefs: Mutex<PetPrefs>,
    pub menu: Mutex<tray::MenuStateData>,
    pub alarm: timer_alarm::AlarmState,
    pub hit: Mutex<hit_test::HitState>,
    pub drag: Mutex<hit_test::DragState>,
    pub is_quitting: AtomicBool,
    pub auto_pet_shown: AtomicBool,
    pub pet_manual_pinned: AtomicBool,
    pub tray_ready: AtomicBool,
    pub tray_icon_available: AtomicBool,
    pub hit_loop_started: AtomicBool,
    pub host_ready: AtomicBool,
    pub pet_ready: AtomicBool,
    pub alarm_delivered: AtomicBool,
    pub events: Mutex<Vec<String>>,
    pub smoke_report: Mutex<Option<Value>>,
}

impl Default for AppState {
    fn default() -> Self {
        Self {
            prefs: Mutex::new(PetPrefs::default()),
            menu: Mutex::new(tray::MenuStateData::default()),
            alarm: timer_alarm::AlarmState::new(),
            hit: Mutex::new(hit_test::HitState::default()),
            drag: Mutex::new(hit_test::DragState::default()),
            is_quitting: AtomicBool::new(false),
            auto_pet_shown: AtomicBool::new(false),
            pet_manual_pinned: AtomicBool::new(false),
            tray_ready: AtomicBool::new(false),
            tray_icon_available: AtomicBool::new(false),
            hit_loop_started: AtomicBool::new(false),
            host_ready: AtomicBool::new(false),
            pet_ready: AtomicBool::new(false),
            alarm_delivered: AtomicBool::new(false),
            events: Mutex::new(Vec::new()),
            smoke_report: Mutex::new(None),
        }
    }
}

impl AppState {
    pub fn record_event(&self, name: &str) {
        if let Ok(mut events) = self.events.lock() {
            if events.len() >= 80 {
                events.remove(0);
            }
            events.push(format!("{}@{}", name, timer_alarm::now_ms()));
        }
    }
}

fn setup_error(message: impl Into<String>) -> Box<dyn std::error::Error> {
    Box::new(std::io::Error::new(ErrorKind::Other, message.into()))
}

#[tauri::command]
fn pet_load_prefs(state: State<'_, AppState>) -> PetPrefs {
    state
        .prefs
        .lock()
        .map(|guard| guard.clone())
        .unwrap_or_default()
}

#[tauri::command]
fn pet_save_prefs(
    app: AppHandle,
    state: State<'_, AppState>,
    prefs: PetPrefs,
) -> Result<PetPrefs, String> {
    let normalized = normalize_prefs(prefs);
    if let Some(pet) = app.get_webview_window("pet") {
        let _ = pet.set_always_on_top(normalized.always_on_top);
    }
    let saved = tray::save_and_emit_prefs(&app, &state, &normalized);
    tray::emit_runtime_state(&app);
    let _ = tray::rebuild_tray_menu(&app);
    Ok(saved)
}

#[tauri::command(rename_all = "camelCase")]
fn pet_update_prefs(
    app: AppHandle,
    state: State<'_, AppState>,
    patch: PetPrefsPatch,
) -> Result<PetPrefs, String> {
    let current = state
        .prefs
        .lock()
        .map(|guard| guard.clone())
        .unwrap_or_default();
    let next = apply_prefs_patch(&current, &patch);
    if let Some(pet) = app.get_webview_window("pet") {
        let _ = pet.set_always_on_top(next.always_on_top);
    }
    let saved = tray::save_and_emit_prefs(&app, &state, &next);
    tray::emit_runtime_state(&app);
    let _ = tray::rebuild_tray_menu(&app);
    Ok(saved)
}

#[tauri::command]
fn pet_reset_position(app: AppHandle) -> Result<(), String> {
    tray::reset_pet_position(&app)
}

#[tauri::command(rename_all = "camelCase")]
fn shell_report_ready(state: State<'_, AppState>, role: String) -> Result<(), String> {
    match role.as_str() {
        "host" => state.host_ready.store(true, Ordering::SeqCst),
        "pet" => state.pet_ready.store(true, Ordering::SeqCst),
        _ => {}
    }
    Ok(())
}

#[tauri::command(rename_all = "camelCase")]
fn shell_report_alarm(state: State<'_, AppState>, end_at_ms: u64) -> Result<(), String> {
    let _ = end_at_ms;
    state.alarm_delivered.store(true, Ordering::SeqCst);
    Ok(())
}

#[tauri::command]
fn shell_quit(app: AppHandle) {
    tray::quit_app(&app);
}

#[tauri::command]
fn shell_report_event(state: State<'_, AppState>, name: String) -> Result<(), String> {
    state.record_event(name.trim());
    Ok(())
}

fn initial_position_for_pet(
    prefs: &mut PetPrefs,
    monitors: &[MonitorInfo],
    current_scale: f64,
) -> (i32, i32) {
    geometry::migrate_legacy_position(prefs, monitors, current_scale);
    let default_pos = geometry::default_window_position(monitors, WINDOW_WIDTH, WINDOW_HEIGHT, FOOT_BOTTOM_CSS);
    let has_saved = prefs.x.is_some() && prefs.y.is_some();
    if !has_saved {
        prefs.x = Some(default_pos.x);
        prefs.y = Some(default_pos.y);
        prefs.monitor_name = Some(default_pos.monitor_name.clone());
        prefs.scale_factor = Some(default_pos.scale_factor);
        prefs.docked_edge = default_pos.docked_edge.clone();
        prefs.layout_version = PREFS_LAYOUT_VERSION;
        return (default_pos.x, default_pos.y);
    }
    let x = prefs.x.unwrap_or(default_pos.x);
    let y = prefs.y.unwrap_or(default_pos.y);
    let scale = prefs
        .scale_factor
        .filter(|value| value.is_finite() && *value > 0.0)
        .unwrap_or(current_scale);
    let clamped = geometry::clamp_window_position(
        x,
        y,
        WINDOW_WIDTH,
        WINDOW_HEIGHT,
        FOOT_BOTTOM_CSS,
        Some(scale),
        monitors,
    );
    if clamped.fallback || clamped.clamped {
        let target = if clamped.fallback {
            default_pos
        } else {
            geometry::ClampResult {
                x: clamped.x,
                y: clamped.y,
                docked_edge: clamped.docked_edge.clone(),
                monitor_name: clamped.monitor_name.clone(),
                scale_factor: clamped.scale_factor,
                fallback: false,
                clamped: true,
            }
        };
        prefs.x = Some(target.x);
        prefs.y = Some(target.y);
        prefs.monitor_name = Some(target.monitor_name.clone());
        prefs.scale_factor = Some(target.scale_factor);
        prefs.docked_edge = target.docked_edge.clone();
        prefs.layout_version = PREFS_LAYOUT_VERSION;
        return (target.x, target.y);
    }
    prefs.layout_version = PREFS_LAYOUT_VERSION;
    (x, y)
}

fn spawn_smoke_task(app: AppHandle) {
    let _ = std::thread::Builder::new()
        .name("timedemo-smoke".to_string())
        .spawn(move || {
            std::thread::sleep(Duration::from_millis(1200));
            let _ = tray::show_pet_inactive(&app, false);
            // 等待主窗适配器就绪后再验证 Rust 截止闹钟 -> 主窗 host:alarm -> JS 上报
            let wait_start = std::time::Instant::now();
            while wait_start.elapsed() < Duration::from_millis(9000) {
                if app.state::<AppState>().host_ready.load(Ordering::SeqCst) {
                    break;
                }
                std::thread::sleep(Duration::from_millis(100));
            }
            let _ = timer_alarm::schedule_alarm(
                app.clone(),
                timer_alarm::now_ms() + 1500,
                "smoke:alarm".to_string(),
            );
            // 等待桌宠页初始化就绪（WebView2 冷启动加载）
            let wait_pet = std::time::Instant::now();
            while wait_pet.elapsed() < Duration::from_millis(9000) {
                if app.state::<AppState>().pet_ready.load(Ordering::SeqCst) {
                    break;
                }
                std::thread::sleep(Duration::from_millis(100));
            }
            // 给外部受控冒烟探针留出约 65s 的窗口尺寸/宽跑道漫游/物件互动/背景切换/穿透/拖拽核对时间
            std::thread::sleep(Duration::from_millis(65000));
            let state = app.state::<AppState>();
            let pet = app.get_webview_window("pet");
            let main = app.get_webview_window("main");
            let prefs = state.prefs.lock().map(|guard| guard.clone()).unwrap_or_default();
            let prefs_file = prefs_path(&app).ok();
            let config_dir = state_store::config_dir(&app).ok();
            let hit_debug = state
                .hit
                .lock()
                .map(|hit| {
                    json!({
                        "regions": hit.regions.len(),
                        "lastUpdateAgeMs": hit.last_update.map(|t| t.elapsed().as_millis() as u64),
                        "cursorCss": hit.last_cursor_css.map(|(x, y)| json!([x, y])),
                        "desiredInside": hit.last_desired_inside,
                        "appliedInside": hit.applied_inside,
                        "regionAppliedCount": hit.region_applied_count,
                        "regionSkippedCount": hit.region_skipped_count,
                        "regionSignatureCached": hit.last_region_signature.is_some(),
                        "regionList": hit.regions.iter().map(|r| json!({"id": r.id, "x": r.x, "y": r.y, "w": r.w, "h": r.h})).collect::<Vec<_>>(),
                    })
                })
                .unwrap_or(Value::Null);
            let report = json!({
                "pid": std::process::id(),
                "smoke": true,
                "appVersion": env!("CARGO_PKG_VERSION"),
                "configDir": config_dir.as_ref().map(|p| p.to_string_lossy().to_string()),
                "prefsPath": prefs_file.as_ref().map(|p| p.to_string_lossy().to_string()),
                "prefsFileExists": prefs_file.as_ref().map(|p| p.exists()).unwrap_or(false),
                "prefs": prefs,
                "menuBackgrounds": state.menu.lock().map(|menu| menu.backgrounds.clone()).unwrap_or_default(),
                "mainWindowCreated": main.is_some(),
                "petWindowCreated": pet.is_some(),
                "mainVisible": main.as_ref().map(|w| w.is_visible().unwrap_or(false)).unwrap_or(false),
                "petVisible": pet.as_ref().map(|w| w.is_visible().unwrap_or(false)).unwrap_or(false),
                "mainHwndOk": main.as_ref().and_then(|w| w.hwnd().ok()).is_some(),
                "petHwndOk": pet.as_ref().and_then(|w| w.hwnd().ok()).is_some(),
                "trayReady": state.tray_ready.load(Ordering::SeqCst),
                "trayIconAvailable": state.tray_icon_available.load(Ordering::SeqCst),
                "hitLoopStarted": state.hit_loop_started.load(Ordering::SeqCst),
                "hostAdapterReady": state.host_ready.load(Ordering::SeqCst),
                "petOverlayReady": state.pet_ready.load(Ordering::SeqCst),
                "alarmDeliveredToMainJs": state.alarm_delivered.load(Ordering::SeqCst),
                "hitDebug": hit_debug,
                "events": state.events.lock().map(|e| e.clone()).unwrap_or_default(),
                "alwaysOnTop": prefs.always_on_top,
                "displayMode": prefs.display_mode,
                "visible": prefs.visible,
                "atMs": timer_alarm::now_ms(),
            });
            if let Some(dir) = &config_dir {
                let _ = std::fs::create_dir_all(dir);
                let _ = std::fs::write(
                    dir.join("smoke-report.json"),
                    serde_json::to_vec_pretty(&report).unwrap_or_default(),
                );
            }
            if let Ok(mut guard) = state.smoke_report.lock() {
                *guard = Some(report);
            }
            std::thread::sleep(Duration::from_millis(400));
            app.exit(0);
        });
}

fn setup_app(app: &mut tauri::App, smoke_test: bool) -> Result<(), Box<dyn std::error::Error>> {
    let main_init_script = format!(
        "{}\n{}\n{}\n{}\n",
        include_str!("../../shared/contract.js"),
        include_str!("../../shared/pet-backgrounds.js"),
        include_str!("../../shared/pet-scene-ai.js"),
        include_str!("../../shared/host-adapter.js")
    );
    let main = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
        .title("番茄闹钟 · timeDemo")
        .inner_size(1100.0, 780.0)
        .min_inner_size(720.0, 560.0)
        .center()
        .resizable(true)
        .focused(true)
        .initialization_script(main_init_script)
        .build()
        .map_err(|error| setup_error(format!("create main window failed: {error}")))?;

    let (prefs_file, mut prefs) = ensure_prefs_file(app.handle())
        .map_err(|error| setup_error(format!("load prefs failed: {error}")))?;

    let pet = WebviewWindowBuilder::new(
        app,
        "pet",
        WebviewUrl::App("desktop/pet-overlay.html".into()),
    )
    .title("timeDemo 桌面小宠")
    .inner_size(WINDOW_WIDTH as f64, WINDOW_HEIGHT as f64)
    .decorations(false)
    .transparent(true)
    .shadow(false)
    .always_on_top(prefs.always_on_top)
    .skip_taskbar(true)
    .resizable(false)
    .maximizable(false)
    .minimizable(false)
    .closable(false)
    .focused(false)
    .visible(false)
    .initialization_script("window.__TIMEDEMO_PET_SHELL__ = 'desktop-tauri';")
    .build()
    .map_err(|error| setup_error(format!("create pet window failed: {error}")))?;

    let monitors = hit_test::collect_monitors(&pet);
    let current_scale = pet.scale_factor().unwrap_or(1.0);
    let (x, y) = initial_position_for_pet(&mut prefs, &monitors, current_scale);
    prefs = normalize_prefs(prefs);
    let _ = pet.set_position(PhysicalPosition::new(x, y));
    save_prefs_to_path(&prefs_file, &prefs)
        .map_err(|error| setup_error(format!("save prefs failed: {error}")))?;

    {
        let state = app.state::<AppState>();
        if let Ok(mut guard) = state.prefs.lock() {
            *guard = prefs.clone();
        }
        if let Ok(mut hit) = state.hit.lock() {
            hit.foot_bottom_css = FOOT_BOTTOM_CSS;
        };
    }

    // 初始为空命中区（窗口隐藏/页面就绪前不拦截鼠标）；页面心跳后由命中矩形区域接管
    hit_test::apply_window_region(&pet, &[]);

    tray::create_tray(app.handle())
        .map_err(|error| setup_error(format!("create tray failed: {error}")))?;

    hit_test::spawn_hit_test_loop(app.handle().clone());
    {
        let state = app.state::<AppState>();
        state.hit_loop_started.store(true, Ordering::SeqCst);
    }

    if prefs.visible {
        let _ = hit_test::show_window_no_activate(&pet);
        let _ = app.emit_to("pet", "pet:window-visibility", json!({ "visible": true }));
    }
    tray::emit_runtime_state(app.handle());

    // 确保初始聚焦主窗（避免托盘/隐藏窗初始化后焦点落到别处）
    let _ = main.set_focus();

    if smoke_test {
        spawn_smoke_task(app.handle().clone());
    }
    Ok(())
}

fn handle_window_event(window: &tauri::Window, event: &WindowEvent) {
    let app = window.app_handle();
    let state = app.state::<AppState>();
    if state.is_quitting.load(Ordering::SeqCst) {
        return;
    }
    match (window.label(), event) {
        ("main", WindowEvent::CloseRequested { api, .. }) => {
            api.prevent_close();
            let _ = window.hide();
            let _ = tray::show_pet_inactive(app, true);
            tray::emit_runtime_state(app);
        }
        ("pet", WindowEvent::CloseRequested { api, .. }) => {
            api.prevent_close();
            let _ = tray::hide_pet_manual(app);
        }
        ("main", WindowEvent::Resized(_)) => {
            if let Some(main) = app.get_webview_window("main") {
                let visible = main.is_visible().unwrap_or(false);
                let minimized = main.is_minimized().unwrap_or(false);
                if visible && minimized {
                    let _ = main.hide();
                    let _ = tray::show_pet_inactive(app, true);
                    tray::emit_runtime_state(app);
                }
            }
        }
        _ => {}
    }
}

fn main() {
    let smoke_test = std::env::args().any(|arg| arg == "--smoke-test");
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            let _ = tray::show_main_window(app, true);
        }))
        .manage(AppState::default())
        .invoke_handler(tauri::generate_handler![
            pet_load_prefs,
            pet_save_prefs,
            pet_update_prefs,
            pet_reset_position,
            shell_report_ready,
            shell_report_alarm,
            shell_report_event,
            shell_quit,
            hit_test::pet_update_hit_regions,
            hit_test::pet_set_dragging,
            timer_alarm::arm_completion_alarm,
            timer_alarm::cancel_completion_alarm,
            tray::shell_focus_main,
            tray::shell_show_pet,
            tray::shell_hide_pet,
            tray::shell_toggle_pet,
            tray::shell_runtime_state,
            tray::shell_update_menu_state,
            tray::shell_set_background,
            tray::pet_show_context_menu,
        ])
        .setup(move |app| {
            setup_app(app, smoke_test)?;
            Ok(())
        })
        .on_window_event(handle_window_event)
        .run(tauri::generate_context!())
        .expect("error while running timeDemo desktop");
}
