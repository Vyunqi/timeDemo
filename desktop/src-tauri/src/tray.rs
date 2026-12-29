use crate::geometry::{self, FOOT_BOTTOM_CSS, WINDOW_HEIGHT, WINDOW_WIDTH};
use crate::hit_test;
use crate::state_store::{
    is_valid_background_id, normalize_prefs, prefs_path, save_prefs_to_path, PetPrefs,
};
use crate::AppState;
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::sync::atomic::Ordering;
use tauri::menu::{
    CheckMenuItemBuilder, ContextMenu, Menu, MenuBuilder, MenuEvent, MenuItemBuilder,
    SubmenuBuilder,
};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, State, Wry};

pub const TRAY_ID: &str = "timedemo-tray";
pub const BACKGROUND_MENU_LABEL: &str = "切换桌面背景";

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MenuBackground {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub subtitle: String,
}

fn default_backgrounds() -> Vec<MenuBackground> {
    vec![
        MenuBackground {
            id: "creamDesk".to_string(),
            name: "奶油迷你书桌".to_string(),
            subtitle: "拱形暖壁 · 迷你台灯/盆栽".to_string(),
        },
        MenuBackground {
            id: "windowNook".to_string(),
            name: "暖阳窗台小窝".to_string(),
            subtitle: "圆拱木窗 · 飘动白云软垫".to_string(),
        },
        MenuBackground {
            id: "starryBalcony".to_string(),
            name: "星空夜灯露台".to_string(),
            subtitle: "靛蓝夜空 · 弯月串灯栏杆".to_string(),
        },
        MenuBackground {
            id: "bambooGarden".to_string(),
            name: "抹茶竹林小院".to_string(),
            subtitle: "分叉翠竹 · 石灯笼青石台".to_string(),
        },
        MenuBackground {
            id: "none".to_string(),
            name: "纯净无背景".to_string(),
            subtitle: "仅小宠本体 · 极致通透".to_string(),
        },
    ]
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MenuStateData {
    pub tooltip: String,
    pub primary_label: String,
    pub primary_enabled: bool,
    pub feed_label: String,
    pub feed_enabled: bool,
    pub species: String,
    #[serde(default = "default_backgrounds")]
    pub backgrounds: Vec<MenuBackground>,
}

impl Default for MenuStateData {
    fn default() -> Self {
        Self {
            tooltip: "timeDemo 桌面小宠".to_string(),
            primary_label: "开始专注".to_string(),
            primary_enabled: true,
            feed_label: "投喂".to_string(),
            feed_enabled: true,
            species: "cat".to_string(),
            backgrounds: default_backgrounds(),
        }
    }
}

pub fn parse_background_menu_id(id: &str) -> Option<&str> {
    let raw = id.strip_prefix("background_")?;
    if is_valid_background_id(raw) {
        Some(raw)
    } else {
        None
    }
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeState {
    pub main_visible: bool,
    pub pet_visible: bool,
    pub always_on_top: bool,
    pub position_locked: bool,
    pub display_mode: String,
}

pub fn runtime_state(app: &AppHandle) -> RuntimeState {
    let state = app.state::<AppState>();
    let prefs = state
        .prefs
        .lock()
        .map(|guard| guard.clone())
        .unwrap_or_default();
    let main_visible = app
        .get_webview_window("main")
        .map(|window| {
            window.is_visible().unwrap_or(false) && !window.is_minimized().unwrap_or(false)
        })
        .unwrap_or(false);
    let pet_visible = app
        .get_webview_window("pet")
        .map(|window| window.is_visible().unwrap_or(false))
        .unwrap_or(false);
    RuntimeState {
        main_visible,
        pet_visible,
        always_on_top: prefs.always_on_top,
        position_locked: prefs.position_locked,
        display_mode: prefs.display_mode,
    }
}

pub fn emit_runtime_state(app: &AppHandle) {
    let state = runtime_state(app);
    let _ = app.emit_to("main", "host:runtime-state", &state);
    let _ = app.emit_to("pet", "host:runtime-state", &state);
}

pub fn apply_prefs_update(
    app: &AppHandle,
    state: &AppState,
    mutate: impl FnOnce(&mut PetPrefs),
) -> PetPrefs {
    let mut prefs = state
        .prefs
        .lock()
        .map(|guard| guard.clone())
        .unwrap_or_default();
    mutate(&mut prefs);
    let normalized = normalize_prefs(prefs);
    if let Ok(path) = prefs_path(app) {
        let _ = save_prefs_to_path(&path, &normalized);
    }
    if let Ok(mut guard) = state.prefs.lock() {
        *guard = normalized.clone();
    }
    if let Some(pet) = app.get_webview_window("pet") {
        let _ = pet.set_always_on_top(normalized.always_on_top);
    }
    let _ = app.emit_to("pet", "pet:prefs-changed", json!({ "prefs": normalized }));
    let _ = app.emit_to("main", "host:runtime-state", &runtime_state(app));
    normalized
}

pub fn show_pet_inactive(app: &AppHandle, auto: bool) -> Result<(), String> {
    let state = app.state::<AppState>();
    let pet = app
        .get_webview_window("pet")
        .ok_or_else(|| "pet window missing".to_string())?;
    let was_visible = pet.is_visible().unwrap_or(false);
    let prefs = state
        .prefs
        .lock()
        .map(|guard| guard.clone())
        .unwrap_or_default();
    let _ = pet.set_always_on_top(prefs.always_on_top);
    hit_test::show_window_no_activate(&pet);
    if auto {
        if !was_visible {
            state.auto_pet_shown.store(true, Ordering::SeqCst);
        }
    } else {
        state.pet_manual_pinned.store(true, Ordering::SeqCst);
        state.auto_pet_shown.store(false, Ordering::SeqCst);
    }
    if !prefs.visible {
        apply_prefs_update(app, &state, |prefs| {
            prefs.visible = true;
        });
    }
    let _ = app.emit_to("pet", "pet:window-visibility", json!({ "visible": true }));
    emit_runtime_state(app);
    let _ = rebuild_tray_menu(app);
    Ok(())
}

pub fn hide_pet_manual(app: &AppHandle) -> Result<(), String> {
    let state = app.state::<AppState>();
    let pet = app
        .get_webview_window("pet")
        .ok_or_else(|| "pet window missing".to_string())?;
    let _ = pet.hide();
    state.auto_pet_shown.store(false, Ordering::SeqCst);
    state.pet_manual_pinned.store(false, Ordering::SeqCst);
    let _ = apply_prefs_update(app, &state, |prefs| {
        prefs.visible = false;
    });
    let _ = app.emit_to("pet", "pet:window-visibility", json!({ "visible": false }));
    emit_runtime_state(app);
    let _ = rebuild_tray_menu(app);
    Ok(())
}

pub fn toggle_pet_manual(app: &AppHandle) -> Result<(), String> {
    let visible = app
        .get_webview_window("pet")
        .map(|window| window.is_visible().unwrap_or(false))
        .unwrap_or(false);
    if visible {
        hide_pet_manual(app)
    } else {
        show_pet_inactive(app, false)
    }
}

pub fn show_main_window(app: &AppHandle, auto_hide_pet: bool) -> Result<(), String> {
    let state = app.state::<AppState>();
    let main = app
        .get_webview_window("main")
        .ok_or_else(|| "main window missing".to_string())?;
    let _ = main.unminimize();
    let _ = main.show();
    let _ = main.set_focus();
    let auto = state.auto_pet_shown.load(Ordering::SeqCst);
    let pinned = state.pet_manual_pinned.load(Ordering::SeqCst);
    if auto_hide_pet && auto && !pinned {
        if let Some(pet) = app.get_webview_window("pet") {
            let _ = pet.hide();
        }
        state.auto_pet_shown.store(false, Ordering::SeqCst);
        let _ = apply_prefs_update(app, &state, |prefs| {
            prefs.visible = false;
        });
        let _ = app.emit_to("pet", "pet:window-visibility", json!({ "visible": false }));
    }
    emit_runtime_state(app);
    let _ = rebuild_tray_menu(app);
    Ok(())
}

pub fn reset_pet_position(app: &AppHandle) -> Result<(), String> {
    let state = app.state::<AppState>();
    let pet = app
        .get_webview_window("pet")
        .ok_or_else(|| "pet window missing".to_string())?;
    let monitors = hit_test::collect_monitors(&pet);
    let foot = state
        .hit
        .lock()
        .map(|hit| hit.foot_bottom_css)
        .unwrap_or(FOOT_BOTTOM_CSS);
    let position = geometry::default_window_position(&monitors, WINDOW_WIDTH, WINDOW_HEIGHT, foot);
    let _ = pet.set_position(tauri::PhysicalPosition::new(position.x, position.y));
    let _ = apply_prefs_update(app, &state, |prefs| {
        prefs.x = Some(position.x);
        prefs.y = Some(position.y);
        prefs.monitor_name = Some(position.monitor_name.clone());
        prefs.scale_factor = Some(position.scale_factor);
        prefs.docked_edge = position.docked_edge.clone();
    });
    emit_runtime_state(app);
    let _ = rebuild_tray_menu(app);
    Ok(())
}

pub fn toggle_display_mode(app: &AppHandle) -> Result<(), String> {
    let state = app.state::<AppState>();
    let _ = apply_prefs_update(app, &state, |prefs| {
        prefs.display_mode = if prefs.display_mode == "hover" {
            "capsule".to_string()
        } else {
            "hover".to_string()
        };
    });
    let _ = rebuild_tray_menu(app);
    Ok(())
}

pub fn toggle_always_on_top(app: &AppHandle) -> Result<(), String> {
    let state = app.state::<AppState>();
    let _ = apply_prefs_update(app, &state, |prefs| {
        prefs.always_on_top = !prefs.always_on_top;
    });
    emit_runtime_state(app);
    let _ = rebuild_tray_menu(app);
    Ok(())
}

pub fn toggle_position_locked(app: &AppHandle) -> Result<(), String> {
    let state = app.state::<AppState>();
    let _ = apply_prefs_update(app, &state, |prefs| {
        prefs.position_locked = !prefs.position_locked;
    });
    emit_runtime_state(app);
    let _ = rebuild_tray_menu(app);
    Ok(())
}

pub fn set_pet_background(app: &AppHandle, background_id: &str) -> Result<(), String> {
    if !is_valid_background_id(background_id) {
        app.state::<AppState>()
            .record_event(&format!("background-rejected:{}", background_id));
        return Err("invalid-background-id".to_string());
    }
    let known = app
        .state::<AppState>()
        .menu
        .lock()
        .map(|menu| {
            if menu.backgrounds.is_empty() {
                default_backgrounds()
            } else {
                menu.backgrounds.clone()
            }
        })
        .unwrap_or_else(|_| default_backgrounds());
    if !known.iter().any(|bg| bg.id == background_id) {
        app.state::<AppState>()
            .record_event(&format!("background-unknown:{}", background_id));
        return Err("unknown-background-id".to_string());
    }
    let state = app.state::<AppState>();
    let _ = apply_prefs_update(app, &state, |prefs| {
        prefs.background_id = background_id.to_string();
    });
    state.record_event(&format!("background-set:{}", background_id));
    let _ = rebuild_tray_menu(app);
    Ok(())
}

pub fn quit_app(app: &AppHandle) {
    let state = app.state::<AppState>();
    state.is_quitting.store(true, Ordering::SeqCst);
    let prefs = state
        .prefs
        .lock()
        .map(|guard| guard.clone())
        .unwrap_or_default();
    if let Ok(path) = prefs_path(app) {
        let _ = save_prefs_to_path(&path, &prefs);
    }
    app.exit(0);
}

fn dispatch_menu_intent(app: &AppHandle, intent_type: &str, payload: Option<serde_json::Value>) {
    let id = format!(
        "menu_{}_{}",
        intent_type,
        crate::timer_alarm::now_ms()
    );
    let body = json!({
        "id": id,
        "type": intent_type,
        "payload": payload,
    });
    let _ = app.emit_to("main", "pet:intent", body);
}

pub fn build_app_menu(app: &AppHandle, for_tray: bool) -> tauri::Result<Menu<Wry>> {
    let state = app.state::<AppState>();
    let prefs = state
        .prefs
        .lock()
        .map(|guard| guard.clone())
        .unwrap_or_default();
    let menu_state = state
        .menu
        .lock()
        .map(|guard| guard.clone())
        .unwrap_or_default();
    let pet_visible = app
        .get_webview_window("pet")
        .map(|window| window.is_visible().unwrap_or(false))
        .unwrap_or(false);

    let open_main = MenuItemBuilder::with_id("open_main", "打开番茄钟主窗").build(app)?;
    let primary_label = if menu_state.primary_label.trim().is_empty() {
        "开始专注"
    } else {
        menu_state.primary_label.trim()
    };
    let primary = MenuItemBuilder::with_id("primary", primary_label)
        .enabled(menu_state.primary_enabled)
        .build(app)?;
    let feed_label = if menu_state.feed_label.trim().is_empty() {
        "投喂".to_string()
    } else {
        menu_state.feed_label.clone()
    };
    let feed = MenuItemBuilder::with_id("feed", feed_label)
        .enabled(menu_state.feed_enabled)
        .build(app)?;

    let cat = CheckMenuItemBuilder::with_id("species_cat", "小猫（小鱼干）")
        .checked(menu_state.species == "cat")
        .build(app)?;
    let dog = CheckMenuItemBuilder::with_id("species_dog", "小狗（骨头饼干）")
        .checked(menu_state.species == "dog")
        .build(app)?;
    let red_panda = CheckMenuItemBuilder::with_id("species_redPanda", "小熊猫（脆竹笋）")
        .checked(menu_state.species == "redPanda")
        .build(app)?;
    let penguin = CheckMenuItemBuilder::with_id("species_penguin", "小企鹅（小银鱼）")
        .checked(menu_state.species == "penguin")
        .build(app)?;
    let species_menu = SubmenuBuilder::new(app, "切换宠物")
        .item(&cat)
        .item(&dog)
        .item(&red_panda)
        .item(&penguin)
        .build()?;

    let backgrounds = if menu_state.backgrounds.is_empty() {
        default_backgrounds()
    } else {
        menu_state.backgrounds.clone()
    };
    let mut background_builder = SubmenuBuilder::new(app, BACKGROUND_MENU_LABEL);
    for bg in backgrounds.iter() {
        let item = CheckMenuItemBuilder::with_id(format!("background_{}", bg.id), bg.name.as_str())
            .checked(prefs.background_id == bg.id)
            .build(app)?;
        background_builder = background_builder.item(&item);
    }
    let background_menu = background_builder.build()?;

    let capsule_check = CheckMenuItemBuilder::with_id("toggle_capsule", "计时胶囊常显")
        .checked(prefs.display_mode == "capsule")
        .build(app)?;
    let top_check = CheckMenuItemBuilder::with_id("toggle_top", "始终置顶")
        .checked(prefs.always_on_top)
        .build(app)?;
    let lock_check = CheckMenuItemBuilder::with_id("toggle_lock", "锁定位置防误拖")
        .checked(prefs.position_locked)
        .build(app)?;
    let quit = MenuItemBuilder::with_id("quit", "退出程序").build(app)?;

    let mut builder = MenuBuilder::new(app);
    builder = builder.item(&open_main);
    if for_tray {
        let toggle_label = if pet_visible {
            "隐藏桌面小宠"
        } else {
            "显示桌面小宠"
        };
        let toggle = MenuItemBuilder::with_id("toggle_pet", toggle_label).build(app)?;
        builder = builder.item(&toggle);
    }
    builder = builder
        .item(&primary)
        .item(&feed)
        .separator()
        .item(&species_menu)
        .item(&background_menu)
        .item(&capsule_check)
        .item(&top_check)
        .item(&lock_check);
    if for_tray {
        let reset = MenuItemBuilder::with_id("reset_position", "重置桌宠到默认位置").build(app)?;
        builder = builder.item(&reset);
    } else {
        let hide = MenuItemBuilder::with_id("hide_pet", "暂时收起桌宠").build(app)?;
        builder = builder.item(&hide);
    }
    builder = builder.separator().item(&quit);
    builder.build()
}

pub fn handle_menu_event(app: &AppHandle, event: MenuEvent) {
    let id = event.id().as_ref();
    if let Some(background_id) = parse_background_menu_id(id) {
        let _ = set_pet_background(app, background_id);
        return;
    }
    match id {
        "open_main" => {
            let _ = show_main_window(app, true);
        }
        "toggle_pet" => {
            let _ = toggle_pet_manual(app);
        }
        "hide_pet" => {
            let _ = hide_pet_manual(app);
        }
        "primary" => dispatch_menu_intent(app, "primary", None),
        "feed" => dispatch_menu_intent(app, "feed", None),
        "species_cat" => {
            dispatch_menu_intent(app, "setSpecies", Some(json!({ "species": "cat" })))
        }
        "species_dog" => {
            dispatch_menu_intent(app, "setSpecies", Some(json!({ "species": "dog" })))
        }
        "species_redPanda" => {
            dispatch_menu_intent(app, "setSpecies", Some(json!({ "species": "redPanda" })))
        }
        "species_penguin" => {
            dispatch_menu_intent(app, "setSpecies", Some(json!({ "species": "penguin" })))
        }
        "toggle_capsule" => {
            let _ = toggle_display_mode(app);
        }
        "toggle_top" => {
            let _ = toggle_always_on_top(app);
        }
        "toggle_lock" => {
            let _ = toggle_position_locked(app);
        }
        "reset_position" => {
            let _ = reset_pet_position(app);
        }
        "quit" => quit_app(app),
        _ => {}
    }
}

pub fn create_tray(app: &AppHandle) -> tauri::Result<()> {
    let state = app.state::<AppState>();
    let menu = build_app_menu(app, true)?;
    let icon = app.default_window_icon().cloned();
    let icon_available = icon.is_some();
    state
        .tray_icon_available
        .store(icon_available, Ordering::SeqCst);
    let mut builder = TrayIconBuilder::with_id(TRAY_ID)
        .menu(&menu)
        .tooltip(state.menu.lock().map(|m| m.tooltip.clone()).unwrap_or_else(|_| "timeDemo 桌面小宠".to_string()))
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| handle_menu_event(app, event))
        .on_tray_icon_event(|tray, event| match event {
            TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            }
            | TrayIconEvent::DoubleClick {
                button: MouseButton::Left,
                ..
            } => {
                let _ = show_main_window(tray.app_handle(), true);
            }
            _ => {}
        });
    if let Some(icon) = icon {
        builder = builder.icon(icon);
    }
    builder.build(app)?;
    state.tray_ready.store(true, Ordering::SeqCst);
    Ok(())
}

