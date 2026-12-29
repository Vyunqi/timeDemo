use crate::geometry::{self, MonitorInfo, FOOT_BOTTOM_CSS, WINDOW_HEIGHT, WINDOW_WIDTH};
use crate::state_store::PetPrefs;
use crate::AppState;
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::ffi::c_void;
use std::sync::atomic::Ordering;
use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager, State, WebviewWindow};

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct HitRegion {
    #[serde(default)]
    pub id: Option<String>,
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

impl HitRegion {
    pub fn valid(&self) -> bool {
        self.x.is_finite() && self.y.is_finite() && self.w.is_finite() && self.h.is_finite() && self.w > 0.0 && self.h > 0.0
    }
}

pub fn point_in_region(region: &HitRegion, x: f64, y: f64, expand: f64) -> bool {
    let pad = if expand.is_finite() && expand > 0.0 {
        expand
    } else {
        0.0
    };
    x >= region.x - pad
        && x <= region.x + region.w + pad
        && y >= region.y - pad
        && y <= region.y + region.h + pad
}

pub fn hit_test_regions(regions: &[HitRegion], x: f64, y: f64, expand: f64) -> bool {
    regions
        .iter()
        .any(|region| region.valid() && point_in_region(region, x, y, expand))
}

#[derive(Debug)]
pub struct HitDebouncer {
    pub applied: bool,
    pub pending: Option<(bool, Instant)>,
    pub debounce: Duration,
}

impl HitDebouncer {
    pub fn new(initial: bool) -> Self {
        Self {
            applied: initial,
            pending: None,
            debounce: Duration::from_millis(20),
        }
    }

    pub fn update(&mut self, desired: bool, now: Instant) -> Option<bool> {
        if desired == self.applied {
            self.pending = None;
            return None;
        }
        match self.pending {
            Some((value, since)) if value == desired => {
                if now.saturating_duration_since(since) >= self.debounce {
                    self.applied = desired;
                    self.pending = None;
                    Some(desired)
                } else {
                    None
                }
            }
            _ => {
                self.pending = Some((desired, now));
                None
            }
        }
    }
}

#[derive(Debug)]
pub struct HitState {
    pub regions: Vec<HitRegion>,
    pub dragging: bool,
    pub menu_open: bool,
    pub last_update: Option<Instant>,
    pub foot_bottom_css: f64,
    pub reduced_motion: bool,
    pub last_cursor_css: Option<(f64, f64)>,
    pub last_desired_inside: bool,
    pub applied_inside: bool,
    pub last_region_signature: Option<Vec<(i32, i32, i32, i32)>>,
    pub region_applied_count: u64,
    pub region_skipped_count: u64,
}

impl Default for HitState {
    fn default() -> Self {
        Self {
            regions: Vec::new(),
            dragging: false,
            menu_open: false,
            last_update: None,
            foot_bottom_css: FOOT_BOTTOM_CSS,
            reduced_motion: false,
            last_cursor_css: None,
            last_desired_inside: false,
            applied_inside: false,
            last_region_signature: None,
            region_applied_count: 0,
            region_skipped_count: 0,
        }
    }
}

#[derive(Debug, Clone)]
pub struct SnapAnim {
    pub from: (i32, i32),
    pub to: (i32, i32),
    pub start: Instant,
    pub duration_ms: u64,
}

#[derive(Debug, Default)]
pub struct DragState {
    pub active: bool,
    pub dragging: bool,
    pub finish_requested: bool,
    pub start_cursor: (i32, i32),
    pub start_window: (i32, i32),
    pub last_position: Option<(i32, i32)>,
    pub guide_edge: Option<String>,
    pub anim: Option<SnapAnim>,
    pub pending_drag_end_prefs: Option<PetPrefs>,
    pub pending_drag_end_snapped: bool,
    pub pending_drag_end_edge: Option<String>,
}

#[cfg(windows)]
mod win32 {
    use std::ffi::c_void;

    #[repr(C)]
    pub struct POINT {
        pub x: i32,
        pub y: i32,
    }

    pub type WndEnumProc = unsafe extern "system" fn(*mut c_void, isize) -> i32;

    #[link(name = "user32")]
    extern "system" {
        pub fn GetCursorPos(lp_point: *mut POINT) -> i32;
        pub fn GetAsyncKeyState(v_key: i32) -> i16;
        pub fn EnumChildWindows(
            hwnd_parent: *mut c_void,
            enum_func: Option<WndEnumProc>,
            l_param: isize,
        ) -> i32;
        pub fn GetWindowLongPtrW(hwnd: *mut c_void, index: i32) -> isize;
        pub fn SetWindowLongPtrW(hwnd: *mut c_void, index: i32, new_long: isize) -> isize;
        pub fn GetForegroundWindow() -> *mut c_void;
        pub fn SetForegroundWindow(hwnd: *mut c_void) -> i32;
        pub fn IsWindow(hwnd: *mut c_void) -> i32;
        pub fn SetWindowRgn(hwnd: *mut c_void, h_rgn: *mut c_void, redraw: i32) -> i32;
    }

    #[link(name = "gdi32")]
    extern "system" {
        pub fn CreateRectRgn(left: i32, top: i32, right: i32, bottom: i32) -> *mut c_void;
        pub fn CombineRgn(dest: *mut c_void, src1: *mut c_void, src2: *mut c_void, mode: i32) -> i32;
        pub fn DeleteObject(object: *mut c_void) -> i32;
    }

    pub const GWL_EXSTYLE: i32 = -20;
    pub const WS_EX_TRANSPARENT: isize = 0x20;
    pub const VK_LBUTTON: i32 = 0x01;
    pub const RGN_OR: i32 = 2;
}

pub fn get_cursor_position() -> Option<(i32, i32)> {
    #[cfg(windows)]
    unsafe {
        let mut point = win32::POINT { x: 0, y: 0 };
        if win32::GetCursorPos(&mut point) != 0 {
            Some((point.x, point.y))
        } else {
            None
        }
    }
    #[cfg(not(windows))]
    {
        None
    }
}

pub fn left_button_down() -> bool {
    #[cfg(windows)]
    unsafe {
        (win32::GetAsyncKeyState(win32::VK_LBUTTON) & 0x8000u16 as i16) != 0
    }
    #[cfg(not(windows))]
    {
        false
    }
}

#[cfg(windows)]
unsafe extern "system" fn enum_child_proc(hwnd: *mut c_void, l_param: isize) -> i32 {
    let ignore = l_param != 0;
    let ex_style = win32::GetWindowLongPtrW(hwnd, win32::GWL_EXSTYLE);
    let original_ex_style = {
        let map = child_original_styles();
        let mut guard = match map.lock() {
            Ok(guard) => guard,
            Err(_) => return 1,
        };
        *guard.entry(hwnd as isize).or_insert(ex_style)
    };
    // 关键：WebView2 的 Chrome_RenderWidgetHostHWND / Intermediate D3D Window 原生自带
    // WS_EX_TRANSPARENT；交互态绝不能把它们的原生透明位清掉，否则内容会停止渲染。
    // 这里只管理“额外附加的穿透位”：原生态带 0x20 的子窗永远保留 0x20。
    let original_had_transparent = (original_ex_style & win32::WS_EX_TRANSPARENT) != 0;
    let next = if ignore || original_had_transparent {
        ex_style | win32::WS_EX_TRANSPARENT
    } else {
        ex_style & !win32::WS_EX_TRANSPARENT
    };
    if next != ex_style {
        win32::SetWindowLongPtrW(hwnd, win32::GWL_EXSTYLE, next);
    }
    1
}

fn child_original_styles() -> &'static Mutex<HashMap<isize, isize>> {
    static MAP: OnceLock<Mutex<HashMap<isize, isize>>> = OnceLock::new();
    MAP.get_or_init(|| Mutex::new(HashMap::new()))
}

