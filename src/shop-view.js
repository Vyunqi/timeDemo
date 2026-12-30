(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.PomodoroShopView = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const Core = (function () {
    if (typeof globalThis !== 'undefined' && globalThis.PomodoroShopCore) {
      return globalThis.PomodoroShopCore;
    }
    if (typeof require === 'function') {
      try {
        return require('./shop-core.js');
      } catch (error) {
        return null;
      }
    }
    return null;
  })();

  const Storage = (function () {
    if (typeof globalThis !== 'undefined' && globalThis.PomodoroShopStorage) {
      return globalThis.PomodoroShopStorage;
    }
    if (typeof require === 'function') {
      try {
        return require('./shop-storage.js');
      } catch (error) {
        return null;
      }
    }
    return null;
  })();

  const BondView = (function () {
    if (typeof globalThis !== 'undefined' && globalThis.PomodoroBondView) {
      return globalThis.PomodoroBondView;
    }
    if (typeof require === 'function') {
      try {
        return require('./bond-view.js');
      } catch (error) {
        return null;
      }
    }
    return null;
  })();

  const PetView = (function () {
    if (typeof globalThis !== 'undefined' && globalThis.PomodoroPetView) {
      return globalThis.PomodoroPetView;
    }
    if (typeof require === 'function') {
      try {
        return require('./pet-view.js');
      } catch (error) {
        return null;
      }
    }
    return null;
  })();

  const PetCore = (function () {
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

  const Weather = Pixels && Pixels.WeatherEngine ? Pixels.WeatherEngine : null;

  const COIN_PALETTE = Object.freeze({
    k: '#5A392B',
    g: '#F6C453',
    r: '#FFF3B8',
    d: '#D89236',
  });
  const COIN_GRID = Object.freeze([
    '..kkkk..',
    '.krrggk.',
    'krggdggk',
    'krgrdgdk',
    'krgrdgdk',
    'kggddgdk',
    '.kgddgk.',
    '..kkkk..',
  ]);
  const SPECIES_NAMES = Object.freeze({
    cat: '小猫',
    dog: '小狗',
    redPanda: '小熊猫',
    penguin: '小企鹅',
  });
  const TOAST_DURATION_MS = 2200;
  const SPECIAL_FEED_DELAY_MS = 160;
  const SCENE_BACKGROUND_ID = 'skyHorizon';
  const SCENE_PREVIEW_INTERVAL_MS = 66; // ~15fps 轻节流实时缩略预览
  const WEATHER_MODE_LABELS = Object.freeze({
    auto: '自动流转',
    clear: '晴',
    cloudy: '云',
    rain: '雨',
    snow: '雪',
  });
  const WEATHER_MODE_NAMES = Object.freeze({
    auto: '自动流转',
    clear: '晴朗微风',
    cloudy: '软云轻阴',
    rain: '细雨绵绵',
    snow: '安静飘雪',
  });

  function buildNodeViewSnapshot(state, speciesId) {
    if (!Core) return null;
    const safe = Core.normalizeState(state);
    return {
      species: typeof speciesId === 'string' && speciesId ? speciesId : 'cat',
      coins: safe.coins,
      inventory: Object.assign({}, safe.inventory),
      totalSpecial: Core.getTotalSpecialCount(safe),
      treatCatalog: Core.listSpecialTreats().map(function (treat) {
        return {
          id: treat.id,
          name: treat.name,
          shortName: treat.shortName,
          price: treat.price,
          affectionGain: treat.affectionGain,
          effect: treat.effect,
        };
      }),
      unlockedBackgrounds: [],
      unlockedIds: [],
      equippedWebBackgroundId: null,
      weatherMode: 'auto',
      backgroundCatalog: typeof Core.listShopBackgrounds === 'function'
        ? Core.listShopBackgrounds().map(function (bg) {
            return {
              id: bg.id,
              name: bg.name,
              price: bg.price,
              priceCoins: bg.priceCoins,
              unlockSource: bg.unlockSource,
              unlockLabel: bg.unlockLabel,
              desc: bg.desc,
            };
          })
        : [],
      cooldownRemainingMs: 0,
      open: false,
    };
  }

  /* ======================================================================
     无 DOM 环境（Node 冒烟 / 单测）：纯核心语义只读安全 API
     ====================================================================== */

  if (!Core || typeof document === 'undefined') {
    let nodeState = Core ? Core.createDefaultState() : null;
    const nodeSpecies = 'cat';
    return Object.freeze({
      onFocusCompleted: function (payload) {
        if (!Core || !nodeState) {
          return { ok: false, reason: 'unavailable', state: nodeState, gainedCoins: 0 };
        }
        const event = payload && typeof payload === 'object' ? payload : {};
        const result = Core.applyFocusCompletion(nodeState, {
          mode: event.mode,
          token: event.token,
          atMs: event.atMs,
          totalMs: event.totalMs,
        });
        if (result.ok) {
          nodeState = result.state;
        }
        return result;
      },
      getView: function (speciesId) {
        if (!Core || !nodeState) return null;
        return buildNodeViewSnapshot(nodeState, speciesId || nodeSpecies);
      },
      openShop: function () {
        return false;
      },
      closeShop: function () {
        return false;
      },
    });
  }

  /* ======================================================================
     像素 SVG 构建
     ====================================================================== */

  function buildGridSvg(grid, palette, widthPx, heightPx) {
    if (!grid || !palette) return '';
    const h = grid.length;
    const w = grid[0] ? grid[0].length : 0;
    let rects = '';
    for (let y = 0; y < h; y += 1) {
      const row = grid[y];
      for (let x = 0; x < row.length; x += 1) {
        const ch = row[x];
        if (ch === '.' || !palette[ch]) continue;
        rects +=
          '<rect x="' + x + '" y="' + y + '" width="1" height="1" fill="' + palette[ch] + '"/>';
      }
    }
    return (
      '<svg width="' +
      widthPx +
      '" height="' +
      heightPx +
      '" viewBox="0 0 ' +
      w +
      ' ' +
      h +
      '" shape-rendering="crispEdges" aria-hidden="true" focusable="false" style="display:block;image-rendering:pixelated;">' +
      rects +
      '</svg>'
    );
  }

  function getTreatVisual(treatId) {
    if (!Pixels) return null;
    if (typeof Pixels.getTreat === 'function') {
      const treat = Pixels.getTreat(treatId);
      if (treat) return treat;
    }
    if (Pixels.TREATS && Pixels.TREATS[treatId]) return Pixels.TREATS[treatId];
    if (Pixels.EXTRA_TREATS && Pixels.EXTRA_TREATS[treatId]) return Pixels.EXTRA_TREATS[treatId];
    return null;
  }

  function buildTreatSvg(treatId, scale) {
    const treat = getTreatVisual(treatId) || (Pixels && Pixels.TREATS ? Pixels.TREATS.driedFish : null);
    if (!treat) return '';
    const s = typeof scale === 'number' && scale > 0 ? scale : 4;
    const gridW = treat.grid && treat.grid[0] ? treat.grid[0].length : 10;
    const gridH = treat.grid ? treat.grid.length : 8;
    return buildGridSvg(treat.grid, treat.palette, gridW * s, gridH * s);
  }

  function buildCoinSvg(sizePx) {
    const size = typeof sizePx === 'number' && sizePx > 0 ? sizePx : 16;
    return buildGridSvg(COIN_GRID, COIN_PALETTE, size, size);
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /* ======================================================================
     运行态
     ====================================================================== */

  let initialized = false;
  let storage = null;
  let shopState = Core.createDefaultState();
  let shopOpen = false;
  let lastFocusedEl = null;
  let toastTimer = null;
  let coinFlyTimer = null;
  let cooldownTimer = null;
  let hudBumpTimer = null;

  let overlayEl = null;
  let modalEl = null;
  let openBtnEl = null;
  let hudCoinsEl = null;
  let coinFlyEl = null;
  let balanceEl = null;
  let gridEl = null;
  let closeBtnEl = null;
  let toastEl = null;
  let srStatusEl = null;
  let panelEl = null;
  let pouchBarEl = null;
  let pouchListEl = null;
  let pouchBound = false;
  let backgroundState = null;
  let activeShopTab = 'treats';
  let tabTreatsEl = null;
  let tabScenesEl = null;
  let paneTreatsEl = null;
  let paneScenesEl = null;
  let sceneGridEl = null;
  let scenePaneBuilt = false;
  let scenePreviewCanvas = null;
  let scenePreviewCtx = null;
  let scenePreviewRaf = null;
  let scenePreviewLastTs = 0;
  let previewWeather = null;
  let sceneActionBtnEl = null;
  let sceneRevertBtnEl = null;
  let sceneBadgeEl = null;
  let sceneWeatherButtons = [];

  function resolveStorage() {
    try {
      return window.localStorage;
    } catch (error) {
      return null;
    }
  }

  function isSoundOnFromToggle() {
    const btn = document.getElementById('sound-toggle-btn');
    if (!btn) return true;
    return !btn.classList.contains('is-muted');
  }

  function isReducedMotionNow() {
    try {
      return (
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
      );
    } catch (error) {
      return false;
    }
  }

  function getSpeciesId() {
    if (PetView && typeof PetView.getSpecies === 'function') {
      try {
        const species = PetView.getSpecies();
        if (typeof species === 'string' && species) return species;
      } catch (error) {
        /* 忽略 */
      }
    }
    return 'cat';
  }

  function getSpeciesName() {
    const species = getSpeciesId();
    if (PetCore && typeof PetCore.getSpecies === 'function') {
      try {
        const meta = PetCore.getSpecies(species);
        if (meta && meta.name) return meta.name;
      } catch (error) {
        /* 忽略 */
      }
    }
    return SPECIES_NAMES[species] || SPECIES_NAMES.cat;
  }

  function getCooldownRemaining() {
    if (!BondView || typeof BondView.getView !== 'function') return 0;
    try {
      const view = BondView.getView(getSpeciesId());
      if (view && typeof view.cooldownRemainingMs === 'number' && view.cooldownRemainingMs > 0) {
        return view.cooldownRemainingMs;
      }
    } catch (error) {
      /* 忽略 */
    }
    return 0;
  }

  function persist() {
    if (Storage && typeof Storage.saveShopState === 'function') {
      return Storage.saveShopState(storage, shopState);
    }
    return false;
  }

  function playSoundSafely(methodName, options) {
    try {
      if (!AudioFx || typeof AudioFx[methodName] !== 'function') return;
      if (typeof options === 'undefined') {
        AudioFx[methodName]();
      } else {
        AudioFx[methodName](options);
      }
    } catch (error) {
      /* 音效失败不影响交互 */
    }
  }

  function unlockAndPlay(methodName, options) {
    try {
      if (AudioFx && typeof AudioFx.unlockAudio === 'function') {
        AudioFx.unlockAudio();
      }
    } catch (error) {
      /* 忽略 */
    }
    playSoundSafely(methodName, options);
  }

  function announce(text) {
    if (srStatusEl) {
      srStatusEl.textContent = text;
    }
  }

  function dispatchShopChanged(result) {
    try {
      const bgState = backgroundState || { unlockedIds: [], equippedWebBackgroundId: null, weatherMode: 'auto' };
      const unlockedIds = Array.isArray(bgState.unlockedIds) ? bgState.unlockedIds.slice() : [];
      const detail = {
        coins: shopState.coins,
        inventory: Object.assign({}, shopState.inventory),
        totalSpecial: Core.getTotalSpecialCount(shopState),
        lastResult: result || null,
        at: Date.now(),
        unlockedBackgrounds: unlockedIds.slice(),
        unlockedIds: unlockedIds.slice(),
        equippedWebBackgroundId: bgState.equippedWebBackgroundId || null,
        weatherMode: bgState.weatherMode || 'auto',
      };
      document.dispatchEvent(new CustomEvent('shop:changed', { detail: detail }));
    } catch (error) {
      /* 忽略 */
    }
  }

  function dispatchBackgroundEvent(name, extra) {
    try {
      const bgState = backgroundState || { unlockedIds: [], equippedWebBackgroundId: null, weatherMode: 'auto' };
      const unlockedIds = Array.isArray(bgState.unlockedIds) ? bgState.unlockedIds.slice() : [];
      const detail = Object.assign(
        {
          backgroundId: null,
          unlockedBackgrounds: unlockedIds.slice(),
          unlockedIds: unlockedIds.slice(),
          equippedWebBackgroundId: bgState.equippedWebBackgroundId || null,
          weatherMode: bgState.weatherMode || 'auto',
          at: Date.now(),
        },
        extra || {}
      );
      document.dispatchEvent(new CustomEvent(name, { detail: detail }));
    } catch (error) {
      /* 忽略 */
    }
  }

  function ensureBackgroundState() {
    if (backgroundState) return backgroundState;
    if (Storage && typeof Storage.loadBackgroundState === 'function') {
      backgroundState = Storage.loadBackgroundState(storage);
    } else {
      backgroundState = {
        schemaVersion: 1,
        unlockedIds: [],
        unlockedBackgrounds: [],
        equippedWebBackgroundId: null,
        weatherMode: 'auto',
      };
    }
    return backgroundState;
  }

  function minutesOfDayNow() {
    const now = new Date();
    return now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
  }

  function ensurePreviewWeather() {
    if (!Weather) return null;
    if (!previewWeather) {
      const mode = ensureBackgroundState().weatherMode || 'auto';
      const initial = mode === 'auto' ? 'clear' : mode;
      previewWeather = Weather.createWeatherState(initial, {
        durationSec: 8,
        autoEnabled: mode === 'auto',
        autoIntervalSec: 720,
      });
    }
    return previewWeather;
  }

  function applyPreviewWeatherMode(mode) {
    if (!Weather) return;
    const current = ensurePreviewWeather();
    if (!current) return;
    if (mode === 'auto') {
      previewWeather = Object.assign({}, current, { autoEnabled: true, autoCountdownSec: 12 });
      return;
    }
    const next = Weather.setTargetWeather(current, mode, 8);
    if (isReducedMotionNow()) {
      previewWeather = Object.assign({}, next, {
        weights: Object.assign({}, next.toWeights),
        fromWeights: Object.assign({}, next.toWeights),
        elapsedSec: next.durationSec,
        transitioning: false,
        autoEnabled: false,
      });
    } else {
      previewWeather = Object.assign({}, next, { autoEnabled: false });
    }
  }

  function invokeNativeBackground(backgroundId) {
    try {
      const tauri = typeof window !== 'undefined' ? window.__TAURI__ : null;
      const invoke = tauri && tauri.core && typeof tauri.core.invoke === 'function' ? tauri.core.invoke : null;
      if (!invoke) return Promise.resolve(false);
      const runInvoke = function () {
        return Promise.resolve(invoke('shell_set_background', { backgroundId: backgroundId }))
          .then(function () {
            return true;
          })
          .catch(function () {
            return false;
          });
      };
      const adapter =
        typeof window !== 'undefined' && window.PomodoroDesktopHostAdapter
          ? window.PomodoroDesktopHostAdapter
          : null;
      const syncPromise =
        adapter && typeof adapter.syncBackgroundMenu === 'function'
          ? adapter.syncBackgroundMenu()
          : null;
      if (syncPromise && typeof syncPromise.then === 'function') {
        return syncPromise.then(runInvoke, runInvoke);
      }
      return runInvoke();
    } catch (error) {
      return Promise.resolve(false);
    }
  }

  function isScenePreviewVisible() {
    return shopOpen && activeShopTab === 'scenes' && !!scenePreviewCanvas;
  }

  function renderScenePreviewFrame(force) {
    if (!scenePreviewCanvas || !scenePreviewCtx || !Weather || !Core) return;
    if (!isScenePreviewVisible()) return;
    const now = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
    if (!force && now - scenePreviewLastTs < SCENE_PREVIEW_INTERVAL_MS) return;
    scenePreviewLastTs = now;
    const weatherState = ensurePreviewWeather();
    const weights = weatherState
      ? weatherState.weights
      : { clear: 1, cloudy: 0, rain: 0, snow: 0 };
    const particleTime = weatherState ? weatherState.particleTime : 0;
    const ctx = scenePreviewCtx;
    const scale = scenePreviewCanvas.width / Weather.CANVAS_WIDTH;
    try {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, scenePreviewCanvas.width, scenePreviewCanvas.height);
      ctx.imageSmoothingEnabled = false;
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      const drawState = {
        mode: 'focus',
        reducedMotion: isReducedMotionNow(),
        minutesOfDay: minutesOfDayNow(),
        weatherWeights: weights,
        particleTime: particleTime,
        time: particleTime,
        propAnim: null,
      };
      Weather.drawSkyHorizonBackdrop(ctx, drawState);
      Weather.drawSkyHorizonForeground(ctx, drawState);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    } catch (error) {
      /* 单帧预览异常不影响商店交互 */
    }
  }

  function stopScenePreview() {
    if (scenePreviewRaf !== null) {
      window.cancelAnimationFrame(scenePreviewRaf);
      scenePreviewRaf = null;
    }
    scenePreviewLastTs = 0;
  }

  function startScenePreview() {
    if (scenePreviewRaf !== null) return;
    if (!isScenePreviewVisible() || !Weather || !Core) return;
    renderScenePreviewFrame(true);
    if (isReducedMotionNow()) return;
    const tick = function () {
      scenePreviewRaf = null;
      if (!isScenePreviewVisible()) return;
      const current = ensurePreviewWeather();
      if (current) {
        previewWeather = Weather.stepWeatherState(current, 0.072, { reducedMotion: false });
      }
      renderScenePreviewFrame(false);
      try {
        scenePreviewRaf = window.requestAnimationFrame(tick);
      } catch (error) {
        scenePreviewRaf = null;
      }
    };
    try {
      scenePreviewRaf = window.requestAnimationFrame(tick);
    } catch (error) {
      scenePreviewRaf = null;
    }
  }

  function switchShopTab(tab) {
    const next = tab === 'scenes' ? 'scenes' : 'treats';
    activeShopTab = next;
    if (tabTreatsEl) {
      tabTreatsEl.classList.toggle('is-active', next === 'treats');
      tabTreatsEl.setAttribute('aria-selected', next === 'treats' ? 'true' : 'false');
      tabTreatsEl.tabIndex = next === 'treats' ? 0 : -1;
    }
    if (tabScenesEl) {
      tabScenesEl.classList.toggle('is-active', next === 'scenes');
      tabScenesEl.setAttribute('aria-selected', next === 'scenes' ? 'true' : 'false');
      tabScenesEl.tabIndex = next === 'scenes' ? 0 : -1;
    }
    if (paneTreatsEl) paneTreatsEl.hidden = next !== 'treats';
    if (paneScenesEl) paneScenesEl.hidden = next !== 'scenes';
    if (next === 'scenes') {
      ensureScenePane();
      refreshSceneUI();
      if (shopOpen) startScenePreview();
    } else {
      stopScenePreview();
    }
  }

  function ensureScenePane() {
    if (scenePaneBuilt || !sceneGridEl || !Core) return;
    const catalog = typeof Core.listShopBackgrounds === 'function' ? Core.listShopBackgrounds() : [];
    sceneGridEl.innerHTML = catalog
      .map(function (bg) {
        const weatherButtons = (bg.weatherModes || ['auto', 'clear', 'cloudy', 'rain', 'snow'])
          .map(function (mode) {
            return (
              '<button type="button" class="shop-weather-btn" data-shop-weather="' +
              escapeHtml(mode) +
              '" data-testid="shop-weather-' +
              escapeHtml(mode) +
              '" aria-pressed="false">' +
              escapeHtml(WEATHER_MODE_LABELS[mode] || mode) +
              '</button>'
            );
          })
          .join('');
        return (
          '<article class="shop-card shop-bg-card" data-testid="shop-bg-card-' +
          escapeHtml(bg.id) +
          '">' +
          '<div class="shop-bg-preview-wrap">' +
          '<canvas class="shop-bg-preview" id="shop-bg-preview-' +
          escapeHtml(bg.id) +
          '" data-testid="shop-bg-preview-' +
          escapeHtml(bg.id) +
          '" width="232" height="72" aria-hidden="true"></canvas>' +
          '</div>' +
          '<div class="shop-bg-head">' +
          '<h3 class="shop-card-name">' +
          escapeHtml(bg.name) +
          '</h3>' +
          '<span class="shop-bg-badge" id="shop-bg-badge-' +
          escapeHtml(bg.id) +
          '" data-testid="shop-bg-badge-' +
          escapeHtml(bg.id) +
          '">' +
          escapeHtml(bg.badge || bg.unlockLabel) +
          '</span>' +
          '</div>' +
          '<div class="shop-card-tags">' +
          '<span class="shop-tag is-bg">动态昼夜</span>' +
          '<span class="shop-tag is-bg">平滑天气</span>' +
          '<span class="shop-tag is-bg">永久解锁</span>' +
          '</div>' +
          '<p class="shop-card-desc">' +
          escapeHtml(bg.desc) +
          '</p>' +
          '<div class="shop-bg-actions">' +
          '<button type="button" class="shop-bg-action-btn" id="shop-bg-action-' +
          escapeHtml(bg.id) +
          '" data-testid="shop-bg-action-' +
          escapeHtml(bg.id) +
          '" data-shop-bg-action="' +
          escapeHtml(bg.id) +
          '">' +
          escapeHtml(bg.badge || bg.unlockLabel) +
          '</button>' +
          '<button type="button" class="shop-bg-revert-btn" id="shop-bg-revert-' +
          escapeHtml(bg.id) +
          '" data-testid="shop-bg-revert-' +
          escapeHtml(bg.id) +
          '" data-shop-bg-revert="' +
          escapeHtml(bg.id) +
          '" hidden>切回奶油书桌</button>' +
          '</div>' +
          '<div class="shop-weather-row" role="group" aria-label="天气氛围">' +
          '<span class="shop-weather-label">天气氛围</span>' +
          '<div class="shop-weather-options">' +
          weatherButtons +
          '</div>' +
          '</div>' +
          '</article>'
        );
      })
      .join('');
    scenePreviewCanvas = document.getElementById('shop-bg-preview-' + SCENE_BACKGROUND_ID);
    scenePreviewCtx =
      scenePreviewCanvas && typeof scenePreviewCanvas.getContext === 'function'
        ? scenePreviewCanvas.getContext('2d')
        : null;
    sceneActionBtnEl = document.getElementById('shop-bg-action-' + SCENE_BACKGROUND_ID);
    sceneRevertBtnEl = document.getElementById('shop-bg-revert-' + SCENE_BACKGROUND_ID);
    sceneBadgeEl = document.getElementById('shop-bg-badge-' + SCENE_BACKGROUND_ID);
    sceneWeatherButtons = Array.prototype.slice.call(sceneGridEl.querySelectorAll('[data-shop-weather]'));
    scenePaneBuilt = true;
  }

  function refreshSceneUI() {
    if (!scenePaneBuilt || !Core) return;
    const bg = typeof Core.getShopBackground === 'function' ? Core.getShopBackground(SCENE_BACKGROUND_ID) : null;
    if (!bg) return;
    const bgState = ensureBackgroundState();
    const unlockedIds = Array.isArray(bgState.unlockedIds) ? bgState.unlockedIds : [];
    const unlocked = unlockedIds.indexOf(bg.id) !== -1;
    const applied = unlocked && bgState.equippedWebBackgroundId === bg.id;
    const coins = Core.normalizeState(shopState).coins;
    if (sceneBadgeEl) {
      sceneBadgeEl.textContent = !unlocked
        ? bg.badge || bg.unlockLabel
        : applied
          ? '已永久拥有 · 双端同步'
          : '已永久拥有';
    }
    if (sceneActionBtnEl) {
      sceneActionBtnEl.classList.remove('is-apply', 'is-active');
      if (!unlocked) {
        if (coins < bg.price) {
          const diff = bg.price - coins;
          sceneActionBtnEl.disabled = true;
          sceneActionBtnEl.textContent = '还差 ' + diff + ' 金币';
          sceneActionBtnEl.setAttribute(
            'aria-label',
            '「' + bg.name + '」需要 ' + bg.price + ' 金币，还差 ' + diff + ' 金币'
          );
        } else {
          sceneActionBtnEl.disabled = false;
          sceneActionBtnEl.textContent = bg.price + ' 金币解锁';
          sceneActionBtnEl.setAttribute(
            'aria-label',
            '花费 ' + bg.price + ' 金币永久解锁「' + bg.name + '」并立即应用'
          );
        }
      } else if (!applied) {
        sceneActionBtnEl.disabled = false;
        sceneActionBtnEl.classList.add('is-apply');
        sceneActionBtnEl.textContent = '立即应用';
        sceneActionBtnEl.setAttribute('aria-label', '立即应用「' + bg.name + '」到网页书桌与桌面小宠');
      } else {
        sceneActionBtnEl.disabled = false;
        sceneActionBtnEl.classList.add('is-active');
        sceneActionBtnEl.textContent = '使用中 ✓';
        sceneActionBtnEl.setAttribute('aria-label', '「' + bg.name + '」使用中，点击可再次同步应用到双端');
      }
    }
    if (sceneRevertBtnEl) sceneRevertBtnEl.hidden = !applied;
    for (let i = 0; i < sceneWeatherButtons.length; i += 1) {
      const btn = sceneWeatherButtons[i];
      const mode = btn.getAttribute('data-shop-weather');
      const active = unlocked && bgState.weatherMode === mode;
      btn.disabled = !unlocked;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
  }

  function persistScenePurchase(prevShopState, nextShopState, nextBgState) {
    if (
      !storage ||
      !Storage ||
      typeof Storage.saveShopState !== 'function' ||
      typeof Storage.saveBackgroundState !== 'function'
    ) {
      return { ok: true, persisted: false };
    }
    if (typeof Storage.saveBackgroundPurchaseAtomic === 'function') {
      try {
        return Storage.saveBackgroundPurchaseAtomic(storage, prevShopState, nextShopState, nextBgState);
      } catch (error) {
        return { ok: false, persisted: false };
      }
    }
    if (!Storage.saveShopState(storage, nextShopState)) {
      return { ok: false, persisted: false };
    }
    if (!Storage.saveBackgroundState(storage, nextBgState)) {
      Storage.saveShopState(storage, prevShopState);
      return { ok: false, persisted: false };
    }
    return { ok: true, persisted: true };
  }

  function handleSceneAction(bgId) {
    const bg = Core && typeof Core.getShopBackground === 'function' ? Core.getShopBackground(bgId) : null;
    if (!bg) return { ok: false, reason: 'invalid-background' };
    const bgState = ensureBackgroundState();
    const unlockedIds = Array.isArray(bgState.unlockedIds) ? bgState.unlockedIds.slice() : [];
    const unlocked = unlockedIds.indexOf(bg.id) !== -1;
    if (!unlocked) {
      const result = Core.buyBackground(shopState, bg.id, unlockedIds);
      if (!result.ok) {
        if (result.reason === 'insufficient-coins') {
          const diff =
            typeof result.shortfall === 'number'
              ? result.shortfall
              : Math.max(0, bg.price - Core.normalizeState(shopState).coins);
          showToast('金币还差 ' + diff + ' 币，再完成一轮专注吧！');
        } else if (result.reason === 'already-owned') {
          showToast('「' + bg.name + '」已经永久解锁啦');
        } else {
          showToast('暂时无法解锁，请稍后再试');
        }
        renderWallet();
        renderShopGrid();
        refreshSceneUI();
        return result;
      }
      const nextIds = unlockedIds.concat([bg.id]);
      const nextBgState = {
        schemaVersion: 1,
        unlockedIds: nextIds,
        unlockedBackgrounds: nextIds.slice(),
        equippedWebBackgroundId: bg.id,
        weatherMode: bgState.weatherMode || 'auto',
      };
      const persisted = persistScenePurchase(shopState, result.state, nextBgState);
      if (!persisted.ok) {
        showToast('保存失败，请检查存储空间后再试');
        renderWallet();
        renderShopGrid();
        refreshSceneUI();
        return { ok: false, reason: 'persist-failed', state: shopState };
      }
      shopState = result.state;
      backgroundState = nextBgState;
      renderWallet();
      renderPouch();
      renderShopGrid();
      refreshSceneUI();
      if (isScenePreviewVisible()) renderScenePreviewFrame(true);
      if (isSoundOnFromToggle()) {
        unlockAndPlay('playTreatFeedback', { variant: 'shopBuy' });
      }
      showToast('已永久解锁并应用「' + bg.name + '」！网页书桌与桌面小宠已同步');
      announce('已永久解锁「' + bg.name + '」，当前金币 ' + shopState.coins);
      dispatchShopChanged(result);
      dispatchBackgroundEvent('background:unlocked', { backgroundId: bg.id });
      dispatchBackgroundEvent('background:applied', { backgroundId: bg.id, source: 'shop' });
      invokeNativeBackground(bg.id);
      focusAfterRender('shop-bg-revert-' + bg.id, 'shop-bg-action-' + bg.id);
      return result;
    }
    if (bgState.equippedWebBackgroundId !== bg.id) {
      const nextBgState = Object.assign({}, bgState, {
        unlockedIds: unlockedIds.slice(),
        unlockedBackgrounds: unlockedIds.slice(),
        equippedWebBackgroundId: bg.id,
      });
      if (
        storage &&
        Storage &&
        typeof Storage.saveBackgroundState === 'function' &&
        !Storage.saveBackgroundState(storage, nextBgState)
      ) {
        showToast('保存失败，请检查存储空间后再试');
        return { ok: false, reason: 'persist-failed' };
      }
      backgroundState = nextBgState;
      refreshSceneUI();
      if (isScenePreviewVisible()) renderScenePreviewFrame(true);
      showToast('已应用「' + bg.name + '」到网页书桌与桌面小宠');
      announce('已应用「' + bg.name + '」');
      dispatchBackgroundEvent('background:applied', { backgroundId: bg.id, source: 'shop' });
      invokeNativeBackground(bg.id);
      focusAfterRender('shop-bg-revert-' + bg.id, 'shop-bg-action-' + bg.id);
      return { ok: true, reason: 'ok', applied: true, backgroundId: bg.id };
    }
    invokeNativeBackground(bg.id);
    showToast('「' + bg.name + '」正在使用中，网页书桌与桌面小宠已同步');
    return { ok: true, reason: 'already-applied', backgroundId: bg.id };
  }

  function handleSceneRevert(bgId) {
    const bg = Core && typeof Core.getShopBackground === 'function' ? Core.getShopBackground(bgId) : null;
    if (!bg) return { ok: false, reason: 'invalid-background' };
    const bgState = ensureBackgroundState();
    const unlockedIds = Array.isArray(bgState.unlockedIds) ? bgState.unlockedIds.slice() : [];
    if (unlockedIds.indexOf(bg.id) === -1) return { ok: false, reason: 'not-owned' };
    const nextBgState = Object.assign({}, bgState, {
      unlockedIds: unlockedIds.slice(),
      unlockedBackgrounds: unlockedIds.slice(),
      equippedWebBackgroundId: null,
    });
    if (
      storage &&
      Storage &&
      typeof Storage.saveBackgroundState === 'function' &&
      !Storage.saveBackgroundState(storage, nextBgState)
    ) {
      showToast('保存失败，请检查存储空间后再试');
      return { ok: false, reason: 'persist-failed' };
    }
    backgroundState = nextBgState;
    refreshSceneUI();
    if (isScenePreviewVisible()) renderScenePreviewFrame(true);
    showToast('已切回「奶油迷你书桌」，晴雨观景台仍保持永久解锁');
    announce('已切回奶油迷你书桌，' + bg.name + '保持永久解锁');
    dispatchBackgroundEvent('background:applied', { backgroundId: null, source: 'shop' });
    invokeNativeBackground('creamDesk');
    focusAfterRender('shop-bg-action-' + bg.id);
    return { ok: true, reason: 'ok' };
  }

  function handleSceneWeatherMode(mode) {
    const bgState = ensureBackgroundState();
    const unlockedIds = Array.isArray(bgState.unlockedIds) ? bgState.unlockedIds : [];
    if (unlockedIds.indexOf(SCENE_BACKGROUND_ID) === -1) {
      showToast('先解锁「晴雨观景台」再切换天气氛围吧');
      return { ok: false, reason: 'not-owned' };
    }
    const modes = Core && Array.isArray(Core.BACKGROUND_WEATHER_MODES)
      ? Core.BACKGROUND_WEATHER_MODES
      : ['auto', 'clear', 'cloudy', 'rain', 'snow'];
    const safeMode = modes.indexOf(mode) !== -1 ? mode : 'auto';
    const nextBgState = Object.assign({}, bgState, {
      unlockedIds: unlockedIds.slice(),
      unlockedBackgrounds: unlockedIds.slice(),
      weatherMode: safeMode,
    });
    if (
      storage &&
      Storage &&
      typeof Storage.saveBackgroundState === 'function' &&
      !Storage.saveBackgroundState(storage, nextBgState)
    ) {
      showToast('保存失败，请检查存储空间后再试');
      return { ok: false, reason: 'persist-failed' };
    }
    backgroundState = nextBgState;
    applyPreviewWeatherMode(safeMode);
    refreshSceneUI();
    if (isScenePreviewVisible()) renderScenePreviewFrame(true);
    const label = WEATHER_MODE_NAMES[safeMode] || WEATHER_MODE_NAMES.auto;
    showToast('天气氛围已切换为「' + label + '」');
    announce('天气氛围已切换为' + label);
    dispatchBackgroundEvent('background:weather', { weatherMode: safeMode });
    return { ok: true, reason: 'ok', weatherMode: safeMode };
  }

  /* ======================================================================
     UI 渲染
     ====================================================================== */

  function renderWallet() {
    const coins = Core.normalizeState(shopState).coins;
    if (hudCoinsEl) hudCoinsEl.textContent = String(coins);
    if (balanceEl) balanceEl.textContent = String(coins);
    if (openBtnEl) {
      openBtnEl.setAttribute('aria-label', '打开宠物零食商店，当前持有 ' + coins + ' 金币');
    }
    refreshSceneUI();
  }

  function ensurePouchBar() {
    if (pouchBarEl) return true;
    panelEl = document.getElementById('bond-panel');
    if (!panelEl) return false;
    const bar = document.createElement('div');
    bar.className = 'shop-pouch-bar';
    bar.id = 'shop-pouch-bar';
    bar.setAttribute('data-testid', 'shop-pouch-bar');
    bar.hidden = true;
    bar.innerHTML =
      '<span class="shop-pouch-label">特供袋</span>' +
      '<div class="shop-pouch-list" id="shop-pouch-list"></div>';
    panelEl.appendChild(bar);
    pouchBarEl = bar;
    pouchListEl = bar.querySelector('#shop-pouch-list');
    return true;
  }

  function bindPouchEvents() {
    if (pouchBound || !pouchListEl) return;
    pouchBound = true;
    pouchListEl.addEventListener('click', function (event) {
      const target = event.target && event.target.closest ? event.target.closest('[data-shop-pouch-feed]') : null;
      if (!target || target.disabled) return;
      const treatId = target.getAttribute('data-shop-pouch-feed');
      if (!treatId) return;
      const rect = target.getBoundingClientRect();
      performSpecialFeed(
        treatId,
        { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
        false
      );
    });
    pouchListEl.addEventListener('keydown', function (event) {
      if (!event) return;
      const key = event.key;
      if (
        key !== ' ' &&
        key !== 'Spacebar' &&
        key !== 'Enter' &&
        event.code !== 'Space'
      ) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      if (event.repeat) return;
      const target = event.target && event.target.closest ? event.target.closest('[data-shop-pouch-feed]') : null;
      if (!target || target.disabled) return;
      const treatId = target.getAttribute('data-shop-pouch-feed');
      if (!treatId) return;
      const rect = target.getBoundingClientRect();
      performSpecialFeed(
        treatId,
        { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
        false
      );
    });
  }

  function scheduleCooldownRefresh(remaining) {
    if (cooldownTimer) {
      window.clearTimeout(cooldownTimer);
      cooldownTimer = null;
    }
    if (typeof remaining === 'number' && remaining > 0) {
      cooldownTimer = window.setTimeout(function () {
        cooldownTimer = null;
        if (initialized) {
          renderPouch();
          if (shopOpen) renderShopGrid();
        }
      }, Math.ceil(remaining) + 30);
    }
  }

  function renderPouch() {
    if (!pouchBarEl || !pouchListEl) return;
    const safe = Core.normalizeState(shopState);
    const ownedIds = Core.getSpecialTreatIds().filter(function (id) {
      return (safe.inventory[id] || 0) > 0;
    });
    const remaining = getCooldownRemaining();
    const cooling = remaining > 0;
    if (ownedIds.length === 0) {
      pouchBarEl.hidden = true;
      pouchListEl.innerHTML = '';
      scheduleCooldownRefresh(0);
      return;
    }
    pouchBarEl.hidden = false;
    pouchListEl.innerHTML = ownedIds
      .map(function (id) {
        const treat = Core.getSpecialTreat(id);
        if (!treat) return '';
        const count = safe.inventory[id] || 0;
        const label = '投喂 ' + treat.name + '，持有 ' + count + ' 份';
        return (
          '<button type="button" class="shop-pouch-pill" data-shop-pouch-feed="' +
          escapeHtml(id) +
          '" data-testid="shop-pouch-item-' +
          escapeHtml(id) +
          '" title="' +
          escapeHtml('点击立即投喂 ' + treat.name) +
          '" aria-label="' +
          escapeHtml(label) +
          '"' +
          (cooling ? ' disabled' : '') +
          '>' +
          buildTreatSvg(id, 2) +
          '<span class="shop-pouch-pill-name">' +
          escapeHtml(treat.shortName) +
          '</span>' +
          '<span class="pouch-count">×' +
          count +
          '</span></button>'
        );
      })
      .join('');
    scheduleCooldownRefresh(remaining);
  }

  function buildBuyButtonState(treat, owned, coins) {
    const isFull = owned >= Core.SPECIAL_TREAT_CAP;
    const canAfford = coins >= treat.price;
    if (isFull) {
      return {
        label: '已满 9 份',
        disabled: true,
        ariaLabel: '「' + treat.name + '」库存已满 ' + Core.SPECIAL_TREAT_CAP + ' 份',
      };
    }
    if (!canAfford) {
      const diff = treat.price - coins;
      return {
        label: '差 ' + diff + ' 币',
        disabled: true,
        ariaLabel: '「' + treat.name + '」需要 ' + treat.price + ' 金币，还差 ' + diff + ' 币',
      };
    }
    return {
      label: '购买 · ' + treat.price + ' 币',
      disabled: false,
      ariaLabel: '购买「' + treat.name + '」，花费 ' + treat.price + ' 金币',
    };
  }

  function renderShopGrid(justBoughtId) {
    if (!gridEl) return;
    const safe = Core.normalizeState(shopState);
    const coins = safe.coins;
    const remaining = getCooldownRemaining();
    const cooling = remaining > 0;
    gridEl.innerHTML = Core.getSpecialTreatIds()
      .map(function (id) {
        const treat = Core.getSpecialTreat(id);
        if (!treat) return '';
        const owned = safe.inventory[id] || 0;
        const buy = buildBuyButtonState(treat, owned, coins);
        const ownedText =
          owned >= Core.SPECIAL_TREAT_CAP
            ? '已满 9/9'
            : '持有 ×' + owned;
        const feedButton =
          owned > 0
            ? '<button type="button" class="shop-feed-now-btn" data-shop-feed="' +
              escapeHtml(id) +
              '" data-testid="shop-feed-' +
              escapeHtml(id) +
              '"' +
              (cooling ? ' disabled' : '') +
              ' aria-label="' +
              escapeHtml('去投喂 ' + treat.name + '，当前持有 ' + owned + ' 份') +
              '">去投喂 (×' +
              owned +
              ')</button>'
            : '';
        return (
          '<article class="shop-card' +
          (owned > 0 ? ' is-owned' : '') +
          (justBoughtId === id ? ' is-just-bought' : '') +
          '" data-testid="shop-card-' +
          escapeHtml(id) +
          '">' +
          '<div class="shop-card-top">' +
          '<div class="shop-art-box" aria-hidden="true">' +
          buildTreatSvg(id, 5) +
          '</div>' +
          '<div class="shop-card-meta">' +
          '<h3 class="shop-card-name">' +
          escapeHtml(treat.name) +
          '</h3>' +
          '<span class="shop-card-owned' +
          (owned > 0 ? ' has-stock' : '') +
          '">' +
          ownedText +
          '</span>' +
          '</div>' +
          '</div>' +
          '<div class="shop-card-tags">' +
          '<span class="shop-tag is-aff">好感 +' +
          treat.affectionGain +
          '</span>' +
          '<span class="shop-tag is-fx">' +
          escapeHtml(treat.fxLabel) +
          '</span>' +
          '</div>' +
          '<p class="shop-card-desc">' +
          escapeHtml(treat.desc) +
          '</p>' +
          '<div class="shop-card-actions">' +
          '<button type="button" class="shop-buy-btn" data-shop-buy="' +
          escapeHtml(id) +
          '" data-testid="shop-buy-' +
          escapeHtml(id) +
          '"' +
          (buy.disabled ? ' disabled' : '') +
          ' aria-label="' +
          escapeHtml(buy.ariaLabel) +
          '">' +
          escapeHtml(buy.label) +
          '</button>' +
          feedButton +
          '</div>' +
          '</article>'
        );
      })
      .join('');
    scheduleCooldownRefresh(remaining);
  }

  function showToast(message) {
    if (!toastEl) return;
    toastEl.textContent = String(message || '');
    toastEl.classList.add('is-visible');
    if (toastTimer) {
      window.clearTimeout(toastTimer);
      toastTimer = null;
    }
    toastTimer = window.setTimeout(function () {
      toastTimer = null;
      if (toastEl) toastEl.classList.remove('is-visible');
    }, TOAST_DURATION_MS);
  }

  function showCoinFly(text) {
    if (hudCoinsEl) {
      hudCoinsEl.classList.remove('is-bump');
      void hudCoinsEl.offsetWidth;
      hudCoinsEl.classList.add('is-bump');
      if (hudBumpTimer) {
        window.clearTimeout(hudBumpTimer);
        hudBumpTimer = null;
      }
      hudBumpTimer = window.setTimeout(function () {
        hudBumpTimer = null;
        if (hudCoinsEl) hudCoinsEl.classList.remove('is-bump');
      }, 360);
    }
    if (!coinFlyEl) return;
    coinFlyEl.textContent = text;
    coinFlyEl.classList.remove('is-visible');
    void coinFlyEl.offsetWidth;
    coinFlyEl.classList.add('is-visible');
    if (coinFlyTimer) {
      window.clearTimeout(coinFlyTimer);
      coinFlyTimer = null;
    }
    coinFlyTimer = window.setTimeout(function () {
      coinFlyTimer = null;
      if (coinFlyEl) coinFlyEl.classList.remove('is-visible');
    }, 1500);
  }

  function focusAfterRender(primaryTestId, fallbackTestId) {
    if (!shopOpen || !modalEl) return;
    let target = null;
    if (primaryTestId) {
      target = modalEl.querySelector('[data-testid="' + primaryTestId + '"]');
    }
    if (!target && fallbackTestId) {
      target = modalEl.querySelector('[data-testid="' + fallbackTestId + '"]');
    }
    if (target && typeof target.focus === 'function' && !target.disabled) {
      try {
        target.focus({ preventScroll: true });
      } catch (error) {
        target.focus();
      }
    } else if (modalEl && typeof modalEl.focus === 'function') {
      modalEl.focus();
    }
  }

  /* ======================================================================
     商店开关与键盘 / 焦点保护
     ====================================================================== */

  function openShop() {
    if (!initialized || shopOpen) return false;
    if (
      document.body &&
      document.body.classList &&
      (document.body.classList.contains('modal-open') ||
        document.body.classList.contains('pwa-guide-open'))
    ) {
      return false;
    }
    shopOpen = true;
    lastFocusedEl = document.activeElement;
    renderWallet();
    renderPouch();
    renderShopGrid();
    ensureScenePane();
    refreshSceneUI();
    if (overlayEl) overlayEl.hidden = false;
    if (document.body && document.body.classList) {
      document.body.classList.add('shop-modal-open');
    }
    if (modalEl) {
      try {
        modalEl.focus({ preventScroll: true });
      } catch (error) {
        modalEl.focus();
      }
    }
    if (activeShopTab === 'scenes') startScenePreview();
    return true;
  }

  function closeShop(shouldRestoreFocus) {
    if (!shopOpen) return false;
    shopOpen = false;
    stopScenePreview();
    if (overlayEl) overlayEl.hidden = true;
    if (document.body && document.body.classList) {
      document.body.classList.remove('shop-modal-open');
    }
    const target = lastFocusedEl;
    lastFocusedEl = null;
    if (shouldRestoreFocus !== false) {
      const fallback = openBtnEl;
      const finalTarget =
        target && typeof target.focus === 'function' && document.contains(target) ? target : fallback;
      if (finalTarget && typeof finalTarget.focus === 'function') {
        try {
          finalTarget.focus({ preventScroll: true });
        } catch (error) {
          finalTarget.focus();
        }
      }
    }
    return true;
  }

  function getFocusableElements(container) {
    if (!container) return [];
    const selector =
      'button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';
    return Array.prototype.slice.call(container.querySelectorAll(selector)).filter(function (element) {
      if (element.hasAttribute('hidden')) return false;
      if (element.closest('[hidden]')) return false;
      return element.tabIndex >= 0;
    });
  }

  function trapFocus(event) {
    if (!modalEl) return;
    const focusables = getFocusableElements(modalEl);
    if (focusables.length === 0) {
      event.preventDefault();
      modalEl.focus();
      return;
    }
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement;
    if (event.shiftKey) {
      if (active === first || active === modalEl || !modalEl.contains(active)) {
        event.preventDefault();
        last.focus();
      }
    } else if (active === last || active === modalEl || !modalEl.contains(active)) {
      event.preventDefault();
      first.focus();
    }
  }

  function handleGlobalKeyDownCapture(event) {
    if (!shopOpen || !event) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const key = event.key;
    if (key === 'Escape' || key === 'Esc') {
      event.preventDefault();
      event.stopPropagation();
      if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation();
      closeShop(true);
      return;
    }
    if (key === 'Tab') {
      event.preventDefault();
      event.stopPropagation();
      if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation();
      trapFocus(event);
      return;
    }
    const isActivation =
      key === ' ' || key === 'Spacebar' || key === 'Enter' || event.code === 'Space';
    if (isActivation) {
      event.preventDefault();
      event.stopPropagation();
      if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation();
      if (!event.repeat) {
        const active = document.activeElement;
        if (
          active &&
          modalEl &&
          modalEl.contains(active) &&
          active.tagName === 'BUTTON' &&
          !active.disabled
        ) {
          active.click();
        }
      }
      return;
    }
    if (typeof key === 'string' && key.length === 1) {
      event.preventDefault();
      event.stopPropagation();
      if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation();
    }
  }

  function handleControlActivationKeyDown(event, handler) {
    if (!event || event.ctrlKey || event.metaKey || event.altKey) return;
    const key = event.key;
    if (key !== ' ' && key !== 'Spacebar' && key !== 'Enter' && event.code !== 'Space') return;
    event.preventDefault();
    event.stopPropagation();
    if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation();
    if (!event.repeat) {
      handler();
    }
  }

  /* ======================================================================
     业务动作：购买 / 投喂 / 专注发币
     ====================================================================== */

  function handleBuy(treatId) {
    const result = Core.buySpecialTreat(shopState, treatId);
    if (!result.ok) {
      if (result.reason === 'inventory-full') {
        showToast('「' + (result.treatName || treatId) + '」已达持有上限（' + Core.SPECIAL_TREAT_CAP + ' 份）');
      } else if (result.reason === 'insufficient-coins') {
        const treat = Core.getSpecialTreat(treatId);
        const diff = treat ? Math.max(0, treat.price - Core.normalizeState(shopState).coins) : 0;
        showToast('金币还差 ' + diff + ' 币，再完成一轮专注吧！');
      } else {
        showToast('暂时无法购买，请稍后再试');
      }
      renderWallet();
      renderShopGrid();
      return result;
    }
    shopState = result.state;
    persist();
    renderWallet();
    renderPouch();
    renderShopGrid(result.treatId);
    if (isSoundOnFromToggle()) {
      unlockAndPlay('playTreatFeedback', { variant: 'shopBuy' });
    }
    showToast('已买下「' + result.treatName + '」×1，快去喂给' + getSpeciesName() + '吧');
    announce('已买下「' + result.treatName + '」，当前金币 ' + shopState.coins);
    focusAfterRender('shop-feed-' + treatId, 'shop-buy-' + treatId);
    dispatchShopChanged(result);
    return result;
  }

  function performSpecialFeed(treatId, sourceRect, fromShop) {
    const treat = Core.getSpecialTreat(treatId);
    if (!treat) {
      return { ok: false, reason: 'invalid-treat' };
    }
    if ((Core.normalizeState(shopState).inventory[treatId] || 0) <= 0) {
      showToast('还没有「' + treat.name + '」，先去商店买一份吧');
      announce('还没有' + treat.name);
      return { ok: false, reason: 'empty' };
    }
    let savedRect = null;
    if (sourceRect && typeof sourceRect === 'object') {
      const left = Number(sourceRect.left);
      const top = Number(sourceRect.top);
      const width = Number(sourceRect.width);
      const height = Number(sourceRect.height);
      if (isFinite(left) && isFinite(top) && isFinite(width) && isFinite(height)) {
        savedRect = { left: left, top: top, width: width, height: height };
      }
    }
    if (fromShop) {
      closeShop(false);
    }
    const runFeed = function () {
      const species = getSpeciesId();
      const speech = Core.getSpecialSpeech(treatId, species, Math.random);
      let bondResult;
      try {
        bondResult =
          BondView && typeof BondView.feedSpecialTreat === 'function'
            ? BondView.feedSpecialTreat({
                treatId: treatId,
                pixelId: treat.pixelId || treatId,
                treatName: treat.name,
                affectionGain: treat.affectionGain,
                speech: speech,
                sourceRect: savedRect,
                soundEnabled: isSoundOnFromToggle(),
              })
            : { ok: false, reason: 'unavailable' };
      } catch (error) {
        bondResult = { ok: false, reason: 'error' };
      }
      if (!bondResult || !bondResult.ok) {
        if (bondResult && bondResult.reason === 'cooldown') {
          showToast('慢慢嚼呀，1 秒后再喂下一口');
        } else if (bondResult && bondResult.reason === 'unavailable') {
          showToast('宠物暂时没准备好，稍后再试');
        } else {
          showToast('现在还不能投喂，稍后再试');
        }
        return bondResult;
      }
      const consumed = Core.consumeSpecialTreat(shopState, treatId);
      if (consumed.ok) {
        shopState = consumed.state;
        persist();
      }
      renderWallet();
      renderPouch();
      if (shopOpen) renderShopGrid();
      announce(
        '已喂给' +
          getSpeciesName() +
          '一份' +
          treat.name +
          '，好感度 +' +
          (typeof bondResult.gainedAffection === 'number'
            ? bondResult.gainedAffection
            : treat.affectionGain)
      );
      dispatchShopChanged(consumed.ok ? consumed : bondResult);
      if (fromShop && openBtnEl && typeof openBtnEl.focus === 'function') {
        try {
          openBtnEl.focus({ preventScroll: true });
        } catch (error) {
          openBtnEl.focus();
        }
      }
      return bondResult;
    };
    if (fromShop) {
      window.setTimeout(runFeed, SPECIAL_FEED_DELAY_MS);
      return { ok: true, pending: true };
    }
    return runFeed();
  }

  function onFocusCompleted(payload) {
    if (!initialized) {
      if (!ensureInitialized()) {
        return { ok: false, reason: 'not-ready', state: shopState, gainedCoins: 0 };
      }
    }
    const event = payload && typeof payload === 'object' ? payload : {};
    const result = Core.applyFocusCompletion(shopState, {
      mode: event.mode,
      token: event.token,
      atMs: event.atMs,
      totalMs: event.totalMs,
    });
    if (!result.ok) {
      return result;
    }
    shopState = result.state;
    persist();
    renderWallet();
    if (shopOpen) renderShopGrid();
    if (result.gainedCoins > 0) {
      showCoinFly('+' + result.gainedCoins + ' 金币');
      const soundEnabled =
        typeof event.soundEnabled === 'boolean' ? event.soundEnabled : isSoundOnFromToggle();
      if (soundEnabled && isSoundOnFromToggle()) {
        playSoundSafely('playTreatFeedback', { variant: 'coinGain' });
      }
    }
    announce('专注完成，获得 ' + result.gainedCoins + ' 金币，当前 ' + result.coinsAfter + ' 金币');
    dispatchShopChanged(result);
    return result;
  }

  function getView(speciesId) {
    const bgState = ensureBackgroundState();
    const unlockedIds = Array.isArray(bgState.unlockedIds) ? bgState.unlockedIds.slice() : [];
    const safe = Core.normalizeState(shopState);
    return {
      species: typeof speciesId === 'string' && speciesId ? speciesId : getSpeciesId(),
      coins: safe.coins,
      inventory: Object.assign({}, safe.inventory),
      totalSpecial: Core.getTotalSpecialCount(safe),
      treatCatalog: Core.listSpecialTreats().map(function (treat) {
        return {
          id: treat.id,
          name: treat.name,
          shortName: treat.shortName,
          price: treat.price,
          affectionGain: treat.affectionGain,
          effect: treat.effect,
        };
      }),
      unlockedBackgrounds: unlockedIds.slice(),
      unlockedIds: unlockedIds.slice(),
      equippedWebBackgroundId: bgState.equippedWebBackgroundId || null,
      weatherMode: bgState.weatherMode || 'auto',
      backgroundCatalog:
        typeof Core.listShopBackgrounds === 'function'
          ? Core.listShopBackgrounds().map(function (bg) {
              return {
                id: bg.id,
                name: bg.name,
                price: bg.price,
                priceCoins: bg.priceCoins,
                unlockSource: bg.unlockSource,
                unlockLabel: bg.unlockLabel,
                desc: bg.desc,
              };
            })
          : [],
      cooldownRemainingMs: getCooldownRemaining(),
      open: shopOpen,
    };
  }

  function bindEvents() {
    if (openBtnEl) {
      openBtnEl.addEventListener('click', function () {
        openShop();
      });
      openBtnEl.addEventListener('keydown', function (event) {
        handleControlActivationKeyDown(event, openShop);
      });
    }
    if (closeBtnEl) {
      closeBtnEl.addEventListener('click', function () {
        closeShop(true);
      });
    }
    if (overlayEl) {
      overlayEl.addEventListener('click', function (event) {
        if (event.target === overlayEl) closeShop(true);
      });
    }
    if (gridEl) {
      gridEl.addEventListener('click', function (event) {
        const target = event.target && event.target.closest ? event.target : null;
        if (!target) return;
        const buyBtn = target.closest('[data-shop-buy]');
        if (buyBtn && !buyBtn.disabled) {
          handleBuy(buyBtn.getAttribute('data-shop-buy'));
          return;
        }
        const feedBtn = target.closest('[data-shop-feed]');
        if (feedBtn && !feedBtn.disabled) {
          const treatId = feedBtn.getAttribute('data-shop-feed');
          const rect = feedBtn.getBoundingClientRect();
          performSpecialFeed(
            treatId,
            { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
            true
          );
        }
      });
    }
    if (tabTreatsEl) {
      tabTreatsEl.addEventListener('click', function () {
        switchShopTab('treats');
      });
    }
    if (tabScenesEl) {
      tabScenesEl.addEventListener('click', function () {
        switchShopTab('scenes');
      });
    }
    [tabTreatsEl, tabScenesEl].forEach(function (tabEl) {
      if (!tabEl) return;
      tabEl.addEventListener('keydown', function (event) {
        if (!event) return;
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight' && event.key !== 'Home' && event.key !== 'End') {
          return;
        }
        event.preventDefault();
        event.stopPropagation();
        const next =
          event.key === 'Home'
            ? 'treats'
            : event.key === 'End'
              ? 'scenes'
              : tabEl === tabTreatsEl
                ? 'scenes'
                : 'treats';
        switchShopTab(next);
        const target = next === 'scenes' ? tabScenesEl : tabTreatsEl;
        if (target && typeof target.focus === 'function') {
          try {
            target.focus({ preventScroll: true });
          } catch (error) {
            target.focus();
          }
        }
      });
    });
    if (sceneGridEl) {
      sceneGridEl.addEventListener('click', function (event) {
        const target = event.target && event.target.closest ? event.target : null;
        if (!target) return;
        const actionBtn = target.closest('[data-shop-bg-action]');
        if (actionBtn && !actionBtn.disabled) {
          handleSceneAction(actionBtn.getAttribute('data-shop-bg-action'));
          return;
        }
        const revertBtn = target.closest('[data-shop-bg-revert]');
        if (revertBtn && !revertBtn.disabled) {
          handleSceneRevert(revertBtn.getAttribute('data-shop-bg-revert'));
          return;
        }
        const weatherBtn = target.closest('[data-shop-weather]');
        if (weatherBtn && !weatherBtn.disabled) {
          handleSceneWeatherMode(weatherBtn.getAttribute('data-shop-weather'));
        }
      });
    }
    document.addEventListener('keydown', handleGlobalKeyDownCapture, true);
  }

  function init() {
    if (initialized) return true;
    overlayEl = document.getElementById('shop-overlay');
    modalEl = document.getElementById('shop-modal');
    openBtnEl = document.getElementById('shop-open-btn');
    hudCoinsEl = document.getElementById('shop-hud-coins');
    coinFlyEl = document.getElementById('shop-coin-fly');
    balanceEl = document.getElementById('shop-coin-balance');
    gridEl = document.getElementById('shop-grid');
    tabTreatsEl = document.getElementById('shop-tab-treats');
    tabScenesEl = document.getElementById('shop-tab-scenes');
    paneTreatsEl = document.getElementById('shop-pane-treats');
    paneScenesEl = document.getElementById('shop-pane-scenes');
    sceneGridEl = document.getElementById('shop-bg-grid');
    closeBtnEl = document.getElementById('shop-close-btn');
    toastEl = document.getElementById('shop-toast');
    srStatusEl = document.getElementById('shop-sr-status');
    if (!openBtnEl || !overlayEl || !modalEl || !gridEl) {
      return false;
    }
    storage = resolveStorage();
    shopState =
      Storage && typeof Storage.loadShopState === 'function'
        ? Storage.loadShopState(storage)
        : Core.createDefaultState();
    backgroundState =
      Storage && typeof Storage.loadBackgroundState === 'function'
        ? Storage.loadBackgroundState(storage)
        : ensureBackgroundState();

    const hudIcon = document.getElementById('shop-hud-coin-icon');
    if (hudIcon) hudIcon.innerHTML = buildCoinSvg(16);
    const titleIcon = document.getElementById('shop-wallet-title-icon');
    if (titleIcon) titleIcon.innerHTML = buildCoinSvg(18);
    const walletIcon = document.getElementById('shop-wallet-coin-icon');
    if (walletIcon) walletIcon.innerHTML = buildCoinSvg(18);

    ensurePouchBar();
    bindPouchEvents();
    bindEvents();
    initialized = true;
    ensureScenePane();
    switchShopTab('treats');
    renderWallet();
    renderPouch();
    renderShopGrid();
    refreshSceneUI();
    if (!pouchBarEl) {
      window.setTimeout(function () {
        if (ensurePouchBar()) {
          bindPouchEvents();
          renderPouch();
        }
      }, 0);
    }
    return true;
  }

  function ensureInitialized() {
    if (initialized) return true;
    if (typeof document === 'undefined') return false;
    return init();
  }

  const api = {
    onFocusCompleted: onFocusCompleted,
    getView: getView,
    openShop: openShop,
    closeShop: closeShop,
    init: init,
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }

  return Object.freeze(api);
});
