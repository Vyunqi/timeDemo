(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.PomodoroPetView = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const Core = (function () {
    if (typeof globalThis !== 'undefined' && globalThis.PomodoroPetCore) {
      return globalThis.PomodoroPetCore;
    }
    if (typeof require === 'function') {
      try {
        return require('./pet-core.js');
      } catch (error) {
        return null;
      }
    }
    return null;
  })();

  const PetStorage = (function () {
    if (typeof globalThis !== 'undefined' && globalThis.PomodoroPetStorage) {
      return globalThis.PomodoroPetStorage;
    }
    if (typeof require === 'function') {
      try {
        return require('./pet-storage.js');
      } catch (error) {
        return null;
      }
    }
    return null;
  })();

  const Pixels = (function () {
    if (typeof globalThis !== 'undefined' && globalThis.PomodoroPetPixels) {
      return globalThis.PomodoroPetPixels;
    }
    if (typeof require === 'function') {
      try {
        return require('./pet-pixels.js');
      } catch (error) {
        return null;
      }
    }
    return null;
  })();

  const AudioFx = (function () {
    if (typeof globalThis !== 'undefined' && globalThis.PomodoroAudio) {
      return globalThis.PomodoroAudio;
    }
    if (typeof require === 'function') {
      try {
        return require('./audio.js');
      } catch (error) {
        return null;
      }
    }
    return null;
  })();

  const PetPlay = (function () {
    if (typeof globalThis !== 'undefined' && globalThis.PomodoroPetPlay) {
      return globalThis.PomodoroPetPlay;
    }
    if (typeof require === 'function') {
      try {
        return require('./pet-play.js');
      } catch (error) {
        return null;
      }
    }
    return null;
  })();

  const Weather = Pixels && Pixels.WeatherEngine ? Pixels.WeatherEngine : null;
  const BACKGROUND_STORAGE_KEY = 'timeDemo.backgrounds.v1';

  /* ======================================================================
     像素头像 / 精灵渲染辅助（纯内联像素 SVG + 整数倍 Canvas）
     ====================================================================== */

  function buildMiniHeadMarkup(speciesId) {
    const id = Core && Core.isValidSpecies(speciesId) ? speciesId : Core ? Core.DEFAULT_SPECIES_ID : 'cat';
    if (Pixels && typeof Pixels.buildMiniPixelSvg === 'function') {
      return Pixels.buildMiniPixelSvg(id, 'pet-mini-svg');
    }
    return (
      '<svg class="pet-mini-svg" viewBox="0 0 18 18" shape-rendering="crispEdges" aria-hidden="true" focusable="false"></svg>'
    );
  }

  /* ======================================================================
     无 DOM 环境（Node 冒烟 / 单测）：提供与旧版一致的只读安全实现
     ====================================================================== */

  if (!Core || typeof document === 'undefined') {
    const fallbackModifiers = Core
      ? Core.normalizeModifiers(null)
      : {
          tier: 0,
          accessories: [],
          actionBoost: 1,
          aura: 'none',
          levelIndex: null,
        };
    return {
      getSpecies: function () {
        return Core ? Core.DEFAULT_SPECIES_ID : 'cat';
      },
      setSpecies: function () {
        return false;
      },
      triggerReaction: function () {
        return false;
      },
      say: function () {
        return false;
      },
      setModifiers: function (modifiers) {
        return Core ? Core.normalizeModifiers(modifiers) : fallbackModifiers;
      },
      getModifiers: function () {
        return {
          tier: fallbackModifiers.tier,
          accessories: fallbackModifiers.accessories.slice(),
          actionBoost: fallbackModifiers.actionBoost,
          aura: fallbackModifiers.aura,
          levelIndex: fallbackModifiers.levelIndex,
        };
      },
      getActiveReaction: function () {
        return null;
      },
      getAmbientAction: function () {
        return 'idle';
      },
      getStageInfo: function () {
        return null;
      },
      getPlaySnapshot: function () {
        return null;
      },
      performPetTap: function () {
        return null;
      },
      performPetLongPress: function () {
        return { ok: false, reactionType: null, line: null };
      },
      getStageSnapshot: function () {
        return {
          species: Core ? Core.DEFAULT_SPECIES_ID : 'cat',
          modifiers: {
            tier: fallbackModifiers.tier,
            accessories: fallbackModifiers.accessories.slice(),
            actionBoost: fallbackModifiers.actionBoost,
            aura: fallbackModifiers.aura,
            levelIndex: fallbackModifiers.levelIndex,
          },
          ambientAction: 'idle',
          ambientLabel: '准备中',
          activeReaction: null,
          play: null,
          stage: null,
        };
      },
    };
  }

  /* ======================================================================
     运行时状态与 DOM 绑定
     ====================================================================== */

  let initialized = false;
  let storage = null;
  let zoneEl = null;
  let stageEl = null;
  let pickerEl = null;
  let settingsGridEl = null;
  let avatarBtn = null;
  let canvasEl = null;
  let canvasCtx = null;
  let switcherTrigger = null;
  let switcherName = null;
  let ambientLabelEl = null;
  let bubbleEl = null;
  let pickerOptions = [];
  let settingsOptions = [];

  let currentSpecies = Core.DEFAULT_SPECIES_ID;
  let currentModifiers = Core.normalizeModifiers(null);
  let activeReaction = null;
  let currentSpeech = null;
  let lastBodyState = null;
  let pickerOpen = false;
  let lineCounters = {};
  let bodyObserver = null;
  let comboChipEl = null;
  let comboChipTimer = null;
  let petCombo = { count: 0, lastAt: 0 };
  let lastCueSeq = 0;
  let levelCelebrateTimer = null;
  let lastStageAmbient = null;

  /* 像素舞台运行态 */
  let stageState = null;
  let logicalWidth = 120;
  let stageOffset = 0;
  let pixelScale = 2;
  let needsResize = true;
  let rafId = null;
  let lastTs = null;
  let reducedMotion = false;
  let reducedMotionQuery = null;
  let resizeObserver = null;
  const frameCache = new Map();
  let webBackgroundState = {
    schemaVersion: 1,
    unlockedIds: [],
    equippedWebBackgroundId: null,
    weatherMode: 'auto',
  };
  let webDynamicActive = false;
  let webWeatherState = null;
  let webDynamicClockTimer = null;
  let webDynamicDeskCanvas = null;
  let webDynamicDeskCtx = null;
  let webDynamicDeskW = 0;
  let webDynamicDeskH = 0;
  let webDynamicDeskAt = 0;
  let webDynamicDeskEnv = null;

  /* V2 玩法运行态 */
  let playState = null;
  let playStorageState = null;
  let currentFocusCount = 0;
  let playLineCounters = {};
  let quickCornerEl = null;
  let quickToolbarEl = null;
  let quickToggleEl = null;
  let quickButtonEls = {};
  let fortuneCardEl = null;
  let fortuneTextEl = null;
  let fortuneCloseEl = null;
  let fortuneTimer = null;
  let pointerHoldTimer = null;
  let activePointerId = null;
  let lastPointerHandledAt = 0;
  let lastHoverMoveAt = 0;
  let reunionChecked = false;
  let playSoundLastAt = {};
  let hasPointerEvents = false;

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
  const MAX_FRAME_CACHE =
    Pixels && typeof Pixels.FRAME_CACHE_LIMIT === 'number' ? Pixels.FRAME_CACHE_LIMIT : 512;
  const EXTRA_REACTION_TYPES = Object.freeze(['signature', 'heartPose', 'parade']);
  const EXTRA_REACTION_PRIORITIES = Object.freeze({ signature: 3, heartPose: 3, parade: 5 });
  const EXTRA_REACTION_DURATIONS = Object.freeze({ signature: 1600, heartPose: 1350, parade: 2600 });

  function resolveStorage() {
    try {
      return window.localStorage;
    } catch (error) {
      return null;
    }
  }

  function isActivationKey(event) {
    if (!event) return false;
    if (event.ctrlKey || event.metaKey || event.altKey) return false;
    const key = event.key;
    return key === ' ' || key === 'Spacebar' || key === 'Enter' || event.code === 'Space';
  }

  function pickNextLine(speciesId, scene) {
    const key = speciesId + '|' + scene;
    const index = lineCounters[key] || 0;
    lineCounters[key] = index + 1;
    return Core.pickLine(speciesId, scene, index);
  }

  function readBodyMode() {
    return (document.body && document.body.dataset && document.body.dataset.mode) || 'focus';
  }

  function readBodyStatus() {
    return (document.body && document.body.dataset && document.body.dataset.status) || 'idle';
  }

  function readBodyState() {
    return Core.deriveAmbient(readBodyMode(), readBodyStatus());
  }

  /* ======================================================================
     V2 玩法：存储 / 时段 / 专注纪念物 / 表情气泡 / 手势 / 快捷条 / 幸运纸条
     ====================================================================== */

  function nowMs() {
    if (typeof performance !== 'undefined' && performance && typeof performance.now === 'function') {
      return performance.now();
    }
    return Date.now();
  }

  function resolveLocalDateKey(date) {
    const d = date instanceof Date ? date : new Date();
    return (
      d.getFullYear() +
      '-' +
      String(d.getMonth() + 1).padStart(2, '0') +
      '-' +
      String(d.getDate()).padStart(2, '0')
    );
  }

  function getHourBucketNow() {
    if (PetPlay && typeof PetPlay.getHourBucketForHour === 'function') {
      return PetPlay.getHourBucketForHour(new Date().getHours());
    }
    return 1;
  }

  function readFocusCountFromBond() {
    try {
      const BondView = typeof globalThis !== 'undefined' ? globalThis.PomodoroBondView : null;
      if (BondView && typeof BondView.getView === 'function') {
        const view = BondView.getView(currentSpecies);
        if (view && typeof view.focusCompletedCount === 'number' && isFinite(view.focusCompletedCount)) {
          return Math.max(0, Math.floor(view.focusCompletedCount));
        }
      }
    } catch (error) {
      /* 忽略 */
    }
    return 0;
  }

  function syncFocusCountFromBond() {
    currentFocusCount = readFocusCountFromBond();
    if (playState) playState.focusCount = currentFocusCount;
  }

  function ensurePlayStorage() {
    if (playStorageState && typeof playStorageState === 'object') return playStorageState;
    const dateKey = resolveLocalDateKey(new Date());
    if (PetPlay && typeof PetPlay.loadPlayStorage === 'function') {
      playStorageState = PetPlay.loadPlayStorage(storage, dateKey);
    } else {
      playStorageState = {
        schemaVersion: 1,
        lastSeenAt: 0,
        lastReunionAt: 0,
        dateKey: dateKey,
        fortunesOpenedToday: 0,
      };
    }
    return playStorageState;
  }

  function persistPlayStorage() {
    if (!playStorageState) return;
    if (PetPlay && typeof PetPlay.savePlayStorage === 'function') {
      PetPlay.savePlayStorage(storage, playStorageState, resolveLocalDateKey(new Date()));
    }
  }

  function syncPlayEnvironment() {
    if (!playState || !stageState || !PetPlay) return;
    playState.mode = stageState.mode;
    playState.status = readBodyStatus();
    playState.species = currentSpecies;
    playState.levelIndex = currentLevelIndex();
    playState.reducedMotion = reducedMotion;
    playState.stageWidth = stageState.stageWidth;
    playState.minX = stageState.minX;
    playState.maxX = stageState.maxX;
    playState.focusCount = currentFocusCount;
    playState.hourBucket = getHourBucketNow();
  }

  function sayPlayKey(key, opts) {
    if (!PetPlay) return false;
    const cacheKey = currentSpecies + '|play|' + key;
    const index = playLineCounters[cacheKey] || 0;
    playLineCounters[cacheKey] = index + 1;
    const text = PetPlay.pickPlayLine(currentSpecies, key, index);
    if (!text) return false;
    const o = opts && typeof opts === 'object' ? opts : {};
    return say(text, {
      priority: o.priority === 'high' ? 'high' : 'normal',
      durationMs: typeof o.durationMs === 'number' ? o.durationMs : 2600,
    });
  }

  function showPlayEmote(key, duration) {
    if (!playState || !PetPlay) return;
    PetPlay.setEmote(playState, key, duration);
  }

  function showFortuneCard(text) {
    if (!fortuneCardEl) return;
    if (fortuneTextEl) fortuneTextEl.textContent = String(text || '');
    fortuneCardEl.hidden = false;
    if (fortuneTimer) {
      window.clearTimeout(fortuneTimer);
      fortuneTimer = null;
    }
    fortuneTimer = window.setTimeout(function () {
      fortuneTimer = null;
      if (fortuneCardEl) fortuneCardEl.hidden = true;
    }, 9000);
  }

  function hideFortuneCard(returnFocus) {
    if (fortuneTimer) {
      window.clearTimeout(fortuneTimer);
      fortuneTimer = null;
    }
    if (fortuneCardEl) fortuneCardEl.hidden = true;
    if (returnFocus && quickToggleEl) {
      try {
        quickToggleEl.focus({ preventScroll: true });
      } catch (error) {
        quickToggleEl.focus();
      }
    }
  }

  function handlePlayBlocked(ev) {
    if (!ev || !PetPlay) return;
    const reason = ev.reason;
    if (reason === 'focus') {
      sayPlayKey('focusBlock');
      showPlayEmote('question', 1.2);
    } else if (reason === 'longBreak' || reason === 'summon') {
      sayPlayKey('sleepBlock');
      showPlayEmote('zzz', 1.2);
    } else if (reason === 'level') {
      const hint = PetPlay.getUnlockHint(ev.feature);
      if (hint) say(hint, { priority: 'normal', durationMs: 2600 });
      showPlayEmote('question', 1.2);
    }
  }

  function playSoundVariant(ev) {
    if (!ev || typeof ev.variant !== 'string' || !ev.variant) return;
    const now = nowMs();
    const cooldown = ev.variant === 'purr' ? 480 : ev.variant === 'toyBounce' ? 140 : 120;
    if (playSoundLastAt[ev.variant] && now - playSoundLastAt[ev.variant] < cooldown) return;
    playSoundLastAt[ev.variant] = now;
    const opts = { variant: ev.variant };
    if (typeof ev.combo === 'number') opts.combo = ev.combo;
    playSoundSafely(opts);
  }

  function handlePlayEvents(events) {
    if (!events || !events.length) return;
    for (let i = 0; i < events.length; i += 1) {
      const ev = events[i];
      if (!ev || !ev.type) continue;
      if (ev.type === 'emote') {
        showPlayEmote(ev.key, ev.duration);
      } else if (ev.type === 'sound') {
        playSoundVariant(ev);
      } else if (ev.type === 'speech') {
        sayPlayKey(ev.key);
      } else if (ev.type === 'blocked') {
        handlePlayBlocked(ev);
      } else if (ev.type === 'giftCooldown') {
        sayPlayKey('giftCooldown');
        showPlayEmote('question', 1.2);
      } else if (ev.type === 'fortune') {
        showFortuneCard(ev.text);
        if (playStorageState && PetPlay && typeof PetPlay.recordFortuneOpened === 'function') {
          playStorageState = PetPlay.recordFortuneOpened(
            playStorageState,
            resolveLocalDateKey(new Date()),
            Date.now()
          );
          persistPlayStorage();
        }
      } else if (ev.type === 'part') {
        dispatchPetEvent('pet:part', { species: currentSpecies, part: ev.part, at: Date.now() });
      } else if (ev.type === 'nuzzle') {
        dispatchPetEvent('pet:nuzzle', {
          species: currentSpecies,
          levelIndex: currentLevelIndex(),
          at: Date.now(),
        });
      } else if (ev.type === 'lift') {
        dispatchPetEvent('pet:lift', { species: currentSpecies, at: Date.now() });
      } else if (ev.type === 'land') {
        dispatchPetEvent('pet:land', { species: currentSpecies, at: Date.now() });
      } else if (ev.type === 'purrEnd') {
        dispatchPetEvent('pet:purr-end', { species: currentSpecies, at: Date.now() });
      }
    }
  }

  function interruptPlayForCoreReaction() {
    if (!playState) return;
    playState.reaction = null;
    playState.purr = null;
    playState.ambient = null;
    playState.hoverLook = null;
    if (playState.toy) {
      playState.toy.aiPhase = 'done';
      playState.toy.dragging = false;
      playState.toy.vx = 0;
      playState.toy.vy = 0;
      playState.toy.resting = true;
    }
    if (playState.lifted || playState.dropping) {
      playState.lifted = false;
      playState.dropping = false;
      playState.dropVy = 0;
      if (stageState && Pixels) stageState.y = Pixels.PET_GROUND_Y;
    }
    playState.overlayPose = null;
    playState.overlayY = null;
    playState.overlayActive = false;
  }

  function syncQuickBarState() {
    if (!quickButtonEls) return;
    const level = currentLevelIndex();
    const required = { toy: 2, purr: 1, nuzzle: 2, gift: 3 };
    const labels = { toy: '丢玩具', purr: '撸毛', nuzzle: '贴贴', gift: '礼物' };
    Object.keys(required).forEach(function (name) {
      const btn = quickButtonEls[name];
      if (!btn) return;
      const req = required[name];
      const locked = level < req;
      btn.classList.toggle('is-locked', locked);
      const title = locked ? labels[name] + '（Lv.' + (req + 1) + ' 解锁）' : labels[name];
      btn.setAttribute('aria-label', title);
      btn.title = title;
    });
  }

  function openQuickBar() {
    if (!quickToolbarEl || !quickToggleEl) return;
    quickToolbarEl.hidden = false;
    quickToggleEl.setAttribute('aria-expanded', 'true');
    const first = quickButtonEls.toy || quickButtonEls.purr || quickButtonEls.nuzzle;
    if (first) {
      try {
        first.focus({ preventScroll: true });
      } catch (error) {
        first.focus();
      }
    }
  }

  function closeQuickBar(returnFocus) {
    if (!quickToolbarEl || !quickToggleEl) return;
    quickToolbarEl.hidden = true;
    quickToggleEl.setAttribute('aria-expanded', 'false');
    if (returnFocus) {
      try {
        quickToggleEl.focus({ preventScroll: true });
      } catch (error) {
        quickToggleEl.focus();
      }
    }
  }

  function toggleQuickBar() {
    if (!quickToolbarEl) return;
    if (quickToolbarEl.hidden) openQuickBar();
    else closeQuickBar(true);
  }

  function runQuickPlayAction(kind) {
    if (!initialized || !playState || !stageState || !PetPlay) return null;
    syncPlayEnvironment();
    let result = null;
    if (kind === 'toy') {
      result = PetPlay.throwToy(playState, stageState, {});
    } else if (kind === 'purr') {
      result = PetPlay.startPurr(playState, stageState, { autoDuration: 1.8 });
    } else if (kind === 'nuzzle') {
      result = PetPlay.startNuzzle(playState, stageState, {});
    } else if (kind === 'gift') {
      if (playState.gift && playState.gift.phase === 'placed') {
        result = PetPlay.openGiftOnDesk(playState, stageState, {});
      } else {
        result = PetPlay.startGiftDelivery(playState, stageState, {});
      }
    }
    if (result && result.events) handlePlayEvents(result.events);
    if (result && result.ok) closeQuickBar(true);
    requestRender();
    return result;
  }

  function gestureContext() {
    const bodyMode = readBodyMode();
    const bodyStatus = readBodyStatus();
    return {
      play: playState,
      focusRestrained: bodyMode === 'focus' && bodyStatus === 'running',
      longBreak: bodyMode === 'longBreak',
      reducedMotion: reducedMotion,
      levelIndex: currentLevelIndex(),
      toyExists: !!(playState && playState.toy),
      giftPlaced: !!(playState && playState.gift && playState.gift.phase === 'placed'),
      hasReaction: !!(stageState && stageState.reaction),
      stageWidth: playState ? playState.stageWidth : 120,
      minX: playState ? playState.minX : 14,
      maxX: playState ? playState.maxX : 82,
    };
  }

  function pointerLogicalPoint(event) {
    if (!canvasEl || !Pixels) return { lx: 0, ly: 0 };
    const rect = canvasEl.getBoundingClientRect();
    const width = rect.width || 1;
    const height = rect.height || 1;
    const lx = ((event.clientX - rect.left) / width) * logicalWidth - stageOffset;
    const ly = ((event.clientY - rect.top) / height) * Pixels.STAGE_LOGICAL_HEIGHT;
    return { lx: lx, ly: ly };
  }

  function playHitTest(lx, ly) {
    if (!playState || !stageState || !PetPlay) return 'desk';
    if (playState.toy) {
      const toy = playState.toy;
      if (lx >= toy.x - 4 && lx <= toy.x + 14 && ly >= toy.y - 4 && ly <= toy.y + 14) return 'toy';
    }
    if (playState.gift && playState.gift.phase === 'placed') {
      const gift = playState.gift;
      if (lx >= gift.x - 4 && lx <= gift.x + 14 && ly >= gift.y - 4 && ly <= gift.y + 12) return 'gift';
    }
    const rx = lx - stageState.x;
    const ry = ly - stageState.y;
    if (rx >= -2 && rx <= 26 && ry >= -2 && ry <= 25) {
      const localX = stageState.facing < 0 ? 24 - rx : rx;
      const part = PetPlay.getPartAt(currentSpecies, localX, ry);
      return part || 'tailOrPaw';
    }
    return 'desk';
  }

  function addDraggingState(event) {
    if (!avatarBtn) return;
    avatarBtn.classList.add('is-dragging');
    if (event && typeof event.pointerId === 'number' && typeof avatarBtn.setPointerCapture === 'function') {
      try {
        avatarBtn.setPointerCapture(event.pointerId);
      } catch (error) {
        /* 忽略 */
      }
    }
  }

  function removeDraggingState(event) {
    if (avatarBtn) {
      avatarBtn.classList.remove('is-dragging');
      if (
        event &&
        typeof event.pointerId === 'number' &&
        typeof avatarBtn.hasPointerCapture === 'function' &&
        typeof avatarBtn.releasePointerCapture === 'function'
      ) {
        try {
          if (avatarBtn.hasPointerCapture(event.pointerId)) {
            avatarBtn.releasePointerCapture(event.pointerId);
          }
        } catch (error) {
          /* 忽略 */
        }
      }
    }
    activePointerId = null;
  }

  function processPlayActions(actions, event) {
    if (!actions || !actions.length || !playState || !stageState || !PetPlay) return;
    syncPlayEnvironment();
    for (let i = 0; i < actions.length; i += 1) {
      const action = actions[i];
      if (!action || !action.type) continue;
      if (action.type === 'headTap') {
        handlePetClick();
      } else if (action.type === 'bellyPoke') {
        const res = PetPlay.startTickle(playState, stageState, {});
        handlePlayEvents(res.events);
      } else if (action.type === 'tailPoke') {
        const res = PetPlay.startWagReaction(playState, stageState, {});
        handlePlayEvents(res.events);
      } else if (action.type === 'nuzzle') {
        const res = PetPlay.startNuzzle(playState, stageState, {});
        handlePlayEvents(res.events);
      } else if (action.type === 'openGift') {
        const res = PetPlay.openGiftOnDesk(playState, stageState, {});
        handlePlayEvents(res.events);
      } else if (action.type === 'toyTap') {
        if (playState.toy && !reducedMotion) {
          playState.toy.vy = -58;
          playState.toy.vx = (stageState.x < playState.toy.x ? -1 : 1) * 52;
          playState.toy.resting = false;
          playState.toy.bats = 0;
          playState.toy.aiPhase = 'notice';
          playState.toy.aiTimer = 0.18;
          playSoundVariant({ variant: 'toyBounce' });
        }
      } else if (action.type === 'deskSummon') {
        if (stageState.ambientAction === 'longBreak' || readBodyMode() === 'longBreak') {
          sayPlayKey('sleepBlock');
          showPlayEmote('zzz', 1.2);
        } else if (!stageState.reaction) {
          playState.ambient = null;
          playState.hoverLook = null;
          playState.reaction = null;
          playState.purr = null;
          const started = Pixels.commandWalkTo(stageState, action.lx);
          if (started) requestRender();
        }
      } else if (action.type === 'deskNoop') {
        /* 修复 V1：反应进行中点击空白桌面不再误回退摸头 */
      } else if (action.type === 'liftStart') {
        const events = [];
        const ok = PetPlay.startLift(playState, stageState, action.lx, action.ly, events);
        if (ok) {
          handlePlayEvents(events);
          addDraggingState(event);
        }
      } else if (action.type === 'liftMove') {
        PetPlay.moveLift(playState, stageState, action.lx, action.ly);
      } else if (action.type === 'liftDrop') {
        const events = [];
        PetPlay.dropLift(playState, stageState, events);
        handlePlayEvents(events);
        removeDraggingState(event);
      } else if (action.type === 'toyDragStart') {
        if (playState.toy) {
          playState.toy.dragging = true;
          playState.toy.resting = false;
          playState.toy.vx = 0;
          playState.toy.vy = 0;
        }
        addDraggingState(event);
      } else if (action.type === 'toyDragMove') {
        if (playState.toy) {
          playState.toy.dragging = true;
          playState.toy.resting = false;
          playState.toy.vx = 0;
          playState.toy.vy = 0;
          playState.toy.x = action.x;
          playState.toy.y = action.y;
        }
      } else if (action.type === 'toyThrow') {
        if (playState.toy) {
          playState.toy.dragging = false;
          playState.toy.vx = action.vx;
          playState.toy.vy = action.vy;
          playState.toy.bats = 0;
          playState.toy.aiPhase = 'notice';
          playState.toy.aiTimer = 0.16;
          playState.toy.resting = false;
          playSoundVariant({ variant: 'toyBounce' });
        }
        removeDraggingState(event);
      } else if (action.type === 'toyDragCancel') {
        if (playState.toy) {
          playState.toy.dragging = false;
          playState.toy.vx = 0;
          playState.toy.vy = 0;
          playState.toy.resting = true;
        }
        removeDraggingState(event);
      } else if (action.type === 'purrStart') {
        const res = PetPlay.startPurr(playState, stageState, {
          autoDuration: action.autoDuration || 0,
        });
        handlePlayEvents(res.events);
      } else if (action.type === 'purrEnd') {
        if (playState.purr) {
          const ev = PetPlay.endPurr(playState, stageState, {});
          handlePlayEvents(ev);
        }
      } else if (action.type === 'blocked') {
        handlePlayBlocked(action);
      }
    }
    requestRender();
  }

  function cancelPointerGesture() {
    if (!playState || !PetPlay) return;
    if (pointerHoldTimer) {
      window.clearTimeout(pointerHoldTimer);
      pointerHoldTimer = null;
    }
    if (!playState.gesture || !playState.gesture.active) return;
    const res = PetPlay.stepPointerGesture(
      playState.gesture,
      { type: 'cancel', pointerId: activePointerId, lx: 0, ly: 0, nowMs: nowMs() },
      gestureContext()
    );
    playState.gesture = res.state;
    removeDraggingState(null);
    processPlayActions(res.actions, null);
  }

  function stepPlaySlice(dtMs) {
    if (!playState || !stageState || !PetPlay) return;
    const events = PetPlay.stepPlayState(playState, dtMs, { stage: stageState }, undefined);
    if (events && events.length) handlePlayEvents(events);
  }

  function performPetLongPress(autoDuration) {
    if (!initialized || !stageState || !playState || !PetPlay) {
      return { ok: false, reactionType: null, line: null };
    }
    syncPlayEnvironment();
    const res = PetPlay.startPurr(playState, stageState, {
      autoDuration: typeof autoDuration === 'number' && autoDuration > 0 ? autoDuration : 1.5,
    });
    if (res.events) handlePlayEvents(res.events);
    requestRender();
    return {
      ok: !!res.ok,
      reason: res.reason || null,
      reactionType: res.ok ? 'purr' : null,
      line: currentSpeech && currentSpeech.text ? currentSpeech.text : null,
    };
  }

  function maybeTriggerReunion() {
    if (!initialized || !playState || !stageState || !PetPlay || reunionChecked) return false;
    if (activeReaction) return false;
    if (currentLevelIndex() < 4) return false;
    ensurePlayStorage();
    const now = Date.now();
    if (!PetPlay.shouldTriggerReunion(playStorageState, now)) {
      reunionChecked = true;
      return false;
    }
    syncPlayEnvironment();
    const res = PetPlay.startWelcome(playState, stageState, {});
    if (!res.ok) return false;
    playStorageState = PetPlay.recordReunion(playStorageState, now);
    persistPlayStorage();
    reunionChecked = true;
    handlePlayEvents(res.events);
    requestRender();
    return true;
  }

  function getPlaySnapshot() {
    if (!playState || !stageState || !PetPlay) return null;
    return {
      species: currentSpecies,
      levelIndex: currentLevelIndex(),
      mode: stageState.mode,
      status: readBodyStatus(),
      reducedMotion: reducedMotion,
      time: playState.time,
      focusCount: currentFocusCount,
      emote: playState.emote
        ? { key: playState.emote.key, left: playState.emote.left, duration: playState.emote.duration }
        : null,
      reaction: playState.reaction
        ? {
            type: playState.reaction.type,
            left: playState.reaction.left,
            duration: playState.reaction.duration,
          }
        : null,
      purr: playState.purr ? { active: true, time: playState.purr.time } : null,
      ambient: playState.ambient ? { type: playState.ambient.type, left: playState.ambient.left } : null,
      toy: playState.toy
        ? {
            id: playState.toy.id,
            x: playState.toy.x,
            y: playState.toy.y,
            resting: !!playState.toy.resting,
            aiPhase: playState.toy.aiPhase,
            dragging: !!playState.toy.dragging,
          }
        : null,
      gift: playState.gift
        ? { phase: playState.gift.phase, x: playState.gift.x, y: playState.gift.y }
        : null,
      lifted: !!playState.lifted,
      dropping: !!playState.dropping,
      overlayPose: playState.overlayPose || null,
      overlayY: typeof playState.overlayY === 'number' ? playState.overlayY : null,
      facing: stageState.facing,
      stageWidth: stageState.stageWidth,
      petX: stageState.x,
      petY: stageState.y,
      speech: currentSpeech && currentSpeech.text ? currentSpeech.text : null,
    };
  }

  function bindQuickBarEvents() {
    function bindActivation(el, handler) {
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

    bindActivation(quickToggleEl, function () {
      toggleQuickBar();
    });
    Object.keys(quickButtonEls).forEach(function (kind) {
      bindActivation(quickButtonEls[kind], function () {
        runQuickPlayAction(kind);
      });
    });
    if (quickToolbarEl) {
      quickToolbarEl.addEventListener('keydown', function (event) {
        const key = event.key;
        if (key === 'Escape' || key === 'Esc') {
          event.preventDefault();
          event.stopPropagation();
          closeQuickBar(true);
          return;
        }
        if (key !== 'ArrowLeft' && key !== 'ArrowRight' && key !== 'ArrowUp' && key !== 'ArrowDown') {
          return;
        }
        event.preventDefault();
        event.stopPropagation();
        const buttons = Array.prototype.slice.call(
          quickToolbarEl.querySelectorAll('.pet-quick-btn')
        );
        if (!buttons.length) return;
        let idx = buttons.indexOf(document.activeElement);
        if (idx === -1) idx = 0;
        const step = key === 'ArrowLeft' || key === 'ArrowUp' ? -1 : 1;
        const next = buttons[(idx + step + buttons.length) % buttons.length];
        if (next) {
          try {
            next.focus({ preventScroll: true });
          } catch (error) {
            next.focus();
          }
        }
      });
    }
    if (fortuneCloseEl) {
      bindActivation(fortuneCloseEl, function () {
        hideFortuneCard(true);
      });
    }
    if (quickCornerEl) {
      quickCornerEl.addEventListener('contextmenu', function (event) {
        event.preventDefault();
      });
    }
  }

  /* ======================================================================
     Canvas 像素书桌渲染（整数倍放大 + 1:1 清晰像素）
     ====================================================================== */

  function syncStageEnvironment() {
    if (!stageState || !Pixels) return;
    const mode = readBodyMode();
    const state = readBodyState();
    stageState.mode = Pixels.DESK_THEMES[mode] ? mode : 'focus';
    stageState.ambientAction = state.action;
  }

  function syncStageModifiers(mods) {
    if (!stageState || !Pixels) return;
    const safe = Core.normalizeModifiers(mods);
    stageState.modifiers = {
      tier: safe.tier,
      accessories: safe.accessories.slice(),
      aura: safe.aura,
      actionBoost: safe.actionBoost,
      levelIndex:
        safe.levelIndex === null || typeof safe.levelIndex === 'undefined' ? 0 : safe.levelIndex,
    };
  }

  function syncStageSpecies() {
    if (!stageState || !Pixels) return;
    stageState.species = Pixels.PALETTES[currentSpecies] ? currentSpecies : 'cat';
  }

  function markNeedsResize() {
    needsResize = true;
  }

  function measureCanvas() {
    if (!canvasEl || !Pixels) return;
    const rect = canvasEl.getBoundingClientRect();
    let cssW = rect.width;
    let cssH = rect.height;
    if (!cssW || !cssH) {
      cssW = stageEl && stageEl.clientWidth ? stageEl.clientWidth : 280;
      cssH = 72;
    }
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const scale = Math.max(2, Math.round((cssH * dpr) / Pixels.STAGE_LOGICAL_HEIGHT));
    const renderWidth = Math.max(
      88,
      Math.min(320, Math.round((cssW / cssH) * Pixels.STAGE_LOGICAL_HEIGHT))
    );
    const stateWidth = Math.max(88, Math.min(180, renderWidth));
    const targetW = renderWidth * scale;
    const targetH = Pixels.STAGE_LOGICAL_HEIGHT * scale;
    if (canvasEl.width !== targetW) canvasEl.width = targetW;
    if (canvasEl.height !== targetH) canvasEl.height = targetH;
    pixelScale = scale;
    logicalWidth = renderWidth;
    stageOffset = Math.floor((renderWidth - stateWidth) / 2);
    if (canvasCtx) canvasCtx.imageSmoothingEnabled = false;
    if (stageState) Pixels.resizePixelStage(stageState, stateWidth);
    if (playState && PetPlay) {
      syncPlayEnvironment();
    }
    needsResize = false;
  }

  function getFrameCanvas(species, pose, flip) {
    const key = species + '|' + pose + '|' + (flip ? '1' : '0');
    const cached = frameCache.get(key);
    if (cached) return cached;
    if (frameCache.size >= MAX_FRAME_CACHE) {
      frameCache.clear();
    }
    const off = document.createElement('canvas');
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
    frameCache.set(key, off);
    return off;
  }

  function drawPixelGrid(ctx, grid, x, y, palette) {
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
        if (line[col] !== '.') {
          ctx.fillRect(x + col, y + row, 1, 1);
        }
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

  function drawDeskDecor(ctx, width, theme, state, offset, focusCount) {
    const focusDone = typeof focusCount === 'number' && isFinite(focusCount) ? Math.max(0, Math.floor(focusCount)) : 0;
    /* 左侧迷你盆栽 */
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

    /* D1 专注纪念物：只读 focusCompletedCount，零新经济 */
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

    /* 右侧迷你书堆 */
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

    /* 专注态专属像素小书（企鹅戴耳机，无需桌面书） */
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

  function drawStaticWebDesk(ctx, width, theme) {
    /* 1. 墙面与柔和窗光 */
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

    /* 2. 桌沿 / 草坪底面 */
    ctx.fillStyle = theme.desk;
    ctx.fillRect(0, 28, width, 8);
    ctx.fillStyle = theme.edge;
    ctx.fillRect(0, 28, width, 1);
    ctx.fillStyle = theme.shine;
    ctx.fillRect(0, 29, width, 1);
  }

  function drawShadow(ctx, state) {
    const jumping = state.y < Pixels.PET_GROUND_Y - 1;
    const width = jumping ? 10 : 14;
    const x = Math.round(state.x) + stageOffset + (jumping ? 7 : 5);
    ctx.fillStyle = 'rgba(90, 57, 43, 0.16)';
    ctx.fillRect(x, 29, width, 2);
  }

  function drawPlayToyLayer(ctx, state) {
    if (!playState || !playState.toy || !PetPlay || typeof PetPlay.drawPixelGrid !== 'function') return;
    const toy = playState.toy;
    const def = typeof PetPlay.getToy === 'function' ? PetPlay.getToy(toy.id) : null;
    if (!def) return;
    const tx = Math.round(toy.x) + stageOffset;
    const ty = Math.round(toy.y);
    const lift = Math.max(0, (PetPlay.TOY_REST_Y || 19) - toy.y);
    const shadowW = Math.max(4, Math.round(8 - lift * 0.35));
    ctx.fillStyle = 'rgba(90, 57, 43, 0.16)';
    ctx.fillRect(tx + Math.floor((10 - shadowW) / 2), 29, shadowW, 1);
    PetPlay.drawPixelGrid(ctx, def.grid, tx, ty, def.palette);
  }

  function drawPlayGiftLayer(ctx, state) {
    if (!playState || !playState.gift || !PetPlay || typeof PetPlay.drawPixelGrid !== 'function') return;
    const gift = playState.gift;
    if (gift.phase !== 'placed' && gift.phase !== 'carry') return;
    const def = typeof PetPlay.getGiftForSpecies === 'function' ? PetPlay.getGiftForSpecies(currentSpecies) : null;
    if (!def) return;
    const gx = Math.round(gift.x) + stageOffset;
    const gy = Math.round(gift.y);
    if (gift.phase === 'placed') {
      ctx.fillStyle = 'rgba(90, 57, 43, 0.16)';
      ctx.fillRect(gx + 1, 29, 8, 1);
    }
    PetPlay.drawPixelGrid(ctx, def.grid, gx, gy, def.palette);
  }

  function drawPetAndAccessories(ctx, state) {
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
    const ox = Math.round(state.x) + stageOffset;
    const oy = Math.round(state.y);
    const pal = Pixels.PALETTES[species];
    const mods = state.modifiers || {};
    const aura = mods.aura || 'none';

    /* 实体化 warm / glow / radiant 像素光环 */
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

    const frame = getFrameCanvas(species, pose, state.facing < 0);
    ctx.drawImage(frame, ox, oy, Pixels.SPRITE_SIZE, Pixels.SPRITE_SIZE);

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

  function drawTreatLayer(ctx, state) {
    const rx = state.reaction;
    if (!rx || rx.type !== 'eat' || !rx.treat || rx.treat.bites <= 0) return;
    if (rx.treat.waitDomFly && rx.treat.waitDomFly > 0) return;
    const treat =
      Pixels && typeof Pixels.getTreat === 'function'
        ? Pixels.getTreat(rx.treat.id)
        : Pixels && Pixels.TREATS
          ? Pixels.TREATS[rx.treat.id]
          : null;
    if (!treat) return;
    drawPixelGrid(
      ctx,
      treat.grid,
      Math.round(rx.treat.x) + stageOffset,
      Math.round(rx.treat.y),
      treat.palette
    );
  }

  function drawParticleLayer(ctx, state) {
    if (state.pose === 'sleep1' || state.pose === 'sleep2') {
      const ox = Math.round(state.x) + stageOffset;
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
      const px = Math.round(p.x) + stageOffset;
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

  function minutesOfDayForWeb() {
    const now = new Date();
    return now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
  }

  function readWebBackgroundState() {
    try {
      const ShopStorage =
        typeof globalThis !== 'undefined' ? globalThis.PomodoroShopStorage : null;
      if (ShopStorage && typeof ShopStorage.loadBackgroundState === 'function') {
        const loaded = ShopStorage.loadBackgroundState(storage);
        if (loaded && typeof loaded === 'object') return loaded;
      }
    } catch (error) {
      /* 忽略，回退本地读取 */
    }
    try {
      if (storage && typeof storage.getItem === 'function') {
        const raw = storage.getItem(BACKGROUND_STORAGE_KEY);
        if (typeof raw === 'string' && raw.trim() !== '') {
          const parsed = JSON.parse(raw);
          const rawIds = Array.isArray(parsed.unlockedIds)
            ? parsed.unlockedIds
            : Array.isArray(parsed.unlockedBackgrounds)
              ? parsed.unlockedBackgrounds
              : [];
          const unlockedIds = rawIds.filter(function (id) {
            return id === 'skyHorizon';
          });
          const equipped =
            typeof parsed.equippedWebBackgroundId === 'string' &&
            unlockedIds.indexOf(parsed.equippedWebBackgroundId) !== -1
              ? parsed.equippedWebBackgroundId
              : null;
          const modes = ['auto', 'clear', 'cloudy', 'rain', 'snow'];
          return {
            schemaVersion: 1,
            unlockedIds: unlockedIds,
            unlockedBackgrounds: unlockedIds.slice(),
            equippedWebBackgroundId: equipped,
            weatherMode: modes.indexOf(parsed.weatherMode) !== -1 ? parsed.weatherMode : 'auto',
          };
        }
      }
    } catch (error) {
      /* 忽略坏存储 */
    }
    return {
      schemaVersion: 1,
      unlockedIds: [],
      unlockedBackgrounds: [],
      equippedWebBackgroundId: null,
      weatherMode: 'auto',
    };
  }

  function snapWebWeatherToTarget(state) {
    if (!state || !Weather) return state;
    return Object.assign({}, state, {
      weights: Object.assign({}, state.toWeights),
      fromWeights: Object.assign({}, state.toWeights),
      elapsedSec: state.durationSec,
      transitioning: false,
      particleTime: 0,
    });
  }

  function syncWebDynamicClock() {
    if (webDynamicClockTimer !== null) {
      window.clearInterval(webDynamicClockTimer);
      webDynamicClockTimer = null;
    }
    if (!reducedMotion || !webDynamicActive) return;
    try {
      webDynamicClockTimer = window.setInterval(function () {
        if (initialized && reducedMotion && webDynamicActive) requestRender();
      }, 30000);
    } catch (error) {
      webDynamicClockTimer = null;
    }
  }

  function syncWebBackgroundState(forceSnap) {
    if (!Weather) {
      webDynamicActive = false;
      return;
    }
    const wasActive = webDynamicActive;
    const next = readWebBackgroundState();
    webBackgroundState = next;
    const unlockedIds = Array.isArray(next.unlockedIds) ? next.unlockedIds : [];
    webDynamicActive =
      next.equippedWebBackgroundId === 'skyHorizon' && unlockedIds.indexOf('skyHorizon') !== -1;
    if (webDynamicActive !== wasActive) resetWebDynamicDeskCache();
    const mode = next.weatherMode || 'auto';
    if (!webWeatherState) {
      const initial = mode === 'auto' ? 'clear' : mode;
      const created = Weather.createWeatherState(initial, {
        durationSec: 8,
        autoEnabled: mode === 'auto',
        autoIntervalSec: 720,
      });
      webWeatherState = mode !== 'auto' && (forceSnap || reducedMotion) ? snapWebWeatherToTarget(created) : created;
    } else if (mode === 'auto') {
      if (!webWeatherState.autoEnabled) {
        webWeatherState = Object.assign({}, webWeatherState, {
          autoEnabled: true,
          autoCountdownSec: 12,
        });
      }
    } else {
      const changed = webWeatherState.target !== mode || webWeatherState.autoEnabled;
      if (changed) {
        const nextState = Weather.setTargetWeather(webWeatherState, mode, 8);
        if (forceSnap || reducedMotion) {
          webWeatherState = Object.assign({}, snapWebWeatherToTarget(nextState), { autoEnabled: false });
        } else {
          webWeatherState = Object.assign({}, nextState, { autoEnabled: false });
        }
      }
    }
    syncWebDynamicClock();
  }

  function stepWebWeather(dtMs) {
    if (!Weather || !webWeatherState) return;
    if (!(typeof dtMs === 'number' && isFinite(dtMs) && dtMs > 0)) return;
    webWeatherState = Weather.stepWeatherState(webWeatherState, dtMs / 1000, {
      reducedMotion: reducedMotion,
    });
  }

  function resetWebDynamicDeskCache() {
    webDynamicDeskCanvas = null;
    webDynamicDeskCtx = null;
    webDynamicDeskW = 0;
    webDynamicDeskH = 0;
    webDynamicDeskAt = 0;
    webDynamicDeskEnv = null;
  }

  /* 网页主窗动态书桌：单张复用离屏 Canvas + 12–15fps 轻节流（宠物/配饰等仍 60fps 顺滑） */
  function drawWebDynamicDeskThrottled(ctx, width) {
    if (!Weather) return null;
    const targetW = Math.max(1, Math.round(width * pixelScale));
    const targetH = Math.max(1, Math.round(36 * pixelScale));
    const now =
      typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : Date.now();
    const needsInit =
      !webDynamicDeskCanvas || webDynamicDeskW !== targetW || webDynamicDeskH !== targetH;
    const due = reducedMotion || needsInit || now - webDynamicDeskAt >= 72;
    if (!needsInit && !due && webDynamicDeskCanvas && webDynamicDeskEnv) {
      ctx.drawImage(webDynamicDeskCanvas, 0, 0, width, 36);
      return webDynamicDeskEnv;
    }
    try {
      if (needsInit) {
        webDynamicDeskCanvas = document.createElement('canvas');
        webDynamicDeskCanvas.width = targetW;
        webDynamicDeskCanvas.height = targetH;
        webDynamicDeskCtx = webDynamicDeskCanvas.getContext('2d');
        webDynamicDeskW = targetW;
        webDynamicDeskH = targetH;
      }
      if (!webDynamicDeskCtx) return null;
      const weights = webWeatherState
        ? webWeatherState.weights
        : { clear: 1, cloudy: 0, rain: 0, snow: 0 };
      const off = webDynamicDeskCtx;
      off.setTransform(1, 0, 0, 1, 0, 0);
      off.clearRect(0, 0, targetW, targetH);
      off.imageSmoothingEnabled = false;
      off.setTransform(pixelScale, 0, 0, pixelScale, 0, 0);
      const env = Weather.drawWebDynamicDesk(off, width, {
        reducedMotion: reducedMotion,
        minutesOfDay: minutesOfDayForWeb(),
        weatherWeights: weights,
        particleTime: webWeatherState ? webWeatherState.particleTime : 0,
      });
      webDynamicDeskEnv = env;
      webDynamicDeskAt = now;
    } catch (error) {
      webDynamicDeskEnv = null;
      return null;
    }
    ctx.drawImage(webDynamicDeskCanvas, 0, 0, width, 36);
    return webDynamicDeskEnv;
  }

  function renderStage() {
    if (!canvasEl || !canvasCtx || !stageState || !Pixels) return;
    if (!canvasEl.width || !canvasEl.height || needsResize) {
      measureCanvas();
    }
    const ctx = canvasCtx;
    const width = logicalWidth;
    const theme = Pixels.DESK_THEMES[stageState.mode] || Pixels.DESK_THEMES.focus;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
    ctx.setTransform(pixelScale, 0, 0, pixelScale, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = 1;

    const useDynamicDesk = !!(Weather && webDynamicActive);
    let dynamicEnv = null;
    let decorTheme = theme;
    if (useDynamicDesk) {
      dynamicEnv = drawWebDynamicDeskThrottled(ctx, width);
      if (dynamicEnv && dynamicEnv.colors) {
        decorTheme = {
          leaf: dynamicEnv.colors.leaf,
          pot: dynamicEnv.colors.pot,
          potRim: dynamicEnv.colors.outline,
          book1: '#D96B59',
          book2: '#F2C572',
          page: '#FFFDF8',
          edge: dynamicEnv.colors.deckEdge,
        };
      } else {
        /* 动态皮肤异常时回退既有静态书桌，保证舞台永不为空 */
        drawStaticWebDesk(ctx, width, theme);
      }
    } else {
      drawStaticWebDesk(ctx, width, theme);
    }

    /* 3-4. 固定小摆件与专注小书（动态模式下使用昼夜同调色板） */
    drawDeskDecor(ctx, width, decorTheme, stageState, stageOffset, currentFocusCount);

    /* 5. 接地投影 */
    drawShadow(ctx, stageState);

    /* 5.1 V2 书桌玩具与 Lv.4 小礼物 */
    drawPlayToyLayer(ctx, stageState);
    drawPlayGiftLayer(ctx, stageState);

    /* 6. 精灵本体 + 4 档好感配饰 */
    drawPetAndAccessories(ctx, stageState);

    /* 7. 零食层 */
    drawTreatLayer(ctx, stageState);

    /* 8. 粒子层 */
    drawParticleLayer(ctx, stageState);

    /* 9. V2 10×10 像素表情气泡（顶层，零 DOM/零布局高度） */
    if (
      playState &&
      playState.emote &&
      PetPlay &&
      typeof PetPlay.drawEmoteBubble === 'function'
    ) {
      PetPlay.drawEmoteBubble(ctx, playState.emote, stageState.x, stageState.y, stageOffset, width, {
        reducedMotion: stageState.reducedMotion || reducedMotion,
        time: stageState.time,
      });
    }

    ctx.globalAlpha = 1;
  }

  /* ======================================================================
     rAF 循环 / 省电 / reduced-motion
     ====================================================================== */

  function isDocumentHidden() {
    return typeof document !== 'undefined' && document.visibilityState === 'hidden';
  }

  function shouldAnimate() {
    return initialized && !reducedMotion && !isDocumentHidden();
  }

  function stopLoop() {
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    lastTs = null;
  }

  function onFrame(timestamp) {
    rafId = null;
    if (!shouldAnimate()) return;
    if (lastTs === null) lastTs = timestamp;
    let dt = timestamp - lastTs;
    lastTs = timestamp;
    if (!isFinite(dt) || dt < 0) dt = 16;
    if (dt > 200) dt = 200;
    if (webDynamicActive) stepWebWeather(dt);
    if (stageState && Pixels) {
      syncPlayEnvironment();
      /* 拆分补帧：stepPixelStage 单步上限 50ms，低帧率下仍按真实时间推进 */
      let remaining = dt;
      while (remaining > 0.001) {
        const slice = Math.min(50, remaining);
        Pixels.stepPixelStage(stageState, slice);
        stepPlaySlice(slice);
        remaining -= slice;
      }
      handleStageCue();
    }
    renderStage();
    rafId = window.requestAnimationFrame(onFrame);
  }

  function handleStageCue() {
    if (!stageState || !stageState.cue) return;
    const cue = stageState.cue;
    if (cue.seq === lastCueSeq) return;
    lastCueSeq = cue.seq;
    if (cue.type === 'arrive' && currentLevelIndex() >= 1) {
      say(pickNextLine(currentSpecies, 'summon'), { priority: 'normal', durationMs: 2600 });
    } else if (cue.type === 'eatFinished') {
      dispatchPetEvent('pet:eat-complete', {
        species: currentSpecies,
        treatId: cue.treatId || null,
        at: Date.now(),
      });
    }
  }

  function getStageInfo() {
    if (!stageState || !Pixels) return null;
    const goRight = stageState.x < (stageState.minX + stageState.maxX) * 0.52;
    const landX = Math.max(
      stageState.minX + 6,
      Math.min(stageState.maxX + 12, Math.round(stageState.x + (goRight ? 24 : -14)))
    );
    return {
      stageX: stageState.x,
      stageOffset: stageOffset,
      logicalWidth: logicalWidth,
      logicalHeight: Pixels.STAGE_LOGICAL_HEIGHT,
      landX: landX,
      ambientAction: stageState.ambientAction,
    };
  }

  function getStageSnapshot() {
    const bodyState = readBodyState();
    const mods = currentModifiers || Core.normalizeModifiers(null);
    const playReaction = playState && playState.reaction ? playState.reaction.type : null;
    return {
      species: currentSpecies,
      modifiers: {
        tier: mods.tier,
        accessories: Array.isArray(mods.accessories) ? mods.accessories.slice() : [],
        actionBoost: mods.actionBoost,
        aura: mods.aura,
        levelIndex: mods.levelIndex,
      },
      ambientAction: bodyState.action,
      ambientLabel: bodyState.label,
      activeReaction: activeReaction ? activeReaction.type : playReaction,
      play: getPlaySnapshot(),
      stage: getStageInfo(),
    };
  }

  function performPetTap() {
    if (!initialized || !avatarBtn) return null;
    return handlePetClick();
  }

  function startLoop() {
    if (rafId !== null || !shouldAnimate()) return;
    lastTs = null;
    rafId = window.requestAnimationFrame(onFrame);
  }

  function requestRender() {
    if (!initialized || !stageState || !Pixels) return;
    if (PetPlay && playState) syncPlayEnvironment();
    if (reducedMotion || isDocumentHidden()) {
      Pixels.stepPixelStage(stageState, 1);
      stepPlaySlice(1);
      if (!isDocumentHidden()) renderStage();
      return;
    }
    if (rafId === null) startLoop();
  }

  function applyReducedMotion() {
    reducedMotion = Boolean(reducedMotionQuery && reducedMotionQuery.matches);
    if (stageState) {
      stageState.reducedMotion = reducedMotion;
    }
    if (reducedMotion && webWeatherState) {
      webWeatherState = snapWebWeatherToTarget(webWeatherState);
    }
    syncWebDynamicClock();
    if (reducedMotion) {
      stopLoop();
      if (stageState && Pixels) {
        syncPlayEnvironment();
        Pixels.stepPixelStage(stageState, 1);
        stepPlaySlice(1);
      }
      renderStage();
    } else {
      lastTs = null;
      startLoop();
    }
  }

  function handleVisibilityChange() {
    if (!initialized) return;
    if (isDocumentHidden()) {
      stopLoop();
      if (PetPlay && playState) {
        cancelPointerGesture();
        ensurePlayStorage();
        playStorageState = PetPlay.updateLastSeen(playStorageState, Date.now());
        persistPlayStorage();
      }
    } else {
      lastTs = null;
      if (reducedMotion) {
        requestRender();
      } else {
        startLoop();
      }
    }
  }

  function setupReducedMotion() {
    if (typeof window.matchMedia !== 'function') {
      reducedMotion = false;
      return;
    }
    reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    reducedMotion = Boolean(reducedMotionQuery.matches);
    const handler = function () {
      applyReducedMotion();
    };
    if (typeof reducedMotionQuery.addEventListener === 'function') {
      reducedMotionQuery.addEventListener('change', handler);
    } else if (typeof reducedMotionQuery.addListener === 'function') {
      reducedMotionQuery.addListener(handler);
    }
  }

  function setupResizeHandling() {
    window.addEventListener('resize', function () {
      markNeedsResize();
      if (reducedMotion) requestRender();
    });
    if (typeof window.ResizeObserver === 'function' && canvasEl) {
      resizeObserver = new window.ResizeObserver(function () {
        if (!needsResize) markNeedsResize();
        if (reducedMotion) requestRender();
      });
      resizeObserver.observe(canvasEl);
    }
  }

  /* ======================================================================
     舞台信息与修饰符渲染
     ====================================================================== */

  function removeActionClasses() {
    if (!avatarBtn) return;
    Core.ACTION_TYPES.concat(EXTRA_REACTION_TYPES).forEach(function (action) {
      avatarBtn.classList.remove('pet-action-' + action);
    });
  }

  function applyAmbientActionClass(action) {
    if (!avatarBtn) return;
    removeActionClasses();
    const safeAction = Core.AMBIENT_ACTIONS.indexOf(action) !== -1 ? action : 'idle';
    avatarBtn.classList.add('pet-action-' + safeAction);
    avatarBtn.dataset.action = safeAction;
    avatarBtn.removeAttribute('data-reaction');
  }

  function renderModifiers(mods) {
    if (!avatarBtn) return;
    const safe = mods || currentModifiers;
    avatarBtn.dataset.tier = String(safe.tier);
    avatarBtn.dataset.aura = safe.aura;
    avatarBtn.dataset.accessories = safe.accessories.join(' ');
    if (safe.levelIndex === null || typeof safe.levelIndex === 'undefined') {
      avatarBtn.removeAttribute('data-level-index');
    } else {
      avatarBtn.dataset.levelIndex = String(safe.levelIndex);
    }
    avatarBtn.style.setProperty('--pet-boost', String(safe.actionBoost));
    avatarBtn.style.setProperty('--pet-jump', (8 * safe.actionBoost).toFixed(2) + 'px');
    avatarBtn.style.setProperty('--pet-hop', (5 * safe.actionBoost).toFixed(2) + 'px');
    avatarBtn.style.setProperty('--pet-lift', (3 * safe.actionBoost).toFixed(2) + 'px');
    syncStageModifiers(safe);
    syncPlayEnvironment();
    syncQuickBarState();
    requestRender();
  }

  function updateSpeciesUI() {
    if (!avatarBtn) return;
    const species = Core.getSpecies(currentSpecies) || Core.getSpecies(Core.DEFAULT_SPECIES_ID);
    avatarBtn.dataset.species = species.id;
    avatarBtn.dataset.treatName = species.treatName;
    avatarBtn.setAttribute('aria-label', species.name + '，点击抚摸');
    avatarBtn.title = '点击抚摸' + species.name;
    Core.SPECIES_IDS.forEach(function (id) {
      avatarBtn.classList.toggle('pet-species-' + id, id === species.id);
    });
    if (switcherName) {
      switcherName.textContent = species.name;
    }
    if (switcherTrigger) {
      switcherTrigger.setAttribute('aria-label', '切换陪伴宠物：' + species.name);
    }
    pickerOptions.forEach(function (btn) {
      const selected = btn.dataset.species === species.id;
      btn.setAttribute('aria-selected', selected ? 'true' : 'false');
      btn.tabIndex = selected ? 0 : -1;
    });
    settingsOptions.forEach(function (btn) {
      const selected = btn.dataset.species === species.id;
      btn.setAttribute('aria-checked', selected ? 'true' : 'false');
    });
  }

  function buildStageMarkup() {
    stageEl.innerHTML =
      '<div class="pet-stage-header">' +
      '<button type="button" class="pet-switcher-trigger" id="pet-switcher-trigger" data-testid="pet-switcher-trigger" aria-haspopup="listbox" aria-expanded="false" aria-controls="pet-picker-bar" aria-label="切换陪伴宠物">' +
      '<span class="pet-switcher-name" id="pet-switcher-name"></span>' +
      '<span class="pet-switcher-caret" aria-hidden="true">▾</span>' +
      '</button>' +
      '<p class="pet-bubble is-empty" id="pet-bubble" data-testid="pet-bubble" role="status" aria-live="polite" aria-atomic="true"></p>' +
      '<span class="pet-ambient-label" id="pet-ambient-label"></span>' +
      '</div>' +
      '<div class="pet-desk-shell" id="pet-desk-shell">' +
      '<button type="button" class="pet-avatar-btn pet-desk-btn" id="pet-avatar-btn" data-testid="pet-avatar-btn" aria-label="" title="">' +
      '<canvas class="pet-pixel-canvas" id="pet-pixel-canvas" aria-hidden="true"></canvas>' +
      '<span class="pet-combo-chip" id="pet-combo-chip" data-testid="pet-combo-chip" aria-hidden="true"></span>' +
      '</button>' +
      '<div class="pet-quick-corner" id="pet-quick-corner">' +
      '<div class="pet-quick-toolbar" id="pet-quick-toolbar" data-testid="pet-quick-toolbar" role="toolbar" aria-label="快捷互动" hidden>' +
      '<button type="button" class="pet-quick-btn" id="pet-quick-toy" data-testid="pet-quick-toy" aria-label="丢玩具" title="丢玩具">🧶 玩具</button>' +
      '<button type="button" class="pet-quick-btn" id="pet-quick-purr" data-testid="pet-quick-purr" aria-label="撸毛" title="撸毛">✋ 撸毛</button>' +
      '<button type="button" class="pet-quick-btn" id="pet-quick-nuzzle" data-testid="pet-quick-nuzzle" aria-label="贴贴" title="贴贴">💕 贴贴</button>' +
      '<button type="button" class="pet-quick-btn" id="pet-quick-gift" data-testid="pet-quick-gift" aria-label="礼物" title="礼物">🎁 礼物</button>' +
      '</div>' +
      '<button type="button" class="pet-quick-toggle" id="pet-quick-toggle" data-testid="pet-quick-toggle" aria-expanded="false" aria-controls="pet-quick-toolbar" aria-label="展开快捷互动" title="展开快捷互动">🐾</button>' +
      '</div>' +
      '<div class="pet-fortune-card" id="pet-fortune-card" data-testid="pet-fortune-card" role="status" hidden>' +
      '<span class="pet-fortune-text" id="pet-fortune-text"></span>' +
      '<button type="button" class="pet-fortune-close" id="pet-fortune-close" data-testid="pet-fortune-close" aria-label="收起幸运纸条" title="收起幸运纸条">×</button>' +
      '</div>' +
      '</div>';
    avatarBtn = document.getElementById('pet-avatar-btn');
    canvasEl = document.getElementById('pet-pixel-canvas');
    canvasCtx = canvasEl && typeof canvasEl.getContext === 'function' ? canvasEl.getContext('2d') : null;
    comboChipEl = document.getElementById('pet-combo-chip');
    switcherTrigger = document.getElementById('pet-switcher-trigger');
    switcherName = document.getElementById('pet-switcher-name');
    ambientLabelEl = document.getElementById('pet-ambient-label');
    bubbleEl = document.getElementById('pet-bubble');
    quickCornerEl = document.getElementById('pet-quick-corner');
    quickToolbarEl = document.getElementById('pet-quick-toolbar');
    quickToggleEl = document.getElementById('pet-quick-toggle');
    quickButtonEls = {
      toy: document.getElementById('pet-quick-toy'),
      purr: document.getElementById('pet-quick-purr'),
      nuzzle: document.getElementById('pet-quick-nuzzle'),
      gift: document.getElementById('pet-quick-gift'),
    };
    fortuneCardEl = document.getElementById('pet-fortune-card');
    fortuneTextEl = document.getElementById('pet-fortune-text');
    fortuneCloseEl = document.getElementById('pet-fortune-close');
  }

  function buildPickerMarkup() {
    pickerEl = document.createElement('div');
    pickerEl.className = 'pet-picker-bar';
    pickerEl.id = 'pet-picker-bar';
    pickerEl.setAttribute('data-testid', 'pet-picker-bar');
    pickerEl.setAttribute('role', 'listbox');
    pickerEl.setAttribute('aria-label', '选择陪伴宠物');
    pickerEl.hidden = true;
    pickerEl.innerHTML = Core.SPECIES.map(function (species) {
      return (
        '<button type="button" class="pet-picker-option" id="pet-option-' +
        species.id +
        '" data-testid="pet-option-' +
        species.id +
        '" role="option" data-species="' +
        species.id +
        '" aria-selected="false" tabindex="-1" aria-label="' +
        species.name +
        '">' +
        '<span class="pet-mini" aria-hidden="true">' +
        buildMiniHeadMarkup(species.id) +
        '</span>' +
        '<span class="pet-picker-name">' +
        species.name +
        '</span>' +
        '</button>'
      );
    }).join('');
    const host = zoneEl || stageEl;
    host.appendChild(pickerEl);
    pickerOptions = Array.prototype.slice.call(pickerEl.querySelectorAll('.pet-picker-option'));
  }

  function buildSettingsMarkup() {
    if (!settingsGridEl) return;
    settingsGridEl.innerHTML = Core.SPECIES.map(function (species) {
      return (
        '<button type="button" class="pet-setting-option" id="settings-pet-' +
        species.id +
        '" data-testid="settings-pet-' +
        species.id +
        '" role="radio" aria-checked="false" data-species="' +
        species.id +
        '" aria-label="' +
        species.name +
        '，专属零食' +
        species.treatName +
        '">' +
        '<span class="pet-setting-mini" aria-hidden="true">' +
        buildMiniHeadMarkup(species.id) +
        '</span>' +
        '<span class="pet-setting-name">' +
        species.name +
        '</span>' +
        '<span class="pet-setting-treat">' +
        species.treatName +
        '</span>' +
        '</button>'
      );
    }).join('');
    settingsOptions = Array.prototype.slice.call(settingsGridEl.querySelectorAll('.pet-setting-option'));
  }

  function clearSpeech() {
    if (currentSpeech && currentSpeech.timer) {
      window.clearTimeout(currentSpeech.timer);
    }
    currentSpeech = null;
    if (bubbleEl) {
      bubbleEl.textContent = '';
      bubbleEl.classList.remove('is-visible');
      bubbleEl.classList.add('is-empty');
    }
  }

  function say(text, opts) {
    if (!initialized || !bubbleEl) return false;
    if (text === null || typeof text === 'undefined') return false;
    const content = String(text).trim();
    if (!content) return false;
    const options = opts && typeof opts === 'object' ? opts : {};
    const priority = options.priority === 'high' ? 'high' : 'normal';
    if (currentSpeech && currentSpeech.priority === 'high' && priority !== 'high') {
      return false;
    }
    let durationMs = 2600;
    if (typeof options.durationMs === 'number' && isFinite(options.durationMs) && options.durationMs > 0) {
      durationMs = Math.min(10000, Math.max(600, Math.round(options.durationMs)));
    }
    if (currentSpeech && currentSpeech.timer) {
      window.clearTimeout(currentSpeech.timer);
    }
    bubbleEl.textContent = content;
    bubbleEl.classList.remove('is-empty');
    bubbleEl.classList.add('is-visible');
    bubbleEl.classList.toggle('is-highlight', priority === 'high');
    const token = {};
    const timer = window.setTimeout(function () {
      if (!currentSpeech || currentSpeech.token !== token) return;
      currentSpeech = null;
      bubbleEl.textContent = '';
      bubbleEl.classList.remove('is-visible');
      bubbleEl.classList.add('is-empty');
      bubbleEl.classList.remove('is-highlight');
    }, durationMs);
    currentSpeech = {
      text: content,
      priority: priority,
      durationMs: durationMs,
      timer: timer,
      token: token,
    };
    return true;
  }

  function extractPayloadOverrides(payload) {
    const overrides = {};
    if (!payload || typeof payload !== 'object') return overrides;
    if (typeof payload.tier === 'number') overrides.tier = payload.tier;
    if (typeof payload.actionBoost === 'number') overrides.actionBoost = payload.actionBoost;
    if (typeof payload.levelIndex === 'number') overrides.levelIndex = payload.levelIndex;
    if (typeof payload.aura === 'string') overrides.aura = payload.aura;
    return overrides;
  }

  function mergePayloadModifiers(base, payload) {
    const overrides = extractPayloadOverrides(payload);
    if (Object.keys(overrides).length === 0) return base;
    const merged = {
      tier: Object.prototype.hasOwnProperty.call(overrides, 'tier') ? overrides.tier : base.tier,
      accessories: base.accessories.slice(),
      actionBoost: Object.prototype.hasOwnProperty.call(overrides, 'actionBoost')
        ? overrides.actionBoost
        : base.actionBoost,
      aura: Object.prototype.hasOwnProperty.call(overrides, 'aura') ? overrides.aura : base.aura,
      levelIndex: Object.prototype.hasOwnProperty.call(overrides, 'levelIndex')
        ? overrides.levelIndex
        : base.levelIndex,
    };
    return Core.normalizeModifiers(merged);
  }

  function handleReactionSpeech(type, payload) {
    if (payload && payload.speech === false) return;
    if (payload && typeof payload.speech === 'string' && payload.speech.trim()) {
      const isHigh = type === 'levelUp' || type === 'parade' || type === 'signature';
      say(payload.speech, { priority: isHigh ? 'high' : 'normal', durationMs: isHigh ? 3200 : 2600 });
      return;
    }
    if (type === 'greet') {
      say(pickNextLine(currentSpecies, 'greet'), { priority: 'normal' });
    } else if (type === 'pet') {
      say(pickNextLine(currentSpecies, 'pet'), { priority: 'normal' });
    } else if (type === 'celebrate') {
      say(pickNextLine(currentSpecies, 'complete'), { priority: 'normal' });
    } else if (type === 'signature') {
      say(pickNextLine(currentSpecies, 'signature'), { priority: 'high', durationMs: 3400 });
    } else if (type === 'parade') {
      say(pickNextLine(currentSpecies, 'complete'), { priority: 'high', durationMs: 3200 });
    }
  }

  function currentLevelIndex() {
    const raw = currentModifiers && typeof currentModifiers.levelIndex === 'number'
      ? currentModifiers.levelIndex
      : 0;
    if (!isFinite(raw)) return 0;
    return Math.max(0, Math.min(4, Math.floor(raw)));
  }

  function isSoundOn() {
    const btn = document.getElementById('sound-toggle-btn');
    if (!btn) return true;
    return !btn.classList.contains('is-muted');
  }

  function playSoundSafely(opts) {
    if (!AudioFx || !isSoundOn()) return;
    try {
      if (typeof AudioFx.unlockAudio === 'function') {
        AudioFx.unlockAudio();
      }
      if (typeof AudioFx.playTreatFeedback === 'function') {
        AudioFx.playTreatFeedback(opts);
      }
    } catch (error) {
      /* 音效失败不影响宠物互动 */
    }
  }

  function showComboChip(text) {
    if (!comboChipEl) return;
    comboChipEl.textContent = text;
    comboChipEl.classList.add('is-visible');
    if (comboChipTimer) {
      window.clearTimeout(comboChipTimer);
    }
    comboChipTimer = window.setTimeout(function () {
      comboChipTimer = null;
      if (comboChipEl) comboChipEl.classList.remove('is-visible');
    }, 1650);
  }

  function hideComboChip() {
    if (comboChipTimer) {
      window.clearTimeout(comboChipTimer);
      comboChipTimer = null;
    }
    if (comboChipEl) comboChipEl.classList.remove('is-visible');
  }

  function resetPetCombo() {
    petCombo = { count: 0, lastAt: 0 };
    hideComboChip();
  }

  function isValidReactionTypeLocal(type) {
    return Core.isValidReactionType(type) || EXTRA_REACTION_TYPES.indexOf(type) !== -1;
  }

  function getReactionPriorityLocal(type) {
    if (Core.isValidReactionType(type)) return Core.getReactionPriority(type);
    return EXTRA_REACTION_PRIORITIES[type] || 0;
  }

  function getReactionDurationLocal(type, overrideMs) {
    if (Core.isValidReactionType(type)) return Core.getReactionDuration(type, overrideMs);
    const base = EXTRA_REACTION_DURATIONS[type] || 0;
    if (typeof overrideMs === 'number' && isFinite(overrideMs) && overrideMs > 0) {
      return Math.min(6000, Math.max(200, Math.round(overrideMs)));
    }
    return base;
  }

  function resetStageTransient() {
    if (!stageState) return;
    if (stageState.subState === 'goto' || typeof stageState.targetX === 'number') {
      stageState.subState = 'walk';
      stageState.targetX = null;
    }
    stageState.focusStayTimer = 0;
    stageState.microPose = null;
    stageState.microLeft = 0;
    stageState.cue = null;
  }

  function flashLevelCelebrating() {
    if (!avatarBtn) return;
    avatarBtn.classList.remove('is-level-celebrating');
    void avatarBtn.offsetWidth;
    avatarBtn.classList.add('is-level-celebrating');
    if (levelCelebrateTimer) {
      window.clearTimeout(levelCelebrateTimer);
    }
    levelCelebrateTimer = window.setTimeout(function () {
      levelCelebrateTimer = null;
      if (avatarBtn) avatarBtn.classList.remove('is-level-celebrating');
    }, 1300);
  }

  function endReaction() {
    if (!activeReaction) return;
    if (activeReaction.timer) {
      window.clearTimeout(activeReaction.timer);
    }
    activeReaction = null;
    if (stageState) stageState.reaction = null;
    if (!initialized || !avatarBtn) return;
    avatarBtn.removeAttribute('data-reaction');
    renderModifiers(currentModifiers);
    const bodyState = readBodyState();
    syncStageEnvironment();
    applyAmbientActionClass(bodyState.action);
    maybeTriggerReunion();
    requestRender();
  }

  function cancelActiveReaction() {
    if (activeReaction && activeReaction.timer) {
      window.clearTimeout(activeReaction.timer);
    }
    activeReaction = null;
    if (stageState) stageState.reaction = null;
    if (avatarBtn) {
      avatarBtn.removeAttribute('data-reaction');
    }
    requestRender();
  }

  function startReactionInternal(type, payload, options) {
    if (!isValidReactionTypeLocal(type) || !avatarBtn || !initialized) return false;
    const opts = options || {};
    const priority = getReactionPriorityLocal(type);
    const forceOverride = Boolean(payload && typeof payload === 'object' && payload.force === true);
    if (activeReaction && priority < activeReaction.priority && !forceOverride) {
      return false;
    }
    const safePayload = payload && typeof payload === 'object' ? payload : null;
    const durationMs = getReactionDurationLocal(type, safePayload ? safePayload.durationMs : undefined);

    if (activeReaction && activeReaction.timer) {
      window.clearTimeout(activeReaction.timer);
    }

    if (PetPlay && playState && typeof interruptPlayForCoreReaction === 'function') {
      interruptPlayForCoreReaction();
    }
    removeActionClasses();
    avatarBtn.removeAttribute('data-reaction');
    const effectiveModifiers = mergePayloadModifiers(currentModifiers, safePayload);
    void avatarBtn.offsetWidth;

    avatarBtn.classList.add('pet-action-' + type);
    avatarBtn.dataset.action = type;
    avatarBtn.dataset.reaction = type;
    renderModifiers(effectiveModifiers);

    if (stageState && Pixels) {
      syncStageSpecies();
      syncStageEnvironment();
      syncStageModifiers(effectiveModifiers);
      Pixels.triggerPixelReaction(stageState, type, {
        durationMs: durationMs,
        treatId: safePayload && typeof safePayload.treatId === 'string' ? safePayload.treatId : undefined,
        combo: safePayload && typeof safePayload.combo === 'number' ? safePayload.combo : undefined,
        domFly: Boolean(safePayload && safePayload.domFly === true),
        handoffMs: safePayload && typeof safePayload.handoffMs === 'number' ? safePayload.handoffMs : undefined,
        allowSignaturePreview: Boolean(safePayload && safePayload.allowSignaturePreview === true),
        allowReactionPreview: Boolean(safePayload && safePayload.allowReactionPreview === true),
        fx: safePayload && typeof safePayload.fx === 'string' ? safePayload.fx : undefined,
      });
      requestRender();
    }

    if (type === 'levelUp' || type === 'parade') {
      flashLevelCelebrating();
    }

    const token = { type: type };
    const timer = window.setTimeout(function () {
      if (!activeReaction || activeReaction.token !== token) return;
      endReaction();
    }, durationMs);

    activeReaction = {
      type: type,
      priority: priority,
      durationMs: durationMs,
      payload: safePayload,
      token: token,
      timer: timer,
    };

    if (!opts.suppressSpeech) {
      handleReactionSpeech(type, safePayload);
    }
    return true;
  }

  function triggerReaction(type, payload) {
    return startReactionInternal(type, payload, { suppressSpeech: false });
  }

  function setModifiers(modifiers) {
    currentModifiers = Core.normalizeModifiers(modifiers);
    if (initialized && avatarBtn) {
      if (activeReaction) {
        renderModifiers(mergePayloadModifiers(currentModifiers, activeReaction.payload));
      } else {
        renderModifiers(currentModifiers);
      }
      syncFocusCountFromBond();
      syncPlayEnvironment();
      syncQuickBarState();
      if (!activeReaction) maybeTriggerReunion();
    }
    return {
      tier: currentModifiers.tier,
      accessories: currentModifiers.accessories.slice(),
      actionBoost: currentModifiers.actionBoost,
      aura: currentModifiers.aura,
      levelIndex: currentModifiers.levelIndex,
    };
  }

  function getModifiers() {
    return {
      tier: currentModifiers.tier,
      accessories: currentModifiers.accessories.slice(),
      actionBoost: currentModifiers.actionBoost,
      aura: currentModifiers.aura,
      levelIndex: currentModifiers.levelIndex,
    };
  }

  function getSpecies() {
    return currentSpecies;
  }

  function dispatchPetEvent(name, detail) {
    try {
      document.dispatchEvent(new CustomEvent(name, { detail: detail }));
    } catch (error) {
      /* 事件派发失败不影响宠物主流程 */
    }
  }

  function setSpecies(speciesId) {
    if (!Core.isValidSpecies(speciesId)) return false;
    if (!initialized || !avatarBtn) {
      currentSpecies = speciesId;
      if (PetStorage) {
        PetStorage.savePetSelection(resolveStorage(), {
          schemaVersion: Core.PET_SCHEMA_VERSION,
          species: speciesId,
        });
      }
      return true;
    }
    if (speciesId === currentSpecies) return true;

    const prevSpecies = currentSpecies;
    currentSpecies = speciesId;
    if (PetStorage) {
      PetStorage.savePetSelection(storage, {
        schemaVersion: Core.PET_SCHEMA_VERSION,
        species: speciesId,
      });
    }

    cancelActiveReaction();
    clearSpeech();
    resetPetCombo();
    resetStageTransient();
    if (playState && PetPlay) {
      const playEvents = [];
      PetPlay.clearPlayEntities(playState, stageState, playEvents);
      handlePlayEvents(playEvents);
      playState.gesture = PetPlay.createPointerState();
      playState.emote = null;
      playState.ambientTimer = PetPlay.AMBIENT_INITIAL;
      playState.giftTimer = PetPlay.GIFT_IDLE_SECONDS;
      playState.lastGiftTime = -PetPlay.GIFT_COOLDOWN_MS / 1000;
    }
    reunionChecked = false;
    syncFocusCountFromBond();
    syncStageSpecies();
    syncStageEnvironment();
    syncPlayEnvironment();
    updateSpeciesUI();
    renderModifiers(currentModifiers);
    syncQuickBarState();
    requestRender();
    startReactionInternal('greet', null, { suppressSpeech: false });

    const species = Core.getSpecies(speciesId);
    dispatchPetEvent('pet:species-change', {
      species: speciesId,
      prevSpecies: prevSpecies,
      treatName: species.treatName,
      at: Date.now(),
    });
    return true;
  }

  function handlePetClick() {
    if (!initialized || !avatarBtn) return null;
    const now = Date.now();
    petCombo = Core.advancePetCombo(petCombo, now);
    const combo = petCombo.count;
    const levelIndex = currentLevelIndex();
    let deliveredSpeech = false;
    let reactionType = 'pet';

    if (combo === 3 && levelIndex >= 2) {
      const started = startReactionInternal(
        'signature',
        { combo: 3, speech: pickNextLine(currentSpecies, 'signature') },
        { suppressSpeech: true }
      );
      if (started) {
        reactionType = 'signature';
        playSoundSafely({ variant: 'signature' });
        const meta =
          Pixels && Pixels.SPECIES_SIGNATURE_META
            ? Pixels.SPECIES_SIGNATURE_META[currentSpecies]
            : null;
        showComboChip('✨ 3连招牌 · ' + (meta ? meta.name : '专属撒娇') + '！');
        say(pickNextLine(currentSpecies, 'signature'), { priority: 'high', durationMs: 3400 });
        deliveredSpeech = true;
      } else {
        startReactionInternal('pet', { combo: 1 }, { suppressSpeech: true });
        reactionType = 'pet';
      }
    } else if (combo === 2 && levelIndex >= 1) {
      const started = startReactionInternal('pet', { combo: 2 }, { suppressSpeech: true });
      if (started) {
        playSoundSafely({ variant: 'pet', combo: 2 });
        showComboChip(
          levelIndex >= 2 ? '💕 连摸 ×2（再点1下触发招牌！）' : '💕 连摸 ×2 · 蹭蹭你！'
        );
        say(pickNextLine(currentSpecies, 'combo'), { priority: 'high', durationMs: 2800 });
        deliveredSpeech = true;
      }
    } else {
      const started = startReactionInternal('pet', { combo: 1 }, { suppressSpeech: true });
      if (started) {
        playSoundSafely({ variant: 'pet', combo: 1 });
        if (levelIndex >= 2) {
          showComboChip('摸头 ×1（连点3下出招牌）');
        }
      }
    }

    const detail = {
      species: currentSpecies,
      mode: readBodyMode(),
      status: readBodyStatus(),
      at: Date.now(),
    };
    let notCanceled = true;
    try {
      const event = new CustomEvent('pet:click', { detail: detail, cancelable: true });
      notCanceled = document.dispatchEvent(event);
    } catch (error) {
      notCanceled = true;
    }
    if (notCanceled && !deliveredSpeech) {
      say(pickNextLine(currentSpecies, 'pet'), { priority: 'normal', durationMs: 2600 });
    }
    return {
      reactionType: reactionType,
      combo: combo,
      line: currentSpeech && currentSpeech.text ? currentSpeech.text : null,
    };
  }

  function clickLogicalX(clientX) {
    if (!canvasEl || !stageState) return 0;
    const rect = canvasEl.getBoundingClientRect();
    const width = rect.width || 1;
    const ratio = (clientX - rect.left) / width;
    return ratio * logicalWidth - stageOffset;
  }

  function handleStageClick(event) {
    if (!initialized || !stageState || !Pixels) {
      handlePetClick();
      return;
    }
    const isSynthetic = !event || event.detail === 0;
    if (isSynthetic) {
      handlePetClick();
      return;
    }
    if (hasPointerEvents) {
      /* 真实指针事件由 Pointer Events 统一消歧处理，避免重复触发 */
      return;
    }
    const clickX = clickLogicalX(event.clientX);
    const center = stageState.x + 12;
    if (Math.abs(clickX - center) <= 22) {
      handlePetClick();
      return;
    }
    if (stageState.ambientAction === 'longBreak') {
      say('嘘…正在香甜补觉呢，等长休结束再玩吧~', { priority: 'normal', durationMs: 2600 });
      return;
    }
    if (stageState.reaction) return;
    const started = Pixels.commandWalkTo(stageState, clickX);
    if (started) {
      requestRender();
    }
  }

  function focusPickerOption(index) {
    const option = pickerOptions[index];
    if (!option) return;
    try {
      option.focus({ preventScroll: true });
    } catch (error) {
      option.focus();
    }
  }

  function openPicker() {
    if (!pickerEl || !switcherTrigger || pickerOpen) return;
    pickerOpen = true;
    pickerEl.hidden = false;
    switcherTrigger.setAttribute('aria-expanded', 'true');
    if (zoneEl) zoneEl.classList.add('is-picker-open');
    updateSpeciesUI();
    const selectedIndex = Math.max(0, Core.SPECIES_IDS.indexOf(currentSpecies));
    focusPickerOption(selectedIndex);
  }

  function closePicker(returnFocus) {
    if (!pickerEl || !switcherTrigger || !pickerOpen) return;
    pickerOpen = false;
    pickerEl.hidden = true;
    switcherTrigger.setAttribute('aria-expanded', 'false');
    if (zoneEl) zoneEl.classList.remove('is-picker-open');
    if (returnFocus) {
      try {
        switcherTrigger.focus({ preventScroll: true });
      } catch (error) {
        switcherTrigger.focus();
      }
    }
  }

  function togglePicker() {
    if (pickerOpen) {
      closePicker(true);
    } else {
      openPicker();
    }
  }

  function handlePickerChangeByStep(key) {
    let currentIndex = pickerOptions.findIndex(function (option) {
      return option === document.activeElement;
    });
    if (currentIndex === -1) {
      currentIndex = Core.SPECIES_IDS.indexOf(currentSpecies);
    }
    let nextIndex;
    if (key === 'Home') {
      nextIndex = 0;
    } else if (key === 'End') {
      nextIndex = pickerOptions.length - 1;
    } else {
      const step = key === 'ArrowLeft' || key === 'ArrowUp' ? -1 : 1;
      nextIndex = (currentIndex + step + pickerOptions.length) % pickerOptions.length;
    }
    const nextSpecies = pickerOptions[nextIndex].dataset.species;
    setSpecies(nextSpecies);
    updateSpeciesUI();
    focusPickerOption(nextIndex);
  }

  function handlePickerKeyDown(event) {
    if (!pickerOpen) return;
    const key = event.key;
    if (key === 'Escape' || key === 'Esc') {
      event.preventDefault();
      event.stopPropagation();
      closePicker(true);
      return;
    }
    if (
      key === 'ArrowLeft' ||
      key === 'ArrowRight' ||
      key === 'ArrowUp' ||
      key === 'ArrowDown' ||
      key === 'Home' ||
      key === 'End'
    ) {
      event.preventDefault();
      event.stopPropagation();
      handlePickerChangeByStep(key);
      return;
    }
    if (isActivationKey(event)) {
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) {
        const focused = pickerOptions.find(function (option) {
          return option === document.activeElement;
        });
        if (focused) {
          setSpecies(focused.dataset.species);
          closePicker(true);
        }
      }
    }
  }

  function handleSettingSelect(btn) {
    if (!btn) return;
    setSpecies(btn.dataset.species);
    updateSpeciesUI();
  }

  function handleSettingsGridKeyDown(event) {
    const key = event.key;
    if (key !== 'ArrowLeft' && key !== 'ArrowRight' && key !== 'ArrowUp' && key !== 'ArrowDown') {
      return;
    }
    const focusedIndex = settingsOptions.findIndex(function (option) {
      return option === document.activeElement;
    });
    if (focusedIndex === -1) return;
    event.preventDefault();
    event.stopPropagation();
    const step = key === 'ArrowLeft' || key === 'ArrowUp' ? -1 : 1;
    const nextIndex = (focusedIndex + step + settingsOptions.length) % settingsOptions.length;
    const nextBtn = settingsOptions[nextIndex];
    setSpecies(nextBtn.dataset.species);
    updateSpeciesUI();
    try {
      nextBtn.focus({ preventScroll: true });
    } catch (error) {
      nextBtn.focus();
    }
  }

  function handleDocumentClick(event) {
    const target = event.target;
    if (pickerOpen) {
      if (
        !(pickerEl && target && pickerEl.contains(target)) &&
        !(switcherTrigger && target && switcherTrigger.contains(target))
      ) {
        closePicker(false);
      }
    }
    if (quickToolbarEl && !quickToolbarEl.hidden && quickCornerEl && !quickCornerEl.contains(target)) {
      closeQuickBar(false);
    }
  }

  function handleDocumentKeyDown(event) {
    if (event.key === 'Escape' || event.key === 'Esc') {
      if (pickerOpen) {
        event.preventDefault();
        event.stopPropagation();
        closePicker(true);
        return;
      }
      if (quickToolbarEl && !quickToolbarEl.hidden) {
        event.preventDefault();
        event.stopPropagation();
        closeQuickBar(true);
        return;
      }
      if (fortuneCardEl && !fortuneCardEl.hidden) {
        event.preventDefault();
        event.stopPropagation();
        hideFortuneCard(true);
      }
    }
  }

  function bindPointerEvents() {
    if (!avatarBtn) return;
    hasPointerEvents = typeof window !== 'undefined' && 'PointerEvent' in window;
    if (!hasPointerEvents) return;
    avatarBtn.addEventListener('contextmenu', function (event) {
      event.preventDefault();
    });
    avatarBtn.addEventListener('pointerdown', function (event) {
      if (!initialized || !playState || !stageState || !PetPlay) return;
      if (event.isPrimary === false) return;
      if (event.pointerType === 'mouse' && typeof event.button === 'number' && event.button !== 0) {
        return;
      }
      syncPlayEnvironment();
      try {
        if (AudioFx && typeof AudioFx.unlockAudio === 'function') AudioFx.unlockAudio();
      } catch (error) {
        /* 忽略 */
      }
      const pt = pointerLogicalPoint(event);
      const hit = playHitTest(pt.lx, pt.ly);
      const now = nowMs();
      const res = PetPlay.stepPointerGesture(
        playState.gesture,
        {
          type: 'down',
          pointerId: event.pointerId,
          isPrimary: event.isPrimary !== false,
          pointerType: event.pointerType,
          button: event.button,
          lx: pt.lx,
          ly: pt.ly,
          nowMs: now,
          hit: hit,
        },
        gestureContext()
      );
      playState.gesture = res.state;
      activePointerId = event.pointerId;
      processPlayActions(res.actions, event);
      if (pointerHoldTimer) window.clearTimeout(pointerHoldTimer);
      pointerHoldTimer = window.setTimeout(function () {
        pointerHoldTimer = null;
        if (!initialized || !playState || !stageState || !PetPlay) return;
        if (!playState.gesture || !playState.gesture.active) return;
        const holdRes = PetPlay.stepPointerGesture(
          playState.gesture,
          { type: 'hold', pointerId: activePointerId, nowMs: nowMs() },
          gestureContext()
        );
        playState.gesture = holdRes.state;
        processPlayActions(holdRes.actions, null);
      }, PetPlay.LONG_PRESS_MS + 10);
    });
    function handleMove(event) {
      if (!initialized || !playState || !stageState || !PetPlay) return;
      const pt = pointerLogicalPoint(event);
      if (!playState.gesture || !playState.gesture.active) {
        if (event.pointerType === 'mouse') {
          const now = nowMs();
          if (now - lastHoverMoveAt >= 80) {
            lastHoverMoveAt = now;
            const bodyState = readBodyState();
            if (
              bodyState.action !== 'focus' &&
              bodyState.action !== 'longBreak' &&
              !reducedMotion &&
              !playState.toy &&
              !playState.reaction &&
              !playState.purr &&
              !stageState.reaction
            ) {
              const dx = pt.lx - (stageState.x + 12);
              if (Math.abs(dx) > 14) {
                playState.hoverLook = {
                  dir: dx > 0 ? 1 : -1,
                  left: PetPlay.HOVER_LOOK_SECONDS,
                };
                requestRender();
              }
            }
          }
        }
        return;
      }
      if (event.pointerId !== activePointerId) return;
      const res = PetPlay.stepPointerGesture(
        playState.gesture,
        {
          type: 'move',
          pointerId: event.pointerId,
          lx: pt.lx,
          ly: pt.ly,
          nowMs: nowMs(),
        },
        gestureContext()
      );
      playState.gesture = res.state;
      processPlayActions(res.actions, event);
    }
    avatarBtn.addEventListener('pointermove', handleMove);
    window.addEventListener('pointermove', function (event) {
      if (!playState || !playState.gesture || !playState.gesture.active) return;
      if (event.target === avatarBtn) return;
      handleMove(event);
    });
    function finishPointer(event, cancelled) {
      if (!initialized || !playState || !stageState || !PetPlay) return;
      if (pointerHoldTimer) {
        window.clearTimeout(pointerHoldTimer);
        pointerHoldTimer = null;
      }
      if (!playState.gesture || !playState.gesture.active) return;
      if (event && typeof event.pointerId === 'number' && event.pointerId !== activePointerId) return;
      const pt = event ? pointerLogicalPoint(event) : { lx: 0, ly: 0 };
      const res = PetPlay.stepPointerGesture(
        playState.gesture,
        {
          type: cancelled ? 'cancel' : 'up',
          pointerId: event ? event.pointerId : activePointerId,
          lx: pt.lx,
          ly: pt.ly,
          nowMs: nowMs(),
        },
        gestureContext()
      );
      playState.gesture = res.state;
      removeDraggingState(event);
      processPlayActions(res.actions, event);
      lastPointerHandledAt = Date.now();
    }
    avatarBtn.addEventListener('pointerup', function (event) {
      finishPointer(event, false);
    });
    avatarBtn.addEventListener('pointercancel', function (event) {
      finishPointer(event, true);
    });
    window.addEventListener('pointerup', function (event) {
      if (!playState || !playState.gesture || !playState.gesture.active) return;
      finishPointer(event, false);
    });
    window.addEventListener('pointercancel', function (event) {
      if (!playState || !playState.gesture || !playState.gesture.active) return;
      finishPointer(event, true);
    });
    window.addEventListener('blur', function () {
      cancelPointerGesture();
    });
  }

  function bindEvents() {
    avatarBtn.addEventListener('keydown', function (event) {
      if (!isActivationKey(event)) return;
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) handlePetClick();
    });
    avatarBtn.addEventListener('click', handleStageClick);
    bindPointerEvents();
    bindQuickBarEvents();

    switcherTrigger.addEventListener('keydown', function (event) {
      if (isActivationKey(event)) {
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) togglePicker();
        return;
      }
      if ((event.key === 'Escape' || event.key === 'Esc') && pickerOpen) {
        event.preventDefault();
        event.stopPropagation();
        closePicker(true);
      }
    });
    switcherTrigger.addEventListener('click', function () {
      togglePicker();
    });

    pickerOptions.forEach(function (option) {
      option.addEventListener('click', function () {
        setSpecies(option.dataset.species);
        closePicker(true);
      });
      option.addEventListener('keydown', function (event) {
        if (!isActivationKey(event)) return;
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) {
          setSpecies(option.dataset.species);
          closePicker(true);
        }
      });
    });
    if (pickerEl) {
      pickerEl.addEventListener('keydown', handlePickerKeyDown);
    }

    settingsOptions.forEach(function (btn) {
      btn.addEventListener('click', function () {
        handleSettingSelect(btn);
      });
      btn.addEventListener('keydown', function (event) {
        if (!isActivationKey(event)) return;
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) handleSettingSelect(btn);
      });
    });
    if (settingsGridEl) {
      settingsGridEl.addEventListener('keydown', handleSettingsGridKeyDown);
    }

    document.addEventListener('click', handleDocumentClick);
    document.addEventListener('keydown', handleDocumentKeyDown);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    document.addEventListener('bond:changed', function (event) {
      if (!initialized) return;
      syncFocusCountFromBond();
      syncPlayEnvironment();
      syncQuickBarState();
      const detail = event && event.detail && typeof event.detail === 'object' ? event.detail : null;
      if (detail && detail.lastEvent && detail.lastEvent.type === 'focusComplete' && playState) {
        if (currentLevelIndex() >= 3 && !playState.gift && !playState.toy) {
          playState.giftTimer = Math.min(playState.giftTimer, 1.0);
        }
      }
      if (!activeReaction) maybeTriggerReunion();
      requestRender();
    });
    window.addEventListener('pagehide', function () {
      closePicker(false);
      closeQuickBar(false);
      hideFortuneCard(false);
      cancelPointerGesture();
      if (PetPlay && playState) {
        ensurePlayStorage();
        playStorageState = PetPlay.updateLastSeen(playStorageState, Date.now());
        persistPlayStorage();
      }
      stopLoop();
    });
  }

  function handleBodyStateChange() {
    if (!initialized) return;
    const current = readBodyState();
    if (!lastBodyState) {
      lastBodyState = current;
      return;
    }
    const key = current.mode + '|' + current.status;
    const lastKey = lastBodyState.mode + '|' + lastBodyState.status;
    if (key === lastKey) return;
    const prev = lastBodyState;
    lastBodyState = current;

    if (ambientLabelEl) {
      ambientLabelEl.textContent = current.label;
    }
    markNeedsResize();
    syncStageEnvironment();
    if (current.mode !== prev.mode || current.status !== prev.status) {
      resetPetCombo();
      if (PetPlay && playState && stageState) {
        const playEvents = [];
        PetPlay.clearPlayEntities(playState, stageState, playEvents);
        handlePlayEvents(playEvents);
        playState.gesture = PetPlay.createPointerState();
        reunionChecked = false;
      }
    }
    if (current.action !== prev.action) {
      resetStageTransient();
    }
    syncPlayEnvironment();
    if (!activeReaction) {
      applyAmbientActionClass(current.action);
    }
    requestRender();

    const becameCompleted = current.status === 'completed' && prev.status !== 'completed';
    if (becameCompleted && current.mode === 'focus') {
      if (activeReaction && activeReaction.type === 'celebrate') {
        return;
      }
      startReactionInternal('celebrate', null, { suppressSpeech: false });
      return;
    }
    if (activeReaction) return;
    maybeTriggerReunion();

    const sameAmbient =
      current.action === prev.action && current.label === prev.label && current.scene === prev.scene;
    if (sameAmbient) return;

    say(pickNextLine(currentSpecies, current.scene), { priority: 'normal', durationMs: 2600 });
  }

  function observeBody() {
    if (typeof MutationObserver !== 'function' || !document.body) return;
    bodyObserver = new MutationObserver(function () {
      handleBodyStateChange();
    });
    bodyObserver.observe(document.body, {
      attributes: true,
      attributeFilter: ['data-mode', 'data-status'],
    });
  }

  function init() {
    if (initialized) return;
    stageEl = document.getElementById('pet-stage');
    if (!stageEl) return;
    zoneEl =
      document.getElementById('pet-companion-zone') ||
      (stageEl.parentElement && stageEl.parentElement.classList.contains('pet-companion-zone')
        ? stageEl.parentElement
        : null);
    settingsGridEl = document.getElementById('pet-settings-grid');
    storage = resolveStorage();

    const selection = PetStorage
      ? PetStorage.loadPetSelection(storage)
      : { schemaVersion: Core.PET_SCHEMA_VERSION, species: Core.DEFAULT_SPECIES_ID };
    currentSpecies = Core.normalizeSpeciesId(selection.species);
    currentModifiers = Core.normalizeModifiers(null);
    ensurePlayStorage();
    syncFocusCountFromBond();

    setupReducedMotion();
    syncWebBackgroundState(true);

    buildStageMarkup();
    buildPickerMarkup();
    buildSettingsMarkup();
    bindEvents();
    document.addEventListener('background:applied', function () {
      syncWebBackgroundState(false);
      requestRender();
    });
    document.addEventListener('background:weather', function () {
      syncWebBackgroundState(false);
      requestRender();
    });
    document.addEventListener('shop:changed', function () {
      syncWebBackgroundState(false);
      requestRender();
    });

    const bodyState = readBodyState();
    if (Pixels && typeof Pixels.createPixelStageState === 'function') {
      stageState = Pixels.createPixelStageState({
        stageWidth: 120,
        species: currentSpecies,
        mode: bodyState.mode,
        ambientAction: bodyState.action,
        reducedMotion: reducedMotion,
      });
    }
    if (PetPlay && typeof PetPlay.createPlayState === 'function') {
      playState = PetPlay.createPlayState({
        species: currentSpecies,
        mode: bodyState.mode,
        status: bodyState.status,
        levelIndex: currentLevelIndex(),
        reducedMotion: reducedMotion,
        hourBucket: getHourBucketNow(),
        stageWidth: 120,
        focusCount: currentFocusCount,
      });
    }
    syncStageSpecies();
    syncStageEnvironment();
    syncStageModifiers(currentModifiers);
    syncPlayEnvironment();

    initialized = true;
    updateSpeciesUI();
    renderModifiers(currentModifiers);
    syncQuickBarState();

    lastBodyState = bodyState;
    if (ambientLabelEl) ambientLabelEl.textContent = bodyState.label;
    applyAmbientActionClass(bodyState.action);
    observeBody();
    setupResizeHandling();

    measureCanvas();
    renderStage();
    if (reducedMotion) {
      if (stageState && Pixels) {
        syncPlayEnvironment();
        Pixels.stepPixelStage(stageState, 1);
        stepPlaySlice(1);
      }
      renderStage();
    } else {
      startLoop();
    }

    say(pickNextLine(currentSpecies, bodyState.scene), { priority: 'normal', durationMs: 2800 });
    maybeTriggerReunion();
    if (PetPlay && playState) {
      window.setTimeout(function () {
        if (!initialized) return;
        syncFocusCountFromBond();
        syncPlayEnvironment();
        syncQuickBarState();
        maybeTriggerReunion();
        requestRender();
      }, 0);
    }
  }

  const api = {
    getSpecies: getSpecies,
    setSpecies: setSpecies,
    triggerReaction: triggerReaction,
    say: say,
    setModifiers: setModifiers,
    getModifiers: getModifiers,
    getActiveReaction: function () {
      return activeReaction ? activeReaction.type : null;
    },
    getAmbientAction: function () {
      const state = readBodyState();
      return state.action;
    },
    getStageInfo: getStageInfo,
    getStageSnapshot: getStageSnapshot,
    getPlaySnapshot: getPlaySnapshot,
    performPetTap: performPetTap,
    performPetLongPress: performPetLongPress,
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }

  try {
    if (typeof globalThis !== 'undefined') {
      const existingBridge = globalThis.PomodoroDesktopBridge;
      const bridge =
        existingBridge && typeof existingBridge === 'object'
          ? existingBridge
          : (globalThis.PomodoroDesktopBridge = {});
      bridge.getPetSnapshot = getStageSnapshot;
      bridge.getStageSnapshot = getStageSnapshot;
      bridge.performPetTap = performPetTap;
      bridge.performPetLongPress = performPetLongPress;
      bridge.getPlaySnapshot = getPlaySnapshot;
    }
  } catch (error) {
    /* 桌面桥注册失败不影响宠物主流程 */
  }

  return api;
});