pub fn sync_child_click_through(parent_hwnd: *mut c_void, ignore: bool) {
    #[cfg(windows)]
    unsafe {
        if parent_hwnd.is_null() {
            return;
        }
        win32::EnumChildWindows(
            parent_hwnd,
            Some(enum_child_proc),
            if ignore { 1 } else { 0 },
        );
    }
    #[cfg(not(windows))]
    {
        let _ = (parent_hwnd, ignore);
    }
}

pub fn window_hwnd_raw(window: &WebviewWindow) -> *mut c_void {
    #[cfg(windows)]
    {
        match window.hwnd() {
            Ok(hwnd) => hwnd.0 as *mut c_void,
            Err(_) => std::ptr::null_mut(),
        }
    }
    #[cfg(not(windows))]
    {
        let _ = window;
        std::ptr::null_mut()
    }
}

pub fn apply_click_through(window: &WebviewWindow, ignore: bool) {
    // 顶层窗口继续保持普通透明窗（不进入 WS_EX_LAYERED / WS_EX_TRANSPARENT），
    // 鼠标穿透由 SetWindowRgn 按命中矩形裁剪实现。
    // 实测本机 WebView2 159：任何对 WebView2 子 HWND 的 WS_EX_TRANSPARENT 增删切换都会
    // 触发内容停止合成（Chrome_RenderWidgetHostHWND / Intermediate D3D 原生自带该位）；
    // 因此这里仅以“保留原生样式”的方式走一次对称同步（不产生任何真实样式变更），
    // 真正的命中区外穿透完全交给窗口 Region 裁剪，两个状态都能稳定渲染。
    let _ = ignore;
    sync_child_click_through(window_hwnd_raw(window), false);
}