pub fn rebuild_tray_menu(app: &AppHandle) -> tauri::Result<()> {
    let Some(tray) = app.tray_by_id(TRAY_ID) else {
        return Ok(());
    };
    let menu = build_app_menu(app, true)?;
    tray.set_menu(Some(menu))?;
    let tooltip = app
        .state::<AppState>()
        .menu
        .lock()
        .map(|guard| guard.tooltip.clone())
        .unwrap_or_else(|_| "timeDemo 桌面小宠".to_string());
    let _ = tray.set_tooltip(Some(tooltip));
    Ok(())
}

#[tauri::command]
pub fn shell_focus_main(app: AppHandle) -> Result<RuntimeState, String> {
    show_main_window(&app, true)?;
    Ok(runtime_state(&app))
}

#[tauri::command]
pub fn shell_show_pet(app: AppHandle) -> Result<RuntimeState, String> {
    show_pet_inactive(&app, false)?;
    Ok(runtime_state(&app))
}

#[tauri::command]
pub fn shell_hide_pet(app: AppHandle) -> Result<RuntimeState, String> {
    hide_pet_manual(&app)?;
    Ok(runtime_state(&app))
}

#[tauri::command]
pub fn shell_toggle_pet(app: AppHandle) -> Result<RuntimeState, String> {
    toggle_pet_manual(&app)?;
    Ok(runtime_state(&app))
}

