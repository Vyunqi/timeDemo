(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.PomodoroPetCore = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const PET_SCHEMA_VERSION = 1;
  const PET_STORAGE_KEY = 'timeDemo.pet.v1';
  const DEFAULT_SPECIES_ID = 'cat';
  const SPECIES_IDS = Object.freeze(['cat', 'dog', 'redPanda', 'penguin']);
  const ACCESSORY_IDS = Object.freeze(['collar', 'charm', 'sparkle', 'crown']);
  const AURA_LEVELS = Object.freeze(['none', 'warm', 'glow', 'radiant']);
  const REACTION_TYPES = Object.freeze(['pet', 'greet', 'celebrate', 'eat', 'levelUp']);
  const AMBIENT_ACTIONS = Object.freeze(['idle', 'focus', 'shortBreak', 'longBreak']);
  const ACTION_TYPES = Object.freeze([
    'idle',
    'focus',
    'shortBreak',
    'longBreak',
    'greet',
    'pet',
    'celebrate',
    'eat',
    'levelUp',
  ]);
  const REACTION_PRIORITY = Object.freeze({
    greet: 2,
    pet: 2,
    celebrate: 4,
    eat: 4,
    levelUp: 5,
  });
  const REACTION_DURATIONS = Object.freeze({
    greet: 900,
    pet: 1100,
    celebrate: 2200,
    eat: 1600,
    levelUp: 2800,
  });
  const MIN_REACTION_DURATION_MS = 200;
  const MAX_REACTION_DURATION_MS = 6000;
  const PARTICLE_COUNT_BY_TIER = Object.freeze([2, 3, 4, 6]);
  const MAX_TIER = 3;
  const MAX_LEVEL_INDEX = 4;
  const MIN_ACTION_BOOST = 0.5;
  const MAX_ACTION_BOOST = 2;
  const PET_COMBO_WINDOW_MS = 2200;
  const PET_COMBO_MAX = 3;
  const MODES = Object.freeze(['focus', 'shortBreak', 'longBreak']);
  const STATUSES = Object.freeze(['idle', 'running', 'paused', 'completed']);

  function freezeSpecies(entry) {
    Object.keys(entry.lines).forEach(function (scene) {
      Object.freeze(entry.lines[scene]);
    });
    Object.freeze(entry.lines);
    Object.freeze(entry.colors);
    return Object.freeze(entry);
  }

  const SPECIES = Object.freeze([
    freezeSpecies({
      id: 'cat',
      name: '小猫',
      treatName: '小鱼干',
      treatId: 'driedFish',
      personality: '软萌乖巧奶油橘猫',
      colors: {
        fur: '#F3C89B',
        belly: '#FFF7EE',
        accent: '#D9935B',
        ink: '#3A2E2A',
        blush: '#F2A7A7',
      },
      lines: {
        greet: ['喵呜~ 今天由我陪你专注呀'],
        idle: ['准备好了吗？点开始我就乖乖坐好~'],
        focus: ['嘘…我安静窝在旁边陪你'],
        paused: ['喘口气也没关系，我一直都在'],
        shortBreak: ['伸个大懒腰~ 眼睛也休息一下吧'],
        longBreak: ['呼噜噜…好好充个电再继续吧'],
        pet: ['呼噜呼噜~ 摸摸头好舒服呀', '再顺两下毛嘛喵~'],
        complete: ['太棒啦！这一轮专注圆满拿下喵！'],
        summon: ['喵？叫我跑过来啦，有什么事喵~'],
        combo: ['呼噜蹭蹭手心~ 再摸一下试试呀！'],
        signature: ['翻出软软肚皮给你摸~ 呼噜呼噜踩奶中喵！'],
      },
    }),
    freezeSpecies({
      id: 'dog',
      name: '小狗',
      treatName: '骨头饼干',
      treatId: 'boneBiscuit',
      personality: '热情元气焦糖柴犬',
      colors: {
        fur: '#E4A869',
        belly: '#FFF9F2',
        accent: '#B8783E',
        ink: '#382B24',
        blush: '#F29F9B',
      },
      lines: {
        greet: ['汪！元气小狗已就位，随时开工！'],
        idle: ['我在这儿等你，随时可以开始汪！'],
        focus: ['我会一直守着你，放心专注吧'],
        paused: ['停下来喝口水，准备好了再出发'],
        shortBreak: ['耶！起来活动活动肩膀吧汪！'],
        longBreak: ['安心眯一会儿，我替你看时间…'],
        pet: ['汪汪！最喜欢被你揉耳朵啦！', '尾巴摇停不下来啦~'],
        complete: ['好耶！干得漂亮，快奖励自己歇一歇！'],
        summon: ['汪！听到召唤立刻哒哒跑来！'],
        combo: ['尾巴摇成小风扇啦，再摸一下嘛！'],
        signature: ['汪汪汪！开心到原地转圈圈，尾巴要起飞啦！'],
      },
    }),
    freezeSpecies({
      id: 'redPanda',
      name: '小熊猫',
      treatName: '脆竹笋',
      treatId: 'bambooShoot',
      personality: '害羞爱举爪暖栗小熊猫',
      colors: {
        fur: '#C86843',
        belly: '#FFF6EB',
        accent: '#E5A97C',
        ink: '#33241E',
        blush: '#E99382',
      },
      lines: {
        greet: ['举爪报到！一起专心一小会儿吧'],
        idle: ['先把桌角理一理，马上进入状态~'],
        focus: ['托着下巴陪你，这一轮稳稳的'],
        paused: ['稍微歇一秒，节奏还在你手里'],
        shortBreak: ['晃晃脑袋放松下，喝口温水呀'],
        longBreak: ['抱紧大尾巴打个盹，你也好好歇歇'],
        pet: ['呀，被你挠到痒痒啦嘻嘻', '悄悄把大尾巴借你靠一下'],
        complete: ['举起双爪为你欢呼！超厉害的！'],
        summon: ['举爪小跑报到！贴贴你~'],
        combo: ['呀，又被你挠到痒痒啦~再摸一下嘛'],
        signature: ['看我的高举双爪必杀技！哼哼，其实是在求贴贴~'],
      },
    }),
    freezeSpecies({
      id: 'penguin',
      name: '小企鹅',
      treatName: '小银鱼',
      treatId: 'silverFish',
      personality: '憨态可掬雾蓝小企鹅',
      colors: {
        fur: '#5F768C',
        belly: '#FAFCFF',
        accent: '#F2B652',
        ink: '#2A3542',
        blush: '#F4A9AD',
      },
      lines: {
        greet: ['哒哒哒~ 小企鹅来陪你啦！'],
        idle: ['整理好小领羽，等你的口令哦'],
        focus: ['小小守卫站岗中，专心冲呀'],
        paused: ['原地晃晃等你回来继续哦'],
        shortBreak: ['拍拍翅膀放松一下，别盯着屏幕啦'],
        longBreak: ['缩起脖子打个小盹，慢慢恢复精力'],
        pet: ['咕咕~ 摸摸圆脑袋好运加倍！', '开心到拍起小翅膀啦'],
        complete: ['啪啪啪！小企鹅为你鼓掌喝彩！'],
        summon: ['啪嗒啪嗒滑跑过来啦！'],
        combo: ['咕咕~ 摸摸圆脑袋，再摸一下嘛'],
        signature: ['咻——肚皮滑行出动！滑到你身边加油打气！'],
      },
    }),
  ]);

  const SPECIES_BY_ID = Object.freeze(
    SPECIES.reduce(function (map, species) {
      map[species.id] = species;
      return map;
    }, {})
  );

  function isValidSpecies(value) {
    return typeof value === 'string' && SPECIES_IDS.indexOf(value) !== -1;
  }

  function normalizeSpeciesId(value, fallback) {
    const safeFallback = isValidSpecies(fallback) ? fallback : DEFAULT_SPECIES_ID;
    return isValidSpecies(value) ? value : safeFallback;
  }

  function getSpecies(speciesId) {
    if (!isValidSpecies(speciesId)) {
      return null;
    }
    return SPECIES_BY_ID[speciesId];
  }

  function getSpeciesIds() {
    return SPECIES_IDS.slice();
  }

  function getTreatName(speciesId) {
    const species = getSpecies(speciesId);
    return species ? species.treatName : SPECIES_BY_ID[DEFAULT_SPECIES_ID].treatName;
  }

  function isValidMode(value) {
    return typeof value === 'string' && MODES.indexOf(value) !== -1;
  }

  function isValidStatus(value) {
    return typeof value === 'string' && STATUSES.indexOf(value) !== -1;
  }

  function deriveAmbient(mode, status) {
    const safeMode = isValidMode(mode) ? mode : 'focus';
    const safeStatus = isValidStatus(status) ? status : 'idle';
    let action = 'idle';
    let label = '准备中';
    let scene = 'idle';

    if (safeStatus === 'completed') {
      action = 'idle';
      label = '本轮完成';
      scene = safeMode === 'focus' ? 'complete' : 'idle';
    } else if (safeStatus === 'paused') {
      action = 'idle';
      label = '等你回来';
      scene = 'paused';
    } else if (safeStatus === 'running') {
      if (safeMode === 'shortBreak') {
        action = 'shortBreak';
        label = '一起放松';
        scene = 'shortBreak';
      } else if (safeMode === 'longBreak') {
        action = 'longBreak';
        label = '安静打盹';
        scene = 'longBreak';
      } else {
        action = 'focus';
        label = '陪你专注';
        scene = 'focus';
      }
    } else {
      action = 'idle';
      label = '准备中';
      scene = 'idle';
    }

    return {
      mode: safeMode,
      status: safeStatus,
      action: action,
      label: label,
      scene: scene,
    };
  }

  function isValidReactionType(value) {
    return typeof value === 'string' && REACTION_TYPES.indexOf(value) !== -1;
  }

  function isValidActionType(value) {
    return typeof value === 'string' && ACTION_TYPES.indexOf(value) !== -1;
  }

  function getReactionPriority(type) {
    return isValidReactionType(type) ? REACTION_PRIORITY[type] : 0;
  }

  function getReactionDuration(type, overrideMs) {
    const base = isValidReactionType(type) ? REACTION_DURATIONS[type] : 0;
    if (typeof overrideMs === 'number' && isFinite(overrideMs) && overrideMs > 0) {
      return Math.min(MAX_REACTION_DURATION_MS, Math.max(MIN_REACTION_DURATION_MS, Math.round(overrideMs)));
    }
    return base;
  }

  function clampTier(value) {
    if (typeof value !== 'number' || !isFinite(value)) {
      return 0;
    }
    const tier = Math.floor(value);
    if (tier < 0) return 0;
    if (tier > MAX_TIER) return MAX_TIER;
    return tier;
  }

  function normalizeModifiers(modifiers) {
    const source = modifiers && typeof modifiers === 'object' ? modifiers : {};
    const tier = clampTier(source.tier);

    let accessories = [];
    if (Array.isArray(source.accessories)) {
      ACCESSORY_IDS.forEach(function (id) {
        if (source.accessories.indexOf(id) !== -1) {
          accessories.push(id);
        }
      });
    }

    let actionBoost = 1;
    if (typeof source.actionBoost === 'number' && isFinite(source.actionBoost)) {
      actionBoost = Math.min(MAX_ACTION_BOOST, Math.max(MIN_ACTION_BOOST, source.actionBoost));
    }

    const aura =
      typeof source.aura === 'string' && AURA_LEVELS.indexOf(source.aura) !== -1
        ? source.aura
        : 'none';

    let levelIndex = null;
    if (
      typeof source.levelIndex === 'number' &&
      isFinite(source.levelIndex) &&
      Number.isInteger(source.levelIndex) &&
      source.levelIndex >= 0 &&
      source.levelIndex <= MAX_LEVEL_INDEX
    ) {
      levelIndex = source.levelIndex;
    }

    return {
      tier: tier,
      accessories: accessories,
      actionBoost: actionBoost,
      aura: aura,
      levelIndex: levelIndex,
    };
  }

  function getParticleCount(tier) {
    return PARTICLE_COUNT_BY_TIER[clampTier(tier)];
  }

  function getLines(speciesId, scene) {
    const species = getSpecies(speciesId) || SPECIES_BY_ID[DEFAULT_SPECIES_ID];
    const key = typeof scene === 'string' && Array.isArray(species.lines[scene]) ? scene : 'idle';
    return species.lines[key].slice();
  }

  function pickLine(speciesId, scene, index) {
    const lines = getLines(speciesId, scene);
    let safeIndex = 0;
    if (typeof index === 'number' && isFinite(index)) {
      safeIndex = Math.abs(Math.trunc(index));
    }
    return lines[safeIndex % lines.length];
  }

  /* 连续轻抚纯函数：2200ms 窗口内 1 → 2 → 3 连，第 4 下平滑回稳重置为 1 */
  function advancePetCombo(prev, nowMs) {
    const now = typeof nowMs === 'number' && isFinite(nowMs) ? Math.floor(nowMs) : 0;
    if (now <= 0) {
      return { count: 1, lastAt: 0 };
    }
    const source = prev && typeof prev === 'object' ? prev : {};
    const prevLastAt =
      typeof source.lastAt === 'number' && isFinite(source.lastAt) && source.lastAt > 0
        ? Math.floor(source.lastAt)
        : 0;
    let prevCount = 1;
    if (typeof source.count === 'number' && isFinite(source.count)) {
      prevCount = Math.max(1, Math.min(PET_COMBO_MAX, Math.floor(source.count)));
    }
    let count;
    if (prevLastAt > 0 && now >= prevLastAt && now - prevLastAt <= PET_COMBO_WINDOW_MS) {
      count = prevCount >= PET_COMBO_MAX ? 1 : prevCount + 1;
    } else {
      count = 1;
    }
    return { count: count, lastAt: now };
  }

  function createDefaultSelection() {
    return {
      schemaVersion: PET_SCHEMA_VERSION,
      species: DEFAULT_SPECIES_ID,
    };
  }

  function normalizeSelection(raw) {
    const source = raw && typeof raw === 'object' ? raw : {};
    return {
      schemaVersion: PET_SCHEMA_VERSION,
      species: normalizeSpeciesId(source.species),
    };
  }

  return {
    PET_SCHEMA_VERSION: PET_SCHEMA_VERSION,
    PET_STORAGE_KEY: PET_STORAGE_KEY,
    DEFAULT_SPECIES_ID: DEFAULT_SPECIES_ID,
    SPECIES_IDS: SPECIES_IDS,
    ACCESSORY_IDS: ACCESSORY_IDS,
    AURA_LEVELS: AURA_LEVELS,
    REACTION_TYPES: REACTION_TYPES,
    AMBIENT_ACTIONS: AMBIENT_ACTIONS,
    ACTION_TYPES: ACTION_TYPES,
    REACTION_PRIORITY: REACTION_PRIORITY,
    REACTION_DURATIONS: REACTION_DURATIONS,
    PARTICLE_COUNT_BY_TIER: PARTICLE_COUNT_BY_TIER,
    MAX_TIER: MAX_TIER,
    MAX_LEVEL_INDEX: MAX_LEVEL_INDEX,
    MIN_ACTION_BOOST: MIN_ACTION_BOOST,
    MAX_ACTION_BOOST: MAX_ACTION_BOOST,
    PET_COMBO_WINDOW_MS: PET_COMBO_WINDOW_MS,
    PET_COMBO_MAX: PET_COMBO_MAX,
    MODES: MODES,
    STATUSES: STATUSES,
    SPECIES: SPECIES,
    isValidSpecies: isValidSpecies,
    normalizeSpeciesId: normalizeSpeciesId,
    getSpecies: getSpecies,
    getSpeciesIds: getSpeciesIds,
    getTreatName: getTreatName,
    deriveAmbient: deriveAmbient,
    isValidReactionType: isValidReactionType,
    isValidActionType: isValidActionType,
    getReactionPriority: getReactionPriority,
    getReactionDuration: getReactionDuration,
    normalizeModifiers: normalizeModifiers,
    getParticleCount: getParticleCount,
    getLines: getLines,
    pickLine: pickLine,
    advancePetCombo: advancePetCombo,
    createDefaultSelection: createDefaultSelection,
    normalizeSelection: normalizeSelection,
  };
});
