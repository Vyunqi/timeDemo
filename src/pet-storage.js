(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.PomodoroPetStorage = api;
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

  const PET_STORAGE_KEY =
    Core && typeof Core.PET_STORAGE_KEY === 'string' ? Core.PET_STORAGE_KEY : 'timeDemo.pet.v1';
  const SCHEMA_VERSION = 1;
  const DEFAULT_SPECIES = 'cat';
  const SPECIES_IDS =
    Core && Core.SPECIES_IDS ? Core.SPECIES_IDS : Object.freeze(['cat', 'dog', 'redPanda', 'penguin']);

  function normalizeSpecies(value) {
    return typeof value === 'string' && SPECIES_IDS.indexOf(value) !== -1
      ? value
      : DEFAULT_SPECIES;
  }

  function createDefaultSelection() {
    return {
      schemaVersion: SCHEMA_VERSION,
      species: DEFAULT_SPECIES,
    };
  }

  function normalizePetSelection(raw) {
    const source = raw && typeof raw === 'object' ? raw : {};
    return {
      schemaVersion: SCHEMA_VERSION,
      species: normalizeSpecies(source.species),
    };
  }

  function loadPetSelection(storage) {
    try {
      if (!storage || typeof storage.getItem !== 'function') {
        return createDefaultSelection();
      }
      const rawText = storage.getItem(PET_STORAGE_KEY);
      if (typeof rawText !== 'string' || rawText.trim() === '') {
        return createDefaultSelection();
      }
      let parsed;
      try {
        parsed = JSON.parse(rawText);
      } catch (error) {
        return createDefaultSelection();
      }
      return normalizePetSelection(parsed);
    } catch (error) {
      return createDefaultSelection();
    }
  }

  function savePetSelection(storage, selection) {
    try {
      if (!storage || typeof storage.setItem !== 'function') {
        return false;
      }
      const source =
        typeof selection === 'string'
          ? { species: selection }
          : selection && typeof selection === 'object'
            ? selection
            : {};
      const payload = normalizePetSelection(source);
      storage.setItem(PET_STORAGE_KEY, JSON.stringify(payload));
      return true;
    } catch (error) {
      return false;
    }
  }

  return {
    PET_STORAGE_KEY: PET_STORAGE_KEY,
    STORAGE_KEY: PET_STORAGE_KEY,
    SCHEMA_VERSION: SCHEMA_VERSION,
    DEFAULT_SPECIES: DEFAULT_SPECIES,
    createDefaultSelection: createDefaultSelection,
    normalizePetSelection: normalizePetSelection,
    loadPetSelection: loadPetSelection,
    savePetSelection: savePetSelection,
  };
});
