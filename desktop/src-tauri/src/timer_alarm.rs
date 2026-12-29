use crate::AppState;
use serde::Serialize;
use std::sync::Mutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager, State};

#[derive(Default)]
pub struct AlarmState {
    inner: Mutex<AlarmBook>,
}

impl AlarmState {
    pub fn new() -> Self {
        Self {
            inner: Mutex::new(AlarmBook::default()),
        }
    }
}

#[derive(Default, Debug, Clone, PartialEq)]
pub struct AlarmBook {
    pub generation: u64,
    pub active: bool,
    pub token: String,
    pub end_at_ms: u64,
}

impl AlarmBook {
    pub fn arm(&mut self, end_at_ms: u64, token: &str) -> u64 {
        self.generation = self.generation.wrapping_add(1);
        self.active = true;
        self.token = token.to_string();
        self.end_at_ms = end_at_ms;
        self.generation
    }

    pub fn cancel(&mut self) -> u64 {
        self.generation = self.generation.wrapping_add(1);
        self.active = false;
        self.token.clear();
        self.end_at_ms = 0;
        self.generation
    }

    pub fn is_current(&self, generation: u64) -> bool {
        self.active && self.generation == generation
    }

    pub fn take_if_current(&mut self, generation: u64) -> Option<(String, u64)> {
        if !self.is_current(generation) {
            return None;
        }
        self.active = false;
        Some((self.token.clone(), self.end_at_ms))
    }
}

pub fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or(0)
}

pub fn remaining_delay_ms(now: u64, end_at_ms: u64) -> u64 {
    end_at_ms.saturating_sub(now)
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AlarmPayload {
    pub session_id: String,
    pub token: String,
    pub end_at_ms: u64,
    pub fired_at_ms: u64,
}

#[tauri::command(rename_all = "camelCase")]
pub fn arm_completion_alarm(
    app: AppHandle,
    end_at_ms: u64,
    token: String,
) -> Result<(), String> {
    schedule_alarm(app, end_at_ms, token)
}

pub fn schedule_alarm(
    app: AppHandle,
    end_at_ms: u64,
    token: String,
) -> Result<(), String> {
    if end_at_ms == 0 {
        return Err("invalid-end-at".to_string());
    }
    if token.trim().is_empty() {
        return Err("empty-token".to_string());
    }
    let state = app.state::<AppState>();
    let generation = {
        let mut book = state
            .alarm
            .inner
            .lock()
            .map_err(|_| "alarm-lock-poisoned".to_string())?;
        book.arm(end_at_ms, &token)
    };
    let delay = remaining_delay_ms(now_ms(), end_at_ms);
    let app_handle = app.clone();
    tauri::async_runtime::spawn(async move {
        if delay > 0 {
            tokio::time::sleep(Duration::from_millis(delay)).await;
        } else {
            tokio::task::yield_now().await;
        }
        let payload = {
            let state_ref = app_handle.state::<AppState>();
            let taken = match state_ref.alarm.inner.lock() {
                Ok(mut book) => book.take_if_current(generation).map(|(token, end)| AlarmPayload {
                    session_id: end.to_string(),
                    token,
                    end_at_ms: end,
                    fired_at_ms: now_ms(),
                }),
                Err(_) => None,
            };
            taken
        };
        if let Some(payload) = payload {
            let _ = app_handle.emit_to("main", "host:alarm", payload);
        }
    });
    Ok(())
}

#[tauri::command]
pub fn cancel_completion_alarm(state: State<'_, AppState>) -> Result<(), String> {
    let mut book = state
        .alarm
        .inner
        .lock()
        .map_err(|_| "alarm-lock-poisoned".to_string())?;
    book.cancel();
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn arm_cancel_invalidates_old_generation() {
        let mut book = AlarmBook::default();
        let g1 = book.arm(1000, "focus:1000");
        assert!(book.is_current(g1));
        let g2 = book.arm(2000, "focus:2000");
        assert_ne!(g1, g2);
        assert!(!book.is_current(g1));
        assert_eq!(book.take_if_current(g1), None);
        assert_eq!(
            book.take_if_current(g2),
            Some(("focus:2000".to_string(), 2000))
        );
        assert!(!book.is_current(g2));
    }

    #[test]
    fn cancel_prevents_firing() {
        let mut book = AlarmBook::default();
        let g = book.arm(5000, "shortBreak:5000");
        let g_cancel = book.cancel();
        assert_ne!(g, g_cancel);
        assert!(!book.is_current(g));
        assert_eq!(book.take_if_current(g), None);
        assert_eq!(book.take_if_current(g_cancel), None);
    }

    #[test]
    fn delay_is_saturating() {
        assert_eq!(remaining_delay_ms(1000, 1500), 500);
        assert_eq!(remaining_delay_ms(2000, 1500), 0);
        assert_eq!(remaining_delay_ms(0, 0), 0);
    }

    #[test]
    fn rearm_replaces_token_and_end() {
        let mut book = AlarmBook::default();
        let _ = book.arm(1000, "focus:1000");
        let g = book.arm(1500, "shortBreak:1500");
        let taken = book.take_if_current(g).unwrap();
        assert_eq!(taken.0, "shortBreak:1500");
        assert_eq!(taken.1, 1500);
    }
}
