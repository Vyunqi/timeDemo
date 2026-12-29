(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.PomodoroSessionStorage = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const Core = (function () {
    if (typeof globalThis !== 'undefined' && globalThis.PomodoroCore) {
      return globalThis.PomodoroCore;
    }
    if (typeof require === 'function') {
      try {
        return require('./timer-core.js');
      } catch (error) {
        return null;
      }
    }
    return null;
  })();

  const SESSION_STORAGE_KEY = 'timeDemo.session.v1';
  const SCHEMA_VERSION = 1;
  const MAX_RESTORE_AGE_MS = 12 * 60 * 60 * 1000;
  const MODES = Core && Core.MODES ? Core.MODES : ['focus', 'shortBreak', 'longBreak'];
  const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
  const SESSION_ID_PATTERN = /^[A-Za-z0-9_:.-]{1,80}$/;

  function isFiniteNumber(value) {
    return typeof value === 'number' && isFinite(value);
  }

  function isPlainObject(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value);
  }

  function localDateKey(nowMs) {
    const date = new Date(isFiniteNumber(nowMs) ? nowMs : Date.now());
    if (Core && typeof Core.getLocalDateKey === 'function') {
      return Core.getLocalDateKey(date);
    }
    return (
      String(date.getFullYear()).padStart(4, '0') +
      '-' +
      String(date.getMonth() + 1).padStart(2, '0') +
      '-' +
      String(date.getDate()).padStart(2, '0')
    );
  }

  function isValidMode(mode) {
    return typeof mode === 'string' && MODES.indexOf(mode) !== -1;
  }

  function isValidSessionId(sessionId) {
    return typeof sessionId === 'string' && SESSION_ID_PATTERN.test(sessionId);
  }

  function createSessionId(nowMs, seq) {
    const stamp = isFiniteNumber(nowMs) ? Math.floor(nowMs) : Date.now();
    const safeSeq = isFiniteNumber(seq) && seq > 0 ? Math.floor(seq) : 1;
    return 's_' + stamp + '_' + safeSeq;
  }

  function createIdleRecord(settledSessionId, nowMs) {
    const settled = isValidSessionId(settledSessionId) ? settledSessionId : null;
    return {
      schemaVersion: SCHEMA_VERSION,
      sessionId: null,
      mode: null,
      status: 'idle',
      totalMs: 0,
      remainingMs: 0,
      endTimestamp: null,
      dateKey: null,
      savedAt: isFiniteNumber(nowMs) ? Math.floor(nowMs) : Date.now(),
      settledSessionId: settled,
    };
  }

  function normalizeRecord(raw) {
    if (!isPlainObject(raw)) {
      return null;
    }
    const sessionId = isValidSessionId(raw.sessionId) ? raw.sessionId : null;
    const mode = isValidMode(raw.mode) ? raw.mode : null;
    const status = raw.status === 'running' || raw.status === 'paused' ? raw.status : 'idle';
    const totalMs = isFiniteNumber(raw.totalMs) && raw.totalMs > 0 ? Math.floor(raw.totalMs) : 0;
    const remainingMs =
      isFiniteNumber(raw.remainingMs) && raw.remainingMs >= 0 ? Math.floor(raw.remainingMs) : 0;
    const endTimestamp =
      isFiniteNumber(raw.endTimestamp) && raw.endTimestamp > 0 ? Math.floor(raw.endTimestamp) : null;
    const dateKey =
      typeof raw.dateKey === 'string' && DATE_KEY_PATTERN.test(raw.dateKey) ? raw.dateKey : null;
    const savedAt = isFiniteNumber(raw.savedAt) && raw.savedAt >= 0 ? Math.floor(raw.savedAt) : 0;
    const settledSessionId = isValidSessionId(raw.settledSessionId) ? raw.settledSessionId : null;
    return {
      schemaVersion: SCHEMA_VERSION,
      sessionId: sessionId,
      mode: mode,
      status: status,
      totalMs: totalMs,
      remainingMs: Math.min(remainingMs, totalMs > 0 ? totalMs : remainingMs),
      endTimestamp: endTimestamp,
      dateKey: dateKey,
      savedAt: savedAt,
      settledSessionId: settledSessionId,
    };
  }

  function loadRecord(storage) {
    try {
      if (!storage || typeof storage.getItem !== 'function') {
        return null;
      }
      const rawText = storage.getItem(SESSION_STORAGE_KEY);
      if (typeof rawText !== 'string' || rawText.trim() === '') {
        return null;
      }
      let parsed;
      try {
        parsed = JSON.parse(rawText);
      } catch (error) {
        return null;
      }
      return normalizeRecord(parsed);
    } catch (error) {
      return null;
    }
  }

  function saveRecord(storage, record) {
    try {
      if (!storage || typeof storage.setItem !== 'function') {
        return false;
      }
      storage.setItem(SESSION_STORAGE_KEY, JSON.stringify(record));
      return true;
    } catch (error) {
      return false;
    }
  }

  function buildActiveRecord(state, sessionId, status, nowMs, existing) {
    const now = isFiniteNumber(nowMs) ? Math.floor(nowMs) : Date.now();
    const totalMs = isFiniteNumber(state.totalMs) && state.totalMs > 0
      ? Math.floor(state.totalMs)
      : isFiniteNumber(state.remainingMs) && state.remainingMs > 0
        ? Math.floor(state.remainingMs)
        : isFiniteNumber(state.durations && state.durations[state.mode]) && state.mode
          ? state.durations[state.mode] * 60000
          : 0;
    if (!(totalMs > 0) || !isValidMode(state.mode)) {
      return null;
    }
    const dateKey =
      existing && existing.sessionId === sessionId && existing.dateKey
        ? existing.dateKey
        : localDateKey(now);
    let remainingMs;
    let endTimestamp = null;
    if (status === 'running') {
      if (isFiniteNumber(state.endTimestamp) && state.endTimestamp > 0) {
        endTimestamp = Math.floor(state.endTimestamp);
        remainingMs = Math.max(0, Math.min(totalMs, endTimestamp - now));
      } else {
        remainingMs = Math.max(0, Math.min(totalMs, isFiniteNumber(state.remainingMs) ? Math.floor(state.remainingMs) : 0));
      }
    } else {
      remainingMs = Math.max(0, Math.min(totalMs, isFiniteNumber(state.remainingMs) ? Math.floor(state.remainingMs) : 0));
    }
    return {
      schemaVersion: SCHEMA_VERSION,
      sessionId: sessionId,
      mode: state.mode,
      status: status,
      totalMs: totalMs,
      remainingMs: remainingMs,
      endTimestamp: endTimestamp,
      dateKey: dateKey,
      savedAt: now,
      settledSessionId: existing && existing.settledSessionId ? existing.settledSessionId : null,
    };
  }

  function saveRunningSession(storage, state, sessionId, nowMs) {
    if (!isPlainObject(state) || state.status !== 'running' || !isValidSessionId(sessionId)) {
      return false;
    }
    const existing = loadRecord(storage);
    if (existing && existing.settledSessionId && existing.settledSessionId === sessionId) {
      return false;
    }
    const record = buildActiveRecord(state, sessionId, 'running', nowMs, existing);
    if (!record) {
      return false;
    }
    return saveRecord(storage, record);
  }

  function savePausedSession(storage, state, sessionId, nowMs) {
    if (!isPlainObject(state) || state.status !== 'paused' || !isValidSessionId(sessionId)) {
      return false;
    }
    const existing = loadRecord(storage);
    if (existing && existing.settledSessionId && existing.settledSessionId === sessionId) {
      return false;
    }
    const record = buildActiveRecord(state, sessionId, 'paused', nowMs, existing);
    if (!record) {
      return false;
    }
    return saveRecord(storage, record);
  }

  function clearActiveSession(storage, settledSessionId, nowMs) {
    let existing = null;
    try {
      existing = loadRecord(storage);
    } catch (error) {
      existing = null;
    }
    const settled =
      isValidSessionId(settledSessionId)
        ? settledSessionId
        : existing && isValidSessionId(existing.settledSessionId)
          ? existing.settledSessionId
          : null;
    return saveRecord(storage, createIdleRecord(settled, nowMs));
  }

  function buildBaseState(baseState, record, status) {
    return Object.assign({}, isPlainObject(baseState) ? baseState : {}, {
      mode: record.mode,
      status: status,
      totalMs: record.totalMs,
      remainingMs: Math.max(0, Math.min(record.totalMs, record.remainingMs)),
      endTimestamp: status === 'running' ? record.endTimestamp : null,
      completedMode: null,
      recommendedNextMode: null,
    });
  }

  function restoreOnLaunch(storage, baseState, nowMs) {
    const now = isFiniteNumber(nowMs) ? Math.floor(nowMs) : Date.now();
    const base = isPlainObject(baseState) ? baseState : {};
    const idleResult = function (kind) {
      return {
        state: base,
        restored: false,
        settled: false,
        kind: kind || 'idle',
        sessionId: null,
        completedMode: null,
        recommendedNextMode: null,
      };
    };

    const record = loadRecord(storage);
    if (!record || !record.sessionId) {
      return idleResult('none');
    }
    if (record.settledSessionId && record.settledSessionId === record.sessionId) {
      clearActiveSession(storage, record.sessionId, now);
      return idleResult('already-settled');
    }
    if (
      (record.status !== 'running' && record.status !== 'paused') ||
      !isValidMode(record.mode) ||
      !(record.totalMs > 0) ||
      !record.dateKey ||
      !isFiniteNumber(record.savedAt) ||
      record.savedAt <= 0
    ) {
      clearActiveSession(storage, record.sessionId, now);
      return idleResult('invalid');
    }

    const todayKey = localDateKey(now);
    const sameDay = record.dateKey === todayKey;
    const age = now - record.savedAt;

    if (record.status === 'paused') {
      const validPaused = sameDay && age >= 0 && age <= MAX_RESTORE_AGE_MS;
      if (!validPaused) {
        clearActiveSession(storage, record.sessionId, now);
        return idleResult('paused-stale');
      }
      const pausedState = buildBaseState(base, record, 'paused');
      pausedState.endTimestamp = null;
      return {
        state: pausedState,
        restored: true,
        settled: false,
        kind: 'paused',
        sessionId: record.sessionId,
        completedMode: null,
        recommendedNextMode: null,
      };
    }

    // status === 'running'
    if (!isFiniteNumber(record.endTimestamp) || record.endTimestamp <= 0) {
      clearActiveSession(storage, record.sessionId, now);
      return idleResult('invalid');
    }

    if (record.endTimestamp > now) {
      const runningState = buildBaseState(base, record, 'running');
      runningState.remainingMs = Math.max(0, Math.min(record.totalMs, record.endTimestamp - now));
      runningState.endTimestamp = record.endTimestamp;
      saveRunningSession(storage, runningState, record.sessionId, now);
      return {
        state: runningState,
        restored: true,
        settled: false,
        kind: 'running',
        sessionId: record.sessionId,
        completedMode: null,
        recommendedNextMode: null,
      };
    }

    // 已到期：仅同自然日且距到期 <= 12 小时且未结算过才自动补记
    const elapsedSinceExpiry = now - record.endTimestamp;
    const withinWindow = elapsedSinceExpiry >= 0 && elapsedSinceExpiry <= MAX_RESTORE_AGE_MS;
    const notSettled = record.sessionId !== record.settledSessionId;
    if (!sameDay || !withinWindow || !notSettled) {
      clearActiveSession(storage, record.sessionId, now);
      return idleResult('expired-stale');
    }

    const preState = buildBaseState(base, record, 'running');
    preState.remainingMs = 0;
    preState.endTimestamp = record.endTimestamp;
    let tickResult;
    try {
      tickResult = Core.tickTimer(preState, now);
    } catch (error) {
      clearActiveSession(storage, record.sessionId, now);
      return idleResult('settle-failed');
    }
    if (!tickResult || !tickResult.justCompleted || !tickResult.state || tickResult.state.status !== 'completed') {
      clearActiveSession(storage, record.sessionId, now);
      return idleResult('settle-failed');
    }

    // 先落盘 settledSessionId 并清除活动运行态，再交给上层发奖，保证幂等
    clearActiveSession(storage, record.sessionId, now);

    return {
      state: tickResult.state,
      restored: true,
      settled: true,
      kind: 'settled',
      sessionId: record.sessionId,
      completedMode: tickResult.completedMode,
      recommendedNextMode: tickResult.recommendedNextMode,
    };
  }

  return {
    SESSION_STORAGE_KEY: SESSION_STORAGE_KEY,
    STORAGE_KEY: SESSION_STORAGE_KEY,
    SCHEMA_VERSION: SCHEMA_VERSION,
    MAX_RESTORE_AGE_MS: MAX_RESTORE_AGE_MS,
    createSessionId: createSessionId,
    normalizeRecord: normalizeRecord,
    loadRecord: loadRecord,
    saveRecord: saveRecord,
    saveRunningSession: saveRunningSession,
    savePausedSession: savePausedSession,
    clearActiveSession: clearActiveSession,
    restoreOnLaunch: restoreOnLaunch,
  };
});