/// 归一化物理像素 Region 签名：按窗口 scaleFactor 做 floor/ceil（与 SetWindowRgn 完全一致），
/// 过滤非法/退化矩形并排序去重；签名不变时跳过重复 SetWindowRgn。
pub fn physical_region_signature(
    regions: &[HitRegion],
    scale_factor: f64,
) -> Vec<(i32, i32, i32, i32)> {
    let scale = if scale_factor.is_finite() && scale_factor > 0.0 {
        scale_factor
    } else {
        1.0
    };
    let mut rects: Vec<(i32, i32, i32, i32)> = Vec::new();
    for region in regions {
        if !region.valid() {
            continue;
        }
        let left = (region.x * scale).floor() as i32;
        let top = (region.y * scale).floor() as i32;
        let right = ((region.x + region.w) * scale).ceil() as i32;
        let bottom = ((region.y + region.h) * scale).ceil() as i32;
        if right <= left || bottom <= top {
            continue;
        }
        rects.push((left, top, right, bottom));
    }
    rects.sort_unstable();
    rects.dedup();
    rects
}

pub fn apply_window_region(window: &WebviewWindow, regions: &[HitRegion]) {
    #[cfg(windows)]
    unsafe {
        let hwnd = window_hwnd_raw(window);
        if hwnd.is_null() {
            return;
        }
        let scale = window.scale_factor().unwrap_or(1.0);
        let signature = physical_region_signature(regions, scale);
        {
            let state = window.state::<AppState>();
            let locked = state.hit.lock();
            if let Ok(mut hit) = locked {
                if hit.last_region_signature.as_ref() == Some(&signature) {
                    hit.region_skipped_count = hit.region_skipped_count.saturating_add(1);
                    return;
                }
            };
        }
        let acc = win32::CreateRectRgn(0, 0, 0, 0);
        if acc.is_null() {
            return;
        }
        for (left, top, right, bottom) in signature.iter().copied() {
            let part = win32::CreateRectRgn(left, top, right, bottom);
            if !part.is_null() {
                win32::CombineRgn(acc, acc, part, win32::RGN_OR);
                win32::DeleteObject(part);
            }
        }
        if win32::SetWindowRgn(hwnd, acc, 1) == 0 {
            win32::DeleteObject(acc);
        } else {
            let state = window.state::<AppState>();
            let locked = state.hit.lock();
            if let Ok(mut hit) = locked {
                hit.last_region_signature = Some(signature);
                hit.region_applied_count = hit.region_applied_count.saturating_add(1);
            };
        }
    }
    #[cfg(not(windows))]
    {
        let _ = (window, regions);
    }
}

/// 以不抢焦点方式显示桌宠窗：捕获当前前台窗口，show 后恢复焦点。
pub fn show_window_no_activate(window: &WebviewWindow) {
    let hwnd = window_hwnd_raw(window);
    let previous = {
        #[cfg(windows)]
        unsafe {
            win32::GetForegroundWindow()
        }
        #[cfg(not(windows))]
        {
            std::ptr::null_mut()
        }
    };
    let _ = window.show();
    #[cfg(windows)]
    unsafe {
        if !previous.is_null() && previous != hwnd && win32::IsWindow(previous) != 0 {
            win32::SetForegroundWindow(previous);
        }
    }
    let _ = hwnd;
}

