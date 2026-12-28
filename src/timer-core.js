(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.PomodoroCore = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const MODES = Object.freeze(['focus', 'shortBreak', 'longBreak']);
  const STATUSES = Object.freeze(['idle', 'running', 'paused', 'completed']);
  const DEFAULT_DURATIONS = Object.freeze({ focus: 25, shortBreak: 5, longBreak: 15 });
  const DURATION_LIMITS = Object.freeze({
    focus: Object.freeze([1, 90]),
    shortBreak: Object.freeze([1, 60]),
    longBreak: Object.freeze([1, 90]),
  });
  const CYCLE_TARGET = 4;
  const MS_PER_SECOND = 1000;
  const MS_PER_MINUTE = 60 * MS_PER_SECOND;
  const MODE_LABELS = Object.freeze({ focus: '专注', shortBreak: '短休息', longBreak: '长休息' });
  const RUNNING_TITLE_LABELS = Object.freeze({ focus: '专注中', shortBreak: '短休息', longBreak: '长休息' });

  function isValidMode(mode) {
    return MODES.indexOf(mode) !== -1;
  }

  function normalizeCount(value) {
    return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : 0;
  }

  function normalizeDurations(durations) {
    const validation = validateDurations(durations);
    if (validation.valid) {
      return {
        focus: durations.focus,
        shortBreak: durations.shortBreak,
        longBreak: durations.longBreak,
      };
    }
    return {
      focus: DEFAULT_DURATIONS.focus,
      shortBreak: DEFAULT_DURATIONS.shortBreak,
      longBreak: DEFAULT_DURATIONS.longBreak,
    };
  }

  function validateDurations(durations) {
    const errors = {};
    const source = durations && typeof durations === 'object' ? durations : {};
    MODES.forEach(function (mode) {
      const value = source[mode];
      const limits = DURATION_LIMITS[mode];
      const min = limits[0];
      const max = limits[1];
      const isInteger = typeof value === 'number' && isFinite(value) && Number.isInteger(value);
      if (!isInteger || value < min || value > max) {
        errors[mode] = '请输入 ' + min + '–' + max + ' 之间的整数';
      }
    });
    return { valid: Object.keys(errors).length === 0, errors: errors };
  }

  function createInitialState(options) {
    const opts = options && typeof options === 'object' ? options : {};
    const durations = normalizeDurations(opts.durations);
    const mode = isValidMode(opts.mode) ? opts.mode : 'focus';
    const totalMs = durations[mode] * MS_PER_MINUTE;
    const todayCompletedCount = normalizeCount(opts.todayCompletedCount);
    let cycleCount = normalizeCount(opts.cycleCount);
    if (cycleCount > CYCLE_TARGET) {
      cycleCount = CYCLE_TARGET;
    }
    return {
      mode: mode,
      status: 'idle',
      durations: durations,
      remainingMs: totalMs,
      totalMs: totalMs,
      endTimestamp: null,
      todayCompletedCount: todayCompletedCount,
      cycleCount: cycleCount,
      soundEnabled: typeof opts.soundEnabled === 'boolean' ? opts.soundEnabled : true,
      notificationsEnabled: typeof opts.notificationsEnabled === 'boolean' ? opts.notificationsEnabled : false,
      completedMode: null,
      recommendedNextMode: null,
    };
  }

  function startTimer(state, nowMs) {
    if (!state) {
      return state;
    }
    if (state.status !== 'idle' && state.status !== 'paused') {
      return state;
    }
    const now = typeof nowMs === 'number' && isFinite(nowMs) ? nowMs : Date.now();
    const remaining = Math.max(0, state.remainingMs);
    return Object.assign({}, state, {
      status: 'running',
      remainingMs: remaining,
      endTimestamp: now + remaining,
      completedMode: null,
      recommendedNextMode: null,
    });
  }

  function pauseTimer(state, nowMs) {
    if (!state || state.status !== 'running') {
      return state;
    }
    const now = typeof nowMs === 'number' && isFinite(nowMs) ? nowMs : Date.now();
    const rawRemaining = typeof state.endTimestamp === 'number'
      ? state.endTimestamp - now
      : state.remainingMs;
    if (rawRemaining <= 0) {
      return settleCompletion(Object.assign({}, state, { remainingMs: 0, endTimestamp: null })).state;
    }
    const totalMs = state.totalMs > 0 ? state.totalMs : rawRemaining;
    return Object.assign({}, state, {
      status: 'paused',
      remainingMs: Math.min(rawRemaining, totalMs),
      endTimestamp: null,
    });
  }

  function settleCompletion(state) {
    const completedMode = state.mode;
    let todayCompletedCount = normalizeCount(state.todayCompletedCount);
    let cycleCount = normalizeCount(state.cycleCount);
    let recommendedNextMode;

    if (completedMode === 'focus') {
      todayCompletedCount += 1;
      cycleCount = (cycleCount % CYCLE_TARGET) + 1;
      recommendedNextMode = cycleCount >= CYCLE_TARGET ? 'longBreak' : 'shortBreak';
    } else if (completedMode === 'longBreak') {
      cycleCount = 0;
      recommendedNextMode = 'focus';
    } else {
      recommendedNextMode = 'focus';
    }

    const nextState = Object.assign({}, state, {
      status: 'completed',
      remainingMs: 0,
      endTimestamp: null,
      todayCompletedCount: todayCompletedCount,
      cycleCount: cycleCount,
      completedMode: completedMode,
      recommendedNextMode: recommendedNextMode,
    });

    return {
      state: nextState,
      justCompleted: true,
      completedMode: completedMode,
      recommendedNextMode: recommendedNextMode,
    };
  }

  function tickTimer(state, nowMs) {
    if (!state || state.status !== 'running') {
      return {
        state: state,
        justCompleted: false,
        completedMode: null,
        recommendedNextMode: null,
      };
    }
    const now = typeof nowMs === 'number' && isFinite(nowMs) ? nowMs : Date.now();
    let remaining = typeof state.endTimestamp === 'number'
      ? state.endTimestamp - now
      : state.remainingMs;
    if (typeof remaining !== 'number' || !isFinite(remaining)) {
      remaining = state.remainingMs;
    }
    if (remaining > 0) {
      const totalMs = state.totalMs > 0 ? state.totalMs : remaining;
      if (remaining > totalMs) {
        remaining = totalMs;
      }
      return {
        state: Object.assign({}, state, { remainingMs: remaining }),
        justCompleted: false,
        completedMode: null,
        recommendedNextMode: null,
      };
    }
    return settleCompletion(Object.assign({}, state, { remainingMs: 0, endTimestamp: null }));
  }

  function toIdleMode(state, mode, extra) {
    const totalMs = state.durations[mode] * MS_PER_MINUTE;
    return Object.assign({}, state, {
      mode: mode,
      status: 'idle',
      remainingMs: totalMs,
      totalMs: totalMs,
      endTimestamp: null,
      completedMode: null,
      recommendedNextMode: null,
    }, extra || {});
  }

  function resetTimer(state) {
    if (!state) {
      return state;
    }
    return toIdleMode(state, state.mode);
  }

  function skipPhase(state) {
    if (!state) {
      return state;
    }
    if (state.mode === 'focus') {
      const target = state.cycleCount >= CYCLE_TARGET ? 'longBreak' : 'shortBreak';
      return toIdleMode(state, target);
    }
    if (state.mode === 'longBreak') {
      return toIdleMode(state, 'focus', { cycleCount: 0 });
    }
    return toIdleMode(state, 'focus');
  }

  function switchMode(state, targetMode) {
    if (!state || !isValidMode(targetMode)) {
      return state;
    }
    return toIdleMode(state, targetMode);
  }

  function needsModeSwitchConfirm(state, targetMode) {
    if (!state || !isValidMode(targetMode)) {
      return false;
    }
    if (targetMode === state.mode) {
      return false;
    }
    return state.status === 'running' || state.status === 'paused';
  }

  function applySettings(state, nextSettings) {
    if (!state) {
      return { state: state, appliedImmediately: false, valid: false, errors: {} };
    }
    const next = nextSettings && typeof nextSettings === 'object' ? nextSettings : {};
    const mergedDurations = {
      focus: state.durations.focus,
      shortBreak: state.durations.shortBreak,
      longBreak: state.durations.longBreak,
    };
    if (next.durations && typeof next.durations === 'object') {
      MODES.forEach(function (mode) {
        if (Object.prototype.hasOwnProperty.call(next.durations, mode)) {
          mergedDurations[mode] = next.durations[mode];
        }
      });
    }
    const validation = validateDurations(mergedDurations);
    if (!validation.valid) {
      return { state: state, appliedImmediately: false, valid: false, errors: validation.errors };
    }

    const durations = {
      focus: mergedDurations.focus,
      shortBreak: mergedDurations.shortBreak,
      longBreak: mergedDurations.longBreak,
    };
    let nextState = Object.assign({}, state, {
      durations: durations,
      soundEnabled: typeof next.soundEnabled === 'boolean' ? next.soundEnabled : state.soundEnabled,
      notificationsEnabled: typeof next.notificationsEnabled === 'boolean'
        ? next.notificationsEnabled
        : state.notificationsEnabled,
    });
    let appliedImmediately = false;
    if (state.status === 'idle') {
      const totalMs = durations[state.mode] * MS_PER_MINUTE;
      nextState = Object.assign({}, nextState, {
        remainingMs: totalMs,
        totalMs: totalMs,
        endTimestamp: null,
      });
      appliedImmediately = true;
    }
    return { state: nextState, appliedImmediately: appliedImmediately, valid: true, errors: {} };
  }

  function formatTime(remainingMs) {
    const safeMs = typeof remainingMs === 'number' && isFinite(remainingMs)
      ? Math.max(0, remainingMs)
      : 0;
    const totalSeconds = Math.ceil(safeMs / MS_PER_SECOND);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return String(minutes).padStart(2, '0') + ':' + String(seconds).padStart(2, '0');
  }

  function formatDocumentTitle(state) {
    const appName = '番茄闹钟';
    if (!state || typeof state !== 'object') {
      return appName;
    }
    const mode = isValidMode(state.mode) ? state.mode : 'focus';
    if (state.status === 'idle') {
      return appName;
    }
    const time = formatTime(state.remainingMs);
    if (state.status === 'running') {
      return time + ' ' + RUNNING_TITLE_LABELS[mode] + ' · ' + appName;
    }
    if (state.status === 'paused') {
      return '已暂停 ' + time + ' · ' + appName;
    }
    if (state.status === 'completed') {
      return '时间到！' + MODE_LABELS[mode] + '完成 · ' + appName;
    }
    return appName;
  }

  function getRecommendedNextMode(completedMode, cycleCount) {
    if (completedMode === 'focus') {
      return cycleCount >= CYCLE_TARGET ? 'longBreak' : 'shortBreak';
    }
    return 'focus';
  }

  function getLocalDateKey(date) {
    let resolved;
    if (date instanceof Date) {
      resolved = date;
    } else if (date === undefined || date === null) {
      resolved = new Date();
    } else {
      resolved = new Date(date);
    }
    if (!(resolved instanceof Date) || isNaN(resolved.getTime())) {
      resolved = new Date();
    }
    const year = String(resolved.getFullYear()).padStart(4, '0');
    const month = String(resolved.getMonth() + 1).padStart(2, '0');
    const day = String(resolved.getDate()).padStart(2, '0');
    return year + '-' + month + '-' + day;
  }

  return {
    MODES: MODES,
    STATUSES: STATUSES,
    DEFAULT_DURATIONS: DEFAULT_DURATIONS,
    DURATION_LIMITS: DURATION_LIMITS,
    CYCLE_TARGET: CYCLE_TARGET,
    MODE_LABELS: MODE_LABELS,
    createInitialState: createInitialState,
    startTimer: startTimer,
    pauseTimer: pauseTimer,
    tickTimer: tickTimer,
    resetTimer: resetTimer,
    skipPhase: skipPhase,
    switchMode: switchMode,
    needsModeSwitchConfirm: needsModeSwitchConfirm,
    applySettings: applySettings,
    validateDurations: validateDurations,
    formatTime: formatTime,
    formatDocumentTitle: formatDocumentTitle,
    getRecommendedNextMode: getRecommendedNextMode,
    getLocalDateKey: getLocalDateKey,
  };
});
