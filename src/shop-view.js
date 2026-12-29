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
      const detail = {
        coins: shopState.coins,
        inventory: Object.assign({}, shopState.inventory),
        totalSpecial: Core.getTotalSpecialCount(shopState),
        lastResult: result || null,
        at: Date.now(),
      };
      document.dispatchEvent(new CustomEvent('shop:changed', { detail: detail }));
    } catch (error) {
      /* 忽略 */
    }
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
    return true;
  }

  function closeShop(shouldRestoreFocus) {
    if (!shopOpen) return false;
    shopOpen = false;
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
    renderWallet();
    renderPouch();
    renderShopGrid();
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
