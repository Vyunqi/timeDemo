(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.PomodoroStandby = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* ======================================================================
     常量与文案（零依赖、无 DOM、可在 Node 直接 require 单测）
     ====================================================================== */

  const STANDBY_STORAGE_KEY = 'timeDemo.standby.v1';
  const SCHEMA_VERSION = 1;
  const THEMES = Object.freeze(['night', 'cream']);
  const DEFAULT_THEME = 'night';
  const MODES = Object.freeze(['focus', 'shortBreak', 'longBreak']);
  const STATUSES = Object.freeze(['idle', 'running', 'paused', 'completed']);
  const SPECIES_IDS = Object.freeze(['cat', 'dog', 'redPanda', 'penguin']);
  const WAKE_LOCK_STATES = Object.freeze([
    'unsupported',
    'idle',
    'requesting',
    'active',
    'released',
    'denied',
  ]);
  const DRIFT_INTERVAL_MS = 60000;
  const CONTROLS_AUTO_HIDE_MS = 4000;
  const SKIP_CONFIRM_TIMEOUT_MS = 5000;
  const MAX_WAKE_RETRIES = 2;
  const STAGE_LOGICAL_HEIGHT = 36;
  const SPRITE_SIZE = 24;
  const DOCK_RESERVE_PX = 54;

  /* 确定性 9 点防烧屏轨迹（严格 |dx| <= 2 && |dy| <= 2） */
  const DRIFT_POINTS = Object.freeze([
    Object.freeze([0, 0]),
    Object.freeze([1, 1]),
    Object.freeze([2, 0]),
    Object.freeze([1, -1]),
    Object.freeze([0, -2]),
    Object.freeze([-1, -1]),
    Object.freeze([-2, 0]),
    Object.freeze([-1, 1]),
    Object.freeze([0, 2]),
  ]);

  /* 夜间三态主题色（供 meta theme-color 同步；严禁纯黑） */
  const NIGHT_THEME_COLORS = Object.freeze({
    focus: '#1B1614',
    shortBreak: '#151B18',
    longBreak: '#151920',
  });

  /* 夜间书桌 14 键低眩光映射（独立于 PomodoroPetPixels.DESK_THEMES，绝不修改既有三态） */
  const NIGHT_DESK_THEMES = Object.freeze({
    focus: Object.freeze({
      wall: '#241D1A',
      win: '#2E2521',
      mullion: '#3D312B',
      desk: '#4E392E',
      edge: '#3B2A21',
      shine: '#61483A',
      pot: '#9E5E44',
      potRim: '#3A251D',
      leaf: '#5A9362',
      book1: '#B85A4A',
      book2: '#C79F5B',
      page: '#E8DDD0',
      shadow: 'rgba(20, 14, 11, 0.42)',
      lampGlow: 'rgba(246, 196, 83, 0.16)',
    }),
    shortBreak: Object.freeze({
      wall: '#1C2521',
      win: '#23302A',
      mullion: '#2E3E37',
      desk: '#33453B',
      edge: '#26352D',
      shine: '#41574B',
      pot: '#98664B',
      potRim: '#2B352F',
      leaf: '#4C8E69',
      book1: '#46886C',
      book2: '#BFA060',
      page: '#E2EBE5',
      shadow: 'rgba(14, 22, 18, 0.42)',
      lampGlow: 'rgba(110, 206, 162, 0.14)',
    }),
    longBreak: Object.freeze({
      wall: '#1C222B',
      win: '#242D3A',
      mullion: '#303C4D',
      desk: '#333F52',
      edge: '#263040',
      shine: '#425166',
      pot: '#876050',
      potRim: '#2B333F',
      leaf: '#558474',
      book1: '#5277AA',
      book2: '#B89B64',
      page: '#E1E8F2',
      shadow: 'rgba(14, 18, 26, 0.42)',
      lampGlow: 'rgba(130, 174, 232, 0.14)',
    }),
  });

  const MODE_LABELS = Object.freeze({
    focus: '专注',
    shortBreak: '短休息',
    longBreak: '长休息',
  });

  const WAKE_TEXT = Object.freeze({
    active: '防息屏已开启',
    requesting: '正在开启防息屏…',
    unsupported: '当前浏览器暂不支持常亮锁定，建议调长系统自动锁屏时间',
    denied: '当前浏览器暂不支持常亮锁定，建议调长系统自动锁屏时间',
    released: '防息屏已释放，轻触「重试」重新开启',
    idle: '防息屏待开启',
    iosStandalone: '主屏模式常亮需 iOS 18.4+，建议在 Safari 中使用或调长锁屏时间',
  });

  const SPECIES_FALLBACK_NAMES = Object.freeze({
    cat: '小猫',
    dog: '小狗',
    redPanda: '小熊猫',
    penguin: '小企鹅',
  });

  const PET_CAPTION_PARTS = Object.freeze({
    completed: '正在为你庆祝 · 点击开始下一阶段',
    paused: '等你回来 · 轻点小宠摸摸头',
    focus: '安静陪读中 · 轻点小宠可摸头',
    longBreak: '安心午睡中 · 轻点小宠轻轻摸头',
    shortBreak: '自由舒展中 · 轻点小宠可摸头',
  });

  const COMPLETION_COPY = Object.freeze({
    focus: '专注完成，休息一下吧',
    shortBreak: '短休息结束，准备出发',
    longBreak: '长休息结束，新一轮就绪',
  });

  /* ======================================================================
     依赖解析（全局对象优先 -> require 兜底）
     ====================================================================== */

  function resolveDep(globalName, requirePath) {
    try {
      if (typeof globalThis !== 'undefined' && globalThis[globalName]) {
        return globalThis[globalName];
      }
      if (typeof require === 'function') {
        try {
          return require(requirePath);
        } catch (error) {
          return null;
        }
      }
    } catch (error) {
      return null;
    }
    return null;
  }

  function getBridge() {
    try {
      if (typeof globalThis === 'undefined') return null;
      const bridge = globalThis.PomodoroDesktopBridge;
      return bridge && typeof bridge === 'object' ? bridge : null;
    } catch (error) {
      return null;
    }
  }

  /* ======================================================================
     纯核心 1：基础工具与偏好持久化（timeDemo.standby.v1）
     ====================================================================== */

  function isFiniteNumber(value) {
    return typeof value === 'number' && isFinite(value);
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function normalizeMode(mode) {
    return mode === 'shortBreak' || mode === 'longBreak' ? mode : 'focus';
  }

  function normalizeStatus(status) {
    return status === 'running' || status === 'paused' || status === 'completed' ? status : 'idle';
  }

  function normalizeTheme(theme) {
    return theme === 'cream' ? 'cream' : DEFAULT_THEME;
  }

  function normalizeStandbyPreferences(raw) {
    const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    return {
      schemaVersion: SCHEMA_VERSION,
      theme: normalizeTheme(source.theme),
    };
  }

  function loadStandbyPreferences(storage) {
    try {
      if (!storage || typeof storage.getItem !== 'function') {
        return normalizeStandbyPreferences(null);
      }
      const rawText = storage.getItem(STANDBY_STORAGE_KEY);
      if (typeof rawText !== 'string' || rawText.trim() === '') {
        return normalizeStandbyPreferences(null);
      }
      let parsed;
      try {
        parsed = JSON.parse(rawText);
      } catch (error) {
        return normalizeStandbyPreferences(null);
      }
      return normalizeStandbyPreferences(parsed);
    } catch (error) {
      return normalizeStandbyPreferences(null);
    }
  }

  function saveStandbyPreferences(storage, prefs) {
    const normalized = normalizeStandbyPreferences(prefs);
    const payload = { schemaVersion: SCHEMA_VERSION, theme: normalized.theme };
    try {
      if (!storage || typeof storage.setItem !== 'function') {
        return false;
      }
      storage.setItem(STANDBY_STORAGE_KEY, JSON.stringify(payload));
      return true;
    } catch (error) {
      return false;
    }
  }

  /* ======================================================================
     纯核心 2：入口显隐（Tauri 原生桌面壳自动隐藏）
     ====================================================================== */

  function resolveStandbyEntryVisibility(platform, options) {
    const opts = options && typeof options === 'object' ? options : {};
    const hideInNative = opts.hideInNative !== false;
    const isNative = !!(platform && platform.isNative === true);
    if (isNative && hideInNative) {
      return { visible: false, reason: 'native-desktop' };
    }
    return { visible: true, reason: 'ok' };
  }

  /* ======================================================================
     纯核心 3：时间格式化 / 防烧屏位移 / 横竖屏布局计算
     ====================================================================== */

  function formatStandbyTime(remainingMs) {
    const safeMs = isFiniteNumber(remainingMs) ? Math.max(0, remainingMs) : 0;
    const totalSeconds = Math.ceil(safeMs / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return String(minutes).padStart(2, '0') + ':' + String(seconds).padStart(2, '0');
  }

  function computeDriftOffset(driftIndex, options) {
    const opts = options && typeof options === 'object' ? options : {};
    if (opts.reducedMotion === true) {
      return { x: 0, y: 0 };
    }
    const len = DRIFT_POINTS.length;
    const raw = isFiniteNumber(driftIndex) ? Math.floor(driftIndex) : 0;
    const idx = ((raw % len) + len) % len;
    const point = DRIFT_POINTS[idx];
    return { x: point[0], y: point[1] };
  }

  function computeStandbyLayout(viewport, options) {
    const vp = viewport && typeof viewport === 'object' ? viewport : {};
    const width = isFiniteNumber(vp.width) && vp.width > 0 ? vp.width : 375;
    const height = isFiniteNumber(vp.height) && vp.height > 0 ? vp.height : 812;
    const opts = options && typeof options === 'object' ? options : {};
    const safe = opts.safeArea && typeof opts.safeArea === 'object' ? opts.safeArea : {};
    const safeTop = Math.max(0, isFiniteNumber(safe.top) ? safe.top : 0);
    const safeRight = Math.max(0, isFiniteNumber(safe.right) ? safe.right : 0);
    const safeBottom = Math.max(0, isFiniteNumber(safe.bottom) ? safe.bottom : 0);
    const safeLeft = Math.max(0, isFiniteNumber(safe.left) ? safe.left : 0);
    const dpr = isFiniteNumber(opts.dpr) && opts.dpr > 0 ? opts.dpr : 2;

    const orientation = width > height ? 'landscape' : 'portrait';
    const dualColumn = orientation === 'landscape' && width >= 560;
    const padLeft = Math.max(18, safeLeft);
    const padRight = Math.max(18, safeRight);
    const padTop = Math.max(dualColumn ? 12 : 16, safeTop);
    const padBottom = Math.max(dualColumn ? 12 : 16, safeBottom);
    const contentWidth = Math.max(0, width - padLeft - padRight);
    const contentHeight = Math.max(0, height - padTop - padBottom);

    let stageFrameWidth;
    let stageLogicalWidth;
    let clockFontPx;

    if (dualColumn) {
      stageLogicalWidth = 96;
      const gap = clamp(width * 0.035, 18, 44);
      const driftWidth = Math.min(contentWidth, 980);
      const innerWidth = Math.max(0, driftWidth - 12);
      const columnTwo = ((innerWidth - gap) * 0.92) / 2;
      stageFrameWidth = clamp(Math.floor(columnTwo * 10) / 10, 160, 336);
      const maxFont = width >= 1024 ? 116 : 96;
      clockFontPx = clamp(Math.min(width * 0.14, height * 0.25), 52, maxFont);
    } else {
      stageLogicalWidth = 120;
      stageFrameWidth = clamp(contentWidth, 200, 328);
      const rawFont = clamp(width * 0.19, 58, 88);
      clockFontPx =
        orientation === 'landscape' ? Math.min(rawFont, Math.max(44, height * 0.22)) : rawFont;
    }

    /* 舞台画框内含 8px padding + 1px 边框；<=639px 且 <=700px 的矮竖屏收紧为 6px padding */
    const frameChrome = width <= 639 && height <= 700 ? 14 : 18;
    const canvasCssWidth = Math.max(120, stageFrameWidth - frameChrome);
    const stageCssHeight = Math.round(((canvasCssWidth * STAGE_LOGICAL_HEIGHT) / stageLogicalWidth) * 100) / 100;
    const pixelScale = Math.max(2, Math.round((stageCssHeight * dpr) / STAGE_LOGICAL_HEIGHT));

    return {
      width: width,
      height: height,
      orientation: orientation,
      dualColumn: dualColumn,
      compact: height <= 700,
      safeArea: {
        top: safeTop,
        right: safeRight,
        bottom: safeBottom,
        left: safeLeft,
      },
      contentWidth: Math.round(contentWidth * 100) / 100,
      contentHeight: Math.round(contentHeight * 100) / 100,
      clockFontPx: Math.round(clockFontPx * 100) / 100,
      stage: {
        frameWidth: Math.round(stageFrameWidth * 100) / 100,
        logicalWidth: stageLogicalWidth,
        logicalHeight: STAGE_LOGICAL_HEIGHT,
        aspectRatio: Math.round((stageLogicalWidth / STAGE_LOGICAL_HEIGHT) * 1000) / 1000,
        canvasCssWidth: Math.round(canvasCssWidth * 100) / 100,
        cssHeight: stageCssHeight,
        pixelScale: pixelScale,
        canvasWidth: stageLogicalWidth * pixelScale,
        canvasHeight: STAGE_LOGICAL_HEIGHT * pixelScale,
      },
      controls: {
        autoHideMs: CONTROLS_AUTO_HIDE_MS,
        skipConfirmMs: SKIP_CONFIRM_TIMEOUT_MS,
        dockReservePx: DOCK_RESERVE_PX,
      },
    };
  }

  /* ======================================================================
     纯核心 4：iOS 版本识别与 Wake Lock 提示
     ====================================================================== */

  function parseIosVersion(userAgent) {
    if (typeof userAgent !== 'string' || !userAgent) return null;
    const match = /OS (\d+)[_.](\d+)/.exec(userAgent);
    if (!match) return null;
    const major = Number(match[1]);
    const minor = Number(match[2]);
    if (!isFiniteNumber(major) || !isFiniteNumber(minor)) return null;
    return { major: major, minor: minor };
  }

  function isAffectedIosStandalone(platform) {
    if (!platform || typeof platform !== 'object') return false;
    if (platform.isIos !== true || platform.isStandalone !== true) return false;
    let version = null;
    if (platform.iosVersion && typeof platform.iosVersion === 'object') {
      version = platform.iosVersion;
    } else {
      version = parseIosVersion(platform.userAgent);
    }
    if (!version || !isFiniteNumber(version.major)) return false;
    const major = Math.floor(version.major);
    const minor = isFiniteNumber(version.minor) ? Math.floor(version.minor) : 0;
    return major < 18 || (major === 18 && minor < 4);
  }

  function resolveWakeLockHint(status, context) {
    const ctx = context && typeof context === 'object' ? context : {};
    const iosIssue = isAffectedIosStandalone(ctx.platform);
    if (status === 'active') {
      return { text: WAKE_TEXT.active, degraded: false, canRetry: false };
    }
    if (status === 'requesting') {
      return { text: WAKE_TEXT.requesting, degraded: false, canRetry: false };
    }
    if (status === 'idle') {
      return { text: WAKE_TEXT.idle, degraded: false, canRetry: false };
    }
    if (status === 'unsupported') {
      return {
        text: iosIssue ? WAKE_TEXT.iosStandalone : WAKE_TEXT.unsupported,
        degraded: true,
        canRetry: false,
      };
    }
    if (status === 'denied') {
      return {
        text: iosIssue ? WAKE_TEXT.iosStandalone : WAKE_TEXT.denied,
        degraded: true,
        canRetry: true,
      };
    }
    if (status === 'released') {
      return {
        text: iosIssue ? WAKE_TEXT.iosStandalone : WAKE_TEXT.released,
        degraded: true,
        canRetry: true,
      };
    }
    return { text: WAKE_TEXT.unsupported, degraded: true, canRetry: false };
  }

  /* ======================================================================
     纯核心 5：Wake Lock 单飞状态机（generation token / 有限重试 / 异常安全）
     ====================================================================== */

  function createWakeLockController(options) {
    const opts = options && typeof options === 'object' ? options : {};
    const nav =
      opts.navigator !== undefined
        ? opts.navigator
        : typeof globalThis !== 'undefined' && globalThis.navigator
          ? globalThis.navigator
          : null;
    const doc =
      opts.document !== undefined
        ? opts.document
        : typeof document !== 'undefined'
          ? document
          : null;
    const isSecure =
      typeof opts.isSecureContext === 'boolean'
        ? opts.isSecureContext
        : typeof globalThis !== 'undefined' && typeof globalThis.isSecureContext === 'boolean'
          ? globalThis.isSecureContext
          : true;
    const platform = opts.platform && typeof opts.platform === 'object' ? opts.platform : null;
    const maxRetries =
      isFiniteNumber(opts.maxRetries) && opts.maxRetries >= 0
        ? Math.floor(opts.maxRetries)
        : MAX_WAKE_RETRIES;
    const retryDelayMs =
      isFiniteNumber(opts.retryDelayMs) && opts.retryDelayMs >= 0 ? opts.retryDelayMs : 0;
    const onChange = typeof opts.onStateChange === 'function' ? opts.onStateChange : function () {};
    const schedule =
      typeof opts.setTimeout === 'function'
        ? opts.setTimeout
        : typeof setTimeout === 'function'
          ? setTimeout
          : null;
    const cancel =
      typeof opts.clearTimeout === 'function'
        ? opts.clearTimeout
        : typeof clearTimeout === 'function'
          ? clearTimeout
          : null;

    const state = {
      status: 'idle',
      wanted: false,
      generation: 0,
      sentinel: null,
      retries: 0,
      lastError: null,
    };
    let pendingPromise = null;
    let pendingGeneration = 0;
    let retryTimer = null;

    function hasApi() {
      try {
        return !!(nav && nav.wakeLock && typeof nav.wakeLock.request === 'function');
      } catch (error) {
        return false;
      }
    }

    function isSupported() {
      return isSecure !== false && hasApi();
    }

    function mapErrorStatus(error) {
      const name = error && typeof error.name === 'string' ? error.name : '';
      if (name === 'NotSupportedError' || name === 'SecurityError') return 'unsupported';
      return 'denied';
    }

    function normalizeError(error) {
      if (!error) return null;
      return {
        name: typeof error.name === 'string' ? error.name : 'Error',
        message: typeof error.message === 'string' ? error.message : String(error),
      };
    }

    state.status = isSupported() ? 'idle' : 'unsupported';

    function emit() {
      try {
        onChange(getState());
      } catch (error) {
        /* 忽略观察者异常 */
      }
    }

    function setStatus(next, error) {
      state.status = next;
      if (error !== undefined) state.lastError = normalizeError(error);
      emit();
    }

    function getState() {
      return {
        status: state.status,
        supported: state.status !== 'unsupported',
        wanted: state.wanted,
        retries: state.retries,
        maxRetries: maxRetries,
        sentinelActive: state.status === 'active',
        lastError: state.lastError,
      };
    }

    function clearRetryTimer() {
      if (retryTimer !== null && cancel) {
        try {
          cancel(retryTimer);
        } catch (error) {
          /* 忽略 */
        }
      }
      retryTimer = null;
    }

    function releaseSentinelSilently(sentinel) {
      if (!sentinel || typeof sentinel.release !== 'function') return;
      try {
        const result = sentinel.release();
        if (result && typeof result.catch === 'function') result.catch(function () {});
      } catch (error) {
        /* 忽略 */
      }
    }

    function requestLock() {
      if (!isSupported()) {
        pendingPromise = null;
        setStatus('unsupported', null);
        return Promise.resolve(getState());
      }
      if (state.status === 'active') {
        return Promise.resolve(getState());
      }
      if (pendingPromise) {
        return pendingPromise;
      }

      state.generation += 1;
      const myGeneration = state.generation;
      pendingGeneration = myGeneration;
      setStatus('requesting', null);

      let requestResult;
      try {
        requestResult = nav.wakeLock.request('screen');
      } catch (error) {
        pendingPromise = null;
        setStatus(mapErrorStatus(error), error);
        return Promise.resolve(getState());
      }

      let p;
      try {
        p = Promise.resolve(requestResult);
      } catch (error) {
        pendingPromise = null;
        setStatus('denied', error);
        return Promise.resolve(getState());
      }

      p = p
        .then(function (sentinel) {
          if (myGeneration !== state.generation || !state.wanted) {
            releaseSentinelSilently(sentinel);
            return getState();
          }
          state.sentinel = sentinel || null;
          if (sentinel && typeof sentinel.addEventListener === 'function') {
            try {
              sentinel.addEventListener(
                'release',
                function () {
                  if (state.sentinel !== sentinel) return;
                  state.sentinel = null;
                  if (state.wanted) {
                    setStatus('released', null);
                  } else {
                    setStatus(isSupported() ? 'idle' : 'unsupported', null);
                  }
                },
                { once: true }
              );
            } catch (error) {
              /* 忽略 */
            }
          }
          state.lastError = null;
          setStatus('active', null);
          return getState();
        })
        .catch(function (error) {
          if (myGeneration !== state.generation) {
            return getState();
          }
          setStatus(mapErrorStatus(error), error);
          return getState();
        });

      pendingPromise = p;
      p.then(
        function () {
          if (pendingPromise === p) pendingPromise = null;
        },
        function () {
          if (pendingPromise === p) pendingPromise = null;
        }
      );
      return p;
    }

    function acquire() {
      state.wanted = true;
      state.retries = 0;
      clearRetryTimer();
      return requestLock();
    }

    function retry() {
      state.wanted = true;
      state.retries = 0;
      clearRetryTimer();
      return requestLock();
    }

    function release() {
      state.wanted = false;
      state.generation += 1;
      state.retries = 0;
      clearRetryTimer();
      pendingPromise = null;
      pendingGeneration = 0;
      const sentinel = state.sentinel;
      state.sentinel = null;
      releaseSentinelSilently(sentinel);
      if (isSupported()) {
        setStatus('idle', null);
      } else {
        setStatus('unsupported', null);
      }
      return getState();
    }

    function isVisibleNow() {
      if (!doc) return true;
      if (typeof doc.visibilityState === 'string') return doc.visibilityState !== 'hidden';
      if (typeof doc.hidden === 'boolean') return !doc.hidden;
      return true;
    }

    function scheduleAutoRetry() {
      clearRetryTimer();
      if (retryDelayMs <= 0 || !schedule) {
        return requestLock();
      }
      retryTimer = schedule(function () {
        retryTimer = null;
        if (!state.wanted) return;
        if (!isVisibleNow()) return;
        if (state.status !== 'released' && state.status !== 'denied') return;
        requestLock();
      }, retryDelayMs);
      return Promise.resolve(getState());
    }

    function handleVisibilityChange(visible) {
      const isVisible = typeof visible === 'boolean' ? visible : isVisibleNow();
      if (!isVisible) {
        clearRetryTimer();
        return Promise.resolve(getState());
      }
      if (!state.wanted || !isSupported()) {
        return Promise.resolve(getState());
      }
      if (state.status !== 'released' && state.status !== 'denied') {
        return Promise.resolve(getState());
      }
      if (state.retries >= maxRetries) {
        return Promise.resolve(getState());
      }
      state.retries += 1;
      return scheduleAutoRetry();
    }

    function notifyVisibility() {
      const result = handleVisibilityChange();
      if (result && typeof result.catch === 'function') result.catch(function () {});
    }

    let detachVisibility = null;
    if (doc && typeof doc.addEventListener === 'function') {
      try {
        doc.addEventListener('visibilitychange', notifyVisibility);
        detachVisibility = function () {
          try {
            if (typeof doc.removeEventListener === 'function') {
              doc.removeEventListener('visibilitychange', notifyVisibility);
            }
          } catch (error) {
            /* 忽略 */
          }
        };
      } catch (error) {
        detachVisibility = null;
      }
    }

    function destroy() {
      release();
      if (detachVisibility) {
        detachVisibility();
        detachVisibility = null;
      }
    }

    return {
      acquire: acquire,
      release: release,
      retry: retry,
      handleVisibilityChange: handleVisibilityChange,
      getState: getState,
      isWanted: function () {
        return state.wanted;
      },
      destroy: destroy,
    };
  }

  /* ======================================================================
     纯核心 6：视图模型（阶段文案 / 进度 / 主按钮 / 完成闭环 / 常亮提示）
     ====================================================================== */

  function resolveSpeciesName(species) {
    const core = resolveDep('PomodoroPetCore', './pet-core.js');
    if (core && typeof core.getSpecies === 'function') {
      try {
        const info = core.getSpecies(species);
        if (info && typeof info.name === 'string' && info.name) return info.name;
      } catch (error) {
        /* 忽略 */
      }
    }
    return SPECIES_FALLBACK_NAMES[species] || SPECIES_FALLBACK_NAMES.cat;
  }

  function resolveSpeciesId(value) {
    const core = resolveDep('PomodoroPetCore', './pet-core.js');
    if (core && typeof core.isValidSpecies === 'function') {
      try {
        if (core.isValidSpecies(value)) return value;
        return core.DEFAULT_SPECIES_ID || 'cat';
      } catch (error) {
        /* 忽略 */
      }
    }
    return SPECIES_IDS.indexOf(value) !== -1 ? value : 'cat';
  }

  function resolvePrimary(timer, mode, status, cycleCount) {
    if (
      timer &&
      timer.primary &&
      typeof timer.primary === 'object' &&
      typeof timer.primary.label === 'string' &&
      timer.primary.label
    ) {
      return {
        kind: typeof timer.primary.kind === 'string' ? timer.primary.kind : status,
        label: timer.primary.label,
        next: typeof timer.primary.next === 'string' ? timer.primary.next : null,
      };
    }
    if (status === 'idle') {
      const label = mode === 'focus' ? '开始专注' : mode === 'shortBreak' ? '开始短休' : '开始长休';
      return { kind: 'start', label: label, next: null };
    }
    if (status === 'running') {
      return { kind: 'pause', label: '暂停', next: null };
    }
    if (status === 'paused') {
      return { kind: 'resume', label: '继续', next: null };
    }
    let next = timer && typeof timer.recommendedNextMode === 'string' ? timer.recommendedNextMode : null;
    if (next !== 'focus' && next !== 'shortBreak' && next !== 'longBreak') {
      next = mode === 'focus' ? (cycleCount >= 4 ? 'longBreak' : 'shortBreak') : 'focus';
    }
    const label = next === 'shortBreak' ? '开始短休息' : next === 'longBreak' ? '开始长休息' : '开始专注';
    return { kind: 'next', label: label, next: next };
  }

  function deriveStandbyViewModel(input) {
    const source = input && typeof input === 'object' ? input : {};
    const timer = source.timer && typeof source.timer === 'object' ? source.timer : {};
    const pet = source.pet && typeof source.pet === 'object' ? source.pet : {};
    const wakeLock = source.wakeLock && typeof source.wakeLock === 'object' ? source.wakeLock : {};

    const mode = normalizeMode(timer.mode);
    const status = normalizeStatus(timer.status);
    const remainingMs = isFiniteNumber(timer.remainingMs) ? Math.max(0, timer.remainingMs) : 0;
    const totalMs = isFiniteNumber(timer.totalMs) && timer.totalMs > 0 ? timer.totalMs : 0;
    const cycleCount = isFiniteNumber(timer.cycleCount)
      ? clamp(Math.floor(timer.cycleCount), 0, 4)
      : 0;
    const todayCompletedCount = isFiniteNumber(timer.todayCompletedCount)
      ? Math.max(0, Math.floor(timer.todayCompletedCount))
      : 0;
    const species = resolveSpeciesId(pet.species);
    const speciesName = resolveSpeciesName(species);
    const theme = normalizeTheme(source.theme);
    const confirmingSkip = source.confirmingSkip === true;

    let ordinal;
    if (mode === 'focus') {
      ordinal =
        status === 'completed'
          ? clamp(cycleCount || 1, 1, 4)
          : clamp(cycleCount + 1, 1, 4);
    } else {
      ordinal = clamp((cycleCount % 4) + 1, 1, 4);
    }

    let phaseText;
    if (status === 'completed') {
      phaseText =
        mode === 'focus'
          ? '专注完成 · 第 ' + ordinal + ' 个番茄'
          : mode === 'shortBreak'
            ? '短休息完成'
            : '长休息完成';
    } else if (status === 'paused') {
      phaseText =
        mode === 'focus'
          ? '已暂停 · 第 ' + ordinal + ' 个番茄'
          : mode === 'shortBreak'
            ? '短休息 · 已暂停'
            : '长休息 · 已暂停';
    } else if (mode === 'focus') {
      phaseText =
        (status === 'idle' ? '准备专注' : '专注中') + ' · 第 ' + ordinal + ' 个番茄';
    } else if (mode === 'shortBreak') {
      phaseText = status === 'idle' ? '短休息 · 准备开始' : '短休息 · 放松一下';
    } else {
      phaseText = status === 'idle' ? '长休息 · 准备开始' : '长休息 · 深度恢复';
    }

    let progressPct;
    if (status === 'completed') {
      progressPct = 100;
    } else if (totalMs > 0) {
      const elapsed = Math.max(0, Math.min(totalMs, totalMs - remainingMs));
      progressPct = clamp(Math.round((elapsed / totalMs) * 100), 2, 100);
    } else {
      progressPct = 2;
    }

    const primary = resolvePrimary(timer, mode, status, cycleCount);

    let petCaption = speciesName;
    if (status === 'completed') petCaption += PET_CAPTION_PARTS.completed;
    else if (status === 'paused') petCaption += PET_CAPTION_PARTS.paused;
    else if (mode === 'focus') petCaption += PET_CAPTION_PARTS.focus;
    else if (mode === 'longBreak') petCaption += PET_CAPTION_PARTS.longBreak;
    else petCaption += PET_CAPTION_PARTS.shortBreak;

    const wakeStatus = typeof wakeLock.status === 'string' ? wakeLock.status : 'unsupported';
    const wake = resolveWakeLockHint(wakeStatus, { platform: source.platform || null });

    return {
      mode: mode,
      modeLabel: MODE_LABELS[mode],
      status: status,
      theme: theme,
      phaseText: phaseText,
      timeText: formatStandbyTime(remainingMs),
      remainingMs: remainingMs,
      totalMs: totalMs,
      progressPct: progressPct,
      primaryKind: primary.kind,
      primaryLabel: primary.label,
      primaryNext: primary.next,
      cycleOrdinal: ordinal,
      cycleCount: cycleCount,
      todayCompletedCount: todayCompletedCount,
      completionCopy: status === 'completed' ? COMPLETION_COPY[mode] : '',
      dockMode: confirmingSkip ? 'confirm-skip' : status === 'completed' ? 'completed' : 'normal',
      canSkip: status !== 'completed',
      forceDockVisible: status !== 'running' || confirmingSkip,
      confirmingSkip: confirmingSkip,
      species: species,
      speciesName: speciesName,
      petCaption: petCaption,
      wakeStatus: wakeStatus,
      wakeText: wake.text,
      wakeDegraded: wake.degraded,
      wakeCanRetry: wake.canRetry,
    };
  }

  /* ======================================================================
     纯核心 7：摆件状态控制器（打开/关闭/主题/内联跳过确认/控条自动隐藏/漂移）
     ====================================================================== */

  function createStandbyController(options) {
    const opts = options && typeof options === 'object' ? options : {};
    const bridge = opts.bridge && typeof opts.bridge === 'object' ? opts.bridge : null;
    const storage = opts.storage !== undefined ? opts.storage : null;
    const wakeLock =
      opts.wakeLock && typeof opts.wakeLock === 'object' ? opts.wakeLock : null;
    const setTimeoutFn =
      typeof opts.setTimeout === 'function'
        ? opts.setTimeout
        : typeof setTimeout === 'function'
          ? setTimeout
          : null;
    const clearTimeoutFn =
      typeof opts.clearTimeout === 'function'
        ? opts.clearTimeout
        : typeof clearTimeout === 'function'
          ? clearTimeout
          : null;
    const onChange = typeof opts.onStateChange === 'function' ? opts.onStateChange : function () {};
    const canAutoHide = typeof opts.canAutoHide === 'function' ? opts.canAutoHide : null;
    const autoHideMs =
      isFiniteNumber(opts.autoHideMs) && opts.autoHideMs >= 0
        ? opts.autoHideMs
        : CONTROLS_AUTO_HIDE_MS;
    const skipConfirmMs =
      isFiniteNumber(opts.skipConfirmMs) && opts.skipConfirmMs >= 0
        ? opts.skipConfirmMs
        : SKIP_CONFIRM_TIMEOUT_MS;

    const initialPrefs = storage
      ? loadStandbyPreferences(storage)
      : normalizeStandbyPreferences(opts.preferences);

    const state = {
      open: false,
      theme: initialPrefs.theme,
      confirmingSkip: false,
      dockVisible: true,
      driftIndex: 0,
    };
    let hideTimer = null;
    let skipTimer = null;

    function emit() {
      try {
        onChange(getState());
      } catch (error) {
        /* 忽略 */
      }
    }

    function getState() {
      return {
        open: state.open,
        theme: state.theme,
        confirmingSkip: state.confirmingSkip,
        dockVisible: state.dockVisible,
        driftIndex: state.driftIndex,
      };
    }

    function readTimerSnapshot() {
      if (!bridge || typeof bridge.getTimerSnapshot !== 'function') return null;
      try {
        const snapshot = bridge.getTimerSnapshot();
        return snapshot && typeof snapshot === 'object' ? snapshot : null;
      } catch (error) {
        return null;
      }
    }

    function readTimerStatus() {
      const snapshot = readTimerSnapshot();
      return snapshot ? normalizeStatus(snapshot.status) : 'idle';
    }

    function callBridgeSkip() {
      if (!bridge || typeof bridge.skip !== 'function') return null;
      try {
        return bridge.skip();
      } catch (error) {
        return null;
      }
    }

    function clearHideTimer() {
      if (hideTimer !== null && clearTimeoutFn) {
        try {
          clearTimeoutFn(hideTimer);
        } catch (error) {
          /* 忽略 */
        }
      }
      hideTimer = null;
    }

    function clearSkipTimer() {
      if (skipTimer !== null && clearTimeoutFn) {
        try {
          clearTimeoutFn(skipTimer);
        } catch (error) {
          /* 忽略 */
        }
      }
      skipTimer = null;
    }

    function scheduleAutoHide() {
      clearHideTimer();
      if (!state.open || state.confirmingSkip || !state.dockVisible) return;
      if (readTimerStatus() !== 'running') return;
      if (!setTimeoutFn) return;
      hideTimer = setTimeoutFn(function () {
        hideTimer = null;
        if (!state.open || state.confirmingSkip || !state.dockVisible) return;
        if (readTimerStatus() !== 'running') return;
        if (canAutoHide && !canAutoHide()) {
          scheduleAutoHide();
          return;
        }
        state.dockVisible = false;
        emit();
      }, autoHideMs);
    }

    function open() {
      if (state.open) return getState();
      state.open = true;
      state.confirmingSkip = false;
      state.dockVisible = true;
      if (storage) {
        const prefs = loadStandbyPreferences(storage);
        state.theme = prefs.theme;
      }
      clearHideTimer();
      clearSkipTimer();
      if (wakeLock && typeof wakeLock.acquire === 'function') {
        try {
          const result = wakeLock.acquire();
          if (result && typeof result.catch === 'function') result.catch(function () {});
        } catch (error) {
          /* 忽略 */
        }
      }
      emit();
      scheduleAutoHide();
      return getState();
    }

    function close() {
      if (!state.open) return getState();
      state.open = false;
      state.confirmingSkip = false;
      state.dockVisible = true;
      clearHideTimer();
      clearSkipTimer();
      if (wakeLock && typeof wakeLock.release === 'function') {
        try {
          wakeLock.release();
        } catch (error) {
          /* 忽略 */
        }
      }
      emit();
      return getState();
    }

    function setTheme(theme) {
      const next = normalizeTheme(theme);
      state.theme = next;
      if (storage) {
        saveStandbyPreferences(storage, { schemaVersion: SCHEMA_VERSION, theme: next });
      }
      emit();
      return next;
    }

    function toggleTheme() {
      return setTheme(state.theme === 'night' ? 'cream' : 'night');
    }

    function scheduleSkipCancel() {
      clearSkipTimer();
      if (!setTimeoutFn) return;
      skipTimer = setTimeoutFn(function () {
        skipTimer = null;
        if (!state.open || !state.confirmingSkip) return;
        state.confirmingSkip = false;
        emit();
        scheduleAutoHide();
      }, skipConfirmMs);
    }

    function requestSkip() {
      if (!state.open) return { skipped: false, confirming: false, reason: 'closed' };
      const status = readTimerStatus();
      if (status === 'running' || status === 'paused') {
        state.confirmingSkip = true;
        state.dockVisible = true;
        clearHideTimer();
        scheduleSkipCancel();
        emit();
        return { skipped: false, confirming: true };
      }
      state.confirmingSkip = false;
      clearSkipTimer();
      callBridgeSkip();
      state.dockVisible = true;
      emit();
      scheduleAutoHide();
      return { skipped: true, confirming: false };
    }

    function confirmSkip() {
      if (!state.open || !state.confirmingSkip) {
        return { skipped: false, confirming: false };
      }
      state.confirmingSkip = false;
      clearSkipTimer();
      state.dockVisible = true;
      callBridgeSkip();
      emit();
      scheduleAutoHide();
      return { skipped: true, confirming: false };
    }

    function cancelSkip() {
      if (!state.confirmingSkip) return getState();
      state.confirmingSkip = false;
      clearSkipTimer();
      state.dockVisible = true;
      emit();
      scheduleAutoHide();
      return getState();
    }

    function showDock() {
      state.dockVisible = true;
      emit();
      scheduleAutoHide();
      return getState();
    }

    function toggleDock() {
      if (!state.open) return getState();
      const status = readTimerStatus();
      if (state.confirmingSkip || status !== 'running') {
        state.dockVisible = true;
        emit();
        return getState();
      }
      state.dockVisible = !state.dockVisible;
      if (state.dockVisible) {
        scheduleAutoHide();
      } else {
        clearHideTimer();
      }
      emit();
      return getState();
    }

    function noteActivity() {
      if (!state.open || !state.dockVisible) return getState();
      scheduleAutoHide();
      return getState();
    }

    function refreshDock() {
      if (!state.open) return getState();
      const status = readTimerStatus();
      if (status !== 'running' || state.confirmingSkip) {
        state.dockVisible = true;
        clearHideTimer();
      } else if (state.dockVisible) {
        scheduleAutoHide();
      }
      emit();
      return getState();
    }

    function stepDrift() {
      state.driftIndex = (state.driftIndex + 1) % DRIFT_POINTS.length;
      emit();
      return state.driftIndex;
    }

    function destroy() {
      clearHideTimer();
      clearSkipTimer();
    }

    return {
      open: open,
      close: close,
      isOpen: function () {
        return state.open;
      },
      getState: getState,
      setTheme: setTheme,
      toggleTheme: toggleTheme,
      requestSkip: requestSkip,
      confirmSkip: confirmSkip,
      cancelSkip: cancelSkip,
      showDock: showDock,
      toggleDock: toggleDock,
      noteActivity: noteActivity,
      refreshDock: refreshDock,
      stepDrift: stepDrift,
      destroy: destroy,
    };
  }

  /* ======================================================================
     导出对象（先挂纯核心；Node 无 DOM 时早退安全 API）
     ====================================================================== */

  const api = {
    STANDBY_STORAGE_KEY: STANDBY_STORAGE_KEY,
    SCHEMA_VERSION: SCHEMA_VERSION,
    THEMES: THEMES,
    DEFAULT_THEME: DEFAULT_THEME,
    MODES: MODES,
    STATUSES: STATUSES,
    SPECIES_IDS: SPECIES_IDS,
    WAKE_LOCK_STATES: WAKE_LOCK_STATES,
    DRIFT_POINTS: DRIFT_POINTS,
    DRIFT_INTERVAL_MS: DRIFT_INTERVAL_MS,
    CONTROLS_AUTO_HIDE_MS: CONTROLS_AUTO_HIDE_MS,
    SKIP_CONFIRM_TIMEOUT_MS: SKIP_CONFIRM_TIMEOUT_MS,
    MAX_WAKE_RETRIES: MAX_WAKE_RETRIES,
    NIGHT_DESK_THEMES: NIGHT_DESK_THEMES,
    NIGHT_THEME_COLORS: NIGHT_THEME_COLORS,
    WAKE_TEXT: WAKE_TEXT,
    normalizeTheme: normalizeTheme,
    normalizeStandbyPreferences: normalizeStandbyPreferences,
    loadStandbyPreferences: loadStandbyPreferences,
    saveStandbyPreferences: saveStandbyPreferences,
    resolveStandbyEntryVisibility: resolveStandbyEntryVisibility,
    formatStandbyTime: formatStandbyTime,
    computeDriftOffset: computeDriftOffset,
    computeStandbyLayout: computeStandbyLayout,
    parseIosVersion: parseIosVersion,
    isAffectedIosStandalone: isAffectedIosStandalone,
    resolveWakeLockHint: resolveWakeLockHint,
    createWakeLockController: createWakeLockController,
    deriveStandbyViewModel: deriveStandbyViewModel,
    createStandbyController: createStandbyController,
  };

  const hasDom =
    typeof document !== 'undefined' &&
    typeof window !== 'undefined' &&
    !!document.createElement &&
    typeof document.getElementById === 'function';

  if (!hasDom) {
    api.init = function () {
      return false;
    };
    api.open = function () {
      return false;
    };
    api.close = function () {
      return false;
    };
    api.isOpen = function () {
      return false;
    };
    api.getPreferences = function () {
      return normalizeStandbyPreferences(null);
    };
    api.getWakeLockState = function () {
      return {
        status: 'unsupported',
        supported: false,
        wanted: false,
        retries: 0,
        maxRetries: MAX_WAKE_RETRIES,
        sentinelActive: false,
        lastError: null,
      };
    };
    api.setTheme = function (theme) {
      return normalizeTheme(theme);
    };
    return api;
  }

  /* ======================================================================
     浏览器视图层（DOM、Canvas 渲染、交互、无障碍与生命周期）
     ====================================================================== */

  let initialized = false;
  let overlayOpen = false;
  let syncing = false;
  let activePlatform = null;
  let entryVisible = false;
  let storageRef = null;
  let wakeLockController = null;
  let controller = null;
  let reducedMotion = false;
  let reducedMotionQuery = null;
  let previousFocus = null;
  let previousThemeColor = null;
  let enteredFullscreen = false;
  let pendingHistoryBack = false;
  let pollTimer = null;
  let driftTimer = null;
  let rafId = null;
  let lastTs = null;
  let speechTimer = null;
  let lineCursor = 0;
  let lastTimerStatus = null;
  let lastMirroredReaction = null;
  let lastDockKey = '';
  let lastWakeAnnounce = '';
  let lastPhaseAnnounce = '';
  let keyboardInputActive = false;
  let lastSnapshot = { timer: null, pet: null, bond: null };
  let els = {};
  let frameCache = new Map();
  let petCtx = null;

  const petStage = {
    species: 'cat',
    mode: 'focus',
    status: 'idle',
    theme: 'night',
    logicalW: 120,
    logicalH: STAGE_LOGICAL_HEIGHT,
    x: 46,
    y: 7,
    facing: 1,
    walkDir: 1,
    time: 0,
    reaction: null,
    particles: [],
    modifiers: { tier: 0, accessories: [], aura: 'none', actionBoost: 1, levelIndex: 0 },
    reducedMotion: false,
  };

  const REACTION_DURATIONS = Object.freeze({
    pet: 1150,
    greet: 900,
    celebrate: 2400,
    levelUp: 2800,
    signature: 1600,
    heartPose: 1350,
    parade: 2800,
    eat: 1600,
  });

  function getPetCore() {
    return resolveDep('PomodoroPetCore', './pet-core.js');
  }

  function getPetPixels() {
    return resolveDep('PomodoroPetPixels', './pet-pixels.js');
  }

  function getPwa() {
    return resolveDep('PomodoroPwa', './pwa.js');
  }

  function getStorage() {
    try {
      return window.localStorage;
    } catch (error) {
      return null;
    }
  }

  function readPlatform() {
    const pwa = getPwa();
    let platform = null;
    try {
      if (pwa && typeof pwa.detectPlatform === 'function') {
        platform = pwa.detectPlatform();
      }
    } catch (error) {
      platform = null;
    }
    let env = null;
    try {
      if (pwa && typeof pwa.readEnv === 'function') env = pwa.readEnv();
    } catch (error) {
      env = null;
    }
    const merged = Object.assign({}, platform && typeof platform === 'object' ? platform : {});
    if (env && typeof env === 'object') {
      if (!merged.userAgent && typeof env.userAgent === 'string') {
        merged.userAgent = env.userAgent;
      }
      if (typeof merged.isStandalone !== 'boolean' && typeof env.standalone === 'boolean') {
        merged.isStandalone = env.standalone;
      }
    }
    let bridgeNative = false;
    try {
      const nativeBridge = globalThis && globalThis.PomodoroNativeBridge;
      if (nativeBridge && typeof nativeBridge.isNative === 'function') {
        bridgeNative = nativeBridge.isNative() === true;
      }
    } catch (error) {
      bridgeNative = false;
    }
    merged.isNative = bridgeNative || merged.isNative === true;
    return merged;
  }

  /* ---------- 桥快照读取（任何异常均安全兜底） ---------- */

  function readTimerSnapshot(bridge) {
    try {
      if (bridge && typeof bridge.getTimerSnapshot === 'function') {
        const snapshot = bridge.getTimerSnapshot();
        if (snapshot && typeof snapshot === 'object') return snapshot;
      }
    } catch (error) {
      /* 忽略 */
    }
    try {
      const body = document.body;
      const mode = normalizeMode(body && body.dataset ? body.dataset.mode : 'focus');
      const status = normalizeStatus(body && body.dataset ? body.dataset.status : 'idle');
      const display = els.digits ? els.digits.textContent : '00:00';
      const match = /^(\d{1,3}):(\d{2})$/.exec(typeof display === 'string' ? display : '');
      const remainingMs = match
        ? (parseInt(match[1], 10) * 60 + parseInt(match[2], 10)) * 1000
        : 0;
      return {
        mode: mode,
        status: status,
        remainingMs: remainingMs,
        totalMs: remainingMs,
        endTimestamp: null,
        recommendedNextMode: status === 'completed' ? (mode === 'focus' ? 'shortBreak' : 'focus') : null,
        cycleCount: 0,
        primary: null,
      };
    } catch (error) {
      return null;
    }
  }

  function readPetSnapshot(bridge) {
    try {
      if (bridge && typeof bridge.getPetSnapshot === 'function') {
        const snapshot = bridge.getPetSnapshot();
        if (snapshot && typeof snapshot === 'object') return snapshot;
      }
      if (bridge && typeof bridge.getStageSnapshot === 'function') {
        const snapshot = bridge.getStageSnapshot();
        if (snapshot && typeof snapshot === 'object') return snapshot;
      }
    } catch (error) {
      /* 忽略 */
    }
    const petView = resolveDep('PomodoroPetView', './pet-view.js');
    if (petView) {
      try {
        if (typeof petView.getStageSnapshot === 'function') {
          const snapshot = petView.getStageSnapshot();
          if (snapshot && typeof snapshot === 'object') return snapshot;
        }
        return {
          species: typeof petView.getSpecies === 'function' ? petView.getSpecies() : 'cat',
          modifiers: typeof petView.getModifiers === 'function' ? petView.getModifiers() : null,
          ambientAction:
            typeof petView.getAmbientAction === 'function' ? petView.getAmbientAction() : 'idle',
          activeReaction:
            typeof petView.getActiveReaction === 'function' ? petView.getActiveReaction() : null,
          play: typeof petView.getPlaySnapshot === 'function' ? petView.getPlaySnapshot() : null,
        };
      } catch (error) {
        /* 忽略 */
      }
    }
    return { species: 'cat', modifiers: null, ambientAction: 'idle', activeReaction: null };
  }

  function readBondSnapshot(bridge, speciesId) {
    try {
      if (bridge && typeof bridge.getBondSnapshot === 'function') {
        const snapshot = bridge.getBondSnapshot(speciesId);
        if (snapshot && typeof snapshot === 'object') return snapshot;
      }
    } catch (error) {
      /* 忽略 */
    }
    const bondView = resolveDep('PomodoroBondView', './bond-view.js');
    if (bondView && typeof bondView.getView === 'function') {
      try {
        const snapshot = bondView.getView(speciesId);
        if (snapshot && typeof snapshot === 'object') return snapshot;
      } catch (error) {
        /* 忽略 */
      }
    }
    return null;
  }

  function normalizeModifiersForStage(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const accessories = Array.isArray(src.accessories)
      ? src.accessories.filter(function (id) {
          return typeof id === 'string';
        })
      : [];
    return {
      tier: isFiniteNumber(src.tier) ? src.tier : 0,
      accessories: accessories,
      aura: typeof src.aura === 'string' ? src.aura : 'none',
      actionBoost: isFiniteNumber(src.actionBoost) ? src.actionBoost : 1,
      levelIndex: isFiniteNumber(src.levelIndex) ? src.levelIndex : 0,
    };
  }

  /* ---------- 主题色 meta 同步 ---------- */

  function readThemeColorMeta() {
    try {
      const meta = document.querySelector('meta[name="theme-color"]');
      return meta ? meta.getAttribute('content') : null;
    } catch (error) {
      return null;
    }
  }

  function writeThemeColor(color) {
    if (typeof color !== 'string' || !color) return;
    try {
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta && meta.getAttribute('content') !== color) {
        meta.setAttribute('content', color);
      }
    } catch (error) {
      /* 忽略 */
    }
  }

  function desiredThemeColor(vm) {
    if (vm && vm.theme === 'night') {
      return NIGHT_THEME_COLORS[vm.mode] || NIGHT_THEME_COLORS.focus;
    }
    const pwa = getPwa();
    const bodyMode = normalizeMode(document.body && document.body.dataset ? document.body.dataset.mode : 'focus');
    if (pwa && typeof pwa.resolveThemeColor === 'function') {
      try {
        return pwa.resolveThemeColor(vm ? vm.mode : bodyMode);
      } catch (error) {
        /* 忽略 */
      }
    }
    return '#FDF6F4';
  }

  function applyThemeColorForStandby(vm) {
    if (!overlayOpen) return;
    writeThemeColor(desiredThemeColor(vm));
  }

  function restoreThemeColor() {
    const pwa = getPwa();
    const bodyMode = normalizeMode(document.body && document.body.dataset ? document.body.dataset.mode : 'focus');
    let color = null;
    if (pwa && typeof pwa.resolveThemeColor === 'function') {
      try {
        color = pwa.resolveThemeColor(bodyMode);
      } catch (error) {
        color = null;
      }
    }
    if (!color) color = previousThemeColor;
    if (color) writeThemeColor(color);
    previousThemeColor = null;
  }

  /* ---------- 文本与像素工具 ---------- */

  function pickSpeciesLine(species, scene) {
    const core = getPetCore();
    if (core && typeof core.pickLine === 'function') {
      try {
        const line = core.pickLine(species, scene, lineCursor++);
        if (typeof line === 'string' && line) return line;
      } catch (error) {
        /* 忽略 */
      }
    }
    if (scene === 'complete') return '这一轮圆满结束啦，辛苦你啦~';
    return '轻轻摸摸头，陪你继续专注~';
  }

  function drawPixelGrid(ctx, grid, x, y, palette) {
    if (!ctx || !Array.isArray(grid) || !palette) return;
    for (let r = 0; r < grid.length; r += 1) {
      const row = grid[r];
      if (typeof row !== 'string') continue;
      for (let c = 0; c < row.length; c += 1) {
        const ch = row[c];
        if (ch === '.') continue;
        const color = palette[ch];
        if (!color) continue;
        ctx.fillStyle = color;
        ctx.fillRect(x + c, y + r, 1, 1);
      }
    }
  }

  function drawSparkle(ctx, x, y, palette) {
    const main = (palette && (palette.g || palette.r)) || '#F6C453';
    const light = (palette && palette.r) || '#FFF3B8';
    ctx.fillStyle = main;
    ctx.fillRect(x + 1, y, 1, 1);
    ctx.fillRect(x, y + 1, 3, 1);
    ctx.fillRect(x + 1, y + 2, 1, 1);
    ctx.fillStyle = light;
    ctx.fillRect(x + 1, y + 1, 1, 1);
  }

  function drawGlyph(ctx, grid, x, y, color) {
    if (!ctx || !Array.isArray(grid)) return;
    ctx.fillStyle = color;
    for (let r = 0; r < grid.length; r += 1) {
      const row = grid[r];
      for (let c = 0; c < row.length; c += 1) {
        if (row[c] !== '.') ctx.fillRect(x + c, y + r, 1, 1);
      }
    }
  }

  const HEART_GRID = Object.freeze(['.x.x.', 'xxxxx', '.xxx.', '..x..']);

  function getFrameSprite(species, pose, flip) {
    const key = species + ':' + pose + ':' + (flip ? 'L' : 'R');
    if (frameCache.has(key)) return frameCache.get(key);
    const Pixels = getPetPixels();
    if (!Pixels) return null;
    let grid = null;
    try {
      grid =
        typeof Pixels.getPoseFrame === 'function'
          ? Pixels.getPoseFrame(species, pose)
          : Pixels.FRAMES && Pixels.FRAMES[species] && Pixels.FRAMES[species][pose];
    } catch (error) {
      grid = null;
    }
    const palette = Pixels.PALETTES && Pixels.PALETTES[species];
    if (!grid || !palette) return null;
    const limit = isFiniteNumber(Pixels.FRAME_CACHE_LIMIT) ? Pixels.FRAME_CACHE_LIMIT : 512;
    if (frameCache.size >= limit) frameCache.clear();
    let off;
    let octx;
    try {
      off = document.createElement('canvas');
      off.width = SPRITE_SIZE;
      off.height = SPRITE_SIZE;
      octx = off.getContext('2d');
    } catch (error) {
      return null;
    }
    if (!octx) return null;
    for (let r = 0; r < SPRITE_SIZE; r += 1) {
      const row = grid[r];
      if (typeof row !== 'string') continue;
      for (let c = 0; c < SPRITE_SIZE; c += 1) {
        const ch = row[c];
        if (ch === '.') continue;
        const color = palette[ch];
        if (!color) continue;
        octx.fillStyle = color;
        octx.fillRect(flip ? SPRITE_SIZE - 1 - c : c, r, 1, 1);
      }
    }
    frameCache.set(key, off);
    return off;
  }

  function spawnParticles(kind, count) {
    if (reducedMotion || !overlayOpen) return;
    const total = isFiniteNumber(count) ? Math.max(0, Math.floor(count)) : 0;
    if (!total) return;
    if (petStage.particles.length >= 32) return;
    const cx = petStage.x + 12;
    const cy = petStage.y + 4;
    for (let i = 0; i < total; i += 1) {
      petStage.particles.push({
        kind: kind,
        x: cx + (Math.random() - 0.5) * 12,
        y: cy + (Math.random() - 0.5) * 4,
        vx: (Math.random() - 0.5) * 10,
        vy: -10 - Math.random() * 10,
        life: 0,
        maxLife: 0.9 + Math.random() * 0.45,
      });
    }
  }

  function triggerPetReaction(type) {
    petStage.reaction = {
      type: type,
      elapsed: 0,
      duration: REACTION_DURATIONS[type] || 1200,
    };
    if (type === 'celebrate' || type === 'levelUp' || type === 'parade') {
      spawnParticles('star', 6);
      spawnParticles('heart', 4);
    } else if (type === 'pet' || type === 'heartPose' || type === 'signature') {
      spawnParticles('heart', petStage.mode === 'focus' ? 2 : 4);
    } else if (type === 'eat') {
      spawnParticles('heart', 2);
    }
  }

  /* ---------- 像素舞台渲染 ---------- */

  function currentPose() {
    const reaction = petStage.reaction;
    if (reaction) {
      const t = reaction.elapsed;
      const type = reaction.type;
      if (reducedMotion) {
        if (type === 'pet' || type === 'greet') return 'petHappy';
        if (type === 'signature') return 'sig1';
        if (type === 'celebrate' || type === 'levelUp') return 'celebrate2';
        if (type === 'parade') return 'parade2';
        if (type === 'heartPose') return 'heartPose';
        if (type === 'eat') return 'eat2';
        return 'petHappy';
      }
      if (type === 'pet') return t < 0.28 ? 'petSquish' : 'petHappy';
      if (type === 'signature') return Math.floor(t * 4) % 2 === 0 ? 'sig1' : 'sig2';
      if (type === 'celebrate' || type === 'levelUp') {
        return Math.floor(t * 4.5) % 2 === 0 ? 'celebrate1' : 'celebrate2';
      }
      if (type === 'parade') return Math.floor(t * 4.5) % 2 === 0 ? 'parade1' : 'parade2';
      if (type === 'heartPose') return 'heartPose';
      if (type === 'eat') return Math.floor(t * 5) % 2 === 0 ? 'eat1' : 'eat2';
      if (type === 'greet') return 'petHappy';
      return 'petHappy';
    }
    if (petStage.status === 'completed') {
      if (reducedMotion) return 'celebrate2';
      return Math.floor(petStage.time * 4.5) % 2 === 0 ? 'celebrate1' : 'celebrate2';
    }
    if (petStage.mode === 'focus') {
      if (reducedMotion) return 'focus1';
      return Math.floor(petStage.time * 1.1) % 2 === 0 ? 'focus1' : 'focus2';
    }
    if (petStage.mode === 'longBreak') {
      if (reducedMotion) return 'sleep1';
      return Math.floor(petStage.time * 0.9) % 2 === 0 ? 'sleep1' : 'sleep2';
    }
    if (reducedMotion) return 'stand';
    if (petStage.status === 'idle') {
      return Math.floor(petStage.time * 0.5) % 2 === 0 ? 'sit' : 'sitBlink';
    }
    const cycle = ['walk1', 'stand', 'walk2', 'stand'];
    return cycle[Math.floor(petStage.time * 4) % 4];
  }

  function stepPet(dt) {
    petStage.time += dt;
    const studyX = Math.round(petStage.logicalW * 0.36);

    if (petStage.reaction) {
      petStage.reaction.elapsed += dt;
      const durationMs = petStage.reaction.duration > 50 ? petStage.reaction.duration : 1200;
      if (petStage.reaction.elapsed >= durationMs / 1000) {
        petStage.reaction = null;
      }
    }

    if (!reducedMotion && !petStage.reaction && petStage.status !== 'completed') {
      if (petStage.mode === 'focus') {
        const diff = studyX - petStage.x;
        if (Math.abs(diff) > 0.6) {
          petStage.x += Math.sign(diff) * Math.min(Math.abs(diff), 18 * dt);
          petStage.facing = diff >= 0 ? 1 : -1;
        } else {
          petStage.facing = 1;
        }
      } else if (petStage.mode === 'shortBreak' && petStage.status === 'running') {
        petStage.x += petStage.walkDir * 12 * dt;
        petStage.facing = petStage.walkDir;
        const minX = 16;
        const maxX = Math.max(minX + 12, petStage.logicalW - 42);
        if (petStage.x <= minX) {
          petStage.x = minX;
          petStage.walkDir = 1;
        } else if (petStage.x >= maxX) {
          petStage.x = maxX;
          petStage.walkDir = -1;
        }
      }
    } else if (petStage.mode === 'focus' && petStage.status !== 'completed') {
      petStage.x = studyX;
      petStage.facing = 1;
    }

    const minX = 6;
    const maxX = Math.max(minX + 12, petStage.logicalW - 30);
    if (petStage.x < minX) petStage.x = minX;
    if (petStage.x > maxX) petStage.x = maxX;

    for (let i = petStage.particles.length - 1; i >= 0; i -= 1) {
      const p = petStage.particles[i];
      p.life += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 8 * dt;
      if (p.life >= p.maxLife) {
        petStage.particles.splice(i, 1);
      }
    }
  }

  function resizeCanvas() {
    if (!els.petCanvas || !els.petHit) return;
    const Pixels = getPetPixels();
    if (!Pixels) return;
    const dual =
      window.innerWidth > window.innerHeight && window.innerWidth >= 560;
    const logicalW = dual ? 96 : 120;
    petStage.logicalH = STAGE_LOGICAL_HEIGHT;
    if (petStage.logicalW !== logicalW || !petStage.x) {
      const prevLogical = petStage.logicalW;
      petStage.logicalW = logicalW;
      if (prevLogical !== logicalW) {
        petStage.x = Math.round((logicalW - SPRITE_SIZE) * 0.48);
      }
    }
    petStage.logicalW = logicalW;
    let cssH = 0;
    try {
      cssH = els.petHit.clientHeight || 0;
    } catch (error) {
      cssH = 0;
    }
    if (!cssH) {
      const layout = computeStandbyLayout(
        { width: window.innerWidth, height: window.innerHeight },
        { dpr: window.devicePixelRatio || 1 }
      );
      cssH = layout.stage.cssHeight;
    }
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const scale = Math.max(2, Math.round((cssH * dpr) / STAGE_LOGICAL_HEIGHT));
    const targetW = logicalW * scale;
    const targetH = STAGE_LOGICAL_HEIGHT * scale;
    if (els.petCanvas.width !== targetW) els.petCanvas.width = targetW;
    if (els.petCanvas.height !== targetH) els.petCanvas.height = targetH;
    if (!petCtx) {
      try {
        petCtx = els.petCanvas.getContext('2d');
      } catch (error) {
        petCtx = null;
      }
    }
    if (petCtx) petCtx.imageSmoothingEnabled = false;
    const maxX = Math.max(6 + 12, logicalW - 30);
    petStage.x = clamp(petStage.x, 6, maxX);
  }

  function drawDeskAndPet() {
    if (!els.petCanvas) return;
    if (!petCtx) {
      try {
        petCtx = els.petCanvas.getContext('2d');
      } catch (error) {
        petCtx = null;
      }
    }
    if (!petCtx) return;
    const Pixels = getPetPixels();
    if (!Pixels) return;
    const ctx = petCtx;
    const W = petStage.logicalW;
    const H = petStage.logicalH;
    const scale = Math.max(1, Math.round(els.petCanvas.width / W));
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = 1;

    const mode = normalizeMode(petStage.mode);
    const species = resolveSpeciesId(petStage.species);
    const themeKey = petStage.theme === 'cream' ? 'cream' : 'night';
    let deskPalette;
    if (themeKey === 'night') {
      deskPalette = NIGHT_DESK_THEMES[mode] || NIGHT_DESK_THEMES.focus;
    } else {
      deskPalette = (Pixels.DESK_THEMES && Pixels.DESK_THEMES[mode]) || Pixels.DESK_THEMES.focus;
    }

    /* 墙面与柔和窗框 */
    ctx.fillStyle = deskPalette.wall;
    ctx.fillRect(0, 0, W, 28);

    const winW = 28;
    const winX = Math.round((W - winW) / 2);
    ctx.fillStyle = deskPalette.win;
    ctx.fillRect(winX, 4, winW, 16);
    ctx.fillStyle = deskPalette.mullion;
    ctx.fillRect(winX + 13, 4, 2, 16);
    ctx.fillRect(winX, 11, winW, 2);

    /* 柔和台灯微光 */
    ctx.fillStyle = deskPalette.lampGlow;
    ctx.fillRect(Math.round(W * 0.24), 2, Math.round(W * 0.52), 26);

    /* 桌面 */
    ctx.fillStyle = deskPalette.desk;
    ctx.fillRect(0, 28, W, 8);
    ctx.fillStyle = deskPalette.shine;
    ctx.fillRect(0, 28, W, 1);
    ctx.fillStyle = deskPalette.edge;
    ctx.fillRect(0, 34, W, 2);

    /* 左侧迷你盆栽 */
    ctx.fillStyle = deskPalette.leaf;
    ctx.fillRect(6, 19, 2, 1);
    ctx.fillRect(4, 21, 2, 1);
    ctx.fillRect(8, 21, 2, 1);
    ctx.fillRect(5, 20, 1, 2);
    ctx.fillRect(7, 19, 1, 3);
    ctx.fillRect(9, 20, 1, 2);
    ctx.fillStyle = deskPalette.pot;
    ctx.fillRect(5, 24, 4, 4);
    ctx.fillStyle = deskPalette.potRim;
    ctx.fillRect(4, 23, 6, 1);

    /* 右侧迷你书堆 */
    const bx = W - 17;
    ctx.fillStyle = deskPalette.book2;
    ctx.fillRect(bx + 2, 22, 8, 3);
    ctx.fillStyle = deskPalette.page;
    ctx.fillRect(bx + 3, 23, 6, 1);
    ctx.fillStyle = deskPalette.book1;
    ctx.fillRect(bx, 25, 12, 2);
    ctx.fillStyle = deskPalette.page;
    ctx.fillRect(bx + 1, 25, 10, 1);
    ctx.fillStyle = deskPalette.edge;
    ctx.fillRect(bx, 27, 12, 1);

    /* 专注态摊开小书（企鹅戴耳机，不画书） */
    if (mode === 'focus' && species !== 'penguin') {
      const studyX = Math.round(W * 0.36);
      const bookX = Math.min(W - 15, studyX + 22);
      ctx.fillStyle = deskPalette.page;
      ctx.fillRect(bookX + 1, 24, 5, 1);
      ctx.fillRect(bookX + 8, 24, 5, 1);
      ctx.fillRect(bookX, 25, 6, 2);
      ctx.fillRect(bookX + 8, 25, 6, 2);
      ctx.fillStyle = deskPalette.book1;
      ctx.fillRect(bookX + 6, 24, 2, 4);
      ctx.fillStyle = deskPalette.book2;
      ctx.fillRect(bookX, 27, 14, 1);
    }

    /* 宠物投影 */
    const pose = currentPose();
    const ox = Math.round(petStage.x);
    const hop = pose === 'celebrate1' || pose === 'petHappy' ? -1 : 0;
    const oy = petStage.y + hop;
    if (els.overlay) {
      els.overlay.dataset.petPose = pose;
      els.overlay.dataset.petSpecies = species;
      els.overlay.dataset.petReaction = petStage.reaction
        ? petStage.reaction.type + ':' + petStage.reaction.elapsed.toFixed(2) + ':' + petStage.reaction.duration
        : 'none';
    }
    ctx.fillStyle = deskPalette.shadow;
    ctx.fillRect(ox + 5, 29, 14, 2);

    /* 24×24 真实奶油像素宠物 */
    const sprite = getFrameSprite(species, pose, petStage.facing < 0);
    if (sprite) ctx.drawImage(sprite, ox, oy, SPRITE_SIZE, SPRITE_SIZE);

    /* 配饰（按 ANCHORS 与当前好感修饰器绘制，睡眠/隐藏颈饰语义遵循锚点） */
    const palette = Pixels.PALETTES && Pixels.PALETTES[species] ? Pixels.PALETTES[species] : null;
    if (palette) {
      let anchor = null;
      try {
        anchor =
          typeof Pixels.getPoseAnchor === 'function'
            ? Pixels.getPoseAnchor(species, pose)
            : Pixels.ANCHORS && Pixels.ANCHORS[species] && Pixels.ANCHORS[species][pose];
      } catch (error) {
        anchor = null;
      }
      if (!anchor && Pixels.ANCHORS && Pixels.ANCHORS[species]) {
        anchor = Pixels.ANCHORS[species].stand;
      }
      const mods = petStage.modifiers || { accessories: [] };
      const accessories = Array.isArray(mods.accessories) ? mods.accessories : [];
      const hasAccessory = function (id) {
        return accessories.indexOf(id) !== -1;
      };
      if (anchor) {
        const sleeping = anchor.isSleep === true;
        if (hasAccessory('collar') && !sleeping) {
          const y = oy + anchor.neckY;
          ctx.fillStyle = palette.k;
          ctx.fillRect(ox + 7, y, 1, 1);
          ctx.fillRect(ox + 16, y, 1, 1);
          ctx.fillStyle = palette.c;
          ctx.fillRect(ox + 8, y, 8, 1);
        }
        if (hasAccessory('charm') && !sleeping) {
          const y = oy + anchor.charmY;
          ctx.fillStyle = palette.k;
          ctx.fillRect(ox + 10, y, 1, 2);
          ctx.fillRect(ox + 13, y, 1, 2);
          ctx.fillStyle = palette.g;
          ctx.fillRect(ox + 11, y, 2, 2);
          ctx.fillStyle = palette.r;
          ctx.fillRect(ox + 11, y, 1, 1);
        }
        if (hasAccessory('sparkle')) {
          const tw = reducedMotion ? 0 : Math.floor(petStage.time * 3) % 2;
          drawSparkle(ctx, ox + 1, oy + 4 + tw, palette);
          drawSparkle(ctx, ox + 22, oy + 3 - tw, palette);
        }
        if (hasAccessory('crown') && Array.isArray(Pixels.CROWN_GRID)) {
          drawPixelGrid(
            ctx,
            Pixels.CROWN_GRID,
            ox + anchor.crownX,
            Math.max(0, oy + anchor.crownY),
            palette
          );
        }
      }
    }

    /* 粒子层（爱心与星光；reduced-motion 下不生成） */
    for (let i = 0; i < petStage.particles.length; i += 1) {
      const p = petStage.particles[i];
      const px = Math.round(p.x);
      const py = Math.round(p.y);
      if (p.kind === 'heart') {
        drawGlyph(ctx, HEART_GRID, px - 2, py - 2, '#F07D86');
      } else {
        ctx.fillStyle = '#F6C453';
        ctx.fillRect(px + 1, py, 1, 1);
        ctx.fillRect(px, py + 1, 3, 1);
        ctx.fillRect(px + 1, py + 2, 1, 1);
      }
    }
  }

  /* ---------- 视图模型与渲染 ---------- */

  function buildViewModel() {
    const ctrl = controller ? controller.getState() : { theme: DEFAULT_THEME, confirmingSkip: false };
    const wake = wakeLockController ? wakeLockController.getState() : { status: 'unsupported' };
    return deriveStandbyViewModel({
      timer: lastSnapshot.timer,
      pet: lastSnapshot.pet,
      bond: lastSnapshot.bond,
      wakeLock: wake,
      theme: ctrl.theme,
      confirmingSkip: ctrl.confirmingSkip,
      platform: activePlatform,
    });
  }

  function announce(text) {
    if (!els.announcer || typeof text !== 'string' || !text) return;
    try {
      els.announcer.textContent = '';
      els.announcer.textContent = text;
    } catch (error) {
      /* 忽略 */
    }
  }

  function showSpeech(text, durationMs) {
    if (!els.petSpeech || typeof text !== 'string' || !text) return;
    if (speechTimer !== null) {
      clearTimeout(speechTimer);
      speechTimer = null;
    }
    els.petSpeech.textContent = text;
    els.petSpeech.classList.add('is-visible');
    const ms = isFiniteNumber(durationMs) && durationMs > 0 ? durationMs : 2400;
    speechTimer = setTimeout(function () {
      speechTimer = null;
      if (els.petSpeech) els.petSpeech.classList.remove('is-visible');
    }, ms);
  }

  function clearSpeech() {
    if (speechTimer !== null) {
      clearTimeout(speechTimer);
      speechTimer = null;
    }
    if (els.petSpeech) {
      els.petSpeech.classList.remove('is-visible');
      els.petSpeech.textContent = '';
    }
  }

  function renderWakeState(vm) {
    if (!els.wakeRow) return;
    const degraded = vm.wakeDegraded === true;
    els.wakeRow.classList.toggle('is-degraded', degraded);
    if (els.wakeText && els.wakeText.textContent !== vm.wakeText) {
      els.wakeText.textContent = vm.wakeText;
    }
    if (els.wakeRetry) {
      els.wakeRetry.hidden = vm.wakeCanRetry !== true;
    }
    const key = vm.wakeStatus + '|' + vm.wakeText;
    if (overlayOpen && key !== lastWakeAnnounce) {
      lastWakeAnnounce = key;
      announce(vm.wakeText);
    }
  }

  function createDockButton(label, buttonClass, testId, ariaLabel, onClick) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sb-dock-btn' + (buttonClass ? ' ' + buttonClass : '');
    if (testId) btn.setAttribute('data-testid', testId);
    if (ariaLabel) btn.setAttribute('aria-label', ariaLabel);
    btn.textContent = label;
    btn.addEventListener('click', function (event) {
      event.stopPropagation();
      if (typeof onClick === 'function') onClick(event);
    });
    return btn;
  }

  function invokePrimaryAction() {
    const bridge = getBridge();
    if (bridge && typeof bridge.primaryAction === 'function') {
      try {
        bridge.primaryAction();
      } catch (error) {
        /* 忽略 */
      }
    }
    if (controller) controller.noteActivity();
    syncFromBridge();
  }

  function renderDock(vm) {
    if (!els.dock) return;
    const ctrl = controller ? controller.getState() : { theme: vm.theme };
    const dockKey = [
      vm.dockMode,
      vm.primaryLabel,
      vm.primaryKind,
      vm.mode,
      vm.status,
      vm.theme,
      vm.canSkip ? '1' : '0',
      ctrl.theme,
    ].join('|');
    if (dockKey === lastDockKey && els.dock.children.length > 0) return;
    lastDockKey = dockKey;

    const active = document.activeElement;
    const focusWasInDock = !!(active && els.dock.contains(active));

    const fragment = document.createDocumentFragment();
    if (vm.dockMode === 'confirm-skip') {
      const prompt = document.createElement('span');
      prompt.className = 'sb-inline-prompt';
      prompt.setAttribute('data-testid', 'standby-skip-prompt');
      prompt.textContent = '跳过本轮？';
      fragment.appendChild(prompt);
      fragment.appendChild(
        createDockButton(
          '确认跳过',
          'is-primary',
          'standby-dock-confirm-skip',
          '确认跳过当前阶段',
          function () {
            if (controller) controller.confirmSkip();
            syncFromBridge();
          }
        )
      );
      fragment.appendChild(
        createDockButton(
          '取消',
          'is-subtle',
          'standby-dock-cancel-skip',
          '取消跳过，继续当前阶段',
          function () {
            if (controller) controller.cancelSkip();
            syncFromBridge();
          }
        )
      );
    } else if (vm.dockMode === 'completed') {
      fragment.appendChild(
        createDockButton(
          vm.primaryLabel,
          'is-primary',
          'standby-dock-next',
          vm.primaryLabel,
          function () {
            invokePrimaryAction();
          }
        )
      );
      const themeLabel = vm.theme === 'night' ? '奶油' : '夜间';
      fragment.appendChild(
        createDockButton(
          themeLabel,
          'is-subtle',
          'standby-dock-theme',
          vm.theme === 'night' ? '切换为原版奶油浅色' : '切换为暖暗护眼夜间版',
          function () {
            if (controller) controller.toggleTheme();
            if (controller) controller.noteActivity();
            syncFromBridge();
          }
        )
      );
      fragment.appendChild(
        createDockButton('退出', '', 'standby-dock-exit', '退出桌面摆件模式', function () {
          closeOverlay();
        })
      );
    } else {
      fragment.appendChild(
        createDockButton(
          vm.primaryLabel,
          'is-primary',
          'standby-dock-primary',
          vm.primaryLabel,
          function () {
            invokePrimaryAction();
          }
        )
      );
      fragment.appendChild(
        createDockButton(
          '跳过',
          '',
          'standby-dock-skip',
          '跳过当前阶段',
          function () {
            if (controller) controller.requestSkip();
            syncFromBridge();
          }
        )
      );
      const divider = document.createElement('span');
      divider.className = 'sb-dock-divider';
      divider.setAttribute('aria-hidden', 'true');
      fragment.appendChild(divider);
      const themeLabel = vm.theme === 'night' ? '奶油' : '夜间';
      fragment.appendChild(
        createDockButton(
          themeLabel,
          'is-subtle',
          'standby-dock-theme',
          vm.theme === 'night' ? '切换为原版奶油浅色' : '切换为暖暗护眼夜间版',
          function () {
            if (controller) controller.toggleTheme();
            if (controller) controller.noteActivity();
            syncFromBridge();
          }
        )
      );
      fragment.appendChild(
        createDockButton('退出', '', 'standby-dock-exit', '退出桌面摆件模式', function () {
          closeOverlay();
        })
      );
    }

    while (els.dock.firstChild) els.dock.removeChild(els.dock.firstChild);
    els.dock.appendChild(fragment);

    if (focusWasInDock && active && !document.contains(active)) {
      const firstButton = els.dock.querySelector('button');
      if (firstButton && typeof firstButton.focus === 'function') {
        try {
          firstButton.focus({ preventScroll: true });
        } catch (error) {
          /* 忽略 */
        }
      }
    }
  }

  function renderDockVisibility(vm) {
    if (!els.dock) return;
    const ctrl = controller ? controller.getState() : { dockVisible: true };
    const shown = vm.forceDockVisible || ctrl.dockVisible;
    els.dock.classList.toggle('is-hidden', !shown);
    els.dock.setAttribute('aria-hidden', shown ? 'false' : 'true');
    if (els.tapHint) els.tapHint.classList.toggle('is-visible', !shown);
    if (els.overlay) els.overlay.dataset.dockVisible = shown ? 'true' : 'false';
  }

  function syncThemeSettings() {
    if (!els.settingsGroup) return;
    const theme = controller ? controller.getState().theme : DEFAULT_THEME;
    const setBtnState = function (btn, active) {
      if (!btn) return;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    };
    setBtnState(els.themeNightBtn, theme === 'night');
    setBtnState(els.themeCreamBtn, theme === 'cream');
  }

  function renderAll() {
    if (!els.overlay) return;
    const vm = buildViewModel();
    const overlay = els.overlay;
    overlay.dataset.standbyTheme = vm.theme;
    overlay.dataset.mode = vm.mode;
    overlay.dataset.status = vm.status;
    applyThemeColorForStandby(vm);

    petStage.species = vm.species;
    petStage.mode = vm.mode;
    petStage.status = vm.status;
    petStage.theme = vm.theme;
    const petSnap = lastSnapshot.pet && typeof lastSnapshot.pet === 'object' ? lastSnapshot.pet : null;
    petStage.modifiers = normalizeModifiersForStage(petSnap ? petSnap.modifiers : null);

    if (els.phaseText && els.phaseText.textContent !== vm.phaseText) {
      els.phaseText.textContent = vm.phaseText;
    }
    if (els.digits && els.digits.textContent !== vm.timeText) {
      els.digits.textContent = vm.timeText;
    }
    if (els.progressFill) {
      const widthStyle = vm.progressPct + '%';
      if (els.progressFill.style.width !== widthStyle) els.progressFill.style.width = widthStyle;
    }
    if (els.completionCopy) {
      if (vm.completionCopy) {
        if (els.completionCopy.textContent !== vm.completionCopy) {
          els.completionCopy.textContent = vm.completionCopy;
        }
        els.completionCopy.hidden = false;
      } else {
        els.completionCopy.hidden = true;
      }
    }
    renderWakeState(vm);
    if (els.petCaption && els.petCaption.textContent !== vm.petCaption) {
      els.petCaption.textContent = vm.petCaption;
    }
    renderDock(vm);
    renderDockVisibility(vm);
    syncThemeSettings();

    if (overlayOpen && vm.phaseText !== lastPhaseAnnounce) {
      const first = lastPhaseAnnounce === '';
      lastPhaseAnnounce = vm.phaseText;
      if (!first) announce(vm.phaseText);
    }

    if (reducedMotion && overlayOpen) {
      drawDeskAndPet();
    }
  }

  /* ---------- 桥同步与完成态边沿 ---------- */

  function syncFromBridge() {
    if (!overlayOpen || syncing) return buildViewModel();
    syncing = true;
    try {
      const bridge = getBridge();
      const timer = readTimerSnapshot(bridge);
      const pet = readPetSnapshot(bridge);
      const species = pet && typeof pet.species === 'string' ? resolveSpeciesId(pet.species) : 'cat';
      const bond = readBondSnapshot(bridge, species);
      lastSnapshot = { timer: timer, pet: pet, bond: bond };

      const prevStatus = lastTimerStatus;
      const nextStatus = timer ? normalizeStatus(timer.status) : 'idle';

      const active = pet && typeof pet.activeReaction === 'string' ? pet.activeReaction : null;
      if (active && active !== lastMirroredReaction) {
        lastMirroredReaction = active;
        triggerPetReaction(active);
      } else if (!active) {
        lastMirroredReaction = null;
      }

      lastTimerStatus = nextStatus;

      if (prevStatus !== null && prevStatus !== 'completed' && nextStatus === 'completed') {
        const levelIndex =
          pet && pet.modifiers && isFiniteNumber(pet.modifiers.levelIndex)
            ? pet.modifiers.levelIndex
            : 0;
        triggerPetReaction(levelIndex >= 4 ? 'parade' : 'celebrate');
        showSpeech(pickSpeciesLine(species, 'complete'), 3000);
      }

      if (prevStatus !== null && prevStatus !== nextStatus && controller) {
        controller.refreshDock();
      }

      renderAll();
      return buildViewModel();
    } catch (error) {
      return buildViewModel();
    } finally {
      syncing = false;
    }
  }

  function handleControllerState() {
    if (!overlayOpen) return;
    if (syncing) {
      renderAll();
      return;
    }
    syncFromBridge();
  }

  function handleWakeChange() {
    if (!overlayOpen) return;
    renderAll();
  }

  /* ---------- 循环、漂移、可见性与降级 ---------- */

  function applyDrift() {
    if (!els.driftLayer) return;
    const state = controller ? controller.getState() : { driftIndex: 0 };
    const offset = computeDriftOffset(state.driftIndex, { reducedMotion: reducedMotion });
    els.driftLayer.style.transform =
      'translate3d(' + offset.x + 'px, ' + offset.y + 'px, 0)';
    if (els.overlay) {
      els.overlay.dataset.driftX = String(offset.x);
      els.overlay.dataset.driftY = String(offset.y);
    }
  }

  function stepPetFrame(timestamp) {
    rafId = null;
    if (!overlayOpen || document.hidden || reducedMotion) return;
    const now = isFiniteNumber(timestamp) ? timestamp : 0;
    const dtMs = lastTs === null ? 0 : Math.min(50, Math.max(0, now - lastTs));
    lastTs = now;
    stepPet(dtMs / 1000);
    drawDeskAndPet();
    rafId = window.requestAnimationFrame(stepPetFrame);
  }

  function startRaf() {
    if (rafId !== null || reducedMotion || !overlayOpen || document.hidden) return;
    lastTs = null;
    rafId = window.requestAnimationFrame(stepPetFrame);
  }

  function stopRaf() {
    if (rafId !== null) {
      try {
        window.cancelAnimationFrame(rafId);
      } catch (error) {
        /* 忽略 */
      }
      rafId = null;
    }
    lastTs = null;
  }

  function startLoops() {
    stopLoops();
    if (!overlayOpen) return;
    if (pollTimer === null) {
      pollTimer = window.setInterval(function () {
        if (document.hidden) return;
        syncFromBridge();
      }, 250);
    }
    if (driftTimer === null) {
      driftTimer = window.setInterval(function () {
        if (document.hidden || !overlayOpen || !controller) return;
        controller.stepDrift();
        applyDrift();
      }, DRIFT_INTERVAL_MS);
    }
    startRaf();
  }

  function stopLoops() {
    if (pollTimer !== null) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
    if (driftTimer !== null) {
      clearInterval(driftTimer);
      driftTimer = null;
    }
    stopRaf();
  }

  function applyReducedMotion() {
    reducedMotion = !!(reducedMotionQuery && reducedMotionQuery.matches);
    petStage.reducedMotion = reducedMotion;
    if (els.overlay) els.overlay.dataset.reducedMotion = reducedMotion ? 'true' : 'false';
    if (reducedMotion) {
      petStage.particles = [];
      stopRaf();
      if (overlayOpen) {
        applyDrift();
        drawDeskAndPet();
      }
    } else if (overlayOpen && !document.hidden) {
      applyDrift();
      startRaf();
    }
  }

  function handleReducedMotionChange() {
    applyReducedMotion();
  }

  function handleVisibilityChange() {
    if (!overlayOpen) return;
    if (document.hidden) {
      stopLoops();
      return;
    }
    startLoops();
    applyReducedMotion();
    syncFromBridge();
    applyDrift();
  }

  /* ---------- 全屏与历史栈 ---------- */

  function requestFullscreenSafe() {
    try {
      if (document.fullscreenElement || document.webkitFullscreenElement) return;
      if (typeof document.fullscreenEnabled === 'boolean' && !document.fullscreenEnabled) return;
      const el = document.documentElement;
      if (!el) return;
      const fn = el.requestFullscreen || el.webkitRequestFullscreen;
      if (typeof fn !== 'function') return;
      const result = fn.call(el);
      if (result && typeof result.then === 'function') {
        result.then(
          function () {
            enteredFullscreen = true;
          },
          function () {
            enteredFullscreen = false;
          }
        );
      }
    } catch (error) {
      enteredFullscreen = false;
    }
  }

  function exitFullscreenSafe() {
    try {
      const el = document.fullscreenElement || document.webkitFullscreenElement;
      if (!el) {
        enteredFullscreen = false;
        return;
      }
      const fn = document.exitFullscreen || document.webkitExitFullscreen;
      if (typeof fn === 'function') {
        const result = fn.call(document);
        if (result && typeof result.catch === 'function') result.catch(function () {});
      }
    } catch (error) {
      /* 忽略 */
    }
    enteredFullscreen = false;
  }

  function handleFullscreenChange() {
    enteredFullscreen = !!(document.fullscreenElement || document.webkitFullscreenElement);
  }

  function handlePopState() {
    if (pendingHistoryBack) {
      pendingHistoryBack = false;
      return;
    }
    if (overlayOpen) closeOverlay({ fromHistory: true });
  }

  function cleanupHistoryState() {
    try {
      if (window.history && window.history.state && window.history.state.standby) {
        pendingHistoryBack = true;
        window.history.back();
        setTimeout(function () {
          pendingHistoryBack = false;
        }, 800);
      }
    } catch (error) {
      pendingHistoryBack = false;
    }
  }

  /* ---------- 焦点与键盘 ---------- */

  function focusOverlay() {
    if (!els.overlay) return;
    try {
      els.overlay.focus({ preventScroll: true });
    } catch (error) {
      try {
        els.overlay.focus();
      } catch (innerError) {
        /* 忽略 */
      }
    }
  }

  function restoreFocus() {
    const candidates = [
      previousFocus,
      els.openBtn,
      document.getElementById('settings-open-btn'),
      document.getElementById('primary-action-btn'),
    ];
    previousFocus = null;
    for (let i = 0; i < candidates.length; i += 1) {
      const el = candidates[i];
      if (!el || typeof el.focus !== 'function' || !document.contains(el)) continue;
      if (el.hidden) continue;
      if (typeof el.closest === 'function' && el.closest('[hidden]')) continue;
      try {
        el.focus({ preventScroll: true });
        if (document.activeElement === el) return;
      } catch (error) {
        /* 忽略 */
      }
    }
  }

  function getOverlayFocusable() {
    if (!els.overlay) return [];
    const nodes = els.overlay.querySelectorAll('button:not([disabled])');
    const list = [];
    for (let i = 0; i < nodes.length; i += 1) {
      const node = nodes[i];
      if (node.hidden || node.tabIndex < 0) continue;
      if (node.closest('[hidden]')) continue;
      if (node.closest('.sb-dock.is-hidden')) continue;
      let rect = null;
      try {
        rect = node.getBoundingClientRect();
      } catch (error) {
        rect = null;
      }
      if (!rect || (rect.width === 0 && rect.height === 0)) continue;
      list.push(node);
    }
    return list;
  }

  function handleOverlayKeyDown(event) {
    if (!overlayOpen || !event) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target;
    if (!target || typeof target.closest !== 'function') return;
    const btn = target.closest('button');
    if (!btn || !els.overlay.contains(btn)) return;
    const key = event.key;
    const isSpace = key === ' ' || key === 'Spacebar' || event.code === 'Space';
    const isEnter = key === 'Enter' || event.code === 'Enter';
    if (!isSpace && !isEnter) return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) {
      try {
        btn.click();
      } catch (error) {
        /* 忽略 */
      }
    }
  }

  function handleDocumentKeyDown(event) {
    if (!overlayOpen || !event || event.isComposing) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    keyboardInputActive = true;
    const key = event.key;
    const code = event.code;
    const target = event.target;
    const targetBtn =
      target && typeof target.closest === 'function' ? target.closest('button') : null;
    const insideOverlayButton = !!(targetBtn && els.overlay && els.overlay.contains(targetBtn));

    if (key === 'Escape' || key === 'Esc') {
      event.preventDefault();
      event.stopPropagation();
      if (event.repeat) return;
      const ctrlState = controller ? controller.getState() : { confirmingSkip: false };
      if (ctrlState.confirmingSkip) {
        if (controller) controller.cancelSkip();
        syncFromBridge();
      } else {
        closeOverlay();
      }
      return;
    }

    if (key === 'Tab') {
      if (!els.overlay) return;
      const list = getOverlayFocusable();
      const active = document.activeElement;
      if (!list.length) {
        event.preventDefault();
        event.stopPropagation();
        focusOverlay();
        return;
      }
      const first = list[0];
      const last = list[list.length - 1];
      const isButton = !!(active && active.tagName === 'BUTTON' && els.overlay.contains(active));
      event.stopPropagation();
      if (event.shiftKey) {
        if (!isButton || active === first) {
          event.preventDefault();
          try {
            last.focus({ preventScroll: true });
          } catch (error) {
            last.focus();
          }
        }
      } else if (!isButton || active === last) {
        event.preventDefault();
        try {
          first.focus({ preventScroll: true });
        } catch (error) {
          first.focus();
        }
      }
      return;
    }

    if (key === ' ' || key === 'Spacebar' || code === 'Space') {
      if (insideOverlayButton) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.repeat) return;
      if (controller && controller.getState().confirmingSkip) return;
      invokePrimaryAction();
      return;
    }

    if (key === 'Enter' || code === 'Enter') {
      if (insideOverlayButton) return;
      event.preventDefault();
      event.stopPropagation();
      return;
    }

    const lower = typeof key === 'string' && key.length === 1 ? key.toLowerCase() : key;
    if (
      lower === 'r' ||
      lower === 's' ||
      lower === 'm' ||
      lower === '1' ||
      lower === '2' ||
      lower === '3'
    ) {
      event.preventDefault();
      event.stopPropagation();
    }
  }

  /* ---------- 打开、关闭与交互事件 ---------- */

  function handleOverlayClick(event) {
    if (!overlayOpen) return;
    const target = event.target;
    if (target && typeof target.closest === 'function') {
      if (target.closest('button')) return;
      if (target.closest('.sb-dock')) return;
    }
    if (!controller) return;
    controller.toggleDock();
  }

  function handlePetTap(event) {
    if (event) {
      event.stopPropagation();
      if (typeof event.preventDefault === 'function') event.preventDefault();
    }
    if (!overlayOpen) return;
    const bridge = getBridge();
    let result = null;
    if (bridge && typeof bridge.performPetTap === 'function') {
      try {
        result = bridge.performPetTap();
      } catch (error) {
        result = null;
      }
    }
    const species = petStage.species;
    const reactionType =
      result && typeof result.reactionType === 'string' && result.reactionType
        ? result.reactionType
        : 'pet';
    let line = '';
    if (result && typeof result.line === 'string' && result.line) {
      line = result.line;
    }
    if (!line) line = pickSpeciesLine(species, 'pet');
    lastMirroredReaction = reactionType;
    triggerPetReaction(reactionType);
    showSpeech(line, 2300);
    if (controller) controller.noteActivity();
  }

  function handleWakeRetry(event) {
    if (event) {
      event.stopPropagation();
      if (typeof event.preventDefault === 'function') event.preventDefault();
    }
    if (!overlayOpen || !wakeLockController) return;
    const result = wakeLockController.retry();
    if (result && typeof result.catch === 'function') result.catch(function () {});
  }

  function handleDockFocusIn() {
    if (controller) controller.noteActivity();
  }

  function openOverlay(trigger) {
    if (!initialized || overlayOpen) return false;
    const activeEl = document.activeElement;
    previousFocus =
      trigger && typeof trigger.focus === 'function'
        ? trigger
        : activeEl && activeEl !== document.body
          ? activeEl
          : null;
    previousThemeColor = readThemeColorMeta();
    overlayOpen = true;
    lastTimerStatus = null;
    lastDockKey = '';
    lastWakeAnnounce = '';
    lastPhaseAnnounce = '';
    lastMirroredReaction = null;
    petStage.reaction = null;
    petStage.particles = [];

    document.body.classList.add('standby-open');
    els.overlay.hidden = false;
    els.openBtn.setAttribute('aria-pressed', 'true');
    els.openBtn.classList.add('is-active');

    try {
      if (window.history && typeof window.history.pushState === 'function') {
        window.history.pushState({ standby: true }, '');
      }
    } catch (error) {
      /* file:// 或受限环境忽略 */
    }

    requestFullscreenSafe();
    if (controller) controller.open();
    resizeCanvas();
    syncFromBridge();
    applyDrift();
    applyReducedMotion();
    startLoops();
    focusOverlay();
    return true;
  }

  function closeOverlay(options) {
    if (!initialized || !overlayOpen) return false;
    const opts = options && typeof options === 'object' ? options : {};
    overlayOpen = false;
    stopLoops();
    clearSpeech();
    if (controller) controller.close();
    if (enteredFullscreen) exitFullscreenSafe();
    els.overlay.hidden = true;
    document.body.classList.remove('standby-open');
    els.openBtn.setAttribute('aria-pressed', 'false');
    els.openBtn.classList.remove('is-active');
    restoreThemeColor();
    if (!opts.fromHistory && !opts.fromPageHide) {
      cleanupHistoryState();
    }
    if (!opts.fromPageHide) {
      restoreFocus();
    }
    return true;
  }

  function handlePageHide() {
    if (!overlayOpen) {
      if (wakeLockController) {
        try {
          wakeLockController.release();
        } catch (error) {
          /* 忽略 */
        }
      }
      return;
    }
    closeOverlay({ fromPageHide: true });
  }

  function handleSettingsOpenStandby(event) {
    if (event) {
      event.preventDefault();
      event.stopPropagation();
    }
    const settingsOverlay = document.getElementById('settings-overlay');
    const settingsCloseBtn = document.getElementById('settings-close-btn');
    if (
      settingsOverlay &&
      settingsOverlay.hidden === false &&
      settingsCloseBtn &&
      typeof settingsCloseBtn.click === 'function'
    ) {
      try {
        settingsCloseBtn.click();
      } catch (error) {
        /* 忽略 */
      }
    }
    openOverlay(null);
  }

  function handleSettingsThemeClick(theme) {
    if (!controller) return;
    controller.setTheme(theme);
    syncThemeSettings();
  }

  function bindEvents() {
    if (els.openBtn) {
      els.openBtn.addEventListener('click', function () {
        openOverlay(els.openBtn);
      });
    }
    if (els.overlay) {
      els.overlay.addEventListener('click', handleOverlayClick);
      els.overlay.addEventListener('keydown', handleOverlayKeyDown);
    }
    if (els.petHit) {
      els.petHit.addEventListener('click', handlePetTap);
    }
    if (els.wakeRetry) {
      els.wakeRetry.addEventListener('click', handleWakeRetry);
    }
    if (els.dock) {
      els.dock.addEventListener('focusin', handleDockFocusIn);
    }
    if (els.settingsOpenBtn) {
      els.settingsOpenBtn.addEventListener('click', handleSettingsOpenStandby);
    }
    if (els.themeNightBtn) {
      els.themeNightBtn.addEventListener('click', function () {
        handleSettingsThemeClick('night');
      });
    }
    if (els.themeCreamBtn) {
      els.themeCreamBtn.addEventListener('click', function () {
        handleSettingsThemeClick('cream');
      });
    }
    document.addEventListener('keydown', handleDocumentKeyDown, true);
    document.addEventListener(
      'pointerdown',
      function () {
        keyboardInputActive = false;
      },
      true
    );
    document.addEventListener(
      'touchstart',
      function () {
        keyboardInputActive = false;
      },
      { capture: true, passive: true }
    );
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleResize);
    window.addEventListener('popstate', handlePopState);
    window.addEventListener('pagehide', handlePageHide);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
  }

  function handleResize() {
    if (!overlayOpen) return;
    resizeCanvas();
    applyReducedMotion();
    drawDeskAndPet();
  }

  function setupReducedMotion() {
    try {
      if (typeof window.matchMedia !== 'function') {
        reducedMotion = false;
        return;
      }
      reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
      reducedMotion = !!reducedMotionQuery.matches;
      if (typeof reducedMotionQuery.addEventListener === 'function') {
        reducedMotionQuery.addEventListener('change', handleReducedMotionChange);
      } else if (typeof reducedMotionQuery.addListener === 'function') {
        reducedMotionQuery.addListener(handleReducedMotionChange);
      }
    } catch (error) {
      reducedMotion = false;
      reducedMotionQuery = null;
    }
  }

  function init() {
    if (initialized) return true;
    if (typeof document === 'undefined' || !document.getElementById) return false;

    els = {
      openBtn: document.getElementById('standby-open-btn'),
      overlay: document.getElementById('standby-overlay'),
      driftLayer: document.getElementById('standby-drift-layer'),
      phaseText: document.getElementById('standby-phase-text'),
      digits: document.getElementById('standby-digits'),
      progressFill: document.getElementById('standby-progress-fill'),
      completionCopy: document.getElementById('standby-completion-copy'),
      wakeRow: document.getElementById('standby-wake-row'),
      wakeText: document.getElementById('standby-wake-text'),
      wakeRetry: document.getElementById('standby-wake-retry'),
      announcer: document.getElementById('standby-announcer'),
      petSpeech: document.getElementById('standby-pet-speech'),
      petHit: document.getElementById('standby-pet-hit'),
      petCanvas: document.getElementById('standby-pet-canvas'),
      petCaption: document.getElementById('standby-pet-caption'),
      dock: document.getElementById('standby-dock'),
      tapHint: document.getElementById('standby-tap-hint'),
      settingsGroup: document.getElementById('standby-settings-group'),
      settingsOpenBtn: document.getElementById('standby-settings-open-btn'),
      themeNightBtn: document.getElementById('standby-setting-theme-night'),
      themeCreamBtn: document.getElementById('standby-setting-theme-cream'),
    };

    if (!els.openBtn || !els.overlay) return false;

    storageRef = getStorage();
    activePlatform = readPlatform();
    const visibility = resolveStandbyEntryVisibility(activePlatform);
    entryVisible = visibility.visible === true;

    if (entryVisible) {
      els.openBtn.hidden = false;
      if (els.settingsGroup) els.settingsGroup.hidden = false;
    } else {
      els.openBtn.hidden = true;
      els.openBtn.setAttribute('data-standby-hidden-reason', visibility.reason || 'hidden');
      if (els.settingsGroup) els.settingsGroup.hidden = true;
    }

    setupReducedMotion();

    wakeLockController = createWakeLockController({
      platform: activePlatform,
      onStateChange: handleWakeChange,
    });

    controller = createStandbyController({
      bridge: getBridge(),
      storage: storageRef,
      wakeLock: wakeLockController,
      onChange: handleControllerState,
      canAutoHide: function () {
        if (!els.dock) return true;
        const active = document.activeElement;
        if (!keyboardInputActive) return true;
        return !(active && els.dock.contains(active));
      },
    });

    bindEvents();
    syncThemeSettings();
    if (els.overlay) {
      els.overlay.hidden = true;
      els.overlay.dataset.reducedMotion = reducedMotion ? 'true' : 'false';
    }
    initialized = true;
    return true;
  }

  api.init = init;
  api.open = function () {
    return openOverlay(els.openBtn || null);
  };
  api.close = function () {
    return closeOverlay();
  };
  api.isOpen = function () {
    return overlayOpen;
  };
  api.getPreferences = function () {
    return loadStandbyPreferences(storageRef);
  };
  api.getWakeLockState = function () {
    return wakeLockController
      ? wakeLockController.getState()
      : {
          status: 'unsupported',
          supported: false,
          wanted: false,
          retries: 0,
          maxRetries: MAX_WAKE_RETRIES,
          sentinelActive: false,
          lastError: null,
        };
  };
  api.setTheme = function (theme) {
    if (controller) {
      const next = controller.setTheme(theme);
      syncThemeSettings();
      return next;
    }
    return normalizeTheme(theme);
  };

  if (document.readyState === 'loading') {
    document.addEventListener(
      'DOMContentLoaded',
      function () {
        try {
          init();
        } catch (error) {
          /* 摆件初始化失败不影响主计时 */
        }
      },
      { once: true }
    );
  } else {
    try {
      init();
    } catch (error) {
      /* 摆件初始化失败不影响主计时 */
    }
  }

  return api;
});
