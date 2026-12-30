/* timeDemo 桌面壳主窗适配器（由 Rust initialization_script 注入，零侵入根目录 Web 源码）
 * 职责：
 *   1. 页面脚本前挂载 PomodoroNativeBridge（自动隐藏 Web 安装条与旧 Document PiP 按钮）；
 *   2. 将主窗既有 PomodoroDesktopBridge 映射为跨窗快照 / 意图 / 完成 / 音频服务端；
 *   3. 包装 PomodoroAudio 实现单源音频路由（主窗可见且已激活 -> 主窗播；否则转发桌宠兜底）；
 *   4. 轮询/告警单源同步：arm_completion_alarm / cancel_completion_alarm，隐藏主窗也能准点结算。
 */
(function () {
  'use strict';
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.__TIMEDEMO_DESKTOP_HOST_ADAPTER__) return;
  window.__TIMEDEMO_DESKTOP_HOST_ADAPTER__ = true;

  window.PomodoroNativeBridge = Object.assign({}, window.PomodoroNativeBridge || {}, {
    isNative: function () {
      return true;
    },
    platform: 'desktop-tauri',
  });
  window.__TIMEDEMO_DESKTOP_SHELL__ = 'desktop-tauri';

  const C = window.PomodoroDesktopContract;
  if (!C) {
    try {
      console.error('[desktop-host] 缺少 PomodoroDesktopContract，跨窗桥接未启用');
    } catch (error) {
      /* 忽略 */
    }
    return;
  }

  const EVENTS = C.EVENTS;
  let tauri = null;
  let invoke = null;
  let listen = null;
  let emitTo = null;
  let bridge = null;
  let audioWrapped = false;
  let audioForcePetDepth = 0;
  let audioSeq = 0;
  let revision = 0;
  let lastContentKey = '';
  let lastSnapshot = null;
  let lastTimer = null;
  let lastMenuStateKey = '';
  let armedKey = null;
  let pollTimer = null;
  let runtimePollTimer = null;
  let initialized = false;

  const state = {
    runtime: {
      mainVisible: true,
      petVisible: false,
      alwaysOnTop: true,
      positionLocked: false,
      displayMode: 'capsule',
    },
    mainActivated: false,
    lastCompletionToken: '',
    lastCompletedAt: 0,
    lastCompletedMode: null,
  };

  function markMainActivated() {
    state.mainActivated = true;
  }

  try {
    window.addEventListener('pointerdown', markMainActivated, true);
    window.addEventListener('keydown', markMainActivated, true);
    window.addEventListener('touchstart', markMainActivated, true);
  } catch (error) {
    /* 忽略 */
  }

  function readEnvTauri() {
    const t = window.__TAURI__;
    if (!t) return null;
    if (!t.core || typeof t.core.invoke !== 'function') return null;
    if (!t.event || typeof t.event.listen !== 'function') return null;
    return t;
  }

  function readBridge() {
    const b = window.PomodoroDesktopBridge;
    return b && typeof b === 'object' ? b : null;
  }

  function getTimerSnapshot() {
    try {
      if (bridge && typeof bridge.getTimerSnapshot === 'function') {
        const snapshot = bridge.getTimerSnapshot();
        if (snapshot && typeof snapshot === 'object') return snapshot;
      }
    } catch (error) {
      /* 忽略 */
    }
    return null;
  }

  function getPetSnapshot() {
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
    return {
      species: 'cat',
      modifiers: { tier: 0, accessories: [], actionBoost: 1, aura: 'none', levelIndex: 0 },
      ambientAction: 'idle',
      ambientLabel: '准备中',
      activeReaction: null,
      stage: null,
    };
  }

  function getBondSnapshot(speciesId) {
    try {
      if (bridge && typeof bridge.getBondSnapshot === 'function') {
        const snapshot = bridge.getBondSnapshot(speciesId);
        if (snapshot && typeof snapshot === 'object') return snapshot;
      }
    } catch (error) {
      /* 忽略 */
    }
    return null;
  }

  /* 读取主窗已持久化的背景解锁集合与天气氛围（主窗 localStorage 为唯一权威；桌宠页/托盘只读展示） */
  function readBackgroundUnlockState() {
    try {
      const shopView = window.PomodoroShopView;
      if (shopView && typeof shopView.getView === 'function') {
        const view = shopView.getView();
        if (view && typeof view === 'object') {
          const ids = Array.isArray(view.unlockedIds)
            ? view.unlockedIds
            : Array.isArray(view.unlockedBackgrounds)
              ? view.unlockedBackgrounds
              : [];
          return {
            unlockedIds: ids.filter(function (id) {
              return typeof id === 'string' && id;
            }),
            weatherMode: typeof view.weatherMode === 'string' ? view.weatherMode : 'auto',
          };
        }
      }
    } catch (error) {
      /* 忽略，回退直接读存储 */
    }
    try {
      const raw = window.localStorage && window.localStorage.getItem('timeDemo.backgrounds.v1');
      if (typeof raw === 'string' && raw.trim() !== '') {
        const parsed = JSON.parse(raw);
        const list = Array.isArray(parsed.unlockedIds)
          ? parsed.unlockedIds
          : Array.isArray(parsed.unlockedBackgrounds)
            ? parsed.unlockedBackgrounds
            : [];
        const ids = [];
        for (let i = 0; i < list.length; i += 1) {
          if (typeof list[i] === 'string' && list[i] && ids.indexOf(list[i]) === -1) ids.push(list[i]);
        }
        const modes = ['auto', 'clear', 'cloudy', 'rain', 'snow'];
        return {
          unlockedIds: ids,
          weatherMode: modes.indexOf(parsed.weatherMode) !== -1 ? parsed.weatherMode : 'auto',
        };
      }
    } catch (error) {
      /* 忽略 */
    }
    return { unlockedIds: [], weatherMode: 'auto' };
  }

  function isOverlayOpen(id) {
    try {
      const el = document.getElementById(id);
      if (!el) return false;
      if (el.hidden === true) return false;
      if (el.hasAttribute && el.hasAttribute('hidden')) return false;
      const style = window.getComputedStyle ? window.getComputedStyle(el) : null;
      if (style && (style.display === 'none' || style.visibility === 'hidden')) return false;
      return true;
    } catch (error) {
      return false;
    }
  }

  function isModalOpen() {
    return (
      isOverlayOpen('settings-overlay') ||
      isOverlayOpen('confirm-overlay') ||
      isOverlayOpen('shop-overlay')
    );
  }

  function isReducedMotion() {
    try {
      return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (error) {
      return false;
    }
  }

  function hasUserActivation() {
    try {
      if (
        typeof navigator !== 'undefined' &&
        navigator.userActivation &&
        typeof navigator.userActivation.hasBeenActive === 'boolean'
      ) {
        return navigator.userActivation.hasBeenActive === true;
      }
    } catch (error) {
      /* 忽略 */
    }
    return state.mainActivated === true;
  }

  function computeUi() {
    const timer = getTimerSnapshot();
    const modalOpen = isModalOpen();
    const mainVisible =
      state.runtime.mainVisible !== false && document.visibilityState !== 'hidden';
    const mainActivated = state.mainActivated === true || hasUserActivation() === true;
    const soundEnabled = !timer || timer.soundEnabled !== false;
    const audioOwner = C.resolveAudioOwner({
      mainVisible: mainVisible,
      mainActivated: mainActivated,
      soundEnabled: soundEnabled,
    });
    return {
      modalOpen: modalOpen,
      canPrimary: !modalOpen,
      mainVisible: mainVisible,
      mainActivated: mainActivated,
      audioOwner: audioOwner === C.AUDIO_OWNERS.PET ? C.AUDIO_OWNERS.PET : C.AUDIO_OWNERS.MAIN,
      soundEnabled: soundEnabled,
      reducedMotion: isReducedMotion(),
    };
  }

  function buildSnapshot() {
    const timer = getTimerSnapshot() || {
      mode: 'focus',
      status: 'idle',
      remainingMs: 0,
      totalMs: 0,
      endTimestamp: null,
      soundEnabled: true,
      recommendedNextMode: null,
    };
    const pet = getPetSnapshot();
    const species = pet && pet.species ? pet.species : 'cat';
    const bond = getBondSnapshot(species);
    const backgrounds = readBackgroundUnlockState();
    const ui = computeUi();
    let completion = null;
    if (timer.status === 'completed') {
      const token = state.lastCompletionToken || 'restored:' + timer.mode;
      completion = {
        lastToken: token,
        mode: timer.completedMode || timer.mode,
        nextMode:
          timer.recommendedNextMode ||
          C.resolveNextModeForView(timer, timer.mode, 'completed') ||
          'focus',
        settledAtMs: state.lastCompletedAt || 0,
      };
    }
    return {
      revision: revision,
      atMs: Date.now(),
      timer: timer,
      pet: pet,
      bond: bond,
      backgrounds: backgrounds,
      ui: ui,
      completion: completion,
    };
  }

  function updateMenuState(snapshot, options) {
    if (!invoke) return Promise.resolve(false);
    try {
      const derived = C.derivePetUi(snapshot);
      let backgrounds = [];
      const bgState = readBackgroundUnlockState();
      try {
        const bgRegistry =
          typeof globalThis !== 'undefined' ? globalThis.PomodoroPetBackgrounds : null;
        if (bgRegistry && typeof bgRegistry.listBackgrounds === 'function') {
          backgrounds = bgRegistry.listBackgrounds({ unlockedIds: bgState.unlockedIds }).map(function (bg) {
            return {
              id: String(bg.id),
              name: String(bg.name),
              subtitle: typeof bg.subtitle === 'string' ? bg.subtitle : '',
              unlocked: bg.unlocked === true,
              priceCoins: typeof bg.priceCoins === 'number' && isFinite(bg.priceCoins) ? bg.priceCoins : 0,
              unlockLabel: typeof bg.unlockLabel === 'string' ? bg.unlockLabel : '',
            };
          });
        }
      } catch (bgError) {
        backgrounds = [];
      }
      const payload = {
        tooltip: derived.tooltip,
        primaryLabel: derived.primaryLabel,
        primaryEnabled: derived.canPrimary === true,
        feedLabel: C.formatFeedMenuLabel(snapshot.bond, derived.species),
        feedEnabled: derived.feedDisabled !== true,
        species: derived.species,
        backgrounds: backgrounds,
        weatherMode: bgState.weatherMode,
      };
      const key = JSON.stringify(payload);
      const force = !!(options && options.force === true);
      if (!force && key === lastMenuStateKey) return Promise.resolve(false);
      lastMenuStateKey = key;
      return Promise.resolve(invoke('shell_update_menu_state', { menu: payload }))
        .then(function () {
          return true;
        })
        .catch(function () {
          if (lastMenuStateKey === key) lastMenuStateKey = '';
          return false;
        });
    } catch (error) {
      /* 忽略 */
      return Promise.resolve(false);
    }
  }

  function syncAlarm(timer) {
    if (!invoke) return;
    try {
      if (timer && timer.status === 'running' && C.isFiniteNumber(timer.endTimestamp)) {
        const endAtMs = Math.round(timer.endTimestamp);
        const key = String(timer.mode || 'focus') + ':' + String(endAtMs);
        if (key !== armedKey) {
          armedKey = key;
          invoke('arm_completion_alarm', { endAtMs: endAtMs, token: key }).catch(function (error) {
            if (armedKey === key) armedKey = null;
            try {
              console.warn('[desktop-host] arm_completion_alarm failed', error);
            } catch (e) {
              /* 忽略 */
            }
          });
        }
      } else if (armedKey !== null) {
        armedKey = null;
        invoke('cancel_completion_alarm').catch(function () {});
      }
    } catch (error) {
      /* 忽略 */
    }
  }

  function publishSnapshot(force) {
    if (!tauri || !emitTo) return null;
    try {
      syncAlarm(getTimerSnapshot());
      const snapshot = buildSnapshot();
      const contentKey = JSON.stringify({
        timer: snapshot.timer,
        pet: snapshot.pet,
        bond: snapshot.bond,
        backgrounds: snapshot.backgrounds,
        ui: snapshot.ui,
        completion: snapshot.completion,
      });
      const changed = contentKey !== lastContentKey;
      if (changed) {
        lastContentKey = contentKey;
        revision += 1;
        snapshot.revision = revision;
      }
      lastSnapshot = snapshot;
      updateMenuState(snapshot);
      if (changed || force === true) {
        emitTo('pet', EVENTS.HOST_SNAPSHOT, snapshot).catch(function () {});
      }
      return snapshot;
    } catch (error) {
      return null;
    }
  }

  function emitCompletion(token, mode, nextMode) {
    if (!token || state.lastCompletionToken === token) return;
    state.lastCompletionToken = token;
    state.lastCompletedAt = Date.now();
    state.lastCompletedMode = mode || null;
    const pet = getPetSnapshot();
    const levelIndex =
      pet && pet.modifiers && C.isFiniteNumber(pet.modifiers.levelIndex)
        ? pet.modifiers.levelIndex
        : 0;
    const ui = computeUi();
    const payload = {
      token: token,
      mode: mode || 'focus',
      nextMode: nextMode || 'focus',
      levelIndex: levelIndex,
      atMs: Date.now(),
      audioOwner: ui.audioOwner,
    };
    publishSnapshot(true);
    try {
      emitTo('pet', EVENTS.HOST_COMPLETION, payload).catch(function () {});
    } catch (error) {
      /* 忽略 */
    }
  }

  function detectCompletionFromTransition(prevTimer, timer) {
    if (!timer) return;
    if (
      prevTimer &&
      prevTimer.status === 'running' &&
      timer.status === 'completed' &&
      C.isFiniteNumber(prevTimer.endTimestamp)
    ) {
      const token =
        'completion:' + String(prevTimer.mode || 'focus') + ':' + String(Math.round(prevTimer.endTimestamp));
      const nextMode =
        timer.recommendedNextMode ||
        C.resolveNextModeForView(timer, timer.mode, 'completed') ||
        'focus';
      emitCompletion(token, prevTimer.mode || timer.mode || 'focus', nextMode);
    } else if (!prevTimer && timer.status === 'completed') {
      if (!state.lastCompletionToken) {
        state.lastCompletionToken = 'restored:' + String(timer.mode || 'focus');
      }
    }
  }

  function forcePetAudioDepth(fn) {
    audioForcePetDepth += 1;
    try {
      return fn();
    } finally {
      audioForcePetDepth -= 1;
    }
  }

  function sanitizeAudioOptions(options) {
    if (typeof options === 'undefined' || options === null) return null;
    try {
      return JSON.parse(JSON.stringify(options));
    } catch (error) {
      return null;
    }
  }

  function shouldRouteAudioToPet() {
    if (audioForcePetDepth > 0) return true;
    const timer = getTimerSnapshot();
    if (timer && timer.soundEnabled === false) return false;
    const ui = computeUi();
    if (ui.soundEnabled === false) return false;
    return C.shouldForwardAudioToPet({
      mainVisible: ui.mainVisible,
      mainActivated: ui.mainActivated,
      soundEnabled: ui.soundEnabled,
    });
  }

  function wrapAudio() {
    if (audioWrapped) return;
    const audio = window.PomodoroAudio;
    if (!audio || typeof audio !== 'object') return;
    const methods = ['playCompletionChime', 'playTreatFeedback', 'playLevelUpCheer'];
    let found = false;
    methods.forEach(function (method) {
      if (typeof audio[method] !== 'function') return;
      found = true;
      const original = audio[method];
      try {
        audio[method] = function (options) {
          let route = false;
          try {
            route = shouldRouteAudioToPet();
          } catch (error) {
            route = false;
          }
          if (route) {
            const id = 'audio_' + Date.now().toString(36) + '_' + String(++audioSeq);
            try {
              invoke('shell_report_event', { name: 'audio-forward:' + method }).catch(function () {});
              if (emitTo) {
                emitTo('pet', EVENTS.HOST_AUDIO_PLAY, {
                  id: id,
                  method: method,
                  options: sanitizeAudioOptions(options),
                }).catch(function () {});
              }
            } catch (error) {
              /* 忽略 */
            }
            return Promise.resolve(true);
          }
          try {
            return original.apply(audio, arguments);
          } catch (error) {
            return Promise.resolve(false);
          }
        };
      } catch (error) {
        /* 忽略 */
      }
    });
    try {
      if (found) audioWrapped = true;
    } catch (error) {
      /* 忽略 */
    }
  }

  function normalizeFeedResult(result) {
    if (!result || typeof result !== 'object') {
      return { ok: false, reason: 'unavailable', treatId: null, treatName: '', line: null };
    }
    return {
      ok: result.ok === true,
      reason: typeof result.reason === 'string' ? result.reason : null,
      levelUp: result.levelUp === true || result.leveledUp === true,
      leveledUp: result.leveledUp === true || result.levelUp === true,
      levelIndex: C.isFiniteNumber(result.levelIndex) ? result.levelIndex : 0,
      treatId: typeof result.treatId === 'string' ? result.treatId : null,
      treatName: typeof result.treatName === 'string' ? result.treatName : '',
      gainedAffection: C.isFiniteNumber(result.gainedAffection) ? result.gainedAffection : 0,
      treatsAfter: C.isFiniteNumber(result.treatsAfter) ? result.treatsAfter : null,
      affectionAfter: C.isFiniteNumber(result.affectionAfter) ? result.affectionAfter : null,
      line: typeof result.line === 'string' ? result.line : null,
    };
  }

  function normalizePetTapResult(info) {
    if (!info || typeof info !== 'object') {
      return { reactionType: 'pet', combo: 1, line: null };
    }
    return {
      reactionType: info.reactionType === 'signature' ? 'signature' : 'pet',
      combo: C.isFiniteNumber(info.combo) ? Math.max(1, Math.floor(info.combo)) : 1,
      line: typeof info.line === 'string' ? info.line : null,
    };
  }

  function sendIntentResult(id, ok, reason, result) {
    if (!emitTo || !id) return;
    try {
      emitTo('pet', EVENTS.PET_INTENT_RESULT, {
        id: id,
        ok: ok === true,
        reason: reason || null,
        result: result === undefined ? null : result,
      }).catch(function () {});
    } catch (error) {
      /* 忽略 */
    }
  }

  async function dispatchIntent(rawEnvelope) {
    const envelope = rawEnvelope && typeof rawEnvelope === 'object' ? rawEnvelope : {};
    const intent = C.validateIntent({
      id: envelope.id,
      type: envelope.type,
      payload: envelope.payload,
    });
    if (!intent) {
      sendIntentResult(
        typeof envelope.id === 'string' ? envelope.id : '',
        false,
        'invalid-intent',
        null
      );
      return;
    }
    let ok = true;
    let reason = null;
    let result = null;
    try {
      if (intent.type === 'primary') {
        if (isModalOpen()) {
          ok = false;
          reason = 'modal-open';
        } else if (bridge && typeof bridge.primaryAction === 'function') {
          bridge.primaryAction();
          result = { ok: true };
        } else {
          ok = false;
          reason = 'unavailable';
        }
      } else if (intent.type === 'feed') {
        if (bridge && typeof bridge.feedTreat === 'function') {
          const raw = forcePetAudioDepth(function () {
            return bridge.feedTreat({ skipDomFly: true });
          });
          result = normalizeFeedResult(raw);
          ok = result.ok === true;
          reason = result.reason || null;
        } else {
          ok = false;
          reason = 'unavailable';
        }
      } else if (intent.type === 'petTap') {
        if (bridge && typeof bridge.performPetTap === 'function') {
          const raw = forcePetAudioDepth(function () {
            return bridge.performPetTap();
          });
          result = normalizePetTapResult(raw);
          ok = true;
        } else {
          const petView = window.PomodoroPetView;
          if (petView && typeof petView.performPetTap === 'function') {
            result = normalizePetTapResult(petView.performPetTap());
            ok = true;
          } else {
            ok = false;
            reason = 'unavailable';
            result = { reactionType: 'pet', combo: 1, line: null };
          }
        }
      } else if (intent.type === 'setSpecies') {
        const species = intent.payload && intent.payload.species;
        const petView = window.PomodoroPetView;
        if (petView && typeof petView.setSpecies === 'function') {
          const changed = petView.setSpecies(species) !== false;
          result = { ok: changed, species: species };
          ok = changed;
          if (!changed) reason = 'rejected';
        } else {
          ok = false;
          reason = 'unavailable';
        }
      } else if (intent.type === 'focusMain') {
        try {
          await invoke('shell_focus_main');
          ok = true;
          result = { ok: true };
        } catch (error) {
          if (bridge && typeof bridge.focusMainWindow === 'function') bridge.focusMainWindow();
          ok = true;
          result = { ok: true };
        }
      } else if (intent.type === 'sync') {
        ok = true;
        result = null;
      } else {
        ok = false;
        reason = 'unsupported-intent';
      }
    } catch (error) {
      ok = false;
      reason = 'error';
      try {
        console.error('[desktop-host] intent failed', intent.type, error);
      } catch (e) {
        /* 忽略 */
      }
    }
    sendIntentResult(intent.id, ok, reason, result);
    publishSnapshot(true);
  }

  function handleAlarm(payload) {
    const data = payload && typeof payload === 'object' ? payload : {};
    const before = getTimerSnapshot();
    armedKey = null;
    try {
      const endAt = C.isFiniteNumber(data.endAtMs) ? Math.round(data.endAtMs) : 0;
      invoke('shell_report_alarm', { endAtMs: endAt }).catch(function () {});
    } catch (error) {
      /* 忽略 */
    }
    if (!before) {
      publishSnapshot(true);
      return;
    }
    if (before.status === 'running' && bridge && typeof bridge.tickNow === 'function') {
      let tickResult = null;
      try {
        tickResult = bridge.tickNow();
      } catch (error) {
        tickResult = null;
      }
      const after = getTimerSnapshot();
      const justCompleted =
        (tickResult && (tickResult.justCompleted === true || tickResult.completed === true)) ||
        (before.status === 'running' && after && after.status === 'completed');
      if (justCompleted) {
        const endAt =
          C.isFiniteNumber(before.endTimestamp) && before.endTimestamp > 0
            ? Math.round(before.endTimestamp)
            : C.isFiniteNumber(data.endAtMs)
              ? Math.round(data.endAtMs)
              : Date.now();
        const token =
          'completion:' + String(before.mode || 'focus') + ':' + String(endAt);
        const nextMode =
          (after && after.recommendedNextMode) ||
          (before && C.resolveNextModeForView(before, before.mode, 'completed')) ||
          'focus';
        emitCompletion(token, before.mode || 'focus', nextMode);
      } else {
        lastTimer = after || before;
        syncAlarm(after || before);
        publishSnapshot(true);
      }
    } else {
      syncAlarm(before);
      publishSnapshot(true);
    }
  }

  function updateRuntime(next) {
    if (!next || typeof next !== 'object') return;
    let changed = false;
    const keys = ['mainVisible', 'petVisible', 'alwaysOnTop', 'positionLocked', 'displayMode'];
    keys.forEach(function (key) {
      if (typeof next[key] === 'boolean' || typeof next[key] === 'string') {
        if (state.runtime[key] !== next[key]) {
          state.runtime[key] = next[key];
          changed = true;
        }
      }
    });
    if (changed) publishSnapshot(true);
  }

  function pollRuntime() {
    if (!invoke) return;
    invoke('shell_runtime_state')
      .then(function (result) {
        updateRuntime(result);
      })
      .catch(function () {});
  }

  function pollTick() {
    const timer = getTimerSnapshot();
    if (timer) {
      detectCompletionFromTransition(lastTimer, timer);
      lastTimer = timer;
    }
    const snapshot = publishSnapshot(false);
    if (snapshot && snapshot.timer && snapshot.timer.status !== 'completed') {
      // 允许新一轮完成后重新触发（token 不同）
    } else if (snapshot && snapshot.timer && snapshot.timer.status === 'running') {
      // 运行态下清空 restored 占位不影响新完成 token
      if (state.lastCompletionToken.indexOf('restored:') === 0) {
        state.lastCompletionToken = '';
      }
    }
  }

  function attachListeners() {
    if (!listen) return;
    listen(EVENTS.PET_INTENT, function (event) {
      dispatchIntent(event && event.payload);
    }).catch(function (error) {
      try {
        console.error('[desktop-host] listen pet:intent failed', error);
      } catch (e) {
        /* 忽略 */
      }
    });
    listen(EVENTS.PET_REQUEST_SYNC, function () {
      try {
        const timer = getTimerSnapshot();
        if (timer) {
          detectCompletionFromTransition(lastTimer, timer);
          lastTimer = timer;
        }
      } catch (error) {
        /* 忽略 */
      }
      publishSnapshot(true);
    }).catch(function () {});
    listen(EVENTS.HOST_ALARM, function (event) {
      handleAlarm(event && event.payload);
    }).catch(function () {});
    listen(EVENTS.HOST_RUNTIME_STATE, function (event) {
      updateRuntime(event && event.payload);
    }).catch(function () {});
  }

  function startReadyLoops() {
    if (initialized) return;
    initialized = true;
    wrapAudio();
    attachListeners();
    try {
      const kickBackgroundSync = function () {
        try {
          updateMenuState(buildSnapshot(), { force: false });
        } catch (error) {
          /* 忽略 */
        }
        publishSnapshot(true);
      };
      document.addEventListener('background:applied', kickBackgroundSync);
      document.addEventListener('background:weather', kickBackgroundSync);
      document.addEventListener('background:unlocked', kickBackgroundSync);
      window.PomodoroDesktopHostAdapter = Object.assign({}, window.PomodoroDesktopHostAdapter || {}, {
        syncBackgroundMenu: function () {
          try {
            return updateMenuState(buildSnapshot(), { force: true });
          } catch (error) {
            return Promise.resolve(false);
          }
        },
      });
    } catch (error) {
      /* 忽略 */
    }
    try {
      invoke('shell_report_ready', { role: 'host' }).catch(function () {});
    } catch (error) {
      /* 忽略 */
    }
    pollRuntime();
    try {
      const initialTimer = getTimerSnapshot();
      lastTimer = initialTimer;
    } catch (error) {
      lastTimer = null;
    }
    publishSnapshot(true);
    pollTimer = window.setInterval(pollTick, 200);
    runtimePollTimer = window.setInterval(pollRuntime, 1000);
    try {
      window.addEventListener('focus', function () {
        publishSnapshot(true);
      });
      document.addEventListener('visibilitychange', function () {
        publishSnapshot(true);
      });
    } catch (error) {
      /* 忽略 */
    }
  }

  function boot() {
    tauri = readEnvTauri();
    if (!tauri) {
      // withGlobalTauri 的全局 API 可能晚于 initialization_script 注入，轮询等待
      let attempts = 0;
      const waitTimer = window.setInterval(function () {
        attempts += 1;
        tauri = readEnvTauri();
        if (tauri || attempts > 500) {
          window.clearInterval(waitTimer);
          if (tauri) {
            invoke = tauri.core.invoke;
            listen = tauri.event.listen;
            emitTo = tauri.event.emitTo;
            continueBoot();
          }
        }
      }, 20);
      return;
    }
    invoke = tauri.core.invoke;
    listen = tauri.event.listen;
    emitTo = tauri.event.emitTo;
    continueBoot();
  }

  function continueBoot() {
    let waited = 0;
    const waitBridge = window.setInterval(function () {
      waited += 1;
      bridge = readBridge();
      const ready =
        bridge &&
        typeof bridge.getTimerSnapshot === 'function' &&
        typeof bridge.getStageSnapshot === 'function' &&
        typeof bridge.getBondSnapshot === 'function' &&
        typeof bridge.tickNow === 'function';
      if (ready || waited > 500) {
        window.clearInterval(waitBridge);
        if (ready) {
          startReadyLoops();
        } else {
          try {
            console.error('[desktop-host] PomodoroDesktopBridge 未就绪');
          } catch (error) {
            /* 忽略 */
          }
        }
      }
    }, 20);
  }

  if (document.readyState === 'loading') {
    document.addEventListener(
      'DOMContentLoaded',
      function () {
        boot();
      },
      { once: true }
    );
  } else {
    boot();
  }
})();
