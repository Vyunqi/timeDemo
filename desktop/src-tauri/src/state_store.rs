use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

pub const PREFS_SCHEMA_VERSION: u32 = 1;
pub const PREFS_LAYOUT_VERSION: u32 = 2;
pub const LEGACY_LAYOUT_VERSION: u32 = 1;
pub const PREFS_FILE_NAME: &str = "desktop-pet.json";
pub const CONFIG_DIR_ENV: &str = "TIMEDEMO_APP_CONFIG_DIR";

fn default_schema_version() -> u32 {
    PREFS_SCHEMA_VERSION
}

fn default_legacy_layout_version() -> u32 {
    LEGACY_LAYOUT_VERSION
}

fn default_display_mode() -> String {
    "capsule".to_string()
}

fn default_background_id() -> String {
    "creamDesk".to_string()
}

pub fn is_valid_background_id(value: &str) -> bool {
    let bytes = value.as_bytes();
    if bytes.is_empty() || bytes.len() > 24 {
        return false;
    }
    if !bytes[0].is_ascii_lowercase() {
        return false;
    }
    bytes[1..]
        .iter()
        .all(|b| b.is_ascii_alphanumeric() || *b == b'_' || *b == b'-')
}

fn default_true() -> bool {
    true
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PetPrefs {
    #[serde(default = "default_schema_version")]
    pub schema_version: u32,
    #[serde(default = "default_legacy_layout_version")]
    pub layout_version: u32,
    #[serde(default)]
    pub x: Option<i32>,
    #[serde(default)]
    pub y: Option<i32>,
    #[serde(default)]
    pub monitor_name: Option<String>,
    #[serde(default)]
    pub scale_factor: Option<f64>,
    #[serde(default)]
    pub docked_edge: Option<String>,
    #[serde(default = "default_display_mode")]
    pub display_mode: String,
    #[serde(default = "default_background_id")]
    pub background_id: String,
    #[serde(default = "default_true")]
    pub always_on_top: bool,
    #[serde(default)]
    pub position_locked: bool,
    #[serde(default)]
    pub visible: bool,
}

impl Default for PetPrefs {
    fn default() -> Self {
        Self {
            schema_version: PREFS_SCHEMA_VERSION,
            layout_version: PREFS_LAYOUT_VERSION,
            x: None,
            y: None,
            monitor_name: None,
            scale_factor: None,
            docked_edge: None,
            display_mode: default_display_mode(),
            background_id: default_background_id(),
            always_on_top: true,
            position_locked: false,
            visible: false,
        }
    }
}

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PetPrefsPatch {
    #[serde(default)]
    pub layout_version: Option<u32>,
    #[serde(default)]
    pub x: Option<i32>,
    #[serde(default)]
    pub y: Option<i32>,
    #[serde(default)]
    pub monitor_name: Option<String>,
    #[serde(default)]
    pub scale_factor: Option<f64>,
    #[serde(default)]
    pub docked_edge: Option<String>,
    #[serde(default)]
    pub display_mode: Option<String>,
    #[serde(default)]
    pub background_id: Option<String>,
    #[serde(default)]
    pub always_on_top: Option<bool>,
    #[serde(default)]
    pub position_locked: Option<bool>,
    #[serde(default)]
    pub visible: Option<bool>,
}

pub fn normalize_prefs(raw: PetPrefs) -> PetPrefs {
    let mut prefs = raw;
    prefs.schema_version = PREFS_SCHEMA_VERSION;
    if prefs.layout_version == 0 {
        prefs.layout_version = LEGACY_LAYOUT_VERSION;
    }
    prefs.display_mode = if prefs.display_mode == "hover" {
        "hover".to_string()
    } else {
        "capsule".to_string()
    };
    if !is_valid_background_id(&prefs.background_id) {
        prefs.background_id = default_background_id();
    }
    if let Some(scale) = prefs.scale_factor {
        if !scale.is_finite() || scale <= 0.0 {
            prefs.scale_factor = None;
        }
    }
    if let Some(edge) = &prefs.docked_edge {
        if !matches!(edge.as_str(), "taskbar" | "left" | "right" | "top") {
            prefs.docked_edge = None;
        }
    }
    if prefs.x.is_none() || prefs.y.is_none() {
        prefs.x = None;
        prefs.y = None;
        prefs.monitor_name = None;
        prefs.scale_factor = None;
        prefs.docked_edge = None;
    }
    prefs
}

pub fn apply_prefs_patch(prefs: &PetPrefs, patch: &PetPrefsPatch) -> PetPrefs {
    let mut next = prefs.clone();
    if let Some(value) = patch.layout_version {
        next.layout_version = value;
    }
    if let Some(value) = patch.x {
        next.x = Some(value);
    }
    if let Some(value) = patch.y {
        next.y = Some(value);
    }
    if let Some(value) = &patch.monitor_name {
        next.monitor_name = Some(value.clone());
    }
    if let Some(value) = patch.scale_factor {
        next.scale_factor = Some(value);
    }
    if let Some(value) = &patch.docked_edge {
        next.docked_edge = if value.is_empty() {
            None
        } else {
            Some(value.clone())
        };
    }
    if let Some(value) = &patch.display_mode {
        next.display_mode = value.clone();
    }
    if let Some(value) = &patch.background_id {
        next.background_id = value.clone();
    }
    if let Some(value) = patch.always_on_top {
        next.always_on_top = value;
    }
    if let Some(value) = patch.position_locked {
        next.position_locked = value;
    }
    if let Some(value) = patch.visible {
        next.visible = value;
    }
    normalize_prefs(next)
}

pub fn load_prefs_from_path(path: &Path) -> PetPrefs {
    let text = match fs::read_to_string(path) {
        Ok(value) => value,
        Err(_) => return PetPrefs::default(),
    };
    // 兼容 Windows 记事本/PowerShell 5.1 写入的 UTF-8 BOM
    let cleaned = text.trim_start_matches('\u{feff}');
    match serde_json::from_str::<PetPrefs>(cleaned) {
        Ok(prefs) => normalize_prefs(prefs),
        Err(_) => PetPrefs::default(),
    }
}

pub fn save_prefs_to_path(path: &Path, prefs: &PetPrefs) -> Result<(), String> {
    let normalized = normalize_prefs(prefs.clone());
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|error| format!("create config dir failed: {error}"))?;
    }
    let data = serde_json::to_vec_pretty(&normalized)
        .map_err(|error| format!("serialize prefs failed: {error}"))?;
    fs::write(path, data).map_err(|error| format!("write prefs failed: {error}"))?;
    Ok(())
}

