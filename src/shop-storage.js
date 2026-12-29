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
  const SCHEMA_VERSION = 1;
  const DEFAULT_TREAT_IDS = ['strawberryDaifuku', 'honeyStarCookie', 'rainbowMacaron', 'royalBento'];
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

  return Object.freeze({
    SHOP_STORAGE_KEY: SHOP_STORAGE_KEY,
    STORAGE_KEY: SHOP_STORAGE_KEY,
    SCHEMA_VERSION: SCHEMA_VERSION,
    SPECIAL_TREAT_CAP: SPECIAL_TREAT_CAP,
    COIN_CAP: COIN_CAP,
    createDefaultState: createDefaultState,
    normalizeShopState: normalizeShopState,
    serializeShopState: serializeShopState,
    loadShopState: loadShopState,
    saveShopState: saveShopState,
  });
});
