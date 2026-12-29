(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.PomodoroBondStorage = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const Core = (function () {
    if (typeof globalThis !== 'undefined' && globalThis.PomodoroBondCore) {
      return globalThis.PomodoroBondCore;
    }
    if (typeof require === 'function') {
      try {
        return require('./bond-core.js');
      } catch (error) {
        return null;
      }
    }
    return null;
  })();

  const BOND_STORAGE_KEY =
    Core && typeof Core.BOND_STORAGE_KEY === 'string' ? Core.BOND_STORAGE_KEY : 'timeDemo.bond.v1';
  const SCHEMA_VERSION = 1;
  const DEFAULT_PET_ID = 'cat';
  const INITIAL_TREATS = 3;
  const TREAT_CAP = 9;
  const MAX_AFFECTION = 999;
  const PET_ID_PATTERN = /^[a-z][a-zA-Z0-9_-]{0,23}$/;
  const MAX_PET_BUCKETS = 8;

  function isPlainObject(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value);
  }

  function fallbackNormalizeBucket(raw) {
    const source = isPlainObject(raw) ? raw : {};
    const affection =
      typeof source.affection === 'number' && isFinite(source.affection)
        ? Math.min(MAX_AFFECTION, Math.max(0, Math.floor(source.affection)))
        : 0;
    const toCount = function (value) {
      if (typeof value !== 'number' || !isFinite(value)) return 0;
      return Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, Math.floor(value)));
    };
    return {
      affection: affection,
      fedCount: toCount(source.fedCount),
      focusCompletedCount: toCount(source.focusCompletedCount),
    };
  }

  function fallbackDefaultState() {
    const pets = {};
    pets[DEFAULT_PET_ID] = fallbackNormalizeBucket(null);
    return {
      schemaVersion: SCHEMA_VERSION,
      treats: INITIAL_TREATS,
      activePetId: DEFAULT_PET_ID,
      lastFedAt: 0,
      pets: pets,
    };
  }

  function createDefaultState() {
    if (Core && typeof Core.createDefaultState === 'function') {
      return Core.createDefaultState();
    }
    return fallbackDefaultState();
  }

  function normalizeBondState(raw) {
    if (Core && typeof Core.normalizeState === 'function') {
      return Core.normalizeState(raw);
    }
    const source = isPlainObject(raw) ? raw : {};
    const pets = {};
    if (isPlainObject(source.pets)) {
      Object.keys(source.pets).forEach(function (key) {
        if (!PET_ID_PATTERN.test(key)) return;
        if (Object.keys(pets).length >= MAX_PET_BUCKETS) return;
        pets[key] = fallbackNormalizeBucket(source.pets[key]);
      });
    }
    const activePetId =
      typeof source.activePetId === 'string' && PET_ID_PATTERN.test(source.activePetId)
        ? source.activePetId
        : DEFAULT_PET_ID;
    if (!Object.prototype.hasOwnProperty.call(pets, activePetId)) {
      if (Object.keys(pets).length >= MAX_PET_BUCKETS) {
        const keys = Object.keys(pets);
        delete pets[keys[keys.length - 1]];
      }
      pets[activePetId] = fallbackNormalizeBucket(null);
    }
    let treats = INITIAL_TREATS;
    if (typeof source.treats === 'number' && isFinite(source.treats)) {
      treats = Math.min(TREAT_CAP, Math.max(0, Math.floor(source.treats)));
    }
    const lastFedAt =
      typeof source.lastFedAt === 'number' &&
      isFinite(source.lastFedAt) &&
      Number.isInteger(source.lastFedAt) &&
      source.lastFedAt >= 0
        ? source.lastFedAt
        : 0;
    const schemaVersion =
      typeof source.schemaVersion === 'number' &&
      isFinite(source.schemaVersion) &&
      Number.isInteger(source.schemaVersion) &&
      source.schemaVersion > 0
        ? source.schemaVersion
        : SCHEMA_VERSION;
    return {
      schemaVersion: schemaVersion,
      treats: treats,
      activePetId: activePetId,
      lastFedAt: lastFedAt,
      pets: pets,
    };
  }

  function serializeBondState(state) {
    if (Core && typeof Core.serializeState === 'function') {
      return Core.serializeState(state);
    }
    return normalizeBondState(state);
  }

  function loadBondState(storage) {
    try {
      if (!storage || typeof storage.getItem !== 'function') {
        return createDefaultState();
      }
      const rawText = storage.getItem(BOND_STORAGE_KEY);
      if (typeof rawText !== 'string' || rawText.trim() === '') {
        return createDefaultState();
      }
      let parsed;
      try {
        parsed = JSON.parse(rawText);
      } catch (error) {
        return createDefaultState();
      }
      return normalizeBondState(parsed);
    } catch (error) {
      return createDefaultState();
    }
  }

  function saveBondState(storage, state) {
    try {
      if (!storage || typeof storage.setItem !== 'function') {
        return false;
      }
      const payload = serializeBondState(state);
      storage.setItem(BOND_STORAGE_KEY, JSON.stringify(payload));
      return true;
    } catch (error) {
      return false;
    }
  }

  return {
    BOND_STORAGE_KEY: BOND_STORAGE_KEY,
    STORAGE_KEY: BOND_STORAGE_KEY,
    SCHEMA_VERSION: SCHEMA_VERSION,
    DEFAULT_PET_ID: DEFAULT_PET_ID,
    INITIAL_TREATS: INITIAL_TREATS,
    TREAT_CAP: TREAT_CAP,
    createDefaultState: createDefaultState,
    normalizeBondState: normalizeBondState,
    serializeBondState: serializeBondState,
    loadBondState: loadBondState,
    saveBondState: saveBondState,
  };
});