pub fn config_dir(app: &AppHandle) -> Result<PathBuf, String> {
    if let Ok(override_dir) = std::env::var(CONFIG_DIR_ENV) {
        let trimmed = override_dir.trim();
        if !trimmed.is_empty() {
            return Ok(PathBuf::from(trimmed));
        }
    }
    app.path()
        .app_config_dir()
        .map_err(|error| format!("resolve app config dir failed: {error}"))
}

pub fn prefs_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(config_dir(app)?.join(PREFS_FILE_NAME))
}

pub fn ensure_prefs_file(app: &AppHandle) -> Result<(PathBuf, PetPrefs), String> {
    let path = prefs_path(app)?;
    let mut prefs = load_prefs_from_path(&path);
    if !path.exists() {
        prefs = normalize_prefs(prefs);
        save_prefs_to_path(&path, &prefs)?;
    }
    Ok((path, prefs))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temp_path(name: &str) -> PathBuf {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        std::env::temp_dir().join(format!(
            "timedemo-desktop-test-{}-{}-{}",
            std::process::id(),
            stamp,
            name
        ))
    }

    #[test]
    fn defaults_are_safe() {
        let prefs = PetPrefs::default();
        assert_eq!(prefs.schema_version, 1);
        assert_eq!(prefs.layout_version, 2);
        assert_eq!(prefs.display_mode, "capsule");
        assert_eq!(prefs.background_id, "creamDesk");
        assert!(prefs.always_on_top);
        assert!(!prefs.position_locked);
        assert!(!prefs.visible);
        assert!(prefs.x.is_none());
    }

    #[test]
    fn missing_or_corrupt_file_falls_back_to_defaults() {
        let path = temp_path("corrupt");
        let missing = load_prefs_from_path(&path);
        assert_eq!(missing, PetPrefs::default());
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(&path, "{not valid json").unwrap();
        let corrupt = load_prefs_from_path(&path);
        assert_eq!(corrupt, PetPrefs::default());
        let _ = fs::remove_file(&path);
        let _ = fs::remove_dir_all(path.parent().unwrap());
    }

    #[test]
    fn accepts_utf8_bom_prefs_file() {
        let path = temp_path("bom");
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        let body = "\u{feff}{\"schemaVersion\":1,\"displayMode\":\"hover\",\"positionLocked\":true,\"alwaysOnTop\":true}";
        fs::write(&path, body).unwrap();
        let loaded = load_prefs_from_path(&path);
        assert_eq!(loaded.display_mode, "hover");
        assert!(loaded.position_locked);
        assert!(loaded.always_on_top);
        let _ = fs::remove_file(&path);
        let _ = fs::remove_dir_all(path.parent().unwrap());
    }

    #[test]
    fn save_and_load_roundtrip_camel_case_json() {
        let path = temp_path("roundtrip").join("desktop-pet.json");
        let mut prefs = PetPrefs::default();
        prefs.x = Some(1680);
        prefs.y = Some(844);
        prefs.monitor_name = Some("\\\\.\\DISPLAY1".to_string());
        prefs.scale_factor = Some(1.0);
        prefs.docked_edge = Some("taskbar".to_string());
        prefs.display_mode = "hover".to_string();
        prefs.always_on_top = false;
        prefs.position_locked = true;
        prefs.visible = true;
        save_prefs_to_path(&path, &prefs).unwrap();
        let text = fs::read_to_string(&path).unwrap();
        assert!(text.contains("\"displayMode\""));
        assert!(text.contains("\"alwaysOnTop\""));
        assert!(text.contains("\"positionLocked\""));
        assert!(text.contains("\"monitorName\""));
        assert!(text.contains("\"backgroundId\""));
        assert!(text.contains("\"layoutVersion\": 2"));
        let loaded = load_prefs_from_path(&path);
        assert_eq!(loaded, prefs);
        let _ = fs::remove_file(&path);
        let _ = fs::remove_dir_all(path.parent().unwrap());
    }

    #[test]
    fn normalize_rejects_bad_mode_scale_and_orphan_position() {
        let mut prefs = PetPrefs::default();
        prefs.display_mode = "weird".to_string();
        prefs.scale_factor = Some(-2.0);
        prefs.x = Some(10);
        prefs.y = None;
        let normalized = normalize_prefs(prefs);
        assert_eq!(normalized.display_mode, "capsule");
        assert!(normalized.scale_factor.is_none());
        assert!(normalized.x.is_none());
        assert!(normalized.y.is_none());
    }

    #[test]
    fn background_id_defaults_and_normalizes_invalid_values() {
        assert!(is_valid_background_id("creamDesk"));
        assert!(is_valid_background_id("bambooGarden"));
        assert!(is_valid_background_id("a"));
        assert!(is_valid_background_id("a1_-B"));
        assert!(!is_valid_background_id(""));
        assert!(!is_valid_background_id("CreamDesk"));
        assert!(!is_valid_background_id("1cream"));
        assert!(!is_valid_background_id("bad id"));
        assert!(!is_valid_background_id("abcdefghijklmnopqrstuvwxyz"));

        let mut prefs = PetPrefs::default();
        prefs.background_id = "not valid!".to_string();
        let normalized = normalize_prefs(prefs);
        assert_eq!(normalized.background_id, "creamDesk");

        let legacy = "{\"schemaVersion\":1,\"displayMode\":\"capsule\"}";
        let parsed: PetPrefs = serde_json::from_str(legacy).unwrap();
        assert_eq!(parsed.background_id, "creamDesk");
        // 旧文件缺 layoutVersion 时按 legacy=1 读取，留给启动迁移逻辑处理
        assert_eq!(parsed.layout_version, 1);
    }

    #[test]
    fn legacy_layout_version_is_loaded_and_preserved_until_migration() {
        let legacy = "{\"schemaVersion\":1,\"layoutVersion\":1,\"x\":1700,\"y\":860,\"scaleFactor\":1.0,\"dockedEdge\":\"taskbar\",\"backgroundId\":\"bambooGarden\",\"displayMode\":\"hover\",\"alwaysOnTop\":false,\"positionLocked\":true}";
        let loaded: PetPrefs = serde_json::from_str(legacy).unwrap();
        let normalized = normalize_prefs(loaded);
        assert_eq!(normalized.layout_version, 1, "normalize 不应在迁移前擅自升级 layoutVersion");
        assert_eq!(normalized.x, Some(1700));
        assert_eq!(normalized.background_id, "bambooGarden");
        assert_eq!(normalized.display_mode, "hover");
        assert!(!normalized.always_on_top);
        assert!(normalized.position_locked);
        // 迁移后写盘应保留 layoutVersion=2 与全部偏好
        let mut migrated = normalized.clone();
        migrated.layout_version = 2;
        migrated.x = Some(1636);
        migrated.y = Some(928);
        let path = temp_path("legacy-migrated").join("desktop-pet.json");
        save_prefs_to_path(&path, &migrated).unwrap();
        let reloaded = load_prefs_from_path(&path);
        assert_eq!(reloaded.layout_version, 2);
        assert_eq!(reloaded.x, Some(1636));
        assert_eq!(reloaded.y, Some(928));
        assert_eq!(reloaded.background_id, "bambooGarden");
        assert_eq!(reloaded.display_mode, "hover");
        let _ = fs::remove_file(&path);
        let _ = fs::remove_dir_all(path.parent().unwrap());
    }

    #[test]
    fn patch_updates_background_id_and_persists() {
        let base = PetPrefs::default();
        let patch = PetPrefsPatch {
            background_id: Some("starryBalcony".to_string()),
            ..Default::default()
        };
        let next = apply_prefs_patch(&base, &patch);
        assert_eq!(next.background_id, "starryBalcony");

        let invalid = PetPrefsPatch {
            background_id: Some("BAD ID".to_string()),
            ..Default::default()
        };
        assert_eq!(
            apply_prefs_patch(&base, &invalid).background_id,
            "creamDesk"
        );
    }

    #[test]
    fn patch_updates_only_present_fields() {
        let base = PetPrefs::default();
        let patch = PetPrefsPatch {
            display_mode: Some("hover".to_string()),
            position_locked: Some(true),
            ..Default::default()
        };
        let next = apply_prefs_patch(&base, &patch);
        assert_eq!(next.display_mode, "hover");
        assert!(next.position_locked);
        assert!(next.always_on_top);
        assert!(!next.visible);
    }
}
