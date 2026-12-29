(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.PomodoroDesktopPet = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* ======================================================================
     常量与依赖（零依赖、经典脚本、Node 可 require）
     ====================================================================== */

  const DEFAULT_PIP_WIDTH = 260;
  const DEFAULT_PIP_HEIGHT = 184;
  const MIN_PIP_WIDTH = 240;
  const MIN_PIP_HEIGHT = 148;
  const MAX_PIP_WIDTH = 640;
  const MAX_PIP_HEIGHT = 560;
  const MAX_SCREEN_RATIO = 0.8;
  const COMPACT_VIEWPORT_MAX_WIDTH = 639;
  const PIP_TITLE = '桌面小宠 · 番茄闹钟';
  const MODES = Object.freeze(['focus', 'shortBreak', 'longBreak']);
  const STATUSES = Object.freeze(['idle', 'running', 'paused', 'completed']);
  const SPECIES_IDS = Object.freeze(['cat', 'dog', 'redPanda', 'penguin']);

  const MODE_LABELS = Object.freeze({
    focus: '专注',
    shortBreak: '短休息',
    longBreak: '长休息',
  });

  const STATUS_LABELS = Object.freeze({
    idle: '准备中',
    paused: '已暂停',
    completed: '本轮完成',
  });

  const RUNNING_STATUS_LABELS = Object.freeze({
    focus: '专注中',
    shortBreak: '短休息中',
    longBreak: '长休息中',
  });

  const AMBIENT_LABELS = Object.freeze({
    idle: '准备中',
    paused: '等你回来',
    completed: '本轮完成',
    focus: '陪你专注',
    shortBreak: '一起放松',
    longBreak: '安静打盹',
  });

  const IDLE_PRIMARY_LABELS = Object.freeze({
    focus: '开始专注',
    shortBreak: '开始短休',
    longBreak: '开始长休',
  });

  const COMPLETED_PRIMARY_LABELS = Object.freeze({
    focus: '开始专注',
    shortBreak: '开始短休息',
    longBreak: '开始长休息',
  });

  const BUTTON_LABEL_CLOSED = '桌面小宠：把小宠放到桌面置顶';
  const BUTTON_LABEL_OPEN = '收起桌面小宠（关闭置顶浮窗）';
  const BUTTON_TITLE_OPEN = '聚焦桌面小宠（或点此收回）';

  const HEART_GRID = Object.freeze(['.x.x.', 'xxxxx', '.xxx.', '..x..']);
  const BIG_HEART_GRID = Object.freeze([
    '.xx.xx.',
    'xxxxxxx',
    'xxxxxxx',
    '.xxxxx.',
    '..xxx..',
    '...x...',
  ]);
  const ZZZ_GRID = Object.freeze(['xxx', '.x.', 'xxx']);
  const NOTE_GRID = Object.freeze(['..xx.', '..x.x', '..x..', 'xxx..', 'xxx..']);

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

  function getPetCore() {
    return resolveDep('PomodoroPetCore', './pet-core.js');
  }

  function getPetPixels() {
    return resolveDep('PomodoroPetPixels', './pet-pixels.js');
  }

  function getAudio() {
    return resolveDep('PomodoroAudio', './audio.js');
  }

  function getPwa() {
    return resolveDep('PomodoroPwa', './pwa.js');
  }

  function getPetPlay() {
    return resolveDep('PomodoroPetPlay', './pet-play.js');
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

  function isFiniteNumber(value) {
    return typeof value === 'number' && isFinite(value);
  }

  function clampNumber(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function safeTrimmedString(value) {
    return typeof value === 'string' ? value.trim() : '';
  }

  function isActivationKey(event) {
    if (!event) return false;
    if (event.ctrlKey || event.metaKey || event.altKey) return false;
    const key = event.key;
    return key === ' ' || key === 'Spacebar' || key === 'Enter' || event.code === 'Space';
  }

  /* ======================================================================
     纯核心 1：能力探测矩阵（无 DOM 可测）
     ====================================================================== */

  function createUnsupportedSupport(reason) {
    return {
      supported: false,
      shouldShow: false,
      reason: reason,
      isMobile: false,
      isNative: false,
      isInApp: false,
      isFile: false,
      isDesktop: false,
      isSecureContext: false,
      hasDocumentPiP: false,
      hasRequestWindow: false,
      scenario: reason === 'no-dom' ? 'no-dom' : 'unknown',
    };
  }

  function readRuntimeSupportEnv() {
    const result = {
      hasDom: true,
      protocol: '',
      userAgent: '',
      isFile: false,
      isNative: false,
      isMobile: false,
      isInApp: false,
      hasDocumentPiP: false,
      hasRequestWindow: false,
      isSecureContext: true,
    };
    try {
      if (typeof window === 'undefined' || typeof document === 'undefined') {
        result.hasDom = false;
        return result;
      }
      result.protocol = window.location && window.location.protocol ? window.location.protocol : '';
      result.userAgent = window.navigator && window.navigator.userAgent ? window.navigator.userAgent : '';
      result.isSecureContext =
        typeof window.isSecureContext === 'boolean' ? window.isSecureContext : true;
      const pip = window.documentPictureInPicture;
      result.hasDocumentPiP = !!(
        pip &&
        typeof pip.requestWindow === 'function'
      );
      result.hasRequestWindow = result.hasDocumentPiP;

      const pwa = getPwa();
      let platform = null;
      if (pwa && typeof pwa.detectPlatform === 'function') {
        try {
          platform = pwa.detectPlatform();
        } catch (error) {
          platform = null;
        }
      }
      if (platform && typeof platform === 'object') {
        result.platform = platform;
        result.isMobile = platform.isMobile === true;
        result.isNative = platform.isNative === true;
        result.isInApp = platform.isInApp === true || !!platform.inAppKind;
        result.isFile = platform.isFile === true;
        result.scenario = platform.scenario;
      }
      if (!result.isNative) {
        try {
          const bridge = window.PomodoroNativeBridge;
          if (bridge && typeof bridge.isNative === 'function' && bridge.isNative() === true) {
            result.isNative = true;
          }
        } catch (error) {
          /* 忽略 */
        }
        try {
          if (
            window.Capacitor &&
            typeof window.Capacitor.isNativePlatform === 'function' &&
            window.Capacitor.isNativePlatform() === true
          ) {
            result.isNative = true;
          }
        } catch (error) {
          /* 忽略 */
        }
      }
      if (!result.isFile) {
        result.isFile = result.protocol === 'file:';
      }
    } catch (error) {
      result.hasDom = false;
    }
    return result;
  }

  function resolveDesktopPetSupport(env) {
    const hasExplicitEnv = !!(env && typeof env === 'object');
    let source;
    if (!hasExplicitEnv) {
      if (typeof window === 'undefined' || typeof document === 'undefined') {
        return createUnsupportedSupport('no-dom');
      }
      source = readRuntimeSupportEnv();
      if (source.hasDom === false) {
        return createUnsupportedSupport('no-dom');
      }
    } else {
      if (env.hasDom === false) {
        return createUnsupportedSupport('no-dom');
      }
      source = env;
    }

    const platform =
      source.platform && typeof source.platform === 'object' ? source.platform : null;
    const hasPlatform = !!platform;
    const readBool = function (key) {
      if (typeof source[key] === 'boolean') return source[key];
      if (hasPlatform && typeof platform[key] === 'boolean') return platform[key];
      return undefined;
    };
    const userAgent =
      typeof source.userAgent === 'string'
        ? source.userAgent
        : hasPlatform && typeof platform.userAgent === 'string'
          ? platform.userAgent
          : '';
    const protocol = typeof source.protocol === 'string' ? source.protocol : '';
    const uaMobile = /iPhone|iPad|iPod|Android/i.test(userAgent);
    const uaInApp = /MicroMessenger/i.test(userAgent) || /QQ\//i.test(userAgent);

    const isFileFlag = readBool('isFile');
    const isFile = isFileFlag === true || protocol === 'file:';
    const isNative = hasPlatform
      ? platform.isNative === true || readBool('isNative') === true
      : readBool('isNative') === true;
    const mobileFlag = readBool('isMobile');
    const isMobile = hasPlatform
      ? platform.isMobile === true || mobileFlag === true
      : mobileFlag === true || (mobileFlag === undefined && uaMobile);
    const inAppFlag = readBool('isInApp');
    const isInApp = hasPlatform
      ? platform.isInApp === true ||
        !!platform.inAppKind ||
        (typeof platform.scenario === 'string' && platform.scenario === 'in-app') ||
        inAppFlag === true
      : inAppFlag === true || (inAppFlag === undefined && uaInApp);

    const envDocPiP =
      typeof source.hasDocumentPiP === 'boolean'
        ? source.hasDocumentPiP
        : hasPlatform && typeof platform.hasDocumentPiP === 'boolean'
          ? platform.hasDocumentPiP
          : undefined;
    const envReqWin =
      typeof source.hasRequestWindow === 'boolean'
        ? source.hasRequestWindow
        : hasPlatform && typeof platform.hasRequestWindow === 'boolean'
          ? platform.hasRequestWindow
          : undefined;
    let hasRequestWindow;
    let hasDocumentPiP;
    if (typeof envReqWin === 'boolean') {
      hasRequestWindow = envReqWin;
      hasDocumentPiP = typeof envDocPiP === 'boolean' ? envDocPiP : envReqWin;
    } else if (typeof envDocPiP === 'boolean') {
      hasDocumentPiP = envDocPiP;
      hasRequestWindow = envDocPiP;
    } else {
      hasDocumentPiP = false;
      hasRequestWindow = false;
    }

    const secureFlag = readBool('isSecureContext');
    const isSecureContext = secureFlag === false ? false : true;
    const isDesktop = !isMobile && !isInApp && !isNative;

    let scenario =
      typeof source.scenario === 'string'
        ? source.scenario
        : hasPlatform && typeof platform.scenario === 'string'
          ? platform.scenario
          : '';
    if (!scenario) {
      if (isNative) scenario = 'native';
      else if (isInApp) scenario = 'in-app';
      else if (isFile) scenario = 'file';
      else if (isMobile) scenario = 'mobile';
      else scenario = 'desktop';
    }

    let reason = 'ok';
    if (isNative) reason = 'native';
    else if (isInApp) reason = 'in-app';
    else if (isMobile) reason = 'mobile';
    else if (isSecureContext === false) reason = 'insecure-context';
    else if (!hasDocumentPiP || !hasRequestWindow) reason = 'no-document-pip';
    const supported = reason === 'ok';

    return {
      supported: supported,
      shouldShow: supported,
      reason: reason,
      isMobile: isMobile,
      isNative: isNative,
      isInApp: isInApp,
      isFile: isFile,
      isDesktop: isDesktop,
      isSecureContext: isSecureContext,
      hasDocumentPiP: hasDocumentPiP,
      hasRequestWindow: hasRequestWindow,
      scenario: scenario,
    };
  }

  /* ======================================================================
     纯核心 2：倒计时、尺寸钳制、视图模型（无 DOM 可测）
     ====================================================================== */

  function formatCountdown(remainingMs) {
    let safeMs = isFiniteNumber(remainingMs) ? Math.max(0, remainingMs) : 0;
    const totalSeconds = Math.ceil(safeMs / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return String(minutes).padStart(2, '0') + ':' + String(seconds).padStart(2, '0');
  }

  function resolveRemainingMs(timer, nowMs) {
    if (!timer || typeof timer !== 'object') return 0;
    const now = isFiniteNumber(nowMs) ? nowMs : Date.now();
    const totalMs =
      isFiniteNumber(timer.totalMs) && timer.totalMs > 0 ? timer.totalMs : 0;
    let remaining;
    if (
      timer.status === 'running' &&
      isFiniteNumber(timer.endTimestamp) &&
      timer.endTimestamp > 0
    ) {
      remaining = timer.endTimestamp - now;
    } else if (isFiniteNumber(timer.remainingMs)) {
      remaining = timer.remainingMs;
    } else {
      remaining = 0;
    }
    if (!isFiniteNumber(remaining) || remaining < 0) remaining = 0;
    if (totalMs > 0 && remaining > totalMs) remaining = totalMs;
    return remaining;
  }

  function clampPipWindowSize(options) {
    const opts = options && typeof options === 'object' ? options : {};
    const screenW = isFiniteNumber(opts.screenWidth) && opts.screenWidth > 0 ? opts.screenWidth : 0;
    const screenH = isFiniteNumber(opts.screenHeight) && opts.screenHeight > 0 ? opts.screenHeight : 0;
    let maxW = MAX_PIP_WIDTH;
    let maxH = MAX_PIP_HEIGHT;
    if (screenW > 0) {
      maxW = Math.max(
        MIN_PIP_WIDTH,
        Math.min(MAX_PIP_WIDTH, Math.floor(screenW * MAX_SCREEN_RATIO))
      );
    }
    if (screenH > 0) {
      maxH = Math.max(
        MIN_PIP_HEIGHT,
        Math.min(MAX_PIP_HEIGHT, Math.floor(screenH * MAX_SCREEN_RATIO))
      );
    }
    const rawW = isFiniteNumber(opts.width) ? Math.round(opts.width) : DEFAULT_PIP_WIDTH;
    const rawH = isFiniteNumber(opts.height) ? Math.round(opts.height) : DEFAULT_PIP_HEIGHT;
    return {
      width: clampNumber(rawW, MIN_PIP_WIDTH, maxW),
      height: clampNumber(rawH, MIN_PIP_HEIGHT, maxH),
    };
  }

  function normalizeModifiersForView(rawModifiers) {
    const petCore = getPetCore();
    if (petCore && typeof petCore.normalizeModifiers === 'function') {
      const safe = petCore.normalizeModifiers(rawModifiers);
      return {
        tier: safe.tier,
        accessories: Array.isArray(safe.accessories) ? safe.accessories.slice() : [],
        aura: safe.aura,
        actionBoost: safe.actionBoost,
        levelIndex:
          typeof safe.levelIndex === 'number' && isFinite(safe.levelIndex)
            ? clampNumber(Math.floor(safe.levelIndex), 0, 4)
            : 0,
      };
    }
    const source = rawModifiers && typeof rawModifiers === 'object' ? rawModifiers : {};
    const tier = isFiniteNumber(source.tier) ? clampNumber(Math.floor(source.tier), 0, 3) : 0;
    const accessories = Array.isArray(source.accessories)
      ? source.accessories.filter(function (id) {
          return typeof id === 'string';
        })
      : [];
    const aura =
      typeof source.aura === 'string' && source.aura ? source.aura : 'none';
    const actionBoost = isFiniteNumber(source.actionBoost)
      ? clampNumber(source.actionBoost, 0.5, 2)
      : 1;
    const levelIndex = isFiniteNumber(source.levelIndex)
      ? clampNumber(Math.floor(source.levelIndex), 0, 4)
      : 0;
    return {
      tier: tier,
      accessories: accessories,
      aura: aura,
      actionBoost: actionBoost,
      levelIndex: levelIndex,
    };
  }

  function resolveSpeciesForView(value) {
    const petCore = getPetCore();
    if (petCore && typeof petCore.normalizeSpeciesId === 'function') {
      return petCore.normalizeSpeciesId(value);
    }
    return SPECIES_IDS.indexOf(value) !== -1 ? value : 'cat';
  }

  function resolveAmbientForView(mode, status) {
    const petCore = getPetCore();
    if (petCore && typeof petCore.deriveAmbient === 'function') {
      const ambient = petCore.deriveAmbient(mode, status);
      if (ambient && typeof ambient === 'object') {
        return {
          action: typeof ambient.action === 'string' ? ambient.action : 'idle',
          label: typeof ambient.label === 'string' ? ambient.label : '准备中',
        };
      }
    }
    let action = 'idle';
    if (status === 'running') {
      if (mode === 'shortBreak') action = 'shortBreak';
      else if (mode === 'longBreak') action = 'longBreak';
      else action = 'focus';
    }
    let label = AMBIENT_LABELS.idle;
    if (status === 'completed') label = AMBIENT_LABELS.completed;
    else if (status === 'paused') label = AMBIENT_LABELS.paused;
    else if (status === 'running') label = AMBIENT_LABELS[mode] || AMBIENT_LABELS.focus;
    return { action: action, label: label };
  }

  function resolveNextModeForView(timer, mode, status) {
    if (
      status === 'completed' &&
      typeof timer.recommendedNextMode === 'string' &&
      MODES.indexOf(timer.recommendedNextMode) !== -1
    ) {
      return timer.recommendedNextMode;
    }
    if (status !== 'completed') return null;
    if (mode === 'focus') {
      const cycleCount = isFiniteNumber(timer.cycleCount)
        ? Math.max(0, Math.floor(timer.cycleCount))
        : 0;
      return cycleCount >= 4 ? 'longBreak' : 'shortBreak';
    }
    return 'focus';
  }

  function deriveStatusLabel(mode, status) {
    if (status === 'running') return RUNNING_STATUS_LABELS[mode] || RUNNING_STATUS_LABELS.focus;
    return STATUS_LABELS[status] || STATUS_LABELS.idle;
  }

  function deriveMiniPetViewModel(input) {
    const src = input && typeof input === 'object' ? input : {};
    const timer = src.timer && typeof src.timer === 'object' ? src.timer : {};
    const pet = src.pet && typeof src.pet === 'object' ? src.pet : {};
    const bond = src.bond && typeof src.bond === 'object' ? src.bond : {};
    const nowMs = isFiniteNumber(src.nowMs) ? src.nowMs : Date.now();

    const mode = MODES.indexOf(timer.mode) !== -1 ? timer.mode : 'focus';
    const status = STATUSES.indexOf(timer.status) !== -1 ? timer.status : 'idle';
    const remainingMs = resolveRemainingMs(
      {
        status: status,
        remainingMs: timer.remainingMs,
        totalMs: timer.totalMs,
        endTimestamp: timer.endTimestamp,
      },
      nowMs
    );
    const timeText = formatCountdown(remainingMs);
    const ambient = resolveAmbientForView(mode, status);
    const species = resolveSpeciesForView(pet.species || bond.species);
    const petCore = getPetCore();
    const speciesInfo =
      petCore && typeof petCore.getSpecies === 'function' ? petCore.getSpecies(species) : null;
    const modifiers = normalizeModifiersForView(
      pet.modifiers && typeof pet.modifiers === 'object' ? pet.modifiers : bond.modifiers
    );

    let primaryKind;
    let primaryLabel;
    let primaryNextMode = null;
    if (status === 'running') {
      primaryKind = 'pause';
      primaryLabel = '暂停';
    } else if (status === 'paused') {
      primaryKind = 'resume';
      primaryLabel = '继续';
    } else if (status === 'completed') {
      primaryKind = 'next';
      primaryNextMode = resolveNextModeForView(timer, mode, status) || 'focus';
      primaryLabel = COMPLETED_PRIMARY_LABELS[primaryNextMode] || '开始专注';
    } else {
      primaryKind = 'start';
      primaryLabel = IDLE_PRIMARY_LABELS[mode] || '开始专注';
    }

    const rawTreats = isFiniteNumber(bond.treats) ? Math.floor(bond.treats) : 0;
    const treats = clampNumber(rawTreats, 0, 9);
    const cooldownRemainingMs =
      isFiniteNumber(bond.cooldownRemainingMs) && bond.cooldownRemainingMs > 0
        ? Math.floor(bond.cooldownRemainingMs)
        : 0;
    const feeding = cooldownRemainingMs > 0;
    const feedReason = feeding ? 'cooldown' : treats <= 0 ? 'empty' : null;
    const feedDisabled = feedReason !== null;
    const treatName =
      safeTrimmedString(bond.treatName) ||
      (speciesInfo && speciesInfo.treatName ? speciesInfo.treatName : '零食');
    const treatId =
      safeTrimmedString(bond.treatId) ||
      (speciesInfo && speciesInfo.treatId ? speciesInfo.treatId : 'driedFish');
    const speciesName =
      safeTrimmedString(bond.speciesName) ||
      (speciesInfo && speciesInfo.name ? speciesInfo.name : species);

    const affection = isFiniteNumber(bond.affection) ? Math.max(0, Math.floor(bond.affection)) : 0;
    const levelIndex = isFiniteNumber(bond.levelIndex)
      ? clampNumber(Math.floor(bond.levelIndex), 0, 4)
      : modifiers.levelIndex;
    const levelName = safeTrimmedString(bond.levelName) || '';
    const badgeText = safeTrimmedString(bond.badgeText) || '';
    const focusCompletedCount = isFiniteNumber(bond.focusCompletedCount)
      ? Math.max(0, Math.floor(bond.focusCompletedCount))
      : 0;

    return {
      mode: mode,
      status: status,
      modeLabel: MODE_LABELS[mode],
      statusLabel: deriveStatusLabel(mode, status),
      ambientLabel: ambient.label,
      ambientAction: ambient.action,
      timeText: timeText,
      remainingMs: remainingMs,
      totalMs: isFiniteNumber(timer.totalMs) ? Math.max(0, timer.totalMs) : 0,
      endTimestamp: isFiniteNumber(timer.endTimestamp) ? timer.endTimestamp : null,
      isRunning: status === 'running',
      isPaused: status === 'paused',
      isCompleted: status === 'completed',
      primaryKind: primaryKind,
      primaryLabel: primaryLabel,
      primaryNextMode: primaryNextMode,
      species: species,
      speciesName: speciesName,
      modifiers: modifiers,
      activeReaction:
        typeof pet.activeReaction === 'string' && pet.activeReaction ? pet.activeReaction : null,
      treats: treats,
      treatName: treatName,
      treatId: treatId,
      feedLabel: '投喂 · ' + treats,
      feedDisabled: feedDisabled,
      feedReason: feedReason,
      feeding: feeding,
      cooldownRemainingMs: cooldownRemainingMs,
      affection: affection,
      levelIndex: levelIndex,
      levelName: levelName,
      badgeText: badgeText,
      focusCompletedCount: focusCompletedCount,
      reducedMotion: src.reducedMotion === true,
    };
  }

  /* ======================================================================
     Document PiP 内联样式（不继承主窗 CSS，双入口完全一致）
     ====================================================================== */

  const PIP_STYLE_TEXT = [
    '*,*::before,*::after{box-sizing:border-box}',
    'html,body{margin:0;height:100%;overflow:hidden}',
    'body[data-mode="focus"]{--bg-page:#FDF6F4;--bg-subtle:#F6EEEC;--accent:#D94E3B;--accent-hover:#C3402E;--accent-soft:#FDECE9;--border-subtle:#EFE2DF;--text-primary:#1C2127;--text-secondary:#5B6470;--text-muted:#8A94A1}',
    'body[data-mode="shortBreak"]{--bg-page:#F1F9F6;--bg-subtle:#EBF4F0;--accent:#2A8C6A;--accent-hover:#217457;--accent-soft:#E2F4ED;--border-subtle:#DAEBE4;--text-primary:#1C2127;--text-secondary:#5B6470;--text-muted:#8A94A1}',
    'body[data-mode="longBreak"]{--bg-page:#F1F5FB;--bg-subtle:#EBF0F8;--accent:#3B6EB5;--accent-hover:#2F5D9E;--accent-soft:#E4EEFA;--border-subtle:#DCE5F2;--text-primary:#1C2127;--text-secondary:#5B6470;--text-muted:#8A94A1}',
    'body{margin:0;height:100%;display:flex;align-items:center;justify-content:center;background:var(--bg-page);color:var(--text-primary);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans SC",sans-serif;font-size:12px;line-height:1.4;-webkit-font-smoothing:antialiased;user-select:none;-webkit-user-select:none}',
    'body.dp-ready{transition:background-color 300ms ease}',
    '[hidden]{display:none!important}',
    'button{font:inherit;color:inherit;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent}',
    'button:focus-visible,[role="button"]:focus-visible{outline:2px solid var(--accent);outline-offset:2px}',
    '.dp-shell{width:100%;max-width:360px;margin:0 auto;padding:8px 10px 9px;display:flex;flex-direction:column;gap:7px}',
    '.dp-top{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:22px}',
    '.dp-status{display:inline-flex;align-items:center;gap:5px;min-width:0;max-width:100%;padding:2px 8px;border-radius:999px;background:var(--accent-soft);color:var(--accent);font-size:11px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.dp-status-dot{width:6px;height:6px;border-radius:50%;background:currentColor;flex:none}',
    'body[data-status="running"] .dp-status-dot{animation:dpPulse 2.2s ease-in-out infinite}',
    '@keyframes dpPulse{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.45;transform:scale(.82)}}',
    '.dp-digits{flex:none;font-family:"SF Mono","JetBrains Mono","Cascadia Mono",Consolas,ui-monospace,monospace;font-size:22px;font-weight:700;line-height:1;letter-spacing:-.03em;font-variant-numeric:tabular-nums;color:var(--text-primary)}',
    '.dp-stage{position:relative;height:72px;flex:0 0 72px;border-radius:10px;overflow:hidden;background:#FFF8F0;box-shadow:inset 0 0 0 1.5px var(--border-subtle);cursor:pointer;touch-action:manipulation;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}',
    '.dp-canvas{display:block;width:100%;height:100%;image-rendering:crisp-edges;image-rendering:pixelated;pointer-events:none}',
    '.dp-speech{position:absolute;top:4px;left:6px;max-width:calc(100% - 12px);padding:1px 7px;border-radius:999px;background:rgba(255,255,255,.90);border:1px solid var(--border-subtle);font-size:10px;color:var(--text-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;pointer-events:none;opacity:1;transition:opacity 180ms ease}',
    '.dp-speech.is-empty{opacity:0}',
    '.dp-actions{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr) auto;gap:5px}',
    '.dp-btn{height:28px;min-width:0;padding:0 6px;border-radius:8px;border:1px solid var(--border-subtle);background:#FFFFFF;color:var(--text-primary);font-size:11px;font-weight:600;display:inline-flex;align-items:center;justify-content:center;gap:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;transition:background-color 150ms ease,border-color 150ms ease,opacity 150ms ease}',
    '.dp-btn:hover{background:var(--bg-subtle)}',
    '.dp-btn:active{transform:scale(.97)}',
    '.dp-btn-primary{background:var(--accent);border-color:var(--accent);color:#FFFFFF}',
    '.dp-btn-primary:hover{background:var(--accent-hover);border-color:var(--accent-hover)}',
    '.dp-btn:disabled{opacity:.45;cursor:not-allowed}',
    '.dp-btn:disabled:hover{background:#FFFFFF}',
    '.dp-btn-primary:disabled:hover{background:var(--accent)}',
    '.dp-sr{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}',
    '@media (max-height:160px){.dp-shell{padding:5px 8px 6px;gap:4px}.dp-top{min-height:18px}.dp-status{font-size:10px;padding:1px 6px}.dp-digits{font-size:20px}.dp-btn{height:26px}}',
    '@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important}.dp-status-dot{animation:none!important}.dp-btn:active{transform:none}}',
    'body[data-reduced-motion="true"] *{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important}',
    'body[data-reduced-motion="true"] .dp-status-dot{animation:none!important}',
    'body[data-reduced-motion="true"] .dp-btn:active{transform:none}',
  ].join('\n');

  const PIP_MARKUP = [
    '<div class="dp-shell" id="dp-shell" role="region" aria-label="桌面小宠">',
    '  <div class="dp-top">',
    '    <span class="dp-status" id="dp-status"><span class="dp-status-dot" aria-hidden="true"></span><span id="dp-status-text">准备中</span></span>',
    '    <span class="dp-digits" id="dp-digits" role="timer" aria-label="剩余时间">00:00</span>',
    '  </div>',
    '  <div class="dp-stage" id="dp-stage" role="button" tabindex="0" aria-label="点击摸摸小宠，点空白书桌召唤小宠">',
    '    <canvas class="dp-canvas" id="dp-canvas" aria-hidden="true"></canvas>',
    '    <span class="dp-speech is-empty" id="dp-speech" aria-hidden="true"></span>',
    '  </div>',
    '  <div class="dp-actions">',
    '    <button type="button" class="dp-btn dp-btn-primary" id="dp-primary-btn" data-testid="pip-primary-btn">开始专注</button>',
    '    <button type="button" class="dp-btn" id="dp-feed-btn" data-testid="pip-feed-btn">投喂 · 0</button>',
    '    <button type="button" class="dp-btn" id="dp-restore-btn" data-testid="pip-restore-btn" aria-label="回到主窗口" title="回到主窗口">回到主窗</button>',
    '  </div>',
    '  <span class="dp-sr" id="dp-sr" role="status" aria-live="polite"></span>',
    '</div>',
  ].join('');

  /* ======================================================================
     Document PiP 视图控制器（浏览器环境）
     ====================================================================== */

  let initialized = false;
  let buttonEl = null;
  let supportInfo = null;
  let compactQuery = null;
  let compactListener = null;

  let pipWindow = null;
  let pipDoc = null;
  let pipEls = null;
  let pipOpening = false;

  let pipStage = null;
  let pipCanvasCtx = null;
  let pipCanvasEl = null;
  let pipStageEl = null;
  let pipLogicalWidth = 120;
  let pipStateWidth = 120;
  let pipStageOffset = 0;
  let pipPixelScale = 2;
  let pipNeedsResize = true;
  let pipFrameCache = new Map();

  let pipRafId = null;
  let pipLastTs = null;
  let pipReducedTimer = null;
  let pipLastTickAt = 0;
  let pipLastSyncAt = 0;
  let pipSpeechTimer = null;
  let pipReadyTimer = null;
  let pipPrevTimerStatus = null;
  let pipLastViewModel = null;
  let pipReducedMotion = false;
  let pipMotionQuery = null;
  let pipMotionListener = null;
  let mainMotionQuery = null;
  let mainMotionListener = null;
  let pipResizeObserver = null;
  let pipPageHideListener = null;
  let pipResizeListener = null;
  let pipPlaySnap = null;
  let pipFocusCount = 0;
  let pipMirroredReaction = null;
  let pipLongPressTimer = null;
  let pipSuppressClickUntil = 0;
  let pipHoldStartX = 0;
  let pipHoldStartY = 0;
  let pipHoldMoved = false;

  function isPipOpen() {
    try {
      return !!(pipWindow && pipWindow.closed !== true);
    } catch (error) {
      return false;
    }
  }

  function markPipNeedsResize() {
    pipNeedsResize = true;
  }

  function isCompactViewport() {
    try {
      return !!(compactQuery && compactQuery.matches);
    } catch (error) {
      return false;
    }
  }

  function applyButtonVisibility() {
    if (!buttonEl) return;
    const visible = !!(supportInfo && supportInfo.supported) && !isCompactViewport();
    buttonEl.hidden = !visible;
    if (supportInfo && typeof supportInfo.reason === 'string') {
      try {
        buttonEl.dataset.desktopPetSupport = supportInfo.reason;
      } catch (error) {
        /* 忽略 */
      }
    }
  }

  function applyButtonState(open) {
    if (!buttonEl) return;
    const active = !!open;
    try {
      buttonEl.classList.toggle('is-active', active);
      buttonEl.setAttribute('aria-pressed', active ? 'true' : 'false');
      buttonEl.setAttribute('aria-label', active ? BUTTON_LABEL_OPEN : BUTTON_LABEL_CLOSED);
      buttonEl.title = active ? BUTTON_TITLE_OPEN : BUTTON_LABEL_CLOSED;
    } catch (error) {
      /* 忽略 */
    }
  }

  function dispatchToastMessage(message) {
    try {
      if (typeof document === 'undefined') return;
      document.dispatchEvent(new CustomEvent('pwa:toast', { detail: { message: message } }));
    } catch (error) {
      /* 忽略 */
    }
  }

  function readTimerSnapshotFromBridge(bridge) {
    try {
      if (bridge && typeof bridge.getTimerSnapshot === 'function') {
        const snapshot = bridge.getTimerSnapshot();
        if (snapshot && typeof snapshot === 'object') return snapshot;
      }
    } catch (error) {
      /* 忽略 */
    }
    try {
      if (typeof document === 'undefined') return null;
      const body = document.body;
      const mode = body && body.dataset && MODES.indexOf(body.dataset.mode) !== -1 ? body.dataset.mode : 'focus';
      const status = body && body.dataset && STATUSES.indexOf(body.dataset.status) !== -1 ? body.dataset.status : 'idle';
      const display = document.getElementById('timer-display');
      const text = display && typeof display.textContent === 'string' ? display.textContent.trim() : '00:00';
      const match = /^(\d{1,3}):(\d{2})$/.exec(text);
      const remainingMs = match ? (parseInt(match[1], 10) * 60 + parseInt(match[2], 10)) * 1000 : 0;
      return {
        mode: mode,
        status: status,
        remainingMs: remainingMs,
        totalMs: remainingMs,
        endTimestamp: null,
        recommendedNextMode: status === 'completed' ? (mode === 'focus' ? 'shortBreak' : 'focus') : null,
        cycleCount: 0,
      };
    } catch (error) {
      return null;
    }
  }

  function readPetSnapshotFromBridge(bridge) {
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
          ambientAction: typeof petView.getAmbientAction === 'function' ? petView.getAmbientAction() : 'idle',
          ambientLabel: '准备中',
          activeReaction: typeof petView.getActiveReaction === 'function' ? petView.getActiveReaction() : null,
          stage: typeof petView.getStageInfo === 'function' ? petView.getStageInfo() : null,
        };
      } catch (error) {
        /* 忽略 */
      }
    }
    return { species: 'cat', modifiers: null, ambientAction: 'idle', ambientLabel: '准备中', activeReaction: null, stage: null };
  }

  function readBondSnapshotFromBridge(bridge, speciesId) {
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

  function readPlaySnapshotFromBridge(bridge) {
    try {
      if (bridge && typeof bridge.getPlaySnapshot === 'function') {
        const snapshot = bridge.getPlaySnapshot();
        if (snapshot && typeof snapshot === 'object') return snapshot;
      }
    } catch (error) {
      /* 忽略 */
    }
    try {
      const petSnap = readPetSnapshotFromBridge(bridge);
      if (petSnap && petSnap.play && typeof petSnap.play === 'object') return petSnap.play;
    } catch (error) {
      /* 忽略 */
    }
    return null;
  }

  function callTickNow() {
    const bridge = getBridge();
    if (!bridge || typeof bridge.tickNow !== 'function') {
      return { justCompleted: false, snapshot: null };
    }
    try {
      const result = bridge.tickNow();
      if (result && typeof result === 'object') {
        return {
          justCompleted: result.justCompleted === true || result.completed === true,
          snapshot: result.snapshot && typeof result.snapshot === 'object' ? result.snapshot : null,
        };
      }
    } catch (error) {
      /* 忽略 */
    }
    return { justCompleted: false, snapshot: null };
  }

  function unlockPipAudio() {
    const audio = getAudio();
    try {
      if (audio && typeof audio.unlockAudio === 'function') {
        const result = audio.unlockAudio();
        if (result && typeof result.catch === 'function') result.catch(function () {});
      }
    } catch (error) {
      /* 忽略 */
    }
  }

  function applyPipStyles(doc) {
    try {
      if (!doc || !doc.head) return;
      const existing = doc.getElementById('desktop-pet-pip-style');
      if (existing) existing.remove();
      const style = doc.createElement('style');
      style.id = 'desktop-pet-pip-style';
      style.textContent = PIP_STYLE_TEXT;
      doc.head.appendChild(style);
    } catch (error) {
      /* 忽略 */
    }
  }

  function getPipFrameCanvas(species, pose, flip) {
    const key = species + '|' + pose + '|' + (flip ? '1' : '0');
    const cached = pipFrameCache.get(key);
    if (cached) return cached;
    const PixelsForLimit = getPetPixels();
    const frameLimit =
      PixelsForLimit && typeof PixelsForLimit.FRAME_CACHE_LIMIT === 'number'
        ? PixelsForLimit.FRAME_CACHE_LIMIT
        : 512;
    if (pipFrameCache.size >= frameLimit) pipFrameCache.clear();
    const doc = pipDoc || (typeof document !== 'undefined' ? document : null);
    const Pixels = getPetPixels();
    if (!doc || !Pixels) return null;
    const off = doc.createElement('canvas');
    off.width = Pixels.SPRITE_SIZE;
    off.height = Pixels.SPRITE_SIZE;
    const g = off.getContext('2d');
    const frame =
      typeof Pixels.getPoseFrame === 'function'
        ? Pixels.getPoseFrame(species, pose)
        : (Pixels.FRAMES[species] && Pixels.FRAMES[species][pose]) || Pixels.FRAMES.cat.stand;
    const pal = Pixels.PALETTES[species] || Pixels.PALETTES.cat;
    if (g) {
      for (let y = 0; y < Pixels.SPRITE_SIZE; y++) {
        const row = frame[y];
        for (let x = 0; x < Pixels.SPRITE_SIZE; x++) {
          const ch = row[x];
          if (ch === '.') continue;
          const color = pal[ch];
          if (!color) continue;
          g.fillStyle = color;
          g.fillRect(flip ? Pixels.SPRITE_SIZE - 1 - x : x, y, 1, 1);
        }
      }
    }
    pipFrameCache.set(key, off);
    return off;
  }

  function drawPixelGrid(ctx, grid, x, y, palette) {
    if (!grid || !palette) return;
    for (let row = 0; row < grid.length; row++) {
      const line = grid[row];
      for (let col = 0; col < line.length; col++) {
        const ch = line[col];
        if (ch === '.' || !palette[ch]) continue;
        ctx.fillStyle = palette[ch];
        ctx.fillRect(x + col, y + row, 1, 1);
      }
    }
  }

  function drawGlyph(ctx, grid, x, y, color) {
    ctx.fillStyle = color;
    for (let row = 0; row < grid.length; row++) {
      const line = grid[row];
      for (let col = 0; col < line.length; col++) {
        if (line[col] !== '.') ctx.fillRect(x + col, y + row, 1, 1);
      }
    }
  }

  function drawSparkle(ctx, x, y, pal) {
    ctx.fillStyle = pal.g || '#F6C453';
    ctx.fillRect(x + 1, y, 1, 1);
    ctx.fillRect(x, y + 1, 1, 1);
    ctx.fillRect(x + 2, y + 1, 1, 1);
    ctx.fillRect(x + 1, y + 2, 1, 1);
    ctx.fillStyle = pal.r || '#FFF3B8';
    ctx.fillRect(x + 1, y + 1, 1, 1);
  }

  function drawPipDeskDecor(ctx, width, theme, state, offset, focusCount) {
    const focusDone =
      typeof focusCount === 'number' && isFinite(focusCount) ? Math.max(0, Math.floor(focusCount)) : 0;
    ctx.fillStyle = theme.leaf;
    ctx.fillRect(6, 19, 2, 1);
    ctx.fillRect(4, 21, 2, 1);
    ctx.fillRect(8, 21, 2, 1);
    ctx.fillRect(5, 20, 1, 2);
    ctx.fillRect(7, 19, 1, 3);
    ctx.fillRect(9, 20, 1, 2);
    ctx.fillStyle = theme.pot;
    ctx.fillRect(5, 24, 4, 4);
    ctx.fillStyle = theme.potRim;
    ctx.fillRect(4, 23, 6, 1);
    if (focusDone >= 1) {
      ctx.fillStyle = '#F4979C';
      ctx.fillRect(6, 18, 2, 1);
      ctx.fillStyle = '#FFF7D6';
      ctx.fillRect(7, 17, 1, 1);
    }
    if (focusDone >= 5) {
      ctx.fillStyle = '#5A392B';
      ctx.fillRect(23, 12, 4, 4);
      ctx.fillStyle = '#E8F4FA';
      ctx.fillRect(24, 13, 2, 2);
      ctx.fillStyle = '#F6C453';
      ctx.fillRect(24, 14, 2, 1);
      ctx.fillStyle = '#C97A57';
      ctx.fillRect(24, 11, 2, 1);
    }
    if (focusDone >= 25) {
      const tw = state.reducedMotion ? 0 : Math.floor(state.time * 2) % 2;
      ctx.fillStyle = '#E5B977';
      ctx.fillRect(14, 4, 1, 3);
      ctx.fillRect(24, 4, 1, 2);
      ctx.fillStyle = tw === 0 ? '#F6C453' : '#FFF3B8';
      ctx.fillRect(14, 7, 1, 1);
      ctx.fillRect(24, 6, 1, 1);
    }

    const bx = width - 17;
    ctx.fillStyle = theme.book2;
    ctx.fillRect(bx + 2, 22, 8, 3);
    ctx.fillStyle = theme.page;
    ctx.fillRect(bx + 3, 23, 6, 1);
    ctx.fillStyle = theme.book1;
    ctx.fillRect(bx, 25, 12, 2);
    ctx.fillStyle = theme.page;
    ctx.fillRect(bx + 1, 25, 10, 1);
    ctx.fillStyle = theme.edge;
    ctx.fillRect(bx, 27, 12, 1);
    if (focusDone >= 10) {
      const tx = bx - 7;
      ctx.fillStyle = '#5A392B';
      ctx.fillRect(tx + 1, 26, 4, 2);
      ctx.fillStyle = '#F6C453';
      ctx.fillRect(tx + 1, 22, 4, 3);
      ctx.fillRect(tx + 2, 25, 2, 1);
      ctx.fillStyle = '#FFF3B8';
      ctx.fillRect(tx + 2, 22, 1, 2);
    }

    if (state.ambientAction === 'focus' && state.species !== 'penguin') {
      const studyX = Math.round(state.stageWidth * 0.36);
      const bookX = Math.min(width - 15, studyX + offset + 22);
      ctx.fillStyle = theme.page;
      ctx.fillRect(bookX + 1, 24, 5, 1);
      ctx.fillRect(bookX + 8, 24, 5, 1);
      ctx.fillRect(bookX, 25, 6, 2);
      ctx.fillRect(bookX + 8, 25, 6, 2);
      ctx.fillStyle = theme.book1;
      ctx.fillRect(bookX + 6, 24, 2, 4);
      ctx.fillStyle = theme.book2;
      ctx.fillRect(bookX, 27, 14, 1);
    }
  }

  function drawPipShadow(ctx, state) {
    const Pixels = getPetPixels();
    if (!Pixels) return;
    const jumping = state.y < Pixels.PET_GROUND_Y - 1;
    const width = jumping ? 10 : 14;
    const x = Math.round(state.x) + pipStageOffset + (jumping ? 7 : 5);
    ctx.fillStyle = 'rgba(90, 57, 43, 0.16)';
    ctx.fillRect(x, 29, width, 2);
  }

  function drawPipPetAndAccessories(ctx, state) {
    const Pixels = getPetPixels();
    if (!Pixels) return;
    const species = Pixels.PALETTES[state.species] ? state.species : 'cat';
    const hasFrame =
      typeof Pixels.hasPoseFrame === 'function'
        ? Pixels.hasPoseFrame(species, state.pose)
        : Pixels.FRAMES[species] && Pixels.FRAMES[species][state.pose]
          ? true
          : Pixels.EXTRA_FRAMES &&
            Pixels.EXTRA_FRAMES[species] &&
            Pixels.EXTRA_FRAMES[species][state.pose]
            ? true
            : false;
    const pose = hasFrame ? state.pose : 'stand';
    const ox = Math.round(state.x) + pipStageOffset;
    const oy = Math.round(state.y);
    const pal = Pixels.PALETTES[species];
    const mods = state.modifiers || {};
    const aura = mods.aura || 'none';

    if (aura !== 'none' && !state.reducedMotion) {
      const pulse = Math.floor(state.time * 2.5) % 2;
      if (aura === 'warm') {
        ctx.fillStyle = 'rgba(246, 196, 83, 0.18)';
        ctx.fillRect(ox + 3, oy + 19, 18, 3);
      } else if (aura === 'glow') {
        ctx.fillStyle = 'rgba(246, 196, 83, 0.22)';
        ctx.fillRect(ox + 2 - pulse, oy + 18, 20 + pulse * 2, 4);
      } else if (aura === 'radiant') {
        ctx.fillStyle = 'rgba(246, 196, 83, 0.28)';
        ctx.fillRect(ox + 1 - pulse, oy + 17, 22 + pulse * 2, 5);
        ctx.fillStyle = 'rgba(255, 243, 184, 0.45)';
        ctx.fillRect(ox + 5, oy + 19, 14, 2);
      }
    } else if (aura !== 'none') {
      ctx.fillStyle = aura === 'radiant' ? 'rgba(246, 196, 83, 0.28)' : 'rgba(246, 196, 83, 0.2)';
      ctx.fillRect(ox + 3, oy + 19, 18, 3);
    }

    const frame = getPipFrameCanvas(species, pose, state.facing < 0);
    if (frame) ctx.drawImage(frame, ox, oy, Pixels.SPRITE_SIZE, Pixels.SPRITE_SIZE);

    const anchor =
      typeof Pixels.getPoseAnchor === 'function'
        ? Pixels.getPoseAnchor(species, pose)
        : Pixels.ANCHORS[species][pose];
    const accessories = Array.isArray(mods.accessories) ? mods.accessories : [];
    const hasAccessory = function (id) {
      return accessories.indexOf(id) !== -1;
    };
    const sleeping = anchor.isSleep;

    if (hasAccessory('collar') && !sleeping) {
      const y = oy + anchor.neckY;
      ctx.fillStyle = pal.k;
      ctx.fillRect(ox + 7, y, 1, 1);
      ctx.fillRect(ox + 16, y, 1, 1);
      ctx.fillStyle = pal.c;
      ctx.fillRect(ox + 8, y, 8, 1);
    }

    if (hasAccessory('charm') && !sleeping) {
      const y = oy + anchor.charmY;
      ctx.fillStyle = pal.k;
      ctx.fillRect(ox + 10, y, 1, 2);
      ctx.fillRect(ox + 13, y, 1, 2);
      ctx.fillStyle = pal.g;
      ctx.fillRect(ox + 11, y, 2, 2);
      ctx.fillStyle = pal.r;
      ctx.fillRect(ox + 11, y, 1, 1);
    }

    if (hasAccessory('sparkle')) {
      const tw = Math.floor(state.time * 3) % 2;
      drawSparkle(ctx, ox + 1, oy + 4 + tw, pal);
      drawSparkle(ctx, ox + 22, oy + 3 - tw, pal);
      if (aura === 'glow' || aura === 'radiant') {
        const crownTop = Math.max(0, oy + anchor.headY - 5 + tw);
        drawSparkle(ctx, ox + 11, crownTop, { g: '#F7B6C2', r: '#FFE3EA' });
      }
    }

    if (hasAccessory('crown')) {
      drawPixelGrid(
        ctx,
        Pixels.CROWN_GRID,
        ox + anchor.crownX,
        Math.max(0, oy + anchor.crownY),
        pal
      );
    }
  }

  function drawPipTreatLayer(ctx, state) {
    const Pixels = getPetPixels();
    if (!Pixels) return;
    const rx = state.reaction;
    if (!rx || rx.type !== 'eat' || !rx.treat || rx.treat.bites <= 0) return;
    if (rx.treat.waitDomFly && rx.treat.waitDomFly > 0) return;
    const treat =
      typeof Pixels.getTreat === 'function'
        ? Pixels.getTreat(rx.treat.id)
        : Pixels.TREATS[rx.treat.id];
    if (!treat) return;
    drawPixelGrid(
      ctx,
      treat.grid,
      Math.round(rx.treat.x) + pipStageOffset,
      Math.round(rx.treat.y),
      treat.palette
    );
  }

  function drawPipParticleLayer(ctx, state) {
    if (state.pose === 'sleep1' || state.pose === 'sleep2') {
      const ox = Math.round(state.x) + pipStageOffset;
      const oy = Math.round(state.y);
      ctx.globalAlpha = 0.85;
      drawGlyph(ctx, ZZZ_GRID, ox + 15, oy + 4, '#8F7A6E');
      drawGlyph(ctx, ZZZ_GRID, ox + 18, oy + 1, '#8F7A6E');
      drawGlyph(ctx, ZZZ_GRID, ox + 21, Math.max(0, oy - 2), '#8F7A6E');
      ctx.globalAlpha = 1;
    }

    const particles = state.particles;
    if (!particles || particles.length === 0) return;
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const alpha = Math.max(0, Math.min(1, p.life / 0.35));
      if (alpha <= 0) continue;
      ctx.globalAlpha = alpha;
      const px = Math.round(p.x) + pipStageOffset;
      const py = Math.round(p.y);
      if (p.kind === 'heart') {
        drawGlyph(ctx, HEART_GRID, px - 2, py - 2, p.color || '#E86161');
      } else if (p.kind === 'bigHeart') {
        drawGlyph(ctx, BIG_HEART_GRID, px - 3, py - 3, p.color || '#E86161');
      } else if (p.kind === 'zzz') {
        drawGlyph(ctx, ZZZ_GRID, px, py, p.color || '#8F7A6E');
      } else if (p.kind === 'note') {
        drawGlyph(ctx, NOTE_GRID, px - 2, py - 2, p.color || '#D96B59');
      } else if (p.kind === 'star') {
        drawSparkle(ctx, px - 1, py - 1, {
          g: p.color || '#F6C453',
          r: p.color ? '#FFFDF6' : '#FFF3B8',
        });
      } else {
        ctx.fillStyle = p.color || '#F6C453';
        ctx.fillRect(px, py, 2, 2);
      }
    }
    ctx.globalAlpha = 1;
  }

  function measurePipCanvas(Pixels) {
    if (!pipCanvasEl || !pipStageEl || !Pixels) return;
    const rect = pipCanvasEl.getBoundingClientRect();
    let cssW = rect.width;
    let cssH = rect.height;
    if (!cssW || !cssH) {
      cssW = pipStageEl.clientWidth || 240;
      cssH = pipStageEl.clientHeight || 72;
    }
    const dpr = Math.min(
      3,
      (pipWindow && isFiniteNumber(pipWindow.devicePixelRatio) && pipWindow.devicePixelRatio) ||
        (typeof window !== 'undefined' && isFiniteNumber(window.devicePixelRatio) && window.devicePixelRatio) ||
        1
    );
    const scale = Math.max(2, Math.round((cssH * dpr) / Pixels.STAGE_LOGICAL_HEIGHT));
    const renderWidth = Math.max(
      88,
      Math.min(320, Math.round((cssW / cssH) * Pixels.STAGE_LOGICAL_HEIGHT))
    );
    const stateWidth = Math.max(88, Math.min(180, renderWidth));
    const targetW = renderWidth * scale;
    const targetH = Pixels.STAGE_LOGICAL_HEIGHT * scale;
    if (pipCanvasEl.width !== targetW) pipCanvasEl.width = targetW;
    if (pipCanvasEl.height !== targetH) pipCanvasEl.height = targetH;
    pipPixelScale = scale;
    pipLogicalWidth = renderWidth;
    pipStateWidth = stateWidth;
    pipStageOffset = Math.floor((renderWidth - stateWidth) / 2);
    if (pipCanvasCtx) pipCanvasCtx.imageSmoothingEnabled = false;
    if (pipStage) Pixels.resizePixelStage(pipStage, stateWidth);
    pipNeedsResize = false;
  }

  function drawPipPlayLayers(ctx) {
    const Play = getPetPlay();
    if (!Play || !pipPlaySnap) return;
    if (pipPlaySnap.toy) {
      const toy = pipPlaySnap.toy;
      const def = typeof Play.getToy === 'function' ? Play.getToy(toy.id) : null;
      if (def) {
        const tx = Math.round(Math.max(4, Math.min(pipStateWidth - 14, toy.x))) + pipStageOffset;
        const ty = Math.round(Math.max(2, Math.min(28, toy.y)));
        ctx.fillStyle = 'rgba(90, 57, 43, 0.16)';
        ctx.fillRect(tx + 2, 29, 6, 1);
        Play.drawPixelGrid(ctx, def.grid, tx, ty, def.palette);
      }
    }
    if (
      pipPlaySnap.gift &&
      (pipPlaySnap.gift.phase === 'placed' || pipPlaySnap.gift.phase === 'carry')
    ) {
      const gift = pipPlaySnap.gift;
      const def =
        typeof Play.getGiftForSpecies === 'function'
          ? Play.getGiftForSpecies(pipStage.species)
          : null;
      if (def) {
        const gx = Math.round(Math.max(4, Math.min(pipStateWidth - 14, gift.x))) + pipStageOffset;
        const gy = Math.round(Math.max(2, Math.min(28, gift.y)));
        if (gift.phase === 'placed') {
          ctx.fillStyle = 'rgba(90, 57, 43, 0.16)';
          ctx.fillRect(gx + 1, 29, 8, 1);
        }
        Play.drawPixelGrid(ctx, def.grid, gx, gy, def.palette);
      }
    }
  }

  function drawPipEmoteLayer(ctx) {
    const Play = getPetPlay();
    if (!Play || !pipPlaySnap || !pipPlaySnap.emote || typeof Play.drawEmoteBubble !== 'function') {
      return;
    }
    Play.drawEmoteBubble(
      ctx,
      pipPlaySnap.emote,
      pipStage.x,
      pipStage.y,
      pipStageOffset,
      pipLogicalWidth,
      { reducedMotion: pipReducedMotion, time: pipStage.time }
    );
  }

  function applyPipPlayOverlay() {
    if (!pipStage || !pipPlaySnap) return;
    if (typeof pipPlaySnap.overlayPose === 'string' && pipPlaySnap.overlayPose) {
      pipStage.pose = pipPlaySnap.overlayPose;
      if (typeof pipPlaySnap.overlayY === 'number' && isFinite(pipPlaySnap.overlayY)) {
        pipStage.y = Math.max(0, Math.min(7, pipPlaySnap.overlayY));
      }
      if (typeof pipPlaySnap.facing === 'number') {
        pipStage.facing = pipPlaySnap.facing < 0 ? -1 : 1;
      }
    }
  }

  function renderPipStage() {
    const Pixels = getPetPixels();
    if (!pipCanvasEl || !pipCanvasCtx || !pipStage || !Pixels) return;
    if (!pipCanvasEl.width || !pipCanvasEl.height || pipNeedsResize) {
      measurePipCanvas(Pixels);
    }
    const ctx = pipCanvasCtx;
    const width = pipLogicalWidth;
    const theme = Pixels.DESK_THEMES[pipStage.mode] || Pixels.DESK_THEMES.focus;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, pipCanvasEl.width, pipCanvasEl.height);
    ctx.setTransform(pipPixelScale, 0, 0, pipPixelScale, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = 1;

    ctx.fillStyle = theme.wall;
    ctx.fillRect(0, 0, width, 28);
    ctx.fillStyle = theme.win;
    ctx.fillRect(10, 3, 20, 14);
    ctx.fillStyle = theme.mullion;
    ctx.fillRect(10, 3, 20, 1);
    ctx.fillRect(10, 16, 20, 1);
    ctx.fillRect(10, 3, 1, 14);
    ctx.fillRect(29, 3, 1, 14);
    ctx.fillRect(19, 3, 2, 14);
    ctx.fillRect(10, 9, 20, 1);
    ctx.fillStyle = theme.lampGlow;
    ctx.fillRect(32, 6, 12, 10);

    ctx.fillStyle = theme.desk;
    ctx.fillRect(0, 28, width, 8);
    ctx.fillStyle = theme.edge;
    ctx.fillRect(0, 28, width, 1);
    ctx.fillStyle = theme.shine;
    ctx.fillRect(0, 29, width, 1);

    drawPipDeskDecor(ctx, width, theme, pipStage, pipStageOffset, pipFocusCount);
    drawPipShadow(ctx, pipStage);
    drawPipPlayLayers(ctx);
    drawPipPetAndAccessories(ctx, pipStage);
    drawPipTreatLayer(ctx, pipStage);
    drawPipParticleLayer(ctx, pipStage);
    drawPipEmoteLayer(ctx);
    ctx.globalAlpha = 1;
  }

  function setPipSpeech(text, durationMs) {
    if (!pipEls || !pipEls.speech || !pipWindow) return;
    const content = safeTrimmedString(text);
    if (!content) return;
    try {
      pipEls.speech.textContent = content;
      pipEls.speech.classList.remove('is-empty');
      if (pipEls.sr) pipEls.sr.textContent = content;
      if (pipSpeechTimer !== null) {
        try {
          pipWindow.clearTimeout(pipSpeechTimer);
        } catch (error) {
          /* 忽略 */
        }
        pipSpeechTimer = null;
      }
      const ms =
        isFiniteNumber(durationMs) && durationMs > 0 ? Math.min(6000, Math.max(600, durationMs)) : 2300;
      pipSpeechTimer = pipWindow.setTimeout(function () {
        pipSpeechTimer = null;
        if (pipEls && pipEls.speech) {
          pipEls.speech.classList.add('is-empty');
        }
      }, ms);
    } catch (error) {
      /* 忽略 */
    }
  }

  function triggerPipReaction(type, payload) {
    const Pixels = getPetPixels();
    if (!pipStage || !Pixels || typeof Pixels.triggerPixelReaction !== 'function') return false;
    const safeType = typeof type === 'string' && type ? type : 'pet';
    const options = payload && typeof payload === 'object' ? payload : {};
    try {
      Pixels.triggerPixelReaction(pipStage, safeType, options);
      if (pipReducedMotion) {
        Pixels.stepPixelStage(pipStage, 1);
        applyPipPlayOverlay();
        renderPipStage();
      }
      return true;
    } catch (error) {
      return false;
    }
  }

  function syncViewModel(nowMs, force) {
    if (!isPipOpen() || !pipEls || !pipDoc) return null;
    const bridge = getBridge();
    const timerSnap = readTimerSnapshotFromBridge(bridge);
    const petSnap = readPetSnapshotFromBridge(bridge);
    const species = petSnap && petSnap.species ? petSnap.species : 'cat';
    const bondSnap = readBondSnapshotFromBridge(bridge, species);
    pipPlaySnap = readPlaySnapshotFromBridge(bridge);
    const vm = deriveMiniPetViewModel({
      timer: timerSnap,
      pet: petSnap,
      bond: bondSnap,
      nowMs: isFiniteNumber(nowMs) ? nowMs : Date.now(),
      reducedMotion: pipReducedMotion,
    });
    pipLastSyncAt = isFiniteNumber(nowMs) ? nowMs : Date.now();
    pipLastViewModel = vm;
    pipFocusCount = isFiniteNumber(vm.focusCompletedCount) ? vm.focusCompletedCount : 0;

    if (pipStage) {
      pipStage.mode = vm.mode;
      pipStage.ambientAction = vm.ambientAction;
      pipStage.species = vm.species;
      pipStage.modifiers = {
        tier: vm.modifiers.tier,
        accessories: vm.modifiers.accessories.slice(),
        aura: vm.modifiers.aura,
        actionBoost: vm.modifiers.actionBoost,
        levelIndex: vm.modifiers.levelIndex,
      };
      pipStage.reducedMotion = pipReducedMotion;
    }

    try {
      const body = pipDoc.body;
      if (body) {
        if (body.dataset.mode !== vm.mode) body.dataset.mode = vm.mode;
        if (body.dataset.status !== vm.status) body.dataset.status = vm.status;
        const reducedFlag = pipReducedMotion ? 'true' : 'false';
        if (body.dataset.reducedMotion !== reducedFlag) body.dataset.reducedMotion = reducedFlag;
      }
      if (pipEls.statusText && pipEls.statusText.textContent !== vm.statusLabel) {
        pipEls.statusText.textContent = vm.statusLabel;
      }
      if (pipEls.digits && pipEls.digits.textContent !== vm.timeText) {
        pipEls.digits.textContent = vm.timeText;
      }
      if (pipEls.primary) {
        if (pipEls.primary.textContent !== vm.primaryLabel) {
          pipEls.primary.textContent = vm.primaryLabel;
        }
        const primaryAria = vm.primaryLabel + '（' + vm.modeLabel + '）';
        if (pipEls.primary.getAttribute('aria-label') !== primaryAria) {
          pipEls.primary.setAttribute('aria-label', primaryAria);
        }
      }
      if (pipEls.feed) {
        if (pipEls.feed.textContent !== vm.feedLabel) {
          pipEls.feed.textContent = vm.feedLabel;
        }
        if (pipEls.feed.disabled !== vm.feedDisabled) {
          pipEls.feed.disabled = vm.feedDisabled;
        }
        const feedAria = vm.feeding
          ? '正在品尝' + vm.treatName + '，稍等片刻'
          : vm.treats <= 0
            ? '暂无' + vm.treatName + '，完成专注可获得零食'
            : '投喂' + vm.treatName + '，当前库存 ' + vm.treats;
        if (pipEls.feed.getAttribute('aria-label') !== feedAria) {
          pipEls.feed.setAttribute('aria-label', feedAria);
        }
        const feedTitle = vm.feedReason === 'cooldown'
          ? '还在香香嚼呢~'
          : vm.feedReason === 'empty'
            ? '零食袋空啦，完成专注可获得' + vm.treatName
            : '喂' + vm.treatName + '（库存 ' + vm.treats + '）';
        if (pipEls.feed.title !== feedTitle) pipEls.feed.title = feedTitle;
      }
    } catch (error) {
      /* 忽略 */
    }

    const prevStatus = pipPrevTimerStatus;
    pipPrevTimerStatus = vm.status;
    if (prevStatus !== null && prevStatus !== 'completed' && vm.status === 'completed') {
      const levelIndex = vm.modifiers.levelIndex || 0;
      const reactionType = levelIndex >= 4 ? 'parade' : 'celebrate';
      pipMirroredReaction = reactionType;
      triggerPipReaction(reactionType, {
        durationMs: reactionType === 'parade' ? 2600 : 2200,
        levelIndex: levelIndex,
      });
      const petCore = getPetCore();
      let completeLine = '';
      if (petCore && typeof petCore.pickLine === 'function') {
        try {
          completeLine = petCore.pickLine(vm.species, 'complete', 0);
        } catch (error) {
          completeLine = '';
        }
      }
      setPipSpeech(completeLine || '这一轮圆满结束啦，辛苦你啦~', 2800);
    } else if (prevStatus === null && force && vm.status === 'completed') {
      /* 打开时已处于完成态：仅展示完成态，不重复庆祝 */
    }

    const petReaction =
      vm.activeReaction ||
      (pipPlaySnap && pipPlaySnap.reaction && pipPlaySnap.reaction.type) ||
      null;
    if (petReaction) {
      if (petReaction !== pipMirroredReaction) {
        const playReactionType =
          pipPlaySnap && pipPlaySnap.reaction ? pipPlaySnap.reaction.type : null;
        if (petReaction !== playReactionType) {
          const known = ['pet', 'greet', 'celebrate', 'eat', 'levelUp', 'signature', 'heartPose', 'parade'];
          if (known.indexOf(petReaction) !== -1) {
            const duration = petReaction === 'pet'
              ? 1100
              : petReaction === 'greet'
                ? 900
                : petReaction === 'eat'
                  ? 1600
                  : petReaction === 'levelUp'
                    ? 2800
                    : petReaction === 'signature'
                      ? 1600
                      : petReaction === 'heartPose'
                        ? 1350
                        : petReaction === 'parade'
                          ? 2600
                          : 2200;
            triggerPipReaction(petReaction, { durationMs: duration });
          }
        }
        pipMirroredReaction = petReaction;
      }
    } else {
      pipMirroredReaction = null;
    }

    return vm;
  }

  function callPerformPetTap() {
    const bridge = getBridge();
    try {
      if (bridge && typeof bridge.performPetTap === 'function') {
        const info = bridge.performPetTap();
        if (info && typeof info === 'object') return info;
        return { reactionType: 'pet', combo: 1, line: null };
      }
    } catch (error) {
      /* 忽略 */
    }
    const petView = resolveDep('PomodoroPetView', './pet-view.js');
    try {
      if (petView && typeof petView.performPetTap === 'function') {
        const info = petView.performPetTap();
        if (info && typeof info === 'object') return info;
      }
      if (typeof document !== 'undefined') {
        const avatarBtn = document.getElementById('pet-avatar-btn');
        if (avatarBtn && typeof avatarBtn.click === 'function') {
          avatarBtn.click();
          return { reactionType: 'pet', combo: 1, line: null };
        }
      }
    } catch (error) {
      /* 忽略 */
    }
    return { reactionType: 'pet', combo: 1, line: null };
  }

  function callPerformPetLongPress() {
    const bridge = getBridge();
    try {
      if (bridge && typeof bridge.performPetLongPress === 'function') {
        const info = bridge.performPetLongPress(1.5);
        if (info && typeof info === 'object') return info;
      }
    } catch (error) {
      /* 忽略 */
    }
    const petView = resolveDep('PomodoroPetView', './pet-view.js');
    try {
      if (petView && typeof petView.performPetLongPress === 'function') {
        const info = petView.performPetLongPress(1.5);
        if (info && typeof info === 'object') return info;
      }
    } catch (error) {
      /* 忽略 */
    }
    return { ok: false, reactionType: null, line: null };
  }

  function handlePipPrimaryAction() {
    if (!isPipOpen()) return;
    unlockPipAudio();
    const bridge = getBridge();
    let actionResult = null;
    try {
      if (bridge && typeof bridge.primaryAction === 'function') {
        actionResult = bridge.primaryAction();
      }
    } catch (error) {
      actionResult = null;
    }
    if (!actionResult && typeof document !== 'undefined') {
      try {
        const primaryBtn = document.getElementById('primary-action-btn');
        if (primaryBtn && typeof primaryBtn.click === 'function') primaryBtn.click();
      } catch (error) {
        /* 忽略 */
      }
    }
    const now = Date.now();
    callTickNow();
    syncViewModel(now, true);
    renderPipStage();
  }

  function handlePipFeed() {
    if (!isPipOpen()) return;
    unlockPipAudio();
    const bridge = getBridge();
    let result = null;
    try {
      if (bridge && typeof bridge.feedTreat === 'function') {
        result = bridge.feedTreat({ skipDomFly: true });
      } else if (bridge && typeof bridge.feed === 'function') {
        result = bridge.feed({ skipDomFly: true });
      }
    } catch (error) {
      result = null;
    }
    if (!result) {
      const bondView = resolveDep('PomodoroBondView', './bond-view.js');
      try {
        if (bondView && typeof bondView.feed === 'function') {
          result = bondView.feed({ skipDomFly: true });
        }
      } catch (error) {
        result = null;
      }
    }
    if (!result) {
      try {
        if (typeof document !== 'undefined') {
          const feedBtn = document.getElementById('feed-btn');
          if (feedBtn && !feedBtn.disabled && typeof feedBtn.click === 'function') {
            feedBtn.click();
            result = { ok: true, reason: 'fallback' };
          }
        }
      } catch (error) {
        result = null;
      }
    }
    const now = Date.now();
    syncViewModel(now, true);
    if (result && result.ok) {
      const treatId =
        result.treatId ||
        (pipLastViewModel && pipLastViewModel.treatId) ||
        'driedFish';
      triggerPipReaction('eat', {
        treatId: treatId,
        durationMs: 1680,
        domFly: false,
        handoffMs: 0,
      });
      pipMirroredReaction = 'eat';
      const line = safeTrimmedString(result.line) || '咔嚓咔嚓~ 真好吃！';
      setPipSpeech(line, 2400);
    } else {
      const reason = result && result.reason ? result.reason : 'rejected';
      setPipSpeech(
        reason === 'empty' ? '零食袋空啦，完成专注就能获得零食~' : '还在香香嚼呢，稍等一下~',
        2100
      );
    }
    renderPipStage();
  }

  function handlePipRestore() {
    const bridge = getBridge();
    try {
      if (bridge && typeof bridge.focusMainWindow === 'function') {
        bridge.focusMainWindow();
      } else if (typeof window !== 'undefined' && typeof window.focus === 'function') {
        window.focus();
      }
    } catch (error) {
      /* 忽略 */
    }
    closePipWindow();
  }

  function handlePipPetTap() {
    if (!isPipOpen() || !pipStage) return;
    unlockPipAudio();
    syncViewModel(Date.now(), false);
    const info = callPerformPetTap();
    const reactionType = info && info.reactionType === 'signature' ? 'signature' : 'pet';
    pipMirroredReaction = reactionType;
    const combo = info && isFiniteNumber(info.combo) ? Math.max(1, Math.floor(info.combo)) : 1;
    triggerPipReaction(reactionType, {
      combo: combo,
      durationMs: reactionType === 'signature' ? 1600 : 1100,
    });
    const line = info && typeof info.line === 'string' ? info.line : '';
    if (line) {
      setPipSpeech(line, 2300);
    }
    renderPipStage();
  }

  function handlePipStageClick(event) {
    if (!isPipOpen() || !pipStage) return;
    if (Date.now() < pipSuppressClickUntil) return;
    const isSynthetic = !event || event.detail === 0;
    if (isSynthetic) {
      handlePipPetTap();
      return;
    }
    const Pixels = getPetPixels();
    if (!Pixels || !pipCanvasEl) {
      handlePipPetTap();
      return;
    }
    const rect = pipCanvasEl.getBoundingClientRect();
    const width = rect.width || 1;
    const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / width));
    const clickX = ratio * pipLogicalWidth - pipStageOffset;
    const center = pipStage.x + 12;
    if (Math.abs(clickX - center) <= 22) {
      handlePipPetTap();
      return;
    }
    if (pipStage.ambientAction === 'longBreak') {
      setPipSpeech('嘘…正在香甜补觉呢，等长休结束再玩吧~', 2200);
      return;
    }
    if (pipStage.reaction) return;
    const started = Pixels.commandWalkTo(pipStage, clickX);
    if (started) {
      renderPipStage();
    }
  }

  function bindPipActivation(el, handler) {
    if (!el) return;
    el.addEventListener('click', function (event) {
      if (event && event.preventDefault) event.preventDefault();
      handler();
    });
    el.addEventListener('keydown', function (event) {
      if (!isActivationKey(event)) return;
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) handler();
    });
  }

  function applyPipReducedMotion() {
    if (!isPipOpen()) return;
    let reduced = false;
    try {
      if (pipWindow && typeof pipWindow.matchMedia === 'function') {
        const q = pipWindow.matchMedia('(prefers-reduced-motion: reduce)');
        pipMotionQuery = q;
        reduced = q.matches === true;
      }
    } catch (error) {
      reduced = false;
    }
    try {
      if (!reduced && typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
        const qm = window.matchMedia('(prefers-reduced-motion: reduce)');
        mainMotionQuery = qm;
        reduced = qm.matches === true;
      }
    } catch (error) {
      /* 忽略 */
    }
    if (pipReducedMotion === reduced && (pipRafId !== null || pipReducedTimer !== null)) {
      return;
    }
    pipReducedMotion = reduced;
    if (pipStage) pipStage.reducedMotion = reduced;
    startPipLoop();
  }

  function stopPipLoop() {
    try {
      if (pipRafId !== null && pipWindow && typeof pipWindow.cancelAnimationFrame === 'function') {
        pipWindow.cancelAnimationFrame(pipRafId);
      }
    } catch (error) {
      /* 忽略 */
    }
    pipRafId = null;
    try {
      if (pipReducedTimer !== null && pipWindow && typeof pipWindow.clearInterval === 'function') {
        pipWindow.clearInterval(pipReducedTimer);
      }
    } catch (error) {
      /* 忽略 */
    }
    pipReducedTimer = null;
    pipLastTs = null;
  }

  function pipLoopFrame(timestamp) {
    pipRafId = null;
    if (!isPipOpen()) return;
    if (pipReducedMotion) {
      startPipLoop();
      return;
    }
    if (pipLastTs === null) pipLastTs = timestamp;
    let dt = timestamp - pipLastTs;
    pipLastTs = timestamp;
    if (!isFinite(dt) || dt < 0) dt = 16;
    if (dt > 200) dt = 200;
    const Pixels = getPetPixels();
    if (pipStage && Pixels) {
      let remaining = dt;
      while (remaining > 0.001) {
        const slice = Math.min(50, remaining);
        Pixels.stepPixelStage(pipStage, slice);
        remaining -= slice;
      }
      applyPipPlayOverlay();
    }
    const now = Date.now();
    if (now - pipLastTickAt >= 250) {
      pipLastTickAt = now;
      callTickNow();
      syncViewModel(now, true);
    } else if (now - pipLastSyncAt >= 200) {
      syncViewModel(now, false);
    }
    renderPipStage();
    try {
      pipRafId = pipWindow.requestAnimationFrame(pipLoopFrame);
    } catch (error) {
      pipRafId = null;
    }
  }

  function runPipReducedTick() {
    if (!isPipOpen()) return;
    const Pixels = getPetPixels();
    if (pipStage && Pixels) {
      let remaining = 1000;
      while (remaining > 0.001) {
        const slice = Math.min(50, remaining);
        Pixels.stepPixelStage(pipStage, slice);
        remaining -= slice;
      }
      applyPipPlayOverlay();
    }
    const now = Date.now();
    pipLastTickAt = now;
    callTickNow();
    syncViewModel(now, true);
    renderPipStage();
  }

  function startPipLoop() {
    if (!isPipOpen()) return;
    stopPipLoop();
    if (pipReducedMotion) {
      runPipReducedTick();
      try {
        pipReducedTimer = pipWindow.setInterval(runPipReducedTick, 1000);
      } catch (error) {
        pipReducedTimer = null;
      }
      return;
    }
    pipLastTs = null;
    try {
      pipRafId = pipWindow.requestAnimationFrame(pipLoopFrame);
    } catch (error) {
      pipRafId = null;
    }
  }

  function cleanupPipSession() {
    const win = pipWindow;
    stopPipLoop();
    try {
      if (pipSpeechTimer !== null && win) win.clearTimeout(pipSpeechTimer);
      if (pipReadyTimer !== null && win) win.clearTimeout(pipReadyTimer);
    } catch (error) {
      /* 忽略 */
    }
    pipSpeechTimer = null;
    pipReadyTimer = null;
    try {
      if (pipResizeObserver && typeof pipResizeObserver.disconnect === 'function') {
        pipResizeObserver.disconnect();
      }
    } catch (error) {
      /* 忽略 */
    }
    pipResizeObserver = null;
    try {
      if (win && pipPageHideListener) win.removeEventListener('pagehide', pipPageHideListener);
      if (win && pipResizeListener) win.removeEventListener('resize', pipResizeListener);
    } catch (error) {
      /* 忽略 */
    }
    try {
      if (pipMotionQuery && pipMotionListener && typeof pipMotionQuery.removeEventListener === 'function') {
        pipMotionQuery.removeEventListener('change', pipMotionListener);
      }
      if (mainMotionQuery && mainMotionListener && typeof mainMotionQuery.removeEventListener === 'function') {
        mainMotionQuery.removeEventListener('change', mainMotionListener);
      }
    } catch (error) {
      /* 忽略 */
    }
    pipPageHideListener = null;
    pipResizeListener = null;
    pipMotionQuery = null;
    pipMotionListener = null;
    mainMotionQuery = null;
    mainMotionListener = null;
    pipWindow = null;
    pipDoc = null;
    pipEls = null;
    pipOpening = false;
    pipStage = null;
    pipCanvasCtx = null;
    pipCanvasEl = null;
    pipStageEl = null;
    pipLogicalWidth = 120;
    pipStateWidth = 120;
    pipStageOffset = 0;
    pipPixelScale = 2;
    pipNeedsResize = true;
    pipFrameCache.clear();
    pipLastTickAt = 0;
    pipLastSyncAt = 0;
    pipPrevTimerStatus = null;
    pipLastViewModel = null;
    pipReducedMotion = false;
    pipLastTs = null;
    pipPlaySnap = null;
    pipFocusCount = 0;
    pipMirroredReaction = null;
    if (pipLongPressTimer !== null) {
      try {
        if (win && typeof win.clearTimeout === 'function') win.clearTimeout(pipLongPressTimer);
      } catch (error) {
        /* 忽略 */
      }
    }
    pipLongPressTimer = null;
    pipSuppressClickUntil = 0;
    applyButtonState(false);
  }

  function handlePipPageHide() {
    cleanupPipSession();
  }

  function mountPipWindow(win) {
    pipWindow = win;
    pipDoc = win.document;
    pipOpening = false;
    pipPrevTimerStatus = null;
    pipNeedsResize = true;
    pipFrameCache.clear();
    pipLastTickAt = 0;
    pipLastSyncAt = 0;
    pipPlaySnap = null;
    pipFocusCount = 0;
    pipMirroredReaction = null;
    pipSuppressClickUntil = 0;

    try {
      pipDoc.title = PIP_TITLE;
      if (pipDoc.documentElement) pipDoc.documentElement.lang = 'zh-CN';
    } catch (error) {
      /* 忽略 */
    }
    try {
      const mainBody = document.body;
      const initialMode =
        mainBody && mainBody.dataset && MODES.indexOf(mainBody.dataset.mode) !== -1
          ? mainBody.dataset.mode
          : 'focus';
      const initialStatus =
        mainBody && mainBody.dataset && STATUSES.indexOf(mainBody.dataset.status) !== -1
          ? mainBody.dataset.status
          : 'idle';
      if (pipDoc.body) {
        pipDoc.body.dataset.mode = initialMode;
        pipDoc.body.dataset.status = initialStatus;
        pipDoc.body.dataset.reducedMotion = 'false';
      }
    } catch (error) {
      /* 忽略 */
    }
    applyPipStyles(pipDoc);
    try {
      pipDoc.body.innerHTML = PIP_MARKUP;
    } catch (error) {
      pipDoc.body.textContent = '';
    }
    pipEls = {
      status: pipDoc.getElementById('dp-status'),
      statusText: pipDoc.getElementById('dp-status-text'),
      digits: pipDoc.getElementById('dp-digits'),
      stage: pipDoc.getElementById('dp-stage'),
      canvas: pipDoc.getElementById('dp-canvas'),
      speech: pipDoc.getElementById('dp-speech'),
      sr: pipDoc.getElementById('dp-sr'),
      primary: pipDoc.getElementById('dp-primary-btn'),
      feed: pipDoc.getElementById('dp-feed-btn'),
      restore: pipDoc.getElementById('dp-restore-btn'),
    };
    pipStageEl = pipEls.stage;
    pipCanvasEl = pipEls.canvas;
    pipCanvasCtx =
      pipCanvasEl && typeof pipCanvasEl.getContext === 'function'
        ? pipCanvasEl.getContext('2d')
        : null;

    const Pixels = getPetPixels();
    if (Pixels && typeof Pixels.createPixelStageState === 'function') {
      pipStage = Pixels.createPixelStageState({
        stageWidth: 120,
        species: 'cat',
        mode: 'focus',
        ambientAction: 'idle',
        reducedMotion: false,
      });
    }

    bindPipActivation(pipEls.primary, handlePipPrimaryAction);
    bindPipActivation(pipEls.feed, handlePipFeed);
    bindPipActivation(pipEls.restore, handlePipRestore);
    if (pipEls.stage) {
      pipEls.stage.addEventListener('click', handlePipStageClick);
      pipEls.stage.addEventListener('keydown', function (event) {
        if (!isActivationKey(event)) return;
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) handlePipPetTap();
      });
      pipEls.stage.addEventListener('contextmenu', function (event) {
        event.preventDefault();
      });
      pipEls.stage.addEventListener('pointerdown', function (event) {
        if (!isPipOpen() || !pipStage) return;
        if (event.isPrimary === false) return;
        if (event.pointerType === 'mouse' && typeof event.button === 'number' && event.button !== 0) {
          return;
        }
        if (pipLongPressTimer !== null) {
          try {
            win.clearTimeout(pipLongPressTimer);
          } catch (error) {
            /* 忽略 */
          }
          pipLongPressTimer = null;
        }
        pipHoldStartX = event.clientX;
        pipHoldStartY = event.clientY;
        pipHoldMoved = false;
        pipLongPressTimer = win.setTimeout(function () {
          pipLongPressTimer = null;
          if (!isPipOpen() || !pipStage || pipHoldMoved) return;
          pipSuppressClickUntil = Date.now() + 450;
          unlockPipAudio();
          const info = callPerformPetLongPress();
          if (info && info.line) setPipSpeech(info.line, 2300);
          syncViewModel(Date.now(), true);
          renderPipStage();
        }, 390);
      });
      pipEls.stage.addEventListener(
        'pointermove',
        function (event) {
          if (pipLongPressTimer === null) return;
          if (Math.hypot(event.clientX - pipHoldStartX, event.clientY - pipHoldStartY) > 8) {
            pipHoldMoved = true;
            try {
              win.clearTimeout(pipLongPressTimer);
            } catch (error) {
              /* 忽略 */
            }
            pipLongPressTimer = null;
          }
        },
        { passive: true }
      );
      const cancelPipHold = function () {
        if (pipLongPressTimer !== null) {
          try {
            win.clearTimeout(pipLongPressTimer);
          } catch (error) {
            /* 忽略 */
          }
          pipLongPressTimer = null;
        }
        if (pipHoldMoved) {
          pipSuppressClickUntil = Math.max(pipSuppressClickUntil, Date.now() + 150);
        }
      };
      pipEls.stage.addEventListener('pointerup', cancelPipHold, { passive: true });
      pipEls.stage.addEventListener('pointercancel', cancelPipHold, { passive: true });
    }

    pipPageHideListener = function () {
      handlePipPageHide();
    };
    pipResizeListener = function () {
      markPipNeedsResize();
      if (pipReducedMotion) renderPipStage();
    };
    try {
      win.addEventListener('pagehide', pipPageHideListener);
      win.addEventListener('resize', pipResizeListener);
      if (typeof win.ResizeObserver === 'function' && pipEls.stage) {
        pipResizeObserver = new win.ResizeObserver(function () {
          markPipNeedsResize();
          if (pipReducedMotion) renderPipStage();
        });
        pipResizeObserver.observe(pipEls.stage);
      }
    } catch (error) {
      /* 忽略 */
    }

    try {
      if (typeof win.matchMedia === 'function') {
        pipMotionQuery = win.matchMedia('(prefers-reduced-motion: reduce)');
        pipReducedMotion = pipMotionQuery.matches === true;
        pipMotionListener = function () {
          applyPipReducedMotion();
        };
        if (typeof pipMotionQuery.addEventListener === 'function') {
          pipMotionQuery.addEventListener('change', pipMotionListener);
        }
      }
    } catch (error) {
      pipReducedMotion = false;
    }
    try {
      if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
        mainMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
        if (mainMotionQuery.matches === true) pipReducedMotion = true;
        mainMotionListener = function () {
          applyPipReducedMotion();
        };
        if (typeof mainMotionQuery.addEventListener === 'function') {
          mainMotionQuery.addEventListener('change', mainMotionListener);
        }
      }
    } catch (error) {
      /* 忽略 */
    }

    applyButtonState(true);
    syncViewModel(Date.now(), true);
    renderPipStage();
    startPipLoop();
    try {
      pipReadyTimer = pipWindow.setTimeout(function () {
        pipReadyTimer = null;
        if (pipDoc && pipDoc.body) pipDoc.body.classList.add('dp-ready');
      }, 120);
    } catch (error) {
      pipReadyTimer = null;
    }
  }

  function handleOpenFailure(error) {
    pipOpening = false;
    const name = error && typeof error.name === 'string' ? error.name : '';
    if (name === 'NotSupportedError') {
      supportInfo = Object.assign({}, supportInfo || {}, {
        supported: false,
        shouldShow: false,
        reason: 'not-supported',
      });
      applyButtonVisibility();
      dispatchToastMessage('当前浏览器暂不支持桌面小宠置顶浮窗');
    } else if (name === 'NotAllowedError') {
      dispatchToastMessage('请直接点击「桌面小宠」按钮打开置顶浮窗');
    } else {
      dispatchToastMessage('桌面小宠打开失败，请稍后重试');
    }
  }

  function canRequestPip() {
    try {
      if (typeof window === 'undefined') return false;
      const pip = window.documentPictureInPicture;
      return !!(pip && typeof pip.requestWindow === 'function');
    } catch (error) {
      return false;
    }
  }

  function openPipWindow() {
    if (isPipOpen()) return Promise.resolve(true);
    if (pipOpening) return Promise.resolve(false);
    if (!supportInfo || !supportInfo.supported || !canRequestPip()) {
      return Promise.resolve(false);
    }
    const size = clampPipWindowSize({
      width: DEFAULT_PIP_WIDTH,
      height: DEFAULT_PIP_HEIGHT,
      screenWidth:
        typeof window !== 'undefined' && window.screen && isFiniteNumber(window.screen.width)
          ? window.screen.width
          : 0,
      screenHeight:
        typeof window !== 'undefined' && window.screen && isFiniteNumber(window.screen.height)
          ? window.screen.height
          : 0,
    });
    pipOpening = true;
    let request;
    try {
      request = window.documentPictureInPicture.requestWindow({
        width: size.width,
        height: size.height,
        disallowReturnToOpener: true,
      });
    } catch (error) {
      handleOpenFailure(error);
      return Promise.resolve(false);
    }
    return Promise.resolve(request).then(
      function (win) {
        if (!win) {
          pipOpening = false;
          return false;
        }
        try {
          mountPipWindow(win);
          return true;
        } catch (error) {
          pipOpening = false;
          try {
            if (win && typeof win.close === 'function') win.close();
          } catch (closeError) {
            /* 忽略 */
          }
          handleOpenFailure(error);
          return false;
        }
      },
      function (error) {
        handleOpenFailure(error);
        return false;
      }
    );
  }

  function closePipWindow() {
    if (!isPipOpen()) {
      if (pipWindow || pipEls || pipStage) cleanupPipSession();
      return false;
    }
    const win = pipWindow;
    try {
      if (win && typeof win.close === 'function') win.close();
    } catch (error) {
      /* 忽略 */
    }
    cleanupPipSession();
    return true;
  }

  function togglePipWindow() {
    if (isPipOpen()) {
      closePipWindow();
      return false;
    }
    return openPipWindow();
  }

  function bindDesktopButton() {
    if (!buttonEl) return;
    buttonEl.addEventListener('click', function () {
      if (!supportInfo || !supportInfo.supported) return;
      if (isCompactViewport()) return;
      togglePipWindow();
    });
    buttonEl.addEventListener('keydown', function (event) {
      if (!isActivationKey(event)) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.repeat) return;
      if (!supportInfo || !supportInfo.supported) return;
      if (isCompactViewport()) return;
      togglePipWindow();
    });
  }

  function setupCompactQuery() {
    try {
      if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
      compactQuery = window.matchMedia('(max-width: ' + COMPACT_VIEWPORT_MAX_WIDTH + 'px)');
      compactListener = function () {
        applyButtonVisibility();
      };
      if (typeof compactQuery.addEventListener === 'function') {
        compactQuery.addEventListener('change', compactListener);
      } else if (typeof compactQuery.addListener === 'function') {
        compactQuery.addListener(compactListener);
      }
      window.addEventListener('resize', applyButtonVisibility);
    } catch (error) {
      compactQuery = null;
    }
  }

  function initDesktopPet() {
    if (initialized) return true;
    try {
      if (typeof document === 'undefined' || typeof window === 'undefined') return false;
      buttonEl = document.getElementById('desktop-pet-btn');
      if (!buttonEl) return false;
      initialized = true;
      supportInfo = resolveDesktopPetSupport();
      setupCompactQuery();
      bindDesktopButton();
      applyButtonState(false);
      applyButtonVisibility();
      return true;
    } catch (error) {
      initialized = false;
      return false;
    }
  }

  /* ======================================================================
     导出与自动初始化
     ====================================================================== */

  const api = Object.freeze({
    DEFAULT_PIP_WIDTH: DEFAULT_PIP_WIDTH,
    DEFAULT_PIP_HEIGHT: DEFAULT_PIP_HEIGHT,
    MIN_PIP_WIDTH: MIN_PIP_WIDTH,
    MIN_PIP_HEIGHT: MIN_PIP_HEIGHT,
    MAX_PIP_WIDTH: MAX_PIP_WIDTH,
    MAX_PIP_HEIGHT: MAX_PIP_HEIGHT,
    PIP_TITLE: PIP_TITLE,
    resolveDesktopPetSupport: resolveDesktopPetSupport,
    deriveMiniPetViewModel: deriveMiniPetViewModel,
    clampPipWindowSize: clampPipWindowSize,
    formatCountdown: formatCountdown,
    resolveRemainingMs: resolveRemainingMs,
    isPipOpen: isPipOpen,
    openPipWindow: openPipWindow,
    closePipWindow: closePipWindow,
    togglePipWindow: togglePipWindow,
    init: initDesktopPet,
    getSupport: function () {
      return supportInfo;
    },
  });

  if (typeof document !== 'undefined' && typeof window !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener(
        'DOMContentLoaded',
        function () {
          try {
            initDesktopPet();
          } catch (error) {
            /* 忽略 */
          }
        },
        { once: true }
      );
    } else {
      try {
        initDesktopPet();
      } catch (error) {
        /* 忽略 */
      }
    }
  }

  return api;
});
