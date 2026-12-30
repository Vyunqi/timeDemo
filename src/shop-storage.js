(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.PomodoroShopStorage = api;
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

  const SHOP_STORAGE_KEY =
    Core && typeof Core.SHOP_STORAGE_KEY === 'string' ? Core.SHOP_STORAGE_KEY : 'timeDemo.shop.v1';
  const BACKGROUND_STORAGE_KEY = 'timeDemo.backgrounds.v1';
  const SCHEMA_VERSION = 1;
  const BACKGROUND_SCHEMA_VERSION = 1;
  const DEFAULT_TREAT_IDS = ['strawberryDaifuku', 'honeyStarCookie', 'rainbowMacaron', 'royalBento'];
  const DEFAULT_BACKGROUND_IDS = ['skyHorizon'];
  const BACKGROUND_WEATHER_MODES = ['auto', 'clear', 'cloudy', 'rain', 'snow'];
  const SPECIAL_TREAT_CAP = 9;
  const COIN_CAP = 99999;
  const RECENT_TOKENS_LIMIT = 20;

  function isPlainObject(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value);
  }

  function fallbackInventory() {
    const inventory = {};
    for (let i = 0; i < DEFAULT_TREAT_IDS.length; i += 1) {
      inventory[DEFAULT_TREAT_IDS[i]] = 0;
    }
    return inventory;
  }

  function fallbackDefaultState() {
    return {
      schemaVersion: SCHEMA_VERSION,
      coins: 0,
      inventory: fallbackInventory(),
      totalEarned: 0,
      totalSpent: 0,
      recentRewardTokens: [],
    };
  }

  function createDefaultState() {
    if (Core && typeof Core.createDefaultState === 'function') {
      return Core.createDefaultState();
    }
    return fallbackDefaultState();
  }

  function normalizeShopState(raw) {
    if (Core && typeof Core.normalizeState === 'function') {
      return Core.normalizeState(raw);
    }
    const source = isPlainObject(raw) ? raw : {};
    const inventory = fallbackInventory();
    if (isPlainObject(source.inventory)) {
      for (let i = 0; i < DEFAULT_TREAT_IDS.length; i += 1) {
        const id = DEFAULT_TREAT_IDS[i];
        const value = source.inventory[id];
        if (typeof value === 'number' && isFinite(value)) {
          inventory[id] = Math.max(0, Math.min(SPECIAL_TREAT_CAP, Math.floor(value)));
        }
      }
    }
    const toInt = function (value, max) {
      if (typeof value !== 'number' || !isFinite(value)) return 0;
      return Math.max(0, Math.min(max, Math.floor(value)));
    };
    const tokens = Array.isArray(source.recentRewardTokens)
      ? source.recentRewardTokens
          .filter(function (token) {
            return typeof token === 'string' && token.trim() !== '';
          })
          .slice(-RECENT_TOKENS_LIMIT)
      : [];
    return {
      schemaVersion: SCHEMA_VERSION,
      coins: toInt(source.coins, COIN_CAP),
      inventory: inventory,
      totalEarned: toInt(source.totalEarned, 999999999),
      totalSpent: toInt(source.totalSpent, 999999999),
      recentRewardTokens: tokens,
    };
  }

  function serializeShopState(state) {
    if (Core && typeof Core.serializeState === 'function') {
      return Core.serializeState(state);
    }
    return normalizeShopState(state);
  }

  function loadShopState(storage) {
    try {
      if (!storage || typeof storage.getItem !== 'function') {
        return createDefaultState();
      }
      const rawText = storage.getItem(SHOP_STORAGE_KEY);
      if (typeof rawText !== 'string' || rawText.trim() === '') {
        return createDefaultState();
      }
      let parsed;
      try {
        parsed = JSON.parse(rawText);
      } catch (error) {
        return createDefaultState();
      }
      return normalizeShopState(parsed);
    } catch (error) {
      return createDefaultState();
    }
  }

  function saveShopState(storage, state) {
    try {
      if (!storage || typeof storage.setItem !== 'function') {
        return false;
      }
      const payload = serializeShopState(state);
      storage.setItem(SHOP_STORAGE_KEY, JSON.stringify(payload));
      return true;
    } catch (error) {
      return false;
    }
  }

  /* ---------- 独立背景解锁存储键 timeDemo.backgrounds.v1（严禁污染 timeDemo.shop.v1） ---------- */

  function backgroundIdWhitelist() {
    if (Core && Array.isArray(Core.BACKGROUND_IDS)) return Core.BACKGROUND_IDS;
    return DEFAULT_BACKGROUND_IDS;
  }

  function backgroundWeatherModes() {
    if (Core && Array.isArray(Core.BACKGROUND_WEATHER_MODES)) return Core.BACKGROUND_WEATHER_MODES;
    return BACKGROUND_WEATHER_MODES;
  }

  function normalizeWeatherMode(value) {
    const modes = backgroundWeatherModes();
    return typeof value === 'string' && modes.indexOf(value) !== -1 ? value : 'auto';
  }

  function normalizeUnlockedBackgroundIds(source) {
    const src = isPlainObject(source) ? source : {};
    const rawList = Array.isArray(src.unlockedIds)
      ? src.unlockedIds
      : Array.isArray(src.unlockedBackgrounds)
        ? src.unlockedBackgrounds
        : [];
    const whitelist = backgroundIdWhitelist();
    const ids = [];
    for (let i = 0; i < rawList.length; i += 1) {
      const id = rawList[i];
      if (typeof id === 'string' && whitelist.indexOf(id) !== -1 && ids.indexOf(id) === -1) {
        ids.push(id);
      }
    }
    return ids;
  }

  function normalizeBackgroundState(raw) {
    const source = isPlainObject(raw) ? raw : {};
    const ids = normalizeUnlockedBackgroundIds(source);
    const rawEquipped = source.equippedWebBackgroundId;
    const equipped =
      typeof rawEquipped === 'string' && ids.indexOf(rawEquipped) !== -1 ? rawEquipped : null;
    return {
      schemaVersion: BACKGROUND_SCHEMA_VERSION,
      unlockedIds: ids,
      unlockedBackgrounds: ids.slice(),
      equippedWebBackgroundId: equipped,
      weatherMode: normalizeWeatherMode(source.weatherMode),
    };
  }

  function createDefaultBackgroundState() {
    return normalizeBackgroundState({});
  }

  function loadBackgroundState(storage) {
    try {
      if (!storage || typeof storage.getItem !== 'function') {
        return createDefaultBackgroundState();
      }
      const rawText = storage.getItem(BACKGROUND_STORAGE_KEY);
      if (typeof rawText !== 'string' || rawText.trim() === '') {
        return createDefaultBackgroundState();
      }
      let parsed;
      try {
        parsed = JSON.parse(rawText);
      } catch (error) {
        return createDefaultBackgroundState();
      }
      return normalizeBackgroundState(parsed);
    } catch (error) {
      return createDefaultBackgroundState();
    }
  }

  function saveBackgroundState(storage, state) {
    try {
      if (!storage || typeof storage.setItem !== 'function') {
        return false;
      }
      storage.setItem(BACKGROUND_STORAGE_KEY, JSON.stringify(normalizeBackgroundState(state)));
      return true;
    } catch (error) {
      return false;
    }
  }

  /* 双键原子式写入：先扣费写 timeDemo.shop.v1，再写 timeDemo.backgrounds.v1；
   * 第二步失败立即回滚 shop.v1 到扣费前快照，防止白嫖或扣币丢解锁。 */
  function saveBackgroundPurchaseAtomic(storage, prevShopState, nextShopState, nextBgState) {
    if (!storage || typeof storage.setItem !== 'function') {
      return { ok: true, persisted: false };
    }
    if (!saveShopState(storage, nextShopState)) {
      return { ok: false, reason: 'shop-save-failed' };
    }
    if (!saveBackgroundState(storage, nextBgState)) {
      saveShopState(storage, prevShopState);
      return { ok: false, reason: 'background-save-failed' };
    }
    return { ok: true, persisted: true };
  }

  return Object.freeze({
    SHOP_STORAGE_KEY: SHOP_STORAGE_KEY,
    STORAGE_KEY: SHOP_STORAGE_KEY,
    BACKGROUND_STORAGE_KEY: BACKGROUND_STORAGE_KEY,
    SCHEMA_VERSION: SCHEMA_VERSION,
    BACKGROUND_SCHEMA_VERSION: BACKGROUND_SCHEMA_VERSION,
    BACKGROUND_WEATHER_MODES: Object.freeze(BACKGROUND_WEATHER_MODES),
    SPECIAL_TREAT_CAP: SPECIAL_TREAT_CAP,
    COIN_CAP: COIN_CAP,
    createDefaultState: createDefaultState,
    normalizeShopState: normalizeShopState,
    serializeShopState: serializeShopState,
    loadShopState: loadShopState,
    saveShopState: saveShopState,
    createDefaultBackgroundState: createDefaultBackgroundState,
    normalizeBackgroundState: normalizeBackgroundState,
    loadBackgroundState: loadBackgroundState,
    saveBackgroundState: saveBackgroundState,
    saveBackgroundPurchaseAtomic: saveBackgroundPurchaseAtomic,
  });
});
