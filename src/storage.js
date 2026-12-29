(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.PomodoroStorage = api;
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

  const STORAGE_KEY = 'timeDemo.pomodoro.v1';
  const MODES = Core && Core.MODES ? Core.MODES : ['focus', 'shortBreak', 'longBreak'];
  const CYCLE_TARGET = Core && typeof Core.CYCLE_TARGET === 'number' ? Core.CYCLE_TARGET : 4;
  const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

  function getDefaultDurations() {
    if (Core && Core.DEFAULT_DURATIONS) {
      return {
        focus: Core.DEFAULT_DURATIONS.focus,
        shortBreak: Core.DEFAULT_DURATIONS.shortBreak,
        longBreak: Core.DEFAULT_DURATIONS.longBreak,
      };
    }
    return { focus: 25, shortBreak: 5, longBreak: 15 };
  }

  function localDateKey(date) {
    if (Core && typeof Core.getLocalDateKey === 'function') {
      return Core.getLocalDateKey(date);
    }
    const candidate = date instanceof Date ? date : new Date(date === undefined || date === null ? Date.now() : date);
    const safe = isNaN(candidate.getTime()) ? new Date() : candidate;
    return String(safe.getFullYear()).padStart(4, '0') + '-' +
      String(safe.getMonth() + 1).padStart(2, '0') + '-' +
      String(safe.getDate()).padStart(2, '0');
  }

  function isValidDurations(durations) {
    if (Core && typeof Core.validateDurations === 'function') {
      return Core.validateDurations(durations).valid;
    }
    if (!durations || typeof durations !== 'object') {
      return false;
    }
    return MODES.every(function (mode) {
      const value = durations[mode];
      const max = mode === 'shortBreak' ? 60 : 90;
      return typeof value === 'number' && isFinite(value) && Number.isInteger(value) && value >= 1 && value <= max;
    });
  }

  function pickDurations(durations) {
    if (isValidDurations(durations)) {
      return {
        focus: durations.focus,
        shortBreak: durations.shortBreak,
        longBreak: durations.longBreak,
      };
    }
    return getDefaultDurations();
  }

  function createDefaultSnapshot(nowDate) {
    return {
      date: localDateKey(nowDate),
      todayCompletedCount: 0,
      cycleCount: 0,
      soundEnabled: true,
      notificationsEnabled: false,
      durations: getDefaultDurations(),
    };
  }

  function normalizeStoredSnapshot(raw, nowDate) {
    const todayKey = localDateKey(nowDate);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return createDefaultSnapshot(nowDate);
    }
    const sameDay = typeof raw.date === 'string' && raw.date === todayKey;
    let todayCompletedCount = 0;
    let cycleCount = 0;
    if (sameDay) {
      if (typeof raw.todayCompletedCount === 'number' && Number.isInteger(raw.todayCompletedCount) && raw.todayCompletedCount >= 0) {
        todayCompletedCount = raw.todayCompletedCount;
      }
      if (typeof raw.cycleCount === 'number' && Number.isInteger(raw.cycleCount) && raw.cycleCount >= 0 && raw.cycleCount <= CYCLE_TARGET) {
        cycleCount = raw.cycleCount;
      }
    }
    return {
      date: todayKey,
      todayCompletedCount: todayCompletedCount,
      cycleCount: cycleCount,
      soundEnabled: typeof raw.soundEnabled === 'boolean' ? raw.soundEnabled : true,
      notificationsEnabled: typeof raw.notificationsEnabled === 'boolean' ? raw.notificationsEnabled : false,
      durations: pickDurations(raw.durations),
    };
  }

  function serializeSnapshot(snapshot, nowDate) {
    const source = snapshot && typeof snapshot === 'object' ? snapshot : {};
    let dateKey;
    if (source.date instanceof Date) {
      dateKey = localDateKey(source.date);
    } else if (typeof source.date === 'string' && DATE_KEY_PATTERN.test(source.date)) {
      dateKey = source.date;
    } else {
      dateKey = localDateKey(nowDate);
    }
    const todayCompletedCount = typeof source.todayCompletedCount === 'number' &&
      Number.isInteger(source.todayCompletedCount) && source.todayCompletedCount >= 0
      ? source.todayCompletedCount
      : 0;
    let cycleCount = typeof source.cycleCount === 'number' &&
      Number.isInteger(source.cycleCount) && source.cycleCount >= 0
      ? source.cycleCount
      : 0;
    if (cycleCount > CYCLE_TARGET) {
      cycleCount = CYCLE_TARGET;
    }
    return {
      date: dateKey,
      todayCompletedCount: todayCompletedCount,
      cycleCount: cycleCount,
      soundEnabled: typeof source.soundEnabled === 'boolean' ? source.soundEnabled : true,
      notificationsEnabled: typeof source.notificationsEnabled === 'boolean' ? source.notificationsEnabled : false,
      durations: pickDurations(source.durations),
    };
  }

  function loadPersistedState(storage, nowDate) {
    const now = nowDate === undefined ? new Date() : nowDate;
    let rawText = null;
    try {
      if (!storage || typeof storage.getItem !== 'function') {
        return createDefaultSnapshot(now);
      }
      rawText = storage.getItem(STORAGE_KEY);
    } catch (error) {
      return createDefaultSnapshot(now);
    }
    if (typeof rawText !== 'string' || rawText.trim() === '') {
      return createDefaultSnapshot(now);
    }
    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch (error) {
      return createDefaultSnapshot(now);
    }
    return normalizeStoredSnapshot(parsed, now);
  }

  function savePersistedState(storage, snapshot) {
    try {
      if (!storage || typeof storage.setItem !== 'function') {
        return false;
      }
      const payload = serializeSnapshot(snapshot, new Date());
      storage.setItem(STORAGE_KEY, JSON.stringify(payload));
      return true;
    } catch (error) {
      return false;
    }
  }

  return {
    STORAGE_KEY: STORAGE_KEY,
    loadPersistedState: loadPersistedState,
    savePersistedState: savePersistedState,
  };
});
