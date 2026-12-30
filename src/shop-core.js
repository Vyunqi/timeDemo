(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.PomodoroShopCore = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const SHOP_SCHEMA_VERSION = 1;
  const SHOP_STORAGE_KEY = 'timeDemo.shop.v1';
  const SPECIAL_TREAT_CAP = 9;
  const COIN_CAP = 99999;
  const MAX_FOCUS_MINUTES = 90;
  const MIN_FOCUS_MS = 60 * 1000;
  const MAX_FOCUS_MS = MAX_FOCUS_MINUTES * 60 * 1000;
  const RECENT_TOKENS_LIMIT = 20;
  const MAX_TOTAL_COUNTER = 999999999;

  const COIN_RULES = Object.freeze({
    basePerMinute: 1,
    minMinutes: 1,
    maxMinutes: MAX_FOCUS_MINUTES,
    enduranceThresholds: Object.freeze([
      Object.freeze({ minutes: 50, bonus: 12 }),
      Object.freeze({ minutes: 25, bonus: 5 }),
    ]),
    endpointBonus: 12,
  });

  function freezeTreat(entry) {
    if (entry.speeches) Object.freeze(entry.speeches);
    if (entry.surpriseLines) Object.freeze(entry.surpriseLines);
    return Object.freeze(entry);
  }

  const SPECIAL_TREATS = Object.freeze({
    strawberryDaifuku: freezeTreat({
      id: 'strawberryDaifuku',
      pixelId: 'strawberryDaifuku',
      name: '草莓奶油大福',
      shortName: '草莓大福',
      price: 15,
      affectionGain: 12,
      effect: 'doubleHeart',
      fxLabel: '双倍大爱心',
      desc: '软糯雪白大福配鲜红草莓，吃完飘出双倍粉红大爱心',
      audioVariant: 'feed',
      heartCount: 4,
      speeches: {
        cat: '软糯糯的草莓大福！沾了满嘴奶油也超幸福喵~',
        dog: '嗷呜一口吞掉草莓奶油大福，甜到尾巴摇成波浪啦！',
        redPanda: '双手捧着软乎乎的草莓大福啃啃啃，脸颊都变粉啦~',
        penguin: '咕咚！冰凉软甜的草莓大福，比小银鱼还让人心动！',
      },
    }),
    honeyStarCookie: freezeTreat({
      id: 'honeyStarCookie',
      pixelId: 'honeyStarCookie',
      name: '蜂蜜星光饼干',
      shortName: '星光饼干',
      price: 30,
      affectionGain: 18,
      effect: 'signature',
      fxLabel: '触发招牌动作',
      desc: '香酥蜂蜜星星饼干，吃完立刻耍一次物种专属招牌动作！',
      audioVariant: 'signature',
      heartCount: 4,
      allowSignaturePreview: true,
      speeches: {
        cat: '咔嚓！蜂蜜星光能量满格——看我翻肚皮打滚卖萌喵！',
        dog: '好香的蜂蜜星星！开心到忍不住原地转圈圈汪！',
        redPanda: '嚼到星星糖霜啦！高举双爪给你看我的拿手绝活~',
        penguin: '星光蜂蜜充能完毕！咻——肚皮滑行向你致敬！',
      },
    }),
    rainbowMacaron: freezeTreat({
      id: 'rainbowMacaron',
      pixelId: 'rainbowMacaron',
      name: '彩虹奇迹马卡龙',
      shortName: '彩虹马卡龙',
      price: 40,
      affectionGain: 22,
      effect: 'rainbowRain',
      fxLabel: '彩虹星心雨',
      desc: '三色渐变法式马卡龙，触发满屏彩虹像素星心雨与惊喜台词',
      audioVariant: 'specialMagic',
      heartCount: 5,
      surpriseLines: [
        '哇！咬开彩虹马卡龙的瞬间，书桌上空下起了彩色星心雨！',
        '神秘口味揭晓——是蜂蜜柠檬撞见薄荷云朵的味道，好运 +100%！',
        '叮咚！吃到隐藏彩虹夹心，今天的每一轮专注都会顺顺利利！',
        '彩虹奇迹发动中✨ 连窗边的阳光都变成甜丝丝的马卡龙色啦！',
      ],
    }),
    royalBento: freezeTreat({
      id: 'royalBento',
      pixelId: 'royalBento',
      name: '黄金豪华便当',
      shortName: '豪华便当',
      price: 50,
      affectionGain: 30,
      effect: 'goldenFeast',
      fxLabel: '金色星屑雨',
      desc: '漆红金边豪华饭团三文鱼便当，好感暴涨 + 金色星屑礼花',
      audioVariant: 'specialFeast',
      heartCount: 5,
      speeches: {
        cat: '哇塞是金边豪华大餐！三文鱼玉子烧太奢侈了，我永远站你这边喵！',
        dog: '超级无敌黄金豪华便当！吃饱饱的我有十倍力气陪你冲刺汪！',
        redPanda: '眼睛都在冒金星啦！这么多好吃的，这是我收过最棒的犒劳~',
        penguin: '海苔饭团配鲜嫩三文鱼！拍着翅膀为最慷慨的拍档热烈鼓掌！',
      },
    }),
  });

  const SPECIAL_TREAT_IDS = Object.freeze([
    'strawberryDaifuku',
    'honeyStarCookie',
    'rainbowMacaron',
    'royalBento',
  ]);

  /* 限定场景目录（独立于特殊零食目录；金币扣费不扩展 timeDemo.shop.v1 结构） */
  const BACKGROUND_CATALOG = Object.freeze({
    skyHorizon: Object.freeze({
      id: 'skyHorizon',
      name: '晴雨观景台',
      shortName: '晴雨观景台',
      price: 120,
      priceCoins: 120,
      unlockSource: 'shop',
      unlockLabel: '商店 · 120 金币',
      badge: '永久解锁 · 120 金币',
      tagline: '动态昼夜 · 天气流转',
      desc:
        '随真实时间平滑流转昼夜天色与晴雨飘雪，含晴雨风铃、暖光气象灯与檐下雨露盆栽 3 处小宠互动。',
      weatherModes: Object.freeze(['auto', 'clear', 'cloudy', 'rain', 'snow']),
    }),
  });
  const BACKGROUND_IDS = Object.freeze(['skyHorizon']);
  const BACKGROUND_WEATHER_MODES = Object.freeze(['auto', 'clear', 'cloudy', 'rain', 'snow']);

  function isPlainObject(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value);
  }

  function isFiniteNumber(value) {
    return typeof value === 'number' && isFinite(value);
  }

  function toNonNegativeInt(value, fallback, max) {
    if (!isFiniteNumber(value)) return fallback;
    const floored = Math.floor(value);
    if (floored < 0) return 0;
    const limit = isFiniteNumber(max) ? max : MAX_TOTAL_COUNTER;
    if (floored > limit) return limit;
    return floored;
  }

  function createInventory() {
    const inventory = {};
    for (let i = 0; i < SPECIAL_TREAT_IDS.length; i += 1) {
      inventory[SPECIAL_TREAT_IDS[i]] = 0;
    }
    return inventory;
  }

  function cloneInventory(source) {
    const inventory = createInventory();
    if (isPlainObject(source)) {
      for (let i = 0; i < SPECIAL_TREAT_IDS.length; i += 1) {
        const id = SPECIAL_TREAT_IDS[i];
        if (Object.prototype.hasOwnProperty.call(source, id)) {
          inventory[id] = toNonNegativeInt(source[id], 0, SPECIAL_TREAT_CAP);
        }
      }
    }
    return inventory;
  }

  function normalizeRecentTokens(value) {
    if (!Array.isArray(value)) return [];
    const tokens = [];
    for (let i = 0; i < value.length; i += 1) {
      const token = value[i];
      if (typeof token === 'string' && token.trim() !== '') {
        tokens.push(token);
      }
    }
    return tokens.slice(-RECENT_TOKENS_LIMIT);
  }

  function createDefaultState() {
    return {
      schemaVersion: SHOP_SCHEMA_VERSION,
      coins: 0,
      inventory: createInventory(),
      totalEarned: 0,
      totalSpent: 0,
      recentRewardTokens: [],
    };
  }

  function normalizeState(raw) {
    const source = isPlainObject(raw) ? raw : {};
    const schemaVersion =
      isFiniteNumber(source.schemaVersion) &&
      Number.isInteger(source.schemaVersion) &&
      source.schemaVersion > 0
        ? source.schemaVersion
        : SHOP_SCHEMA_VERSION;
    const coins = toNonNegativeInt(source.coins, 0, COIN_CAP);
    const inventory = cloneInventory(source.inventory);
    const totalEarned = toNonNegativeInt(source.totalEarned, 0);
    const totalSpent = toNonNegativeInt(source.totalSpent, 0);
    const recentRewardTokens = normalizeRecentTokens(source.recentRewardTokens);
    return {
      schemaVersion: schemaVersion,
      coins: coins,
      inventory: inventory,
      totalEarned: totalEarned,
      totalSpent: totalSpent,
      recentRewardTokens: recentRewardTokens,
    };
  }

  function serializeState(state) {
    return normalizeState(state);
  }

  function preserveRuntimeToken(target, originalState) {
    if (isPlainObject(originalState) && typeof originalState.lastRewardToken === 'string') {
      target.lastRewardToken = originalState.lastRewardToken;
    }
    return target;
  }

  function getSpecialTreat(treatId) {
    if (typeof treatId !== 'string' || !treatId) return null;
    if (Object.prototype.hasOwnProperty.call(SPECIAL_TREATS, treatId)) {
      return SPECIAL_TREATS[treatId];
    }
    return null;
  }

  function listSpecialTreats() {
    return SPECIAL_TREAT_IDS.map(function (id) {
      return SPECIAL_TREATS[id];
    });
  }

  function getShopBackground(backgroundId) {
    if (typeof backgroundId !== 'string' || !backgroundId) return null;
    if (Object.prototype.hasOwnProperty.call(BACKGROUND_CATALOG, backgroundId)) {
      return BACKGROUND_CATALOG[backgroundId];
    }
    return null;
  }

  function listShopBackgrounds() {
    return BACKGROUND_IDS.map(function (id) {
      return BACKGROUND_CATALOG[id];
    });
  }

  function normalizeUnlockedBackgroundIds(value) {
    const ids = [];
    if (!Array.isArray(value)) return ids;
    for (let i = 0; i < value.length; i += 1) {
      const id = value[i];
      if (typeof id === 'string' && BACKGROUND_IDS.indexOf(id) !== -1 && ids.indexOf(id) === -1) {
        ids.push(id);
      }
    }
    return ids;
  }

  function getSpecialTreatIds() {
    return SPECIAL_TREAT_IDS.slice();
  }

  function getCoins(state) {
    return normalizeState(state).coins;
  }

  function getInventoryCount(state, treatId) {
    const safe = normalizeState(state);
    if (typeof treatId !== 'string' || !Object.prototype.hasOwnProperty.call(safe.inventory, treatId)) {
      return 0;
    }
    return safe.inventory[treatId];
  }

  function getTotalSpecialCount(state) {
    const safe = normalizeState(state);
    let total = 0;
    for (let i = 0; i < SPECIAL_TREAT_IDS.length; i += 1) {
      total += safe.inventory[SPECIAL_TREAT_IDS[i]];
    }
    return total;
  }

  function getSpecialSpeech(treatId, speciesId, rng) {
    const treat = getSpecialTreat(treatId);
    if (!treat) return '';
    const rand = typeof rng === 'function' ? rng : Math.random;
    if (Array.isArray(treat.surpriseLines) && treat.surpriseLines.length > 0) {
      const raw = rand();
      const ratio = isFiniteNumber(raw) ? Math.max(0, Math.min(0.999999999, raw)) : 0;
      const index = Math.floor(ratio * treat.surpriseLines.length);
      return treat.surpriseLines[Math.min(treat.surpriseLines.length - 1, Math.max(0, index))];
    }
    if (treat.speeches) {
      if (typeof speciesId === 'string' && typeof treat.speeches[speciesId] === 'string') {
        return treat.speeches[speciesId];
      }
      if (typeof treat.speeches.cat === 'string') return treat.speeches.cat;
    }
    return treat.name;
  }

  function computeCoinReward(totalMs) {
    if (!isFiniteNumber(totalMs) || totalMs < MIN_FOCUS_MS) {
      return {
        ok: false,
        reason: 'invalid-duration',
        totalMs: isFiniteNumber(totalMs) ? totalMs : null,
        rawMinutes: 0,
        durationMinutes: 0,
        baseCoins: 0,
        enduranceBonus: 0,
        totalCoins: 0,
        breakdown: null,
      };
    }
    const rawMinutes = Math.floor(totalMs / 60000);
    const durationMinutes = Math.min(MAX_FOCUS_MINUTES, Math.max(1, rawMinutes));
    const baseCoins = durationMinutes * COIN_RULES.basePerMinute;
    const enduranceBonus =
      durationMinutes >= 50 ? 12 : durationMinutes >= 25 ? 5 : 0;
    const totalCoins = baseCoins + enduranceBonus;
    return {
      ok: true,
      reason: 'ok',
      totalMs: totalMs,
      rawMinutes: rawMinutes,
      durationMinutes: durationMinutes,
      baseCoins: baseCoins,
      enduranceBonus: enduranceBonus,
      totalCoins: totalCoins,
      breakdown: {
        basePerMinute: COIN_RULES.basePerMinute,
        baseCoins: baseCoins,
        enduranceBonus: enduranceBonus,
        threshold25: 5,
        threshold50: 12,
        totalCoins: totalCoins,
      },
    };
  }

  function buildRejectedResult(originalState, safeState, reason, extra) {
    const base = {
      ok: false,
      reason: reason,
      state: originalState,
      coinsBefore: safeState.coins,
      coinsAfter: safeState.coins,
      gainedCoins: 0,
      computedCoins: 0,
      coinsCapped: false,
      durationMinutes: 0,
      baseCoins: 0,
      enduranceBonus: 0,
      totalCoins: 0,
      breakdown: null,
      rewardToken: null,
      atMs: null,
      treatId: null,
      treatName: '',
      price: 0,
      ownedBefore: 0,
      ownedAfter: 0,
    };
    if (isPlainObject(extra)) {
      Object.keys(extra).forEach(function (key) {
        base[key] = extra[key];
      });
    }
    return base;
  }

  function applyFocusCompletion(state, event) {
    const safe = normalizeState(state);
    const evt = isPlainObject(event) ? event : {};

    if (evt.mode !== 'focus') {
      return buildRejectedResult(state, safe, 'invalid-mode', {
        atMs: isFiniteNumber(evt.atMs) ? evt.atMs : null,
      });
    }

    const token = typeof evt.token === 'string' ? evt.token : '';
    if (token.trim() === '') {
      return buildRejectedResult(state, safe, 'empty-token', {
        atMs: isFiniteNumber(evt.atMs) ? evt.atMs : null,
      });
    }

    const runtimeLastToken =
      isPlainObject(state) && typeof state.lastRewardToken === 'string'
        ? state.lastRewardToken
        : null;
    if (
      (runtimeLastToken !== null && runtimeLastToken === token) ||
      safe.recentRewardTokens.indexOf(token) !== -1
    ) {
      return buildRejectedResult(state, safe, 'duplicate-token', {
        atMs: isFiniteNumber(evt.atMs) ? evt.atMs : null,
        rewardToken: token,
      });
    }

    const reward = computeCoinReward(evt.totalMs);
    if (!reward.ok) {
      return buildRejectedResult(state, safe, reward.reason, {
        atMs: isFiniteNumber(evt.atMs) ? evt.atMs : null,
        totalMs: isFiniteNumber(evt.totalMs) ? evt.totalMs : null,
      });
    }

    const coinsBefore = safe.coins;
    const computedCoins = reward.totalCoins;
    const coinsAfter = Math.min(COIN_CAP, coinsBefore + computedCoins);
    const gainedCoins = coinsAfter - coinsBefore;
    const coinsCapped = coinsBefore + computedCoins > COIN_CAP;
    const recentRewardTokens = safe.recentRewardTokens.slice();
    recentRewardTokens.push(token);
    if (recentRewardTokens.length > RECENT_TOKENS_LIMIT) {
      recentRewardTokens.splice(0, recentRewardTokens.length - RECENT_TOKENS_LIMIT);
    }
    const nextState = {
      schemaVersion: safe.schemaVersion,
      coins: coinsAfter,
      inventory: cloneInventory(safe.inventory),
      totalEarned: Math.min(MAX_TOTAL_COUNTER, safe.totalEarned + gainedCoins),
      totalSpent: safe.totalSpent,
      recentRewardTokens: recentRewardTokens,
      lastRewardToken: token,
    };

    return {
      ok: true,
      reason: 'ok',
      state: nextState,
      coinsBefore: coinsBefore,
      coinsAfter: coinsAfter,
      gainedCoins: gainedCoins,
      computedCoins: computedCoins,
      coinsCapped: coinsCapped,
      durationMinutes: reward.durationMinutes,
      baseCoins: reward.baseCoins,
      enduranceBonus: reward.enduranceBonus,
      totalCoins: reward.totalCoins,
      breakdown: reward.breakdown,
      rewardToken: token,
      atMs: isFiniteNumber(evt.atMs) ? evt.atMs : null,
    };
  }

  function buySpecialTreat(state, treatId) {
    const safe = normalizeState(state);
    const treat = getSpecialTreat(treatId);
    if (!treat) {
      return buildRejectedResult(state, safe, 'invalid-treat', {
        treatId: typeof treatId === 'string' ? treatId : null,
      });
    }
    const ownedBefore = safe.inventory[treatId] || 0;
    if (ownedBefore >= SPECIAL_TREAT_CAP) {
      return buildRejectedResult(state, safe, 'inventory-full', {
        treatId: treat.id,
        treatName: treat.name,
        price: treat.price,
        ownedBefore: ownedBefore,
        ownedAfter: ownedBefore,
      });
    }
    if (safe.coins < treat.price) {
      return buildRejectedResult(state, safe, 'insufficient-coins', {
        treatId: treat.id,
        treatName: treat.name,
        price: treat.price,
        ownedBefore: ownedBefore,
        ownedAfter: ownedBefore,
      });
    }
    const inventory = cloneInventory(safe.inventory);
    inventory[treatId] = ownedBefore + 1;
    const nextState = {
      schemaVersion: safe.schemaVersion,
      coins: safe.coins - treat.price,
      inventory: inventory,
      totalEarned: safe.totalEarned,
      totalSpent: Math.min(MAX_TOTAL_COUNTER, safe.totalSpent + treat.price),
      recentRewardTokens: safe.recentRewardTokens.slice(),
    };
    preserveRuntimeToken(nextState, state);
    return {
      ok: true,
      reason: 'ok',
      state: nextState,
      treatId: treat.id,
      treat: treat,
      treatName: treat.name,
      price: treat.price,
      coinsBefore: safe.coins,
      coinsAfter: nextState.coins,
      ownedBefore: ownedBefore,
      ownedAfter: inventory[treatId],
    };
  }

  function consumeSpecialTreat(state, treatId) {
    const safe = normalizeState(state);
    const treat = getSpecialTreat(treatId);
    if (!treat) {
      return buildRejectedResult(state, safe, 'invalid-treat', {
        treatId: typeof treatId === 'string' ? treatId : null,
      });
    }
    const ownedBefore = safe.inventory[treatId] || 0;
    if (ownedBefore <= 0) {
      return buildRejectedResult(state, safe, 'empty', {
        treatId: treat.id,
        treatName: treat.name,
        price: treat.price,
        ownedBefore: 0,
        ownedAfter: 0,
      });
    }
    const inventory = cloneInventory(safe.inventory);
    inventory[treatId] = ownedBefore - 1;
    const nextState = {
      schemaVersion: safe.schemaVersion,
      coins: safe.coins,
      inventory: inventory,
      totalEarned: safe.totalEarned,
      totalSpent: safe.totalSpent,
      recentRewardTokens: safe.recentRewardTokens.slice(),
    };
    preserveRuntimeToken(nextState, state);
    return {
      ok: true,
      reason: 'ok',
      state: nextState,
      treatId: treat.id,
      treat: treat,
      treatName: treat.name,
      price: treat.price,
      coinsBefore: safe.coins,
      coinsAfter: safe.coins,
      ownedBefore: ownedBefore,
      ownedAfter: inventory[treatId],
    };
  }

  /* 限定场景永久解锁扣费（纯函数）：
   * - 仅从 shopState 扣 coins / 累加 totalSpent，返回的 state 仍严格保持 6 键结构；
   * - 解锁列表由调用方独立持久化在 timeDemo.backgrounds.v1（unlockedIds），避免污染 shop.v1。 */
  function buyBackground(state, backgroundId, unlockedIds) {
    const safe = normalizeState(state);
    const background = getShopBackground(backgroundId);
    if (!background) {
      return buildRejectedResult(state, safe, 'invalid-background', {
        backgroundId: typeof backgroundId === 'string' ? backgroundId : null,
      });
    }
    const owned = normalizeUnlockedBackgroundIds(unlockedIds);
    if (owned.indexOf(background.id) !== -1) {
      return buildRejectedResult(state, safe, 'already-owned', {
        backgroundId: background.id,
        backgroundName: background.name,
        price: background.price,
      });
    }
    if (safe.coins < background.price) {
      return buildRejectedResult(state, safe, 'insufficient-coins', {
        backgroundId: background.id,
        backgroundName: background.name,
        price: background.price,
        shortfall: background.price - safe.coins,
      });
    }
    const nextState = {
      schemaVersion: safe.schemaVersion,
      coins: safe.coins - background.price,
      inventory: cloneInventory(safe.inventory),
      totalEarned: safe.totalEarned,
      totalSpent: Math.min(MAX_TOTAL_COUNTER, safe.totalSpent + background.price),
      recentRewardTokens: safe.recentRewardTokens.slice(),
    };
    preserveRuntimeToken(nextState, state);
    return {
      ok: true,
      reason: 'ok',
      state: nextState,
      backgroundId: background.id,
      background: background,
      backgroundName: background.name,
      price: background.price,
      coinsBefore: safe.coins,
      coinsAfter: nextState.coins,
      shortfall: 0,
    };
  }

  return Object.freeze({
    SHOP_SCHEMA_VERSION: SHOP_SCHEMA_VERSION,
    SHOP_STORAGE_KEY: SHOP_STORAGE_KEY,
    SPECIAL_TREAT_CAP: SPECIAL_TREAT_CAP,
    COIN_CAP: COIN_CAP,
    MAX_FOCUS_MINUTES: MAX_FOCUS_MINUTES,
    MIN_FOCUS_MS: MIN_FOCUS_MS,
    MAX_FOCUS_MS: MAX_FOCUS_MS,
    RECENT_TOKENS_LIMIT: RECENT_TOKENS_LIMIT,
    COIN_RULES: COIN_RULES,
    SPECIAL_TREATS: SPECIAL_TREATS,
    SPECIAL_TREAT_IDS: SPECIAL_TREAT_IDS,
    BACKGROUND_CATALOG: BACKGROUND_CATALOG,
    BACKGROUND_IDS: BACKGROUND_IDS,
    BACKGROUND_WEATHER_MODES: BACKGROUND_WEATHER_MODES,
    createDefaultState: createDefaultState,
    normalizeState: normalizeState,
    serializeState: serializeState,
    getSpecialTreat: getSpecialTreat,
    listSpecialTreats: listSpecialTreats,
    getShopBackground: getShopBackground,
    listShopBackgrounds: listShopBackgrounds,
    normalizeUnlockedBackgroundIds: normalizeUnlockedBackgroundIds,
    getSpecialTreatIds: getSpecialTreatIds,
    getSpecialSpeech: getSpecialSpeech,
    getCoins: getCoins,
    getInventoryCount: getInventoryCount,
    getTotalSpecialCount: getTotalSpecialCount,
    computeCoinReward: computeCoinReward,
    applyFocusCompletion: applyFocusCompletion,
    buySpecialTreat: buySpecialTreat,
    consumeSpecialTreat: consumeSpecialTreat,
    buyBackground: buyBackground,
  });
});