pub fn collect_monitors(window: &WebviewWindow) -> Vec<MonitorInfo> {
    let primary_name = window
        .primary_monitor()
        .ok()
        .flatten()
        .and_then(|monitor| monitor.name().cloned());
    let mut monitors = Vec::new();
    if let Ok(list) = window.available_monitors() {
        for monitor in list {
            let work = monitor.work_area();
            let screen_pos = monitor.position();
            let screen_size = monitor.size();
            let name = monitor.name().cloned().unwrap_or_default();
            let is_primary = match &primary_name {
                Some(primary) => primary == &name,
                None => monitors.is_empty(),
            };
            monitors.push(MonitorInfo {
                name,
                left: work.position.x,
                top: work.position.y,
                right: work.position.x + work.size.width as i32,
                bottom: work.position.y + work.size.height as i32,
                screen_left: screen_pos.x,
                screen_top: screen_pos.y,
                screen_right: screen_pos.x + screen_size.width as i32,
                screen_bottom: screen_pos.y + screen_size.height as i32,
                scale_factor: monitor.scale_factor(),
                is_primary,
            });
        }
    }
    if !monitors.is_empty() && !monitors.iter().any(|monitor| monitor.is_primary) {
        monitors[0].is_primary = true;
    }
    monitors
}

#[tauri::command(rename_all = "camelCase")]
pub fn pet_update_hit_regions(
    app: AppHandle,
    state: State<'_, AppState>,
    regions: Vec<HitRegion>,
    dragging: bool,
    menu_open: bool,
    foot_bottom_css: Option<f64>,
    reduced_motion: Option<bool>,
) -> Result<(), String> {
    let mut hit = state.hit.lock().map_err(|_| "hit-lock-poisoned".to_string())?;
    hit.regions = regions
        .into_iter()
        .filter(HitRegion::valid)
        .take(32)
        .collect();
    hit.dragging = dragging;
    hit.menu_open = menu_open;
    if let Some(foot) = foot_bottom_css {
        if foot.is_finite() && foot > 0.0 {
            hit.foot_bottom_css = foot;
        }
    }
    if let Some(reduced) = reduced_motion {
        hit.reduced_motion = reduced;
    }
    hit.last_update = Some(Instant::now());
    let region_snapshot = hit.regions.clone();
    drop(hit);
    if let Some(pet) = app.get_webview_window("pet") {
        apply_window_region(&pet, &region_snapshot);
    }
    Ok(())
}

#[tauri::command(rename_all = "camelCase")]
pub fn pet_set_dragging(
    app: AppHandle,
    state: State<'_, AppState>,
    dragging: bool,
) -> Result<(), String> {
    let prefer_pet = app.get_webview_window("pet");
    if dragging {
        let locked = state
            .prefs
            .lock()
            .map(|prefs| prefs.position_locked)
            .unwrap_or(false);
        let mut drag = state.drag.lock().map_err(|_| "drag-lock-poisoned".to_string())?;
        if drag.active {
            drag.finish_requested = false;
            return Ok(());
        }
        let Some(pet) = prefer_pet else {
            return Ok(());
        };
        let Some(cursor) = get_cursor_position() else {
            return Ok(());
        };
        let Some(position) = pet.outer_position().ok() else {
            return Ok(());
        };
        drag.active = true;
        drag.dragging = true;
        drag.finish_requested = false;
        drag.start_cursor = cursor;
        drag.start_window = (position.x, position.y);
        drag.last_position = Some((position.x, position.y));
        drag.guide_edge = None;
        drag.anim = None;
        drag.pending_drag_end_prefs = None;
        drag.pending_drag_end_snapped = false;
        drag.pending_drag_end_edge = None;
        if locked {
            drag.active = false;
            drag.dragging = false;
        }
        let _ = pet.emit("pet:drag-state", json!({ "dragging": drag.active }));
    } else {
        let mut drag = state.drag.lock().map_err(|_| "drag-lock-poisoned".to_string())?;
        if drag.active {
            drag.finish_requested = true;
        }
    }
    Ok(())
}

fn save_prefs_update(
    app: &AppHandle,
    state: &AppState,
    update: impl FnOnce(&mut PetPrefs),
) -> Option<PetPrefs> {
    let mut prefs = state.prefs.lock().ok()?.clone();
    update(&mut prefs);
    let normalized = crate::state_store::normalize_prefs(prefs);
    if let (Ok(path), true) = (crate::state_store::prefs_path(app), true) {
        let _ = crate::state_store::save_prefs_to_path(&path, &normalized);
    }
    if let Ok(mut guard) = state.prefs.lock() {
        *guard = normalized.clone();
    }
    Some(normalized)
}

