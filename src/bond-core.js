(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.PomodoroBondCore = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* ======================================================================
     冻结常量（阶段二蓝图 3.1 / 3.2）
     ====================================================================== */

  const BOND_SCHEMA_VERSION = 1;
  const BOND_STORAGE_KEY = 'timeDemo.bond.v1';
  const DEFAULT_PET_ID = 'cat';
  const INITIAL_TREATS = 3;
  const TREAT_CAP = 9;
  const FOCUS_TREAT_GAIN = 1;
  const FOCUS_AFFECTION_GAIN = 4;
  const FEED_AFFECTION_GAIN = 6;
  const FEED_COOLDOWN_MS = 1000;
  const MAX_AFFECTION = 999;

  const PET_ID_PATTERN = /^[a-z][a-zA-Z0-9_-]{0,23}$/;
  const MAX_PET_BUCKETS = 8;

  const PET_IDS = Object.freeze(['cat', 'dog', 'redPanda', 'penguin']);

  const TREAT_NAMES = Object.freeze({
    cat: '小鱼干',
    dog: '骨头饼干',
    redPanda: '脆竹笋',
    penguin: '小银鱼',
  });

  const TREAT_IDS = Object.freeze({
    cat: 'driedFish',
    dog: 'boneBiscuit',
    redPanda: 'bambooShoot',
    penguin: 'silverFish',
  });

  function freezeLevel(level) {
    Object.freeze(level.modifiers.accessories);
    Object.freeze(level.modifiers);
    Object.freeze(level.behaviors);
    return Object.freeze(level);
  }

  const LEVELS = Object.freeze([
    freezeLevel({
      index: 0,
      id: 'stranger',
      name: '初识',
      threshold: 0,
      modifiers: {
        tier: 0,
        accessories: [],
        aura: 'none',
        actionBoost: 1,
      },
      behaviors: ['basic-companionship', 'basic-pet-lines', 'basic-feed', 'basic-focus-feedback'],
    }),
    freezeLevel({
      index: 1,
      id: 'familiar',
      name: '熟悉',
      threshold: 18,
      modifiers: {
        tier: 1,
        accessories: ['collar'],
        aura: 'warm',
        actionBoost: 1.15,
      },
      behaviors: ['collar', 'warm-aura', 'familiar-pet-lines', 'familiar-feed-lines', 'celebrate-boost-1'],
    }),
    freezeLevel({
      index: 2,
      id: 'close',
      name: '亲密',
      threshold: 50,
      modifiers: {
        tier: 2,
        accessories: ['collar', 'charm'],
        aura: 'glow',
        actionBoost: 1.3,
      },
      behaviors: [
        'collar',
        'charm',
        'glow-aura',
        'close-pet-lines',
        'close-feed-lines',
        'double-heart-feedback',
      ],
    }),
    freezeLevel({
      index: 3,
      id: 'bestFriend',
      name: '挚友',
      threshold: 100,
      modifiers: {
        tier: 2,
        accessories: ['collar', 'charm', 'sparkle'],
        aura: 'glow',
        actionBoost: 1.45,
      },
      behaviors: [
        'collar',
        'charm',
        'sparkle',
        'glow-aura',
        'bestFriend-pet-lines',
        'bestFriend-feed-lines',
        'double-hop-feedback',
      ],
    }),
    freezeLevel({
      index: 4,
      id: 'soulmate',
      name: '灵魂伴侣',
      threshold: 180,
      modifiers: {
        tier: 3,
        accessories: ['collar', 'charm', 'sparkle', 'crown'],
        aura: 'radiant',
        actionBoost: 1.6,
      },
      behaviors: [
        'collar',
        'charm',
        'sparkle',
        'crown',
        'radiant-aura',
        'soulmate-pet-lines',
        'soulmate-feed-lines',
        'full-confetti',
      ],
    }),
  ]);

  const MAX_LEVEL_INDEX = LEVELS.length - 1;
  const MAX_LEVEL_THRESHOLD = LEVELS[MAX_LEVEL_INDEX].threshold;

  /* ======================================================================
     分层台词表（阶段二蓝图 3.4）
     ====================================================================== */

  const LEVEL_UP_LINES = Object.freeze({
    1: '好感升到【熟悉】啦！解锁了小领巾，以后更黏你哦~',
    2: '升到【亲密】啦！戴上闪亮小挂饰，你的每次专注我都超开心！',
    3: '我们是【挚友】啦！点点微星亮起来了，谢谢你一直陪我成长~',
    4: '满级【灵魂伴侣】达成！戴上专属小皇冠，永远做你最忠实的专注拍档！',
  });

  const FOCUS_REWARD_LINES = Object.freeze({
    0: '专注完成！收获 1 份{treat}，我们更熟一点啦~',
    1: '又拿下这一轮！收下 1 份{treat}，为你开心欢呼！',
    2: '太稳啦！奖励 1 份{treat}，和你一起专注真的好幸福~',
    3: '默契满分！收获 1 份{treat}，我的挚友今天也在闪闪发光！',
    4: '不愧是我的灵魂伴侣！收获 1 份{treat}，献上最热烈的皇冠礼花！',
  });

  const FOCUS_REWARD_FULL_LINES = Object.freeze({
    0: '专注完成！好感 +4，零食袋满满的记得喂我哦~',
    1: '又拿下这一轮！零食袋已经满满当当，好感 +4 先存进心里啦！',
    2: '太稳啦！零食袋满满的，和你一起专注真的好幸福~',
    3: '默契满分！零食袋已满，我的挚友今天也在闪闪发光！',
    4: '不愧是我的灵魂伴侣！零食袋已满，献上最热烈的皇冠礼花！',
  });

  const FEED_LINES = Object.freeze({
    cat: Object.freeze({
      low: '咔嚓咔嚓~ 小鱼干真香喵！',
      mid: '最爱你喂的小鱼干了，蹭蹭你的手心~',
      max: '一边嚼小鱼干一边呼噜噜，有你真好喵！',
    }),
    dog: Object.freeze({
      low: '嗷呜！骨头饼干脆脆的，谢谢你汪！',
      mid: '开心到转圈！每一块骨头饼干都甜到心里啦！',
      max: '你递来的骨头饼干是天下第一美味，汪呜最爱你！',
    }),
    redPanda: Object.freeze({
      low: '抱着脆竹笋啃啃啃，好清爽呀~',
      mid: '举双爪接住脆竹笋！今天也要和你元气满满！',
      max: '把最嫩的脆竹笋时刻留给你，一辈子做你的小毛团！',
    }),
    penguin: Object.freeze({
      low: '咕咚！小银鱼鲜美极啦，拍翅感谢！',
      mid: '吃到小银鱼开心得左右摇摆，最喜欢你啦！',
      max: '戴着皇冠享用你的小银鱼，我是世上最幸福的小企鹅！',
    }),
  });

  const HIGH_BOND_PET_LINES = Object.freeze({
    1: '摸摸我的新小领巾，是不是很精神呀~',
    2: '一被你碰到就忍不住开心，陪你专注一点都不累~',
    3: '挚友专属贴贴！不管多难的任务，我们一轮一轮拿下它！',
    4: '星光和小皇冠都为你亮着呢，今天也要好好照顾自己呀~',
  });

  /* ======================================================================
     亲密度解锁清单与连喂节奏（追加能力，不改 LEVELS / getModifiers / getProgress）
     ====================================================================== */

  const FEED_COMBO_WINDOW_MS = 3500;
  const FEED_COMBO_MAX = 4;

  const ACCESSORY_NAMES = Object.freeze({
    collar: '暖红小项圈',
    charm: '金色小铃铛',
    sparkle: '环绕点点微星',
    crown: '专属金色小皇冠',
  });

  const SIGNATURE_ACTION_IDS = Object.freeze({
    cat: 'roll',
    dog: 'spin',
    redPanda: 'standWave',
    penguin: 'bellySlide',
  });

  const SIGNATURE_ACTION_NAMES = Object.freeze({
    cat: '翻肚皮打滚',
    dog: '兴奋转圈摇尾',
    redPanda: '立起高举双爪',
    penguin: '肚皮贴桌滑行',
  });

  const SIGNATURE_ACTION_SENTENCE = '3连摸触发物种招牌动作';

  function freezePerks(entry) {
    Object.freeze(entry.accessories);
    Object.freeze(entry.accessoryNames);
    Object.freeze(entry.actions);
    Object.freeze(entry.companions);
    Object.freeze(entry.tags);
    return Object.freeze(entry);
  }

  const LEVEL_PERKS = Object.freeze([
    freezePerks({
      levelIndex: 0,
      accessories: [],
      accessoryNames: [],
      actions: Object.freeze(['基础踱步与停坐眨眼', '好奇张望 / 专注慢眨眼']),
      companions: Object.freeze(['基础摸头与投喂']),
      tags: Object.freeze(['基础踱步与停坐眨眼', '好奇张望 / 专注慢眨眼', '基础摸头与投喂']),
    }),
    freezePerks({
      levelIndex: 1,
      accessories: Object.freeze(['collar']),
      accessoryNames: Object.freeze(['暖红小项圈']),
      actions: Object.freeze([
        '伸懒腰 & 打哈欠微动作',
        '投喂雀跃跳 & 召唤举爪',
        '连摸 2 连撒娇',
      ]),
      companions: Object.freeze(['暖晕光环']),
      tags: Object.freeze([
        '🎁 暖红小项圈',
        '🐾 伸懒腰 & 打哈欠微动作',
        '🐾 投喂雀跃跳 & 召唤举爪',
        '💫 暖晕光环',
      ]),
    }),
    freezePerks({
      levelIndex: 2,
      accessories: Object.freeze(['collar', 'charm']),
      accessoryNames: Object.freeze(['暖红小项圈', '金色小铃铛']),
      actions: Object.freeze([SIGNATURE_ACTION_SENTENCE, '投喂音叠五度尾音']),
      companions: Object.freeze(['柔光脉动环', '亲密甜美台词']),
      tags: Object.freeze([
        '🎁 金色小铃铛',
        '🐾 ' + SIGNATURE_ACTION_SENTENCE,
        '💫 柔光脉动环',
        '💬 亲密甜美台词',
      ]),
    }),
    freezePerks({
      levelIndex: 3,
      accessories: Object.freeze(['collar', 'charm', 'sparkle']),
      accessoryNames: Object.freeze(['暖红小项圈', '金色小铃铛', '环绕点点微星']),
      actions: Object.freeze(['主动比心撒娇', '专注偶发比心加油', '庆祝双连跳']),
      companions: Object.freeze(['头顶粉金星芒', '挚友贴贴台词']),
      tags: Object.freeze([
        '🎁 环绕点点微星',
        '🐾 主动比心撒娇',
        '🐾 专注偶发比心加油 & 双连跳',
        '💬 挚友贴贴台词',
      ]),
    }),
    freezePerks({
      levelIndex: 4,
      accessories: Object.freeze(['collar', 'charm', 'sparkle', 'crown']),
      accessoryNames: Object.freeze(['暖红小项圈', '金色小铃铛', '环绕点点微星', '专属金色小皇冠']),
      actions: Object.freeze(['星光大巡游 & 终极欢呼']),
      companions: Object.freeze(['满级鎏金光环 & 满屏星心礼花']),
      tags: Object.freeze([
        '🎁 专属金色小皇冠',
        '🐾 星光大巡游 & 终极欢呼',
        '💫 满级鎏金光环 & 满屏星心礼花',
      ]),
    }),
  ]);

  function resolvePerkSpecies(speciesId) {
    return isValidPetId(speciesId) && SIGNATURE_ACTION_NAMES[speciesId]
      ? speciesId
      : DEFAULT_PET_ID;
  }

  function getLevelPerks(levelIndex, speciesId) {
    const index = normalizeLevelIndex(levelIndex);
    const speciesKey = resolvePerkSpecies(speciesId);
    const base = LEVEL_PERKS[index];
    const signatureName = SIGNATURE_ACTION_NAMES[speciesKey];
    const actions = base.actions.map(function (item) {
      return item === SIGNATURE_ACTION_SENTENCE
        ? '3连摸触发「' + signatureName + '」'
        : item;
    });
    const tags = base.tags.map(function (item) {
      return item === '🐾 ' + SIGNATURE_ACTION_SENTENCE
        ? '🐾 3连摸触发「' + signatureName + '」'
        : item;
    });
    const prevSet =
      index > 0
        ? LEVEL_PERKS[index - 1].accessories
        : [];
    const newAccessories = base.accessories.filter(function (id) {
      return prevSet.indexOf(id) === -1;
    });
    const newAccessoryNames = newAccessories.map(function (id) {
      return ACCESSORY_NAMES[id] || id;
    });
    return {
      levelIndex: index,
      levelName: LEVELS[index].name,
      badgeText: getLevelBadgeText(index),
      accessories: base.accessories.slice(),
      accessoryNames: base.accessoryNames.slice(),
      newAccessories: newAccessories,
      newAccessoryNames: newAccessoryNames,
      actions: actions,
      companions: base.companions.slice(),
      tags: tags,
      signatureId: SIGNATURE_ACTION_IDS[speciesKey],
      signatureName: signatureName,
      line: getLevelUpLine(index),
    };
  }

  function getLevelUnlockSummary(prevIndex, newIndex, speciesId) {
    const prev = normalizeLevelIndex(prevIndex);
    const next = normalizeLevelIndex(newIndex);
    const newPerks = getLevelPerks(next, speciesId);
    const prevPerks = getLevelPerks(prev, speciesId);
    const unlocked = next > prev;
    let newAccessories = [];
    let newAccessoryNames = [];
    let actions = [];
    let companions = [];
    let tags = [];
    if (unlocked) {
      newAccessories = newPerks.accessories.filter(function (id) {
        return prevPerks.accessories.indexOf(id) === -1;
      });
      newAccessoryNames = newAccessories.map(function (id) {
        return ACCESSORY_NAMES[id] || id;
      });
      actions = newPerks.actions.slice();
      companions = newPerks.companions.slice();
      tags = newPerks.tags.slice();
    }
    const prevName = getLevelByIndex(prev).name;
    const title =
      '✨ 亲密度提升！Lv.' +
      (prev + 1) +
      ' → Lv.' +
      (next + 1) +
      '【' +
      newPerks.levelName +
      '】';
    return {
      unlocked: unlocked,
      prevIndex: prev,
      newIndex: next,
      levelIndex: next,
      prevLevelName: prevName,
      newLevelName: newPerks.levelName,
      levelName: newPerks.levelName,
      prevBadgeText: getLevelBadgeText(prev),
      newBadgeText: newPerks.badgeText,
      badgeText: newPerks.badgeText,
      title: title,
      newAccessories: newAccessories,
      newAccessoryNames: newAccessoryNames,
      actions: actions,
      companions: companions,
      tags: tags,
      accessories: newPerks.accessories.slice(),
      accessoryNames: newPerks.accessoryNames.slice(),
      signatureId: newPerks.signatureId,
      signatureName: newPerks.signatureName,
      line: newPerks.line,
    };
  }

  function advanceFeedCombo(prev, nowMs) {
    const now = typeof nowMs === 'number' && isFinite(nowMs) ? Math.floor(nowMs) : 0;
    if (now <= 0) {
      return { count: 0, lastAt: 0 };
    }
    const source = prev && typeof prev === 'object' ? prev : {};
    const prevLastAt =
      typeof source.lastAt === 'number' && isFinite(source.lastAt) && source.lastAt > 0
        ? Math.floor(source.lastAt)
        : 0;
    let prevCount = 1;
    if (typeof source.count === 'number' && isFinite(source.count)) {
      prevCount = Math.floor(source.count);
    }
    let count;
    if (prevLastAt > 0 && now >= prevLastAt && now - prevLastAt <= FEED_COMBO_WINDOW_MS) {
      if (prevCount < 1) {
        count = 1;
      } else {
        count = Math.min(FEED_COMBO_MAX, prevCount + 1);
      }
    } else {
      count = 1;
    }
    return { count: count, lastAt: now };
  }

  /* ======================================================================
     基础工具（纯函数，不访问 DOM / 不隐式读取 Date.now()）
     ====================================================================== */

  function isPlainObject(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value);
  }

  function isValidPetId(value) {
    return typeof value === 'string' && PET_ID_PATTERN.test(value);
  }

  function normalizePetId(value, fallback) {
    const safeFallback = isValidPetId(fallback) ? fallback : DEFAULT_PET_ID;
    return isValidPetId(value) ? value : safeFallback;
  }

  function getTreatName(speciesId) {
    return TREAT_NAMES[speciesId] || TREAT_NAMES[DEFAULT_PET_ID];
  }

  function getTreatId(speciesId) {
    return TREAT_IDS[speciesId] || TREAT_IDS[DEFAULT_PET_ID];
  }

  function toNonNegativeInt(value, fallback) {
    if (typeof value !== 'number' || !isFinite(value)) {
      return fallback;
    }
    const floored = Math.floor(value);
    if (floored < 0) return 0;
    if (floored > Number.MAX_SAFE_INTEGER) return Number.MAX_SAFE_INTEGER;
    return floored;
  }

  function clampAffection(value) {
    if (typeof value !== 'number' || !isFinite(value)) {
      return 0;
    }
    const floored = Math.floor(value);
    if (floored < 0) return 0;
    if (floored > MAX_AFFECTION) return MAX_AFFECTION;
    return floored;
  }

  function normalizeLevelIndex(value) {
    if (typeof value !== 'number' || !isFinite(value)) {
      return 0;
    }
    const floored = Math.floor(value);
    if (floored < 0) return 0;
    if (floored > MAX_LEVEL_INDEX) return MAX_LEVEL_INDEX;
    return floored;
  }

  /* ======================================================================
     好感桶与状态归一化
     ====================================================================== */

  function createPetBucket() {
    return {
      affection: 0,
      fedCount: 0,
      focusCompletedCount: 0,
    };
  }

  function normalizePetBucket(raw) {
    const source = isPlainObject(raw) ? raw : {};
    return {
      affection: clampAffection(source.affection),
      fedCount: toNonNegativeInt(source.fedCount, 0),
      focusCompletedCount: toNonNegativeInt(source.focusCompletedCount, 0),
    };
  }

  function createDefaultState() {
    const pets = {};
    pets[DEFAULT_PET_ID] = createPetBucket();
    return {
      schemaVersion: BOND_SCHEMA_VERSION,
      treats: INITIAL_TREATS,
      activePetId: DEFAULT_PET_ID,
      lastFedAt: 0,
      pets: pets,
    };
  }

  function normalizeTreats(value) {
    if (typeof value !== 'number' || !isFinite(value)) {
      return INITIAL_TREATS;
    }
    const floored = Math.floor(value);
    if (floored < 0) return 0;
    if (floored > TREAT_CAP) return TREAT_CAP;
    return floored;
  }

  function normalizeState(raw) {
    const source = isPlainObject(raw) ? raw : {};
    const schemaVersion =
      typeof source.schemaVersion === 'number' &&
      isFinite(source.schemaVersion) &&
      Number.isInteger(source.schemaVersion) &&
      source.schemaVersion > 0
        ? source.schemaVersion
        : BOND_SCHEMA_VERSION;
    const treats = normalizeTreats(source.treats);
    const activePetId = normalizePetId(source.activePetId, DEFAULT_PET_ID);
    const lastFedAt =
      typeof source.lastFedAt === 'number' &&
      isFinite(source.lastFedAt) &&
      Number.isInteger(source.lastFedAt) &&
      source.lastFedAt >= 0
        ? source.lastFedAt
        : 0;
    const pets = {};

    if (isPlainObject(source.pets)) {
      Object.keys(source.pets).forEach(function (key) {
        if (!isValidPetId(key)) return;
        if (Object.keys(pets).length >= MAX_PET_BUCKETS) return;
        pets[key] = normalizePetBucket(source.pets[key]);
      });
    }

    if (!Object.prototype.hasOwnProperty.call(pets, activePetId)) {
      if (Object.keys(pets).length >= MAX_PET_BUCKETS) {
        const keys = Object.keys(pets);
        delete pets[keys[keys.length - 1]];
      }
      pets[activePetId] = createPetBucket();
    }

    return {
      schemaVersion: schemaVersion,
      treats: treats,
      activePetId: activePetId,
      lastFedAt: lastFedAt,
      pets: pets,
    };
  }

  function clonePets(pets) {
    const next = {};
    if (isPlainObject(pets)) {
      Object.keys(pets).forEach(function (key) {
        const bucket = normalizePetBucket(pets[key]);
        next[key] = {
          affection: bucket.affection,
          fedCount: bucket.fedCount,
          focusCompletedCount: bucket.focusCompletedCount,
        };
      });
    }
    return next;
  }

  // 序列化时剔除运行期内存字段 lastRewardToken，防止刷新后 token 冲突
  function serializeState(state) {
    const normalized = normalizeState(state);
    return {
      schemaVersion: normalized.schemaVersion,
      treats: normalized.treats,
      activePetId: normalized.activePetId,
      lastFedAt: normalized.lastFedAt,
      pets: normalized.pets,
    };
  }

  function getPetBucket(state, petId) {
    const source = isPlainObject(state) ? state : null;
    if (source && isPlainObject(source.pets) && isValidPetId(petId) && isPlainObject(source.pets[petId])) {
      return normalizePetBucket(source.pets[petId]);
    }
    return createPetBucket();
  }

  function getActivePetId(state) {
    const source = isPlainObject(state) ? state : {};
    return normalizePetId(source.activePetId, DEFAULT_PET_ID);
  }

  function getUnlockedBehaviors(levelIndex) {
    return LEVELS[normalizeLevelIndex(levelIndex)].behaviors.slice();
  }

  /* ======================================================================
     5 档等级、进度与修饰器映射
     ====================================================================== */

  function getLevelIndex(affection) {
    const value = clampAffection(affection);
    let index = 0;
    for (let i = 0; i < LEVELS.length; i += 1) {
      if (value >= LEVELS[i].threshold) {
        index = i;
      }
    }
    return index;
  }

  function getLevelByIndex(index) {
    return LEVELS[normalizeLevelIndex(index)];
  }

  function getLevelForAffection(affection) {
    return LEVELS[getLevelIndex(affection)];
  }

  function getModifiers(levelIndex) {
    const level = getLevelByIndex(levelIndex);
    return {
      tier: level.modifiers.tier,
      accessories: level.modifiers.accessories.slice(),
      aura: level.modifiers.aura,
      actionBoost: level.modifiers.actionBoost,
      levelIndex: level.index,
    };
  }

  function getProgress(affection) {
    const value = clampAffection(affection);
    const level = getLevelForAffection(value);
    const isMax = level.index === MAX_LEVEL_INDEX;
    const max = isMax ? MAX_LEVEL_THRESHOLD : LEVELS[level.index + 1].threshold;
    const current = isMax ? MAX_LEVEL_THRESHOLD : value;
    const percent = isMax ? 100 : Math.min(100, Math.round((current / max) * 100));
    const text = isMax ? current + ' · MAX' : current + '/' + max;
    return {
      levelIndex: level.index,
      level: level,
      current: current,
      max: max,
      percent: percent,
      isMax: isMax,
      text: text,
    };
  }

  function getLevelBadgeText(levelIndex) {
    const level = getLevelByIndex(levelIndex);
    return 'Lv.' + (level.index + 1) + ' ' + level.name;
  }

  /* ======================================================================
     冷却与状态转移
     ====================================================================== */

  function getCooldownRemaining(state, nowMs) {
    const safe = normalizeState(state);
    if (safe.lastFedAt <= 0) {
      return 0;
    }
    if (typeof nowMs !== 'number' || !isFinite(nowMs)) {
      return 0;
    }
    if (nowMs < safe.lastFedAt) {
      // 时钟回拨视为冷却结束
      return 0;
    }
    const elapsed = nowMs - safe.lastFedAt;
    if (elapsed >= FEED_COOLDOWN_MS) {
      return 0;
    }
    return FEED_COOLDOWN_MS - elapsed;
  }

  function buildRejectedResult(originalState, safeState, reason, extra) {
    const petId = safeState.activePetId;
    const bucket = getPetBucket(safeState, petId);
    const level = getLevelForAffection(bucket.affection);
    const base = {
      ok: false,
      reason: reason,
      state: originalState,
      petId: petId,
      treatName: getTreatName(petId),
      gainedTreats: 0,
      gainedAffection: 0,
      treatsBefore: safeState.treats,
      treatsAfter: safeState.treats,
      treatsCapped: safeState.treats >= TREAT_CAP,
      affectionBefore: bucket.affection,
      affectionAfter: bucket.affection,
      levelBefore: level,
      levelAfter: level,
      levelIndexBefore: level.index,
      levelIndexAfter: level.index,
      leveledUp: false,
      modifiers: getModifiers(level.index),
    };
    if (extra && typeof extra === 'object') {
      Object.keys(extra).forEach(function (key) {
        base[key] = extra[key];
      });
    }
    return base;
  }

  function preserveRuntimeToken(target, originalState) {
    if (isPlainObject(originalState) && typeof originalState.lastRewardToken === 'string') {
      target.lastRewardToken = originalState.lastRewardToken;
    }
    return target;
  }

  // 唯一专注奖励转移：仅 mode === 'focus' 且 token 非空、不重复时发奖
  function applyFocusCompletion(state, event) {
    const safe = normalizeState(state);
    const evt = isPlainObject(event) ? event : {};

    if (evt.mode !== 'focus') {
      return buildRejectedResult(state, safe, 'invalid-mode');
    }

    const token = evt.token;
    if (typeof token !== 'string' || token.trim() === '') {
      return buildRejectedResult(state, safe, 'empty-token');
    }

    const lastToken =
      isPlainObject(state) && typeof state.lastRewardToken === 'string'
        ? state.lastRewardToken
        : null;
    if (lastToken !== null && lastToken === token) {
      return buildRejectedResult(state, safe, 'duplicate-token');
    }

    const petId = safe.activePetId;
    const beforeBucket = getPetBucket(safe, petId);
    const treatsBefore = safe.treats;
    const treatsAfter = Math.min(TREAT_CAP, treatsBefore + FOCUS_TREAT_GAIN);
    const gainedTreats = treatsAfter - treatsBefore;
    const treatsCapped = treatsBefore >= TREAT_CAP;
    const affectionBefore = beforeBucket.affection;
    const affectionAfter = Math.min(MAX_AFFECTION, affectionBefore + FOCUS_AFFECTION_GAIN);
    const gainedAffection = affectionAfter - affectionBefore;
    const levelBefore = getLevelForAffection(affectionBefore);
    const levelAfter = getLevelForAffection(affectionAfter);

    const pets = clonePets(safe.pets);
    pets[petId] = {
      affection: affectionAfter,
      fedCount: beforeBucket.fedCount,
      focusCompletedCount: beforeBucket.focusCompletedCount + 1,
    };

    const nextState = {
      schemaVersion: safe.schemaVersion,
      treats: treatsAfter,
      activePetId: petId,
      lastFedAt: safe.lastFedAt,
      pets: pets,
      lastRewardToken: token,
    };

    return {
      ok: true,
      reason: 'ok',
      state: nextState,
      petId: petId,
      treatName: getTreatName(petId),
      gainedTreats: gainedTreats,
      gainedAffection: gainedAffection,
      treatsBefore: treatsBefore,
      treatsAfter: treatsAfter,
      treatsCapped: treatsCapped,
      affectionBefore: affectionBefore,
      affectionAfter: affectionAfter,
      levelBefore: levelBefore,
      levelAfter: levelAfter,
      levelIndexBefore: levelBefore.index,
      levelIndexAfter: levelAfter.index,
      leveledUp: levelAfter.index > levelBefore.index,
      modifiers: getModifiers(levelAfter.index),
      atMs: typeof evt.atMs === 'number' && isFinite(evt.atMs) ? evt.atMs : null,
    };
  }

  // 投喂：消耗 1 份全局零食、当前宠物好感 +6、1000ms 防连点冷却
  function applyFeed(state, event) {
    const safe = normalizeState(state);
    const evt = isPlainObject(event) ? event : {};
    const petId = safe.activePetId;
    const beforeBucket = getPetBucket(safe, petId);
    const levelBefore = getLevelForAffection(beforeBucket.affection);
    const atMs = evt.atMs;

    if (typeof atMs !== 'number' || !isFinite(atMs)) {
      return buildRejectedResult(state, safe, 'invalid-time', { cooldownRemainingMs: 0 });
    }

    const remaining = getCooldownRemaining(safe, atMs);

    if (safe.treats <= 0) {
      return buildRejectedResult(state, safe, 'empty', { cooldownRemainingMs: remaining, atMs: atMs });
    }
    if (remaining > 0) {
      return buildRejectedResult(state, safe, 'cooldown', {
        cooldownRemainingMs: remaining,
        atMs: atMs,
      });
    }

    const treatsBefore = safe.treats;
    const treatsAfter = treatsBefore - 1;
    const affectionBefore = beforeBucket.affection;
    const affectionAfter = Math.min(MAX_AFFECTION, affectionBefore + FEED_AFFECTION_GAIN);
    const gainedAffection = affectionAfter - affectionBefore;
    const levelAfter = getLevelForAffection(affectionAfter);

    const pets = clonePets(safe.pets);
    pets[petId] = {
      affection: affectionAfter,
      fedCount: beforeBucket.fedCount + 1,
      focusCompletedCount: beforeBucket.focusCompletedCount,
    };

    const nextState = {
      schemaVersion: safe.schemaVersion,
      treats: treatsAfter,
      activePetId: petId,
      lastFedAt: Math.floor(atMs),
      pets: pets,
    };
    preserveRuntimeToken(nextState, state);

    return {
      ok: true,
      reason: 'ok',
      state: nextState,
      petId: petId,
      treatName: getTreatName(petId),
      treatsBefore: treatsBefore,
      treatsAfter: treatsAfter,
      treatsConsumed: 1,
      gainedAffection: gainedAffection,
      affectionBefore: affectionBefore,
      affectionAfter: affectionAfter,
      levelBefore: levelBefore,
      levelAfter: levelAfter,
      levelIndexBefore: levelBefore.index,
      levelIndexAfter: levelAfter.index,
      leveledUp: levelAfter.index > levelBefore.index,
      modifiers: getModifiers(levelAfter.index),
      atMs: atMs,
      cooldownRemainingMs: FEED_COOLDOWN_MS,
    };
  }

  // 特殊零食投喂（商店专属库存由 shop 模块管理，本函数只更新好感与共享冷却）
  function applySpecialFeed(state, event) {
    const safe = normalizeState(state);
    const evt = isPlainObject(event) ? event : {};
    const petId = safe.activePetId;
    const beforeBucket = getPetBucket(safe, petId);
    const levelBefore = getLevelForAffection(beforeBucket.affection);
    const atMs = evt.atMs;

    if (typeof atMs !== 'number' || !isFinite(atMs)) {
      return buildRejectedResult(state, safe, 'invalid-time', {
        cooldownRemainingMs: 0,
        treatId: typeof evt.treatId === 'string' ? evt.treatId : null,
        treatName: typeof evt.treatName === 'string' ? evt.treatName : '',
        gainedAffection: 0,
      });
    }

    const treatId = typeof evt.treatId === 'string' ? evt.treatId.trim() : '';
    if (!treatId) {
      return buildRejectedResult(state, safe, 'invalid-treat', {
        atMs: atMs,
        cooldownRemainingMs: 0,
        gainedAffection: 0,
      });
    }

    const rawGain = evt.affectionGain;
    if (
      typeof rawGain !== 'number' ||
      !isFinite(rawGain) ||
      Math.floor(rawGain) !== rawGain ||
      rawGain < 1 ||
      rawGain > 50
    ) {
      return buildRejectedResult(state, safe, 'invalid-affection', {
        atMs: atMs,
        treatId: treatId,
        treatName: typeof evt.treatName === 'string' ? evt.treatName : '',
        cooldownRemainingMs: getCooldownRemaining(safe, atMs),
        gainedAffection: 0,
      });
    }

    const remaining = getCooldownRemaining(safe, atMs);
    if (remaining > 0) {
      return buildRejectedResult(state, safe, 'cooldown', {
        atMs: atMs,
        treatId: treatId,
        treatName: typeof evt.treatName === 'string' ? evt.treatName : '',
        cooldownRemainingMs: remaining,
        gainedAffection: 0,
      });
    }

    const treatName = typeof evt.treatName === 'string' && evt.treatName.trim()
      ? evt.treatName
      : getTreatName(petId);
    const affectionBefore = beforeBucket.affection;
    const affectionAfter = Math.min(MAX_AFFECTION, affectionBefore + rawGain);
    const gainedAffection = affectionAfter - affectionBefore;
    const levelAfter = getLevelForAffection(affectionAfter);

    const pets = clonePets(safe.pets);
    pets[petId] = {
      affection: affectionAfter,
      fedCount: beforeBucket.fedCount + 1,
      focusCompletedCount: beforeBucket.focusCompletedCount,
    };

    const nextState = {
      schemaVersion: safe.schemaVersion,
      treats: safe.treats,
      activePetId: petId,
      lastFedAt: Math.floor(atMs),
      pets: pets,
    };
    preserveRuntimeToken(nextState, state);

    return {
      ok: true,
      reason: 'ok',
      state: nextState,
      petId: petId,
      treatId: treatId,
      treatName: treatName,
      gainedAffection: gainedAffection,
      affectionBefore: affectionBefore,
      affectionAfter: affectionAfter,
      levelBefore: levelBefore,
      levelAfter: levelAfter,
      levelIndexBefore: levelBefore.index,
      levelIndexAfter: levelAfter.index,
      leveledUp: levelAfter.index > levelBefore.index,
      modifiers: getModifiers(levelAfter.index),
      treatsBefore: safe.treats,
      treatsAfter: safe.treats,
      gainedTreats: 0,
      atMs: atMs,
      cooldownRemainingMs: FEED_COOLDOWN_MS,
    };
  }

  // 切换当前宠物：全局零食与冷却共享，新宠物首次出现自动初始化为 0（初识）
  function setActivePet(state, petId) {
    const safe = normalizeState(state);
    if (!isValidPetId(petId)) {
      return {
        ok: false,
        reason: 'invalid-pet',
        state: state,
        activePetId: safe.activePetId,
        created: false,
        bucket: getPetBucket(safe, safe.activePetId),
      };
    }

    const pets = clonePets(safe.pets);
    let created = false;
    if (!Object.prototype.hasOwnProperty.call(pets, petId)) {
      if (Object.keys(pets).length >= MAX_PET_BUCKETS) {
        const keys = Object.keys(pets);
        delete pets[keys[keys.length - 1]];
      }
      pets[petId] = createPetBucket();
      created = true;
    }

    const nextState = {
      schemaVersion: safe.schemaVersion,
      treats: safe.treats,
      activePetId: petId,
      lastFedAt: safe.lastFedAt,
      pets: pets,
    };
    preserveRuntimeToken(nextState, state);

    const bucket = normalizePetBucket(pets[petId]);
    const level = getLevelForAffection(bucket.affection);

    return {
      ok: true,
      reason: 'ok',
      state: nextState,
      activePetId: petId,
      prevPetId: safe.activePetId,
      created: created,
      bucket: bucket,
      affection: bucket.affection,
      treatName: getTreatName(petId),
      level: level,
      levelIndex: level.index,
      modifiers: getModifiers(level.index),
    };
  }

  /* ======================================================================
     分层文案辅助
     ====================================================================== */

  function getLevelUpLine(levelIndex) {
    const index = normalizeLevelIndex(levelIndex);
    return LEVEL_UP_LINES[index] || '';
  }

  function getFocusRewardLine(levelIndex, treatName, treatGained) {
    const index = normalizeLevelIndex(levelIndex);
    const gained = treatGained !== false;
    if (!gained) {
      return FOCUS_REWARD_FULL_LINES[index];
    }
    const safeTreat = typeof treatName === 'string' && treatName.trim() ? treatName : getTreatName(DEFAULT_PET_ID);
    return FOCUS_REWARD_LINES[index].replace('{treat}', safeTreat);
  }

  function getFeedLine(speciesId, levelIndex) {
    const species = isValidPetId(speciesId) && FEED_LINES[speciesId] ? speciesId : DEFAULT_PET_ID;
    const lines = FEED_LINES[species];
    const index = normalizeLevelIndex(levelIndex);
    if (index >= 4) return lines.max;
    if (index >= 2) return lines.mid;
    return lines.low;
  }

  function getHighBondPetLine(levelIndex) {
    const index = normalizeLevelIndex(levelIndex);
    return HIGH_BOND_PET_LINES[index] || '';
  }

  return {
    BOND_SCHEMA_VERSION: BOND_SCHEMA_VERSION,
    BOND_STORAGE_KEY: BOND_STORAGE_KEY,
    DEFAULT_PET_ID: DEFAULT_PET_ID,
    INITIAL_TREATS: INITIAL_TREATS,
    TREAT_CAP: TREAT_CAP,
    FOCUS_TREAT_GAIN: FOCUS_TREAT_GAIN,
    FOCUS_AFFECTION_GAIN: FOCUS_AFFECTION_GAIN,
    FEED_AFFECTION_GAIN: FEED_AFFECTION_GAIN,
    FEED_COOLDOWN_MS: FEED_COOLDOWN_MS,
    MAX_AFFECTION: MAX_AFFECTION,
    FEED_COMBO_WINDOW_MS: FEED_COMBO_WINDOW_MS,
    FEED_COMBO_MAX: FEED_COMBO_MAX,
    PET_ID_PATTERN: PET_ID_PATTERN,
    MAX_PET_BUCKETS: MAX_PET_BUCKETS,
    PET_IDS: PET_IDS,
    TREAT_NAMES: TREAT_NAMES,
    TREAT_IDS: TREAT_IDS,
    LEVELS: LEVELS,
    LEVEL_UP_LINES: LEVEL_UP_LINES,
    FOCUS_REWARD_LINES: FOCUS_REWARD_LINES,
    FOCUS_REWARD_FULL_LINES: FOCUS_REWARD_FULL_LINES,
    FEED_LINES: FEED_LINES,
    HIGH_BOND_PET_LINES: HIGH_BOND_PET_LINES,
    ACCESSORY_NAMES: ACCESSORY_NAMES,
    SIGNATURE_ACTION_IDS: SIGNATURE_ACTION_IDS,
    SIGNATURE_ACTION_NAMES: SIGNATURE_ACTION_NAMES,
    LEVEL_PERKS: LEVEL_PERKS,
    isValidPetId: isValidPetId,
    normalizePetId: normalizePetId,
    getTreatName: getTreatName,
    getTreatId: getTreatId,
    createPetBucket: createPetBucket,
    normalizePetBucket: normalizePetBucket,
    createDefaultState: createDefaultState,
    normalizeState: normalizeState,
    serializeState: serializeState,
    getPetBucket: getPetBucket,
    getActivePetId: getActivePetId,
    getLevelIndex: getLevelIndex,
    getLevelByIndex: getLevelByIndex,
    getLevelForAffection: getLevelForAffection,
    getModifiers: getModifiers,
    getProgress: getProgress,
    getLevelBadgeText: getLevelBadgeText,
    getUnlockedBehaviors: getUnlockedBehaviors,
    getCooldownRemaining: getCooldownRemaining,
    applyFocusCompletion: applyFocusCompletion,
    applyFeed: applyFeed,
    applySpecialFeed: applySpecialFeed,
    setActivePet: setActivePet,
    getLevelUpLine: getLevelUpLine,
    getFocusRewardLine: getFocusRewardLine,
    getFeedLine: getFeedLine,
    getHighBondPetLine: getHighBondPetLine,
    getLevelPerks: getLevelPerks,
    getLevelUnlockSummary: getLevelUnlockSummary,
    advanceFeedCombo: advanceFeedCombo,
  };
});