#[tauri::command]
pub fn shell_runtime_state(app: AppHandle) -> RuntimeState {
    runtime_state(&app)
}

#[tauri::command]
pub fn shell_update_menu_state(
    app: AppHandle,
    state: State<'_, AppState>,
    menu: MenuStateData,
) -> Result<(), String> {
    let mut data = state
        .menu
        .lock()
        .map_err(|_| "menu-lock-poisoned".to_string())?;
    let menu_changed = data.primary_label != menu.primary_label
        || data.primary_enabled != menu.primary_enabled
        || data.feed_label != menu.feed_label
        || data.feed_enabled != menu.feed_enabled
        || data.species != menu.species
        || data.backgrounds != menu.backgrounds;
    let tooltip_changed = data.tooltip != menu.tooltip;
    *data = menu.clone();
    drop(data);
    if tooltip_changed {
        if let Some(tray) = app.tray_by_id(TRAY_ID) {
            let _ = tray.set_tooltip(Some(menu.tooltip.as_str()));
        }
    }
    if menu_changed {
        app.state::<AppState>().record_event(&format!(
            "menu-state:{}|{}|{}|bg-{}|corner-menu-{}",
            menu.species,
            menu.primary_label,
            menu.feed_label,
            menu.backgrounds.len(),
            if tooltip_changed { "tooltip" } else { "same" }
        ));
        let _ = rebuild_tray_menu(&app);
    }
    Ok(())
}