fn emit_drag_end(app: &AppHandle, pet: &WebviewWindow, snapped: bool, edge: Option<String>, prefs: &PetPrefs) {
    let _ = pet.emit("pet:drag-guide", json!({ "edge": null }));
    let payload = json!({
        "snapped": snapped,
        "dockedEdge": edge,
        "prefs": prefs,
    });
    let _ = pet.emit("pet:drag-end", payload.clone());
    let _ = app.emit_to("pet", "pet:prefs-changed", json!({ "prefs": prefs }));
}

fn finish_drag(
    app: &AppHandle,
    pet: &WebviewWindow,
    state: &AppState,
    monitors: &[MonitorInfo],
    scale: f64,
) {
    let current_pos = pet.outer_position().ok().map(|p| (p.x, p.y));
    let mut drag = match state.drag.lock() {
        Ok(guard) => guard,
        Err(_) => return,
    };
    if !drag.active {
        return;
    }
    let fallback_pos = drag.last_position.unwrap_or((0, 0));
    let current = current_pos.unwrap_or(fallback_pos);
    let foot = state
        .hit
        .lock()
        .map(|hit| hit.foot_bottom_css)
        .unwrap_or(FOOT_BOTTOM_CSS);
    let reduced = state
        .hit
        .lock()
        .map(|hit| hit.reduced_motion)
        .unwrap_or(false);
    let snapped = geometry::snap_window_position(
        current.0,
        current.1,
        WINDOW_WIDTH,
        WINDOW_HEIGHT,
        foot,
        Some(scale),
        monitors,
    );
    let target = (snapped.x, snapped.y);
    drag.active = false;
    drag.dragging = false;
    drag.finish_requested = false;
    drag.guide_edge = None;
    drag.pending_drag_end_edge = snapped.docked_edge.clone();
    drag.pending_drag_end_snapped = snapped.snapped;
    drop(drag);

    let updated_prefs = save_prefs_update(app, state, |prefs| {
        prefs.x = Some(target.0);
        prefs.y = Some(target.1);
        prefs.monitor_name = Some(snapped.monitor_name.clone());
        prefs.scale_factor = Some(snapped.scale_factor);
        prefs.docked_edge = snapped.docked_edge.clone();
    });
    let prefs_for_event = updated_prefs.unwrap_or_default();
    let _ = pet.emit("pet:drag-guide", json!({ "edge": null }));

    let needs_anim = snapped.snapped && (target != current) && !reduced;
    if needs_anim {
        if let Ok(mut drag) = state.drag.lock() {
            drag.anim = Some(SnapAnim {
                from: current,
                to: target,
                start: Instant::now(),
                duration_ms: 120,
            });
            drag.pending_drag_end_prefs = Some(prefs_for_event);
        }
        return;
    }
    let _ = pet.set_position(tauri::PhysicalPosition::new(target.0, target.1));
    emit_drag_end(
        app,
        pet,
        snapped.snapped,
        snapped.docked_edge,
        &prefs_for_event,
    );
}

