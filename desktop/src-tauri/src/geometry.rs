use crate::state_store::{PetPrefs, PREFS_LAYOUT_VERSION};
use serde::{Deserialize, Serialize};

pub const WINDOW_WIDTH: i32 = 260;
pub const WINDOW_HEIGHT: i32 = 152;
pub const FOOT_BOTTOM_CSS: f64 = 76.0;
pub const LEGACY_WINDOW_WIDTH: i32 = 196;
pub const LEGACY_WINDOW_HEIGHT: i32 = 220;
#[cfg_attr(not(test), allow(dead_code))]
pub const DRAG_THRESHOLD_CSS: f64 = 4.0;
pub const SNAP_TASKBAR_CSS: f64 = 28.0;
pub const SNAP_EDGE_CSS: f64 = 18.0;

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MonitorInfo {
    pub name: String,
    pub left: i32,
    pub top: i32,
    pub right: i32,
    pub bottom: i32,
    pub screen_left: i32,
    pub screen_top: i32,
    pub screen_right: i32,
    pub screen_bottom: i32,
    pub scale_factor: f64,
    pub is_primary: bool,
}

impl MonitorInfo {
    pub fn width(&self) -> i32 {
        (self.right - self.left).max(0)
    }
    pub fn height(&self) -> i32 {
        (self.bottom - self.top).max(0)
    }
    pub fn contains(&self, x: f64, y: f64) -> bool {
        x >= self.left as f64
            && x <= self.right as f64
            && y >= self.top as f64
            && y <= self.bottom as f64
    }
    pub fn clamped_distance_sq(&self, x: f64, y: f64) -> f64 {
        let cx = x.clamp(self.left as f64, self.right as f64);
        let cy = y.clamp(self.top as f64, self.bottom as f64);
        (x - cx) * (x - cx) + (y - cy) * (y - cy)
    }
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SnapResult {
    pub x: i32,
    pub y: i32,
    pub docked_edge: Option<String>,
    pub monitor_name: String,
    pub scale_factor: f64,
    pub snapped: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ClampResult {
    pub x: i32,
    pub y: i32,
    pub docked_edge: Option<String>,
    pub monitor_name: String,
    pub scale_factor: f64,
    pub fallback: bool,
    pub clamped: bool,
}

pub fn js_round(value: f64) -> f64 {
    // 与 JS Math.round 对齐（负数 .5 向正无穷取整）
    (value + 0.5).floor()
}

fn js_round_i32(value: f64) -> i32 {
    js_round(value) as i32
}

pub fn find_monitor_for_point(monitors: &[MonitorInfo], x: f64, y: f64) -> Option<usize> {
    if monitors.is_empty() {
        return None;
    }
    for (index, monitor) in monitors.iter().enumerate() {
        if monitor.contains(x, y) {
            return Some(index);
        }
    }
    let mut best = 0usize;
    let mut best_dist = f64::INFINITY;
    for (index, monitor) in monitors.iter().enumerate() {
        let dist = monitor.clamped_distance_sq(x, y);
        if dist < best_dist {
            best_dist = dist;
            best = index;
        }
    }
    Some(best)
}

pub fn primary_monitor_index(monitors: &[MonitorInfo]) -> Option<usize> {
    if monitors.is_empty() {
        return None;
    }
    monitors
        .iter()
        .position(|monitor| monitor.is_primary)
        .or(Some(0))
}

fn san_scale(scale: f64) -> f64 {
    if scale.is_finite() && scale > 0.0 {
        scale
    } else {
        1.0
    }
}

pub fn default_window_position(
    monitors: &[MonitorInfo],
    window_width: i32,
    window_height: i32,
    foot_bottom_css: f64,
) -> ClampResult {
    let width = if window_width > 0 {
        window_width
    } else {
        WINDOW_WIDTH
    };
    let height = if window_height > 0 {
        window_height
    } else {
        WINDOW_HEIGHT
    };
    let foot = if foot_bottom_css > 0.0 {
        foot_bottom_css
    } else {
        FOOT_BOTTOM_CSS
    };
    let monitor = primary_monitor_index(monitors).map(|index| &monitors[index]);
    let Some(monitor) = monitor else {
        return ClampResult {
            x: 0,
            y: 0,
            docked_edge: Some("taskbar".to_string()),
            monitor_name: String::new(),
            scale_factor: 1.0,
            fallback: true,
            clamped: false,
        };
    };
    let scale = san_scale(monitor.scale_factor);
    let margin = js_round_i32(24.0 * scale);
    let mut x = monitor.right - width - margin;
    let min_x = monitor.left;
    let max_x = monitor.right - width;
    if max_x < min_x {
        x = min_x;
    } else {
        x = x.clamp(min_x, max_x);
    }
    let min_y = monitor.screen_top;
    // 脚底磁吸到任务栏顶边，但窗口底部（胶囊/微控条）不得超出物理屏幕下缘
    let foot_target_y = monitor.bottom - js_round_i32(foot * scale);
    let max_y = monitor.screen_bottom - js_round_i32(height as f64 * scale);
    let desired_y = foot_target_y.min(max_y);
    let y = if max_y < min_y {
        min_y
    } else {
        desired_y.clamp(min_y, max_y)
    };
    ClampResult {
        x: js_round_i32(x as f64),
        y: js_round_i32(y as f64),
        docked_edge: Some("taskbar".to_string()),
        monitor_name: monitor.name.clone(),
        scale_factor: scale,
        fallback: false,
        clamped: false,
    }
}

/// 旧版 196×220 窗口坐标 → 新版 260×152 宽幅窗口的平稳迁移（layoutVersion 1 → 2）：
/// 保留旧窗口到屏幕右缘/下缘的视觉锚点，再按新窗口尺寸与 workArea 安全钳制；
/// 保留 backgroundId / displayMode / alwaysOnTop / positionLocked 等全部偏好。
pub fn migrate_legacy_position(
    prefs: &mut PetPrefs,
    monitors: &[MonitorInfo],
    current_scale: f64,
) -> bool {
    if prefs.layout_version >= PREFS_LAYOUT_VERSION {
        return false;
    }
    let had_position = prefs.x.is_some() && prefs.y.is_some();
    if had_position {
        let old_x = prefs.x.unwrap_or(0);
        let old_y = prefs.y.unwrap_or(0);
        let scale = prefs
            .scale_factor
            .filter(|value| value.is_finite() && *value > 0.0)
            .unwrap_or_else(|| san_scale(current_scale));
        let delta_x = js_round_i32((LEGACY_WINDOW_WIDTH - WINDOW_WIDTH) as f64 * scale);
        let delta_y = js_round_i32((LEGACY_WINDOW_HEIGHT - WINDOW_HEIGHT) as f64 * scale);
        let raw_x = old_x.saturating_add(delta_x);
        let raw_y = old_y.saturating_add(delta_y);
        let default_pos =
            default_window_position(monitors, WINDOW_WIDTH, WINDOW_HEIGHT, FOOT_BOTTOM_CSS);
        let clamped = clamp_window_position(
            raw_x,
            raw_y,
            WINDOW_WIDTH,
            WINDOW_HEIGHT,
            FOOT_BOTTOM_CSS,
            Some(scale),
            monitors,
        );
        let target = if clamped.fallback {
            default_pos.clone()
        } else {
            clamped
        };
        let keep_taskbar = prefs.docked_edge.as_deref() == Some("taskbar")
            && target.monitor_name == default_pos.monitor_name
            && target.y == default_pos.y;
        prefs.x = Some(target.x);
        prefs.y = Some(target.y);
        prefs.monitor_name = Some(target.monitor_name);
        prefs.scale_factor = Some(target.scale_factor);
        prefs.docked_edge = if keep_taskbar {
            Some("taskbar".to_string())
        } else {
            target.docked_edge
        };
    }
    prefs.layout_version = PREFS_LAYOUT_VERSION;
    had_position
}

pub fn snap_window_position(
    x: i32,
    y: i32,
    window_width: i32,
    window_height: i32,
    foot_bottom_css: f64,
    explicit_scale: Option<f64>,
    monitors: &[MonitorInfo],
) -> SnapResult {
    let width = if window_width > 0 {
        window_width
    } else {
        WINDOW_WIDTH
    };
    let height = if window_height > 0 {
        window_height
    } else {
        WINDOW_HEIGHT
    };
    let foot = if foot_bottom_css > 0.0 {
        foot_bottom_css
    } else {
        FOOT_BOTTOM_CSS
    };
    if monitors.is_empty() {
        return SnapResult {
            x,
            y,
            docked_edge: None,
            monitor_name: String::new(),
            scale_factor: 1.0,
            snapped: false,
        };
    }
    let fallback_index = primary_monitor_index(monitors).unwrap_or(0);
    let probe_scale = explicit_scale
        .filter(|s| s.is_finite() && *s > 0.0)
        .unwrap_or_else(|| san_scale(monitors[fallback_index].scale_factor));
    let foot_probe_x = x as f64 + width as f64 / 2.0;
    let foot_probe_y = y as f64 + js_round_i32(foot * probe_scale) as f64;
    let monitor_index = find_monitor_for_point(monitors, foot_probe_x, foot_probe_y)
        .or_else(|| {
            find_monitor_for_point(
                monitors,
                x as f64 + width as f64 / 2.0,
                y as f64 + height as f64 / 2.0,
            )
        })
        .unwrap_or(fallback_index);
    let monitor = &monitors[monitor_index];
    let scale = explicit_scale
        .filter(|s| s.is_finite() && *s > 0.0)
        .unwrap_or_else(|| san_scale(monitor.scale_factor));
    let taskbar_px = SNAP_TASKBAR_CSS * scale;
    let edge_px = SNAP_EDGE_CSS * scale;

    let mut snapped_x = x;
    let mut snapped_y = y;
    let mut docked_edge: Option<String> = None;
    let mut snapped = false;

    let foot_bottom = y as f64 + js_round_i32(foot * scale) as f64;
    let taskbar_delta = monitor.bottom as f64 - foot_bottom;
    if taskbar_delta.abs() <= taskbar_px {
        let foot_target_y = monitor.bottom - js_round_i32(foot * scale);
        let screen_max_y = monitor.screen_bottom - js_round_i32(height as f64 * scale);
        let target_y = foot_target_y
            .min(screen_max_y)
            .max(monitor.screen_top);
        if target_y != snapped_y {
            snapped = true;
        }
        snapped_y = target_y;
        docked_edge = Some("taskbar".to_string());
    }

    let left_delta = (x as f64 - monitor.left as f64).abs();
    if left_delta <= edge_px {
        if snapped_x != monitor.left {
            snapped = true;
        }
        snapped_x = monitor.left;
        if docked_edge.is_none() {
            docked_edge = Some("left".to_string());
        }
    } else {
        let right_delta = (monitor.right as f64 - (x as f64 + width as f64)).abs();
        if right_delta <= edge_px {
            let target_x = monitor.right - width;
            if snapped_x != target_x {
                snapped = true;
            }
            snapped_x = target_x;
            if docked_edge.is_none() {
                docked_edge = Some("right".to_string());
            }
        }
    }

    if snapped_y < monitor.top {
        snapped_y = monitor.top;
        snapped = true;
        if docked_edge.is_none() {
            docked_edge = Some("top".to_string());
        }
    }

    SnapResult {
        x: snapped_x,
        y: snapped_y,
        docked_edge,
        monitor_name: monitor.name.clone(),
        scale_factor: scale,
        snapped,
    }
}

fn intersection_area(
    ax: f64,
    ay: f64,
    aw: f64,
    ah: f64,
    bx: f64,
    by: f64,
    bw: f64,
    bh: f64,
) -> f64 {
    let left = ax.max(bx);
    let top = ay.max(by);
    let right = (ax + aw).min(bx + bw);
    let bottom = (ay + ah).min(by + bh);
    if right <= left || bottom <= top {
        0.0
    } else {
        (right - left) * (bottom - top)
    }
}

pub fn clamp_window_position(
    x: i32,
    y: i32,
    window_width: i32,
    window_height: i32,
    foot_bottom_css: f64,
    explicit_scale: Option<f64>,
    monitors: &[MonitorInfo],
) -> ClampResult {
    let width = if window_width > 0 {
        window_width
    } else {
        WINDOW_WIDTH
    };
    let height = if window_height > 0 {
        window_height
    } else {
        WINDOW_HEIGHT
    };
    let foot = if foot_bottom_css > 0.0 {
        foot_bottom_css
    } else {
        FOOT_BOTTOM_CSS
    };
    let fallback = default_window_position(monitors, width, height, foot);
    if monitors.is_empty() {
        return ClampResult {
            x,
            y,
            docked_edge: None,
            monitor_name: String::new(),
            scale_factor: 1.0,
            fallback: true,
            clamped: false,
        };
    }
    let primary_index = primary_monitor_index(monitors).unwrap_or(0);
    let probe_scale = explicit_scale
        .filter(|s| s.is_finite() && *s > 0.0)
        .unwrap_or_else(|| san_scale(monitors[primary_index].scale_factor));
    let body_h = (js_round(foot * probe_scale) as i32).max(1);
    // 仅接受“真正位于某块显示器工作区内”的候选；全部落空说明目标显示器已拔出/窗口完全在屏外，
    // 直接回退到主屏默认安全位，而不是勉强吸附到最近显示器。
    let body_cx = x as f64 + width as f64 / 2.0;
    let body_cy = y as f64 + body_h as f64 / 2.0;
    let win_cx = x as f64 + width as f64 / 2.0;
    let win_cy = y as f64 + height as f64 / 2.0;
    let mut probe_index = monitors
        .iter()
        .position(|monitor| monitor.contains(body_cx, body_cy));
    if probe_index.is_none() {
        probe_index = monitors
            .iter()
            .position(|monitor| monitor.contains(win_cx, win_cy));
    }
    let Some(probe_index) = probe_index else {
        return ClampResult {
            x: fallback.x,
            y: fallback.y,
            docked_edge: fallback.docked_edge,
            monitor_name: fallback.monitor_name,
            scale_factor: fallback.scale_factor,
            fallback: true,
            clamped: true,
        };
    };
    let monitor = &monitors[probe_index];
    let scale = explicit_scale
        .filter(|s| s.is_finite() && *s > 0.0)
        .unwrap_or_else(|| san_scale(monitor.scale_factor));
    let body_h2 = (js_round(foot * scale) as i32).max(1);
    let visible_area = intersection_area(
        x as f64,
        y as f64,
        width as f64,
        body_h2 as f64,
        monitor.left as f64,
        monitor.top as f64,
        monitor.width() as f64,
        monitor.height() as f64,
    );
    let body_area = (width as f64) * (body_h2 as f64);
    let ratio = if body_area > 0.0 {
        visible_area / body_area
    } else {
        0.0
    };
    if ratio >= 0.8 {
        return ClampResult {
            x,
            y,
            docked_edge: None,
            monitor_name: monitor.name.clone(),
            scale_factor: scale,
            fallback: false,
            clamped: false,
        };
    }
    let min_x = monitor.left;
    let max_x = (monitor.right - width).max(min_x);
    let min_y = monitor.top;
    let screen_max_y = monitor.screen_bottom - js_round_i32(height as f64 * scale);
    let max_y = (monitor.bottom - body_h2).min(screen_max_y).max(min_y);
    ClampResult {
        x: js_round_i32((x as f64).clamp(min_x as f64, max_x as f64)),
        y: js_round_i32((y as f64).clamp(min_y as f64, max_y as f64)),
        docked_edge: None,
        monitor_name: monitor.name.clone(),
        scale_factor: scale,
        fallback: false,
        clamped: true,
    }
}

#[cfg_attr(not(test), allow(dead_code))]
pub fn pointer_distance(dx: f64, dy: f64) -> f64 {
    (dx * dx + dy * dy).sqrt()
}

#[cfg_attr(not(test), allow(dead_code))]
pub fn is_drag_distance(dx: f64, dy: f64, threshold_css: f64) -> bool {
    pointer_distance(dx, dy) > threshold_css
}

#[cfg(test)]
mod tests {
    use super::*;

    fn primary() -> MonitorInfo {
        MonitorInfo {
            name: "\\\\.\\DISPLAY1".to_string(),
            left: 0,
            top: 0,
            right: 1920,
            bottom: 1032,
            screen_left: 0,
            screen_top: 0,
            screen_right: 1920,
            screen_bottom: 1080,
            scale_factor: 1.0,
            is_primary: true,
        }
    }

    fn secondary() -> MonitorInfo {
        MonitorInfo {
            name: "\\\\.\\DISPLAY2".to_string(),
            left: -2560,
            top: -121,
            right: -2560 + 2560,
            bottom: -121 + 1440 - 48,
            screen_left: -2560,
            screen_top: -121,
            screen_right: -2560 + 2560,
            screen_bottom: -121 + 1440,
            scale_factor: 1.75,
            is_primary: false,
        }
    }

    #[test]
    fn snap_taskbar_within_threshold_only() {
        // 新版：窗口 260×152，脚底 76；脚底 = y + 76；work.bottom=1032；目标 y=min(1032-76=956, 1080-152=928)=928
        let snapped = snap_window_position(700, 930, 260, 152, 76.0, None, &[primary()]);
        // y=930 时脚底=1006，距工作区底 26px <= 28 → 磁吸到 928（窗口底部贴屏幕 1080）
        assert_eq!(snapped.y, 928);
        assert_eq!(snapped.docked_edge.as_deref(), Some("taskbar"));
        assert!(snapped.snapped);

        let not_snapped = snap_window_position(700, 925, 260, 152, 76.0, None, &[primary()]);
        assert_eq!(not_snapped.y, 925);
        assert_eq!(not_snapped.docked_edge, None);
        assert!(!not_snapped.snapped);
    }

    #[test]
    fn snap_left_right_edges_and_top_clamp() {
        let left = snap_window_position(12, 400, 260, 152, 76.0, None, &[primary()]);
        assert_eq!(left.x, 0);
        assert_eq!(left.docked_edge.as_deref(), Some("left"));

        let right = snap_window_position(1920 - 260 - 10, 400, 260, 152, 76.0, None, &[primary()]);
        assert_eq!(right.x, 1920 - 260);
        assert_eq!(right.docked_edge.as_deref(), Some("right"));

        let top = snap_window_position(500, -30, 260, 152, 76.0, None, &[primary()]);
        assert_eq!(top.y, 0);
        assert_eq!(top.docked_edge.as_deref(), Some("top"));
    }

    #[test]
    fn clamp_keeps_80_percent_visible_position() {
        // 窗口大部分在屏内（260 宽右侧仅溢出 20px，可见约 92%）：保持原位
        let keep = clamp_window_position(1680, 400, 260, 152, 76.0, None, &[primary()]);
        assert_eq!(keep.x, 1680);
        assert!(!keep.clamped);
        assert!(!keep.fallback);
        // 主体中心仍在屏内但可见不足 80%（1750+260=2010，可见 170/260≈65%）：钳制回工作区
        let clamped = clamp_window_position(1750, 400, 260, 152, 76.0, None, &[primary()]);
        assert!(clamped.clamped);
        assert_eq!(clamped.x, 1920 - 260);
        assert!(!clamped.fallback);
        // 完全在屏外（例如副屏被拔出）：回退到主屏默认右下角任务栏上方安全位
        let offscreen = clamp_window_position(2600, 400, 260, 152, 76.0, None, &[primary()]);
        assert!(offscreen.fallback);
        let expected = default_window_position(&[primary()], 260, 152, 76.0);
        assert_eq!(offscreen.x, expected.x);
        assert_eq!(offscreen.y, expected.y);
    }

    #[test]
    fn clamp_falls_back_to_primary_when_secondary_removed() {
        let fallback = clamp_window_position(-3000, 100, 260, 152, 76.0, Some(1.75), &[primary()]);
        assert!(fallback.fallback);
        assert!(fallback.clamped);
        assert_eq!(fallback.monitor_name, "\\\\.\\DISPLAY1");
        let expected = default_window_position(&[primary()], 260, 152, 76.0);
        assert_eq!(fallback.x, expected.x);
        assert_eq!(fallback.y, expected.y);
    }

    #[test]
    fn clamp_uses_secondary_monitor_when_present() {
        let monitors = vec![primary(), secondary()];
        let result = clamp_window_position(-1000, 100, 260, 152, 76.0, Some(1.75), &monitors);
        assert!(!result.fallback);
        assert_eq!(result.monitor_name, "\\\\.\\DISPLAY2");
        assert_eq!(result.scale_factor, 1.75);
    }

    #[test]
    fn drag_threshold_matches_blueprint() {
        assert!(!is_drag_distance(4.0, 0.0, DRAG_THRESHOLD_CSS));
        assert!(!is_drag_distance(3.0, 2.0, DRAG_THRESHOLD_CSS));
        assert!(is_drag_distance(4.01, 0.0, DRAG_THRESHOLD_CSS));
        assert!(is_drag_distance(3.0, 3.0, DRAG_THRESHOLD_CSS));
    }

    #[test]
    fn default_position_sits_above_taskbar() {
        let position = default_window_position(&[primary()], 260, 152, 76.0);
        assert_eq!(position.monitor_name, "\\\\.\\DISPLAY1");
        assert_eq!(position.y, 1080 - 152);
        assert_eq!(position.x, 1920 - 260 - 24);
        assert_eq!(position.x, 1636);
        assert_eq!(position.y, 928);
        assert_eq!(position.docked_edge.as_deref(), Some("taskbar"));
    }

    #[test]
    fn legacy_layout_migrates_to_260x152_preserving_anchor_and_prefs() {
        let mut prefs = PetPrefs::default();
        prefs.layout_version = 1;
        prefs.x = Some(1700);
        prefs.y = Some(860);
        prefs.monitor_name = Some("\\\\.\\DISPLAY1".to_string());
        prefs.scale_factor = Some(1.0);
        prefs.docked_edge = Some("taskbar".to_string());
        prefs.background_id = "bambooGarden".to_string();
        prefs.display_mode = "hover".to_string();
        prefs.always_on_top = false;
        prefs.position_locked = true;
        assert!(migrate_legacy_position(&mut prefs, &[primary()], 1.0));
        assert_eq!(prefs.layout_version, 2);
        assert_eq!(prefs.x, Some(1636)); // 1700 + (196 - 260)
        assert_eq!(prefs.y, Some(928)); // 860 + (220 - 152)
        assert_eq!(prefs.docked_edge.as_deref(), Some("taskbar"));
        assert_eq!(prefs.background_id, "bambooGarden");
        assert_eq!(prefs.display_mode, "hover");
        assert!(!prefs.always_on_top);
        assert!(prefs.position_locked);
        // 已是 layoutVersion 2：再次调用不重复迁移
        assert!(!migrate_legacy_position(&mut prefs, &[primary()], 1.0));
        assert_eq!(prefs.x, Some(1636));
        assert_eq!(prefs.y, Some(928));
    }

    #[test]
    fn legacy_layout_offscreen_falls_back_to_new_default() {
        let mut prefs = PetPrefs::default();
        prefs.layout_version = 1;
        prefs.x = Some(-3000);
        prefs.y = Some(100);
        prefs.scale_factor = Some(1.75);
        prefs.monitor_name = Some("\\\\.\\DISPLAY2".to_string());
        assert!(migrate_legacy_position(&mut prefs, &[primary()], 1.0));
        assert_eq!(prefs.layout_version, 2);
        assert_eq!(prefs.x, Some(1636));
        assert_eq!(prefs.y, Some(928));
        assert_eq!(prefs.monitor_name.as_deref(), Some("\\\\.\\DISPLAY1"));
        assert_eq!(prefs.docked_edge.as_deref(), Some("taskbar"));
    }
}