#[tauri::command]
pub fn pet_show_context_menu(app: AppHandle) -> Result<(), String> {
    let pet = app
        .get_webview_window("pet")
        .ok_or_else(|| "pet window missing".to_string())?;
    app.state::<AppState>().record_event("contextmenu-command");
    let menu = match build_app_menu(&app, false) {
        Ok(menu) => menu,
        Err(error) => {
            app.state::<AppState>()
                .record_event(&format!("contextmenu-build-error:{error}"));
            return Err(error.to_string());
        }
    };
    if let Err(error) = menu.popup(pet.as_ref().window()) {
        app.state::<AppState>()
            .record_event(&format!("contextmenu-popup-error:{error}"));
        return Err(error.to_string());
    }
    app.state::<AppState>().record_event("contextmenu-popup-ok");
    Ok(())
}

pub fn save_and_emit_prefs(app: &AppHandle, state: &AppState, prefs: &PetPrefs) -> PetPrefs {
    let normalized = normalize_prefs(prefs.clone());
    if let Ok(path) = prefs_path(app) {
        let _ = save_prefs_to_path(&path, &normalized);
    }
    if let Ok(mut guard) = state.prefs.lock() {
        *guard = normalized.clone();
    }
    let _ = app.emit_to("pet", "pet:prefs-changed", json!({ "prefs": normalized }));
    normalized
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn default_background_menu_lists_all_five_builtin_scenes() {
        assert_eq!(BACKGROUND_MENU_LABEL, "切换桌面背景");
        let list = default_backgrounds();
        let ids: Vec<&str> = list.iter().map(|bg| bg.id.as_str()).collect();
        assert_eq!(
            ids,
            vec![
                "creamDesk",
                "windowNook",
                "starryBalcony",
                "bambooGarden",
                "none"
            ]
        );
        assert!(list.iter().all(|bg| !bg.name.trim().is_empty()));
    }

    #[test]
    fn background_menu_id_prefix_is_parsed_safely() {
        assert_eq!(
            parse_background_menu_id("background_bambooGarden"),
            Some("bambooGarden")
        );
        assert_eq!(parse_background_menu_id("background_none"), Some("none"));
        assert_eq!(parse_background_menu_id("background_"), None);
        assert_eq!(parse_background_menu_id("background_BAD ID"), None);
        assert_eq!(parse_background_menu_id("species_cat"), None);
        assert_eq!(parse_background_menu_id("background_1bad"), None);
    }

    #[test]
    fn menu_state_default_serializes_backgrounds_camel_case() {
        let value = serde_json::to_value(MenuStateData::default()).unwrap();
        let backgrounds = value.get("backgrounds").and_then(|v| v.as_array()).unwrap();
        assert_eq!(backgrounds.len(), 5);
        assert_eq!(backgrounds[0].get("id").and_then(|v| v.as_str()), Some("creamDesk"));
        assert!(backgrounds[0].get("subtitle").is_some());
    }
}