fn update_drag_loop(app: &AppHandle, pet: &WebviewWindow, state: &AppState, cursor: Option<(i32, i32)>, scale: f64) {
    let (active, finish_requested) = {
        let drag = match state.drag.lock() {
            Ok(guard) => guard,
            Err(_) => return,
        };
        (drag.active, drag.finish_requested)
    };
    if active {
        let monitors = collect_monitors(pet);
        let mut next_pos: Option<(i32, i32)> = None;
        let mut guide_changed = false;
        let mut guide_edge: Option<String> = None;
        {
            let mut drag = match state.drag.lock() {
                Ok(guard) => guard,
                Err(_) => return,
            };
            if let Some((cx, cy)) = cursor {
                let dx = cx - drag.start_cursor.0;
                let dy = cy - drag.start_cursor.1;
                let nx = drag.start_window.0 + dx;
                let ny = drag.start_window.1 + dy;
                if drag.last_position != Some((nx, ny)) {
                    drag.last_position = Some((nx, ny));
                    next_pos = Some((nx, ny));
                }
            }
            let foot = state
                .hit
                .lock()
                .map(|hit| hit.foot_bottom_css)
                .unwrap_or(FOOT_BOTTOM_CSS);
            if let Some((nx, ny)) = next_pos.or(drag.last_position) {
                let preview = geometry::snap_window_position(
                    nx,
                    ny,
                    WINDOW_WIDTH,
                    WINDOW_HEIGHT,
                    foot,
                    Some(scale),
                    &monitors,
                );
                if preview.docked_edge != drag.guide_edge {
                    drag.guide_edge = preview.docked_edge.clone();
                    guide_edge = preview.docked_edge.clone();
                    guide_changed = true;
                }
            }
        }
        if let Some((nx, ny)) = next_pos {
            let _ = pet.set_position(tauri::PhysicalPosition::new(nx, ny));
        }
        if guide_changed {
            let _ = pet.emit("pet:drag-guide", json!({ "edge": guide_edge }));
        }
        if finish_requested || !left_button_down() {
            finish_drag(app, pet, state, &monitors, scale);
        }
        return;
    }

    // 磁吸缓动
    let anim_step = {
        let mut drag = match state.drag.lock() {
            Ok(guard) => guard,
            Err(_) => return,
        };
        if let Some(anim) = drag.anim.as_ref() {
            let elapsed = anim.start.elapsed().as_millis() as u64;
            let t = if anim.duration_ms == 0 {
                1.0
            } else {
                (elapsed as f64 / anim.duration_ms as f64).min(1.0)
            };
            let eased = 1.0 - (1.0 - t).powi(3);
            let x = anim.from.0 as f64 + (anim.to.0 - anim.from.0) as f64 * eased;
            let y = anim.from.1 as f64 + (anim.to.1 - anim.from.1) as f64 * eased;
            let pos = (x.round() as i32, y.round() as i32);
            if t >= 1.0 {
                let finished = drag.anim.take();
                let prefs = drag.pending_drag_end_prefs.take();
                let snapped = drag.pending_drag_end_snapped;
                let edge = drag.pending_drag_end_edge.take();
                Some((finished.map(|a| a.to), true, prefs, snapped, edge))
            } else {
                Some((Some(pos), false, None, false, None))
            }
        } else {
            None
        }
    };
    if let Some((pos, done, prefs, snapped, edge)) = anim_step {
        if let Some((x, y)) = pos {
            let _ = pet.set_position(tauri::PhysicalPosition::new(x, y));
        }
        if done {
            if let Some(prefs) = prefs {
                emit_drag_end(app, pet, snapped, edge, &prefs);
            }
        }
    }
}

pub fn spawn_hit_test_loop(app: AppHandle) {
    let handle = app.clone();
    let _ = std::thread::Builder::new()
        .name("timedemo-hit-test".to_string())
        .spawn(move || {
            let mut debouncer = HitDebouncer::new(false);
            let mut last_child_sync = Instant::now();
            let mut applied_ignore = true;
            loop {
                std::thread::sleep(Duration::from_millis(16));
                let state = handle.state::<AppState>();
                if state.is_quitting.load(Ordering::SeqCst) {
                    break;
                }
                let Some(pet) = handle.get_webview_window("pet") else {
                    continue;
                };
                let cursor = get_cursor_position();
                let scale = pet.scale_factor().unwrap_or(1.0);
                update_drag_loop(&handle, &pet, &state, cursor, scale);

                let visible = pet.is_visible().unwrap_or(false);
                let dragging_or_animating = state
                    .drag
                    .lock()
                    .map(|drag| drag.active || drag.anim.is_some())
                    .unwrap_or(false);
                let (regions, fresh, foot, _reduced) = {
                    let hit = match state.hit.lock() {
                        Ok(guard) => guard,
                        Err(_) => continue,
                    };
                    let fresh = hit
                        .last_update
                        .map(|t| t.elapsed() <= Duration::from_millis(1500))
                        .unwrap_or(false);
                    (
                        hit.regions.clone(),
                        fresh,
                        hit.foot_bottom_css,
                        hit.reduced_motion,
                    )
                };
                let _ = foot;
                let inner = pet.inner_position().ok();
                let cursor_css = match (cursor, inner) {
                    (Some((cx, cy)), Some(pos)) => {
                        Some(((cx - pos.x) as f64 / scale, (cy - pos.y) as f64 / scale))
                    }
                    _ => None,
                };
                let desired_inside = if !visible {
                    false
                } else if dragging_or_animating {
                    true
                } else if fresh && !regions.is_empty() {
                    match cursor_css {
                        Some((css_x, css_y)) => {
                            let expand = if debouncer.applied { 4.0 } else { 0.0 };
                            hit_test_regions(&regions, css_x, css_y, expand)
                        }
                        _ => false,
                    }
                } else {
                    false
                };
                if let Ok(mut hit) = state.hit.lock() {
                    hit.last_cursor_css = cursor_css;
                    hit.last_desired_inside = desired_inside;
                }
                if let Some(new_inside) = debouncer.update(desired_inside, Instant::now()) {
                    applied_ignore = !new_inside;
                    if let Ok(mut hit) = state.hit.lock() {
                        hit.applied_inside = new_inside;
                    }
                    apply_click_through(&pet, applied_ignore);
                    let _ = pet.emit("pet:hover-change", json!({ "inside": new_inside }));
                    last_child_sync = Instant::now();
                }
                if last_child_sync.elapsed() >= Duration::from_millis(500) {
                    // 防止 tao 其它窗口标志更新覆盖手动样式；同时兜底同步 WebView2 子 HWND
                    apply_click_through(&pet, applied_ignore);
                    last_child_sync = Instant::now();
                }
            }
        });
}

#[cfg(test)]
mod tests {
    use super::*;

    fn region(x: f64, y: f64, w: f64, h: f64) -> HitRegion {
        HitRegion {
            id: None,
            x,
            y,
            w,
            h,
        }
    }

    #[test]
    fn hit_test_exact_and_expanded_hysteresis() {
        let regions = vec![region(50.0, 50.0, 88.0, 88.0)];
        assert!(hit_test_regions(&regions, 60.0, 60.0, 0.0));
        assert!(!hit_test_regions(&regions, 46.0, 60.0, 0.0));
        // 已处于交互态时向外扩 4px 滞回
        assert!(hit_test_regions(&regions, 46.0, 60.0, 4.0));
        assert!(!hit_test_regions(&regions, 45.0, 60.0, 4.0));
        assert!(hit_test_regions(&regions, 140.0, 140.0, 4.0));
        assert!(!hit_test_regions(&regions, 142.1, 140.0, 4.0));
    }

    #[test]
    fn invalid_regions_are_ignored() {
        let regions = vec![region(0.0, 0.0, 0.0, 10.0), region(f64::NAN, 0.0, 10.0, 10.0)];
        assert!(!hit_test_regions(&regions, 0.0, 0.0, 4.0));
    }

    #[test]
    fn debouncer_requires_stable_20ms_and_ignores_flicker() {
        let base = Instant::now();
        let mut debouncer = HitDebouncer::new(false);
        assert_eq!(debouncer.update(true, base), None);
        assert_eq!(debouncer.update(true, base + Duration::from_millis(10)), None);
        // 中途回退：不切换
        assert_eq!(debouncer.update(false, base + Duration::from_millis(15)), None);
        assert_eq!(debouncer.update(true, base + Duration::from_millis(20)), None);
        assert_eq!(
            debouncer.update(true, base + Duration::from_millis(41)),
            Some(true)
        );
        // 已交互态离开同样 20ms 稳定切换
        assert_eq!(
            debouncer.update(false, base + Duration::from_millis(50)),
            None
        );
        assert_eq!(
            debouncer.update(false, base + Duration::from_millis(71)),
            Some(false)
        );
    }

    #[test]
    fn physical_region_signature_matches_floor_ceil_and_skips_duplicates() {
        let regions = vec![
            region(10.2, 20.4, 30.0, 40.0),
            region(10.2, 20.4, 30.0, 40.0),
            region(50.0, 60.0, 0.0, 10.0),
        ];
        let signature = physical_region_signature(&regions, 1.0);
        assert_eq!(signature, vec![(10, 20, 41, 61)]);
        // 相同矩形集合即使输入顺序不同，签名也必须一致（心跳重复时应跳过 SetWindowRgn）
        let reversed = vec![region(10.2, 20.4, 30.0, 40.0)];
        assert_eq!(physical_region_signature(&reversed, 1.0), signature);

        // 175% 缩放：floor(left/top)/ceil(right/bottom)
        let scaled = physical_region_signature(&[region(10.0, 10.0, 10.0, 10.0)], 1.75);
        assert_eq!(scaled, vec![(17, 17, 35, 35)]);

        // 空/非法输入返回空签名；非法 scale 回退 1.0
        assert!(physical_region_signature(&[], 1.0).is_empty());
        assert_eq!(
            physical_region_signature(&[region(1.0, 2.0, 3.0, 4.0)], f64::NAN),
            vec![(1, 2, 4, 6)]
        );
    }
}
