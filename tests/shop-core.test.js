'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const ShopCore = require('../src/shop-core.js');
const ShopStorage = require('../src/shop-storage.js');
const BondCore = require('../src/bond-core.js');
const TimerCore = require('../src/timer-core.js');
const SessionStorage = require('../src/session-storage.js');
const Pixels = require('../src/pet-pixels.js');
const PetView = require('../src/pet-view.js');
const BondView = require('../src/bond-view.js');
const ShopView = require('../src/shop-view.js');
const Audio = require('../src/audio.js');

const SPECIES = ['cat', 'dog', 'redPanda', 'penguin'];
const SHOP_KEY = 'timeDemo.shop.v1';
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const NOW = new Date(2026, 11, 29, 10, 0, 0).getTime();

class MemoryStorage {
  constructor(initial) {
    this.map = new Map(Object.entries(initial || {}));
    this.failGet = false;
    this.failSet = false;
    this.getItemCalls = 0;
  }
  getItem(key) {
    this.getItemCalls += 1;
    if (this.failGet) throw new Error('get blocked');
    return this.map.has(key) ? this.map.get(key) : null;
  }
  setItem(key, value) {
    if (this.failSet) throw new Error('set blocked');
    this.map.set(String(key), String(value));
  }
  removeItem(key) {
    this.map.delete(key);
  }
}

function fixedRng(value) {
  return function () {
    return value;
  };
}

function makeTimerState(overrides) {
  return TimerCore.createInitialState(
    Object.assign(
      {
        durations: { focus: 25, shortBreak: 5, longBreak: 15 },
        todayCompletedCount: 0,
        cycleCount: 0,
      },
      overrides || {}
    )
  );
}

/* -------------------- 1. 常量、目录与默认状态 -------------------- */

test('shop-core: 常量、4 款特殊零食目录与开箱状态精确符合蓝图', () => {
  assert.equal(ShopCore.SHOP_SCHEMA_VERSION, 1);
  assert.equal(ShopCore.SHOP_STORAGE_KEY, SHOP_KEY);
  assert.equal(ShopCore.SPECIAL_TREAT_CAP, 9);
  assert.equal(ShopCore.COIN_CAP, 99999);
  assert.equal(ShopCore.MAX_FOCUS_MINUTES, 90);
  assert.equal(ShopCore.MIN_FOCUS_MS, 60000);
  assert.equal(ShopCore.RECENT_TOKENS_LIMIT, 20);
  assert.ok(Object.isFrozen(ShopCore.SPECIAL_TREATS));
  assert.ok(Object.isFrozen(ShopCore.SPECIAL_TREAT_IDS));
  assert.ok(Object.isFrozen(ShopCore.COIN_RULES));
  assert.deepEqual(Array.from(ShopCore.SPECIAL_TREAT_IDS), [
    'strawberryDaifuku',
    'honeyStarCookie',
    'rainbowMacaron',
    'royalBento',
  ]);

  const expected = [
    ['strawberryDaifuku', '草莓奶油大福', 15, 12, 'doubleHeart'],
    ['honeyStarCookie', '蜂蜜星光饼干', 30, 18, 'signature'],
    ['rainbowMacaron', '彩虹奇迹马卡龙', 40, 22, 'rainbowRain'],
    ['royalBento', '黄金豪华便当', 50, 30, 'goldenFeast'],
  ];
  expected.forEach(([id, name, price, affectionGain, effect]) => {
    const treat = ShopCore.getSpecialTreat(id);
    assert.ok(treat, `missing treat ${id}`);
    assert.equal(treat.id, id);
    assert.equal(treat.pixelId, id);
    assert.equal(treat.name, name);
    assert.equal(treat.price, price);
    assert.equal(treat.affectionGain, affectionGain);
    assert.equal(treat.effect, effect);
    assert.ok(treat.desc.length > 0);
    assert.ok(treat.fxLabel.length > 0);
    assert.ok(ShopCore.getSpecialTreatIds().includes(id));
  });
  assert.equal(ShopCore.getSpecialTreat('unknown'), null);
  assert.equal(ShopCore.getSpecialTreat(''), null);
  assert.equal(ShopCore.getSpecialTreat(null), null);
  assert.equal(ShopCore.listSpecialTreats().length, 4);

  const state = ShopCore.createDefaultState();
  assert.deepEqual(state, {
    schemaVersion: 1,
    coins: 0,
    inventory: {
      strawberryDaifuku: 0,
      honeyStarCookie: 0,
      rainbowMacaron: 0,
      royalBento: 0,
    },
    totalEarned: 0,
    totalSpent: 0,
    recentRewardTokens: [],
  });
  assert.equal(Object.prototype.hasOwnProperty.call(state, 'lastRewardToken'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(state, 'date'), false);
  assert.equal(ShopCore.getCoins(state), 0);
  assert.equal(ShopCore.getTotalSpecialCount(state), 0);
  assert.equal(ShopCore.getInventoryCount(state, 'royalBento'), 0);

  // 专属台词与随机惊喜台词（注入 rng 可确定性验证）
  assert.ok(ShopCore.getSpecialSpeech('honeyStarCookie', 'penguin').includes('肚皮滑行'));
  assert.equal(
    ShopCore.getSpecialSpeech('rainbowMacaron', 'cat', fixedRng(0)),
    ShopCore.getSpecialTreat('rainbowMacaron').surpriseLines[0]
  );
  const lastIndex = ShopCore.getSpecialTreat('rainbowMacaron').surpriseLines.length - 1;
  assert.equal(
    ShopCore.getSpecialSpeech('rainbowMacaron', 'cat', fixedRng(0.999)),
    ShopCore.getSpecialTreat('rainbowMacaron').surpriseLines[lastIndex]
  );
  assert.equal(ShopCore.getSpecialSpeech('unknown', 'cat'), '');
});

/* -------------------- 2. 金币公式边界 -------------------- */

test('shop-core: 金币公式方案 A 边界（1min=1 / 25min=30 / 50min=62 / 90min=102 / 超长钳制 90）', () => {
  const cases = [
    [1, 1, 0, 1],
    [10, 10, 0, 10],
    [24, 24, 0, 24],
    [25, 25, 5, 30],
    [49, 49, 5, 54],
    [50, 50, 12, 62],
    [89, 89, 12, 101],
    [90, 90, 12, 102],
  ];
  cases.forEach(([minutes, base, bonus, total]) => {
    const reward = ShopCore.computeCoinReward(minutes * MINUTE);
    assert.equal(reward.ok, true, `${minutes}min`);
    assert.equal(reward.durationMinutes, minutes);
    assert.equal(reward.baseCoins, base);
    assert.equal(reward.enduranceBonus, bonus);
    assert.equal(reward.totalCoins, total);
    assert.equal(reward.breakdown.totalCoins, total);
  });

  // 异常/篡改超长值按 90 分钟钳制
  [91, 120, 999].forEach((minutes) => {
    const reward = ShopCore.computeCoinReward(minutes * MINUTE);
    assert.equal(reward.ok, true);
    assert.equal(reward.durationMinutes, 90);
    assert.equal(reward.totalCoins, 102);
    assert.equal(reward.rawMinutes, minutes);
  });

  // 精确到毫秒的取整与最小 1 分钟门槛
  assert.equal(ShopCore.computeCoinReward(25 * MINUTE + (MINUTE - 1)).durationMinutes, 25);
  assert.equal(ShopCore.computeCoinReward(25 * MINUTE - 1).durationMinutes, 24);
  assert.equal(ShopCore.computeCoinReward(50 * MINUTE + 1).durationMinutes, 50);

  // 不足 1 分钟或非法值严格拒绝 0 金币
  [59999, 0, -1, -60000, NaN, Infinity, -Infinity, '60000', null, undefined, {}].forEach((value) => {
    const reward = ShopCore.computeCoinReward(value);
    assert.equal(reward.ok, false, `value=${String(value)}`);
    assert.equal(reward.reason, 'invalid-duration');
    assert.equal(reward.totalCoins, 0);
  });
});

/* -------------------- 3. 发币、零奖励与防重 token -------------------- */

test('shop-core: applyFocusCompletion 正常发币并保持不可变、累计与状态结构稳定', () => {
  const state = ShopCore.createDefaultState();
  const snapshot = JSON.stringify(state);
  const result = ShopCore.applyFocusCompletion(state, {
    mode: 'focus',
    token: 'session:s_1',
    totalMs: 25 * MINUTE,
    atMs: 1000,
  });
  assert.equal(result.ok, true);
  assert.equal(result.reason, 'ok');
  assert.equal(result.durationMinutes, 25);
  assert.equal(result.baseCoins, 25);
  assert.equal(result.enduranceBonus, 5);
  assert.equal(result.gainedCoins, 30);
  assert.equal(result.computedCoins, 30);
  assert.equal(result.coinsBefore, 0);
  assert.equal(result.coinsAfter, 30);
  assert.equal(result.coinsCapped, false);
  assert.equal(result.rewardToken, 'session:s_1');
  assert.equal(result.atMs, 1000);
  assert.equal(result.state.coins, 30);
  assert.equal(result.state.totalEarned, 30);
  assert.equal(result.state.totalSpent, 0);
  assert.equal(result.state.lastRewardToken, 'session:s_1');
  assert.deepEqual(Array.from(result.state.recentRewardTokens), ['session:s_1']);
  assert.deepEqual(result.state.inventory, state.inventory);
  assert.equal(JSON.stringify(state), snapshot, '原始状态不可变');

  // 序列化剔除运行期 lastRewardToken，保留 recentRewardTokens 且没有 date
  const serialized = ShopCore.serializeState(result.state);
  assert.deepEqual(Object.keys(serialized), [
    'schemaVersion',
    'coins',
    'inventory',
    'totalEarned',
    'totalSpent',
    'recentRewardTokens',
  ]);
  assert.equal(Object.prototype.hasOwnProperty.call(serialized, 'lastRewardToken'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(serialized, 'date'), false);
  assert.deepEqual(Array.from(serialized.recentRewardTokens), ['session:s_1']);
  assert.equal(ShopCore.normalizeState(result.state).lastRewardToken, undefined);
});

test('shop-core: 零奖励红线（非 focus / 空 token / 重复 token / 非法时长）严格 0 金币', () => {
  const state = ShopCore.createDefaultState();
  const snapshot = JSON.stringify(state);

  ['shortBreak', 'longBreak', 'skip', '', 'Focus', null, undefined, 0, {}].forEach((mode) => {
    const result = ShopCore.applyFocusCompletion(state, {
      mode: mode,
      token: 't1',
      totalMs: 25 * MINUTE,
    });
    assert.equal(result.ok, false, `mode=${String(mode)}`);
    assert.equal(result.reason, 'invalid-mode');
    assert.equal(result.gainedCoins, 0);
    assert.equal(result.state, state);
  });

  ['', '   ', '\n\t', null, undefined, 0, 1, true, {}, []].forEach((token) => {
    const result = ShopCore.applyFocusCompletion(state, {
      mode: 'focus',
      token: token,
      totalMs: 25 * MINUTE,
    });
    assert.equal(result.ok, false, `token=${String(token)}`);
    assert.equal(result.reason, 'empty-token');
    assert.equal(result.gainedCoins, 0);
    assert.equal(result.state, state);
  });

  [0, 59999, NaN, '60000', null, undefined].forEach((totalMs) => {
    const result = ShopCore.applyFocusCompletion(state, {
      mode: 'focus',
      token: 't-duration',
      totalMs: totalMs,
    });
    assert.equal(result.ok, false, `totalMs=${String(totalMs)}`);
    assert.equal(result.reason, 'invalid-duration');
    assert.equal(result.gainedCoins, 0);
    assert.equal(result.state, state);
  });
  assert.equal(JSON.stringify(state), snapshot);

  // 运行期重复 token 拒绝
  const first = ShopCore.applyFocusCompletion(state, {
    mode: 'focus',
    token: 'dup-1',
    totalMs: 10 * MINUTE,
  });
  assert.equal(first.ok, true);
  const duplicateRuntime = ShopCore.applyFocusCompletion(first.state, {
    mode: 'focus',
    token: 'dup-1',
    totalMs: 10 * MINUTE,
  });
  assert.equal(duplicateRuntime.ok, false);
  assert.equal(duplicateRuntime.reason, 'duplicate-token');
  assert.equal(duplicateRuntime.gainedCoins, 0);
  assert.equal(duplicateRuntime.state, first.state);

  // 刷新后（运行期 token 被 normalize 剔除）仍由 recentRewardTokens 阻止重放
  const reloaded = ShopCore.normalizeState(JSON.parse(JSON.stringify(ShopCore.serializeState(first.state))));
  assert.equal(reloaded.lastRewardToken, undefined);
  const duplicatePersisted = ShopCore.applyFocusCompletion(reloaded, {
    mode: 'focus',
    token: 'dup-1',
    totalMs: 10 * MINUTE,
  });
  assert.equal(duplicatePersisted.ok, false);
  assert.equal(duplicatePersisted.reason, 'duplicate-token');
  assert.equal(duplicatePersisted.gainedCoins, 0);

  // 不同 token 正常发币
  const second = ShopCore.applyFocusCompletion(reloaded, {
    mode: 'focus',
    token: 'dup-2',
    totalMs: 50 * MINUTE,
  });
  assert.equal(second.ok, true);
  assert.equal(second.gainedCoins, 62);
  assert.equal(second.state.coins, 72);
});

test('shop-core: recentRewardTokens 最多保留最近 20 条，超出滚动淘汰最旧', () => {
  let state = ShopCore.createDefaultState();
  for (let i = 1; i <= 25; i += 1) {
    const result = ShopCore.applyFocusCompletion(state, {
      mode: 'focus',
      token: 'tok-' + i,
      totalMs: 1 * MINUTE,
    });
    assert.equal(result.ok, true);
    state = result.state;
  }
  const safe = ShopCore.normalizeState(state);
  assert.equal(safe.recentRewardTokens.length, 20);
  assert.equal(safe.recentRewardTokens[0], 'tok-6');
  assert.equal(safe.recentRewardTokens[19], 'tok-25');
  assert.equal(safe.coins, 25);
  assert.equal(safe.totalEarned, 25);
});

test('shop-core: 金币余额上限 99999 封顶，totalEarned 按实际入账统计', () => {
  const nearCap = ShopCore.normalizeState({ coins: 99990, recentRewardTokens: [] });
  const result = ShopCore.applyFocusCompletion(nearCap, {
    mode: 'focus',
    token: 'cap-1',
    totalMs: 90 * MINUTE,
  });
  assert.equal(result.ok, true);
  assert.equal(result.computedCoins, 102);
  assert.equal(result.coinsAfter, 99999);
  assert.equal(result.gainedCoins, 9);
  assert.equal(result.coinsCapped, true);
  assert.equal(result.state.totalEarned, 9);
});

/* -------------------- 4. 真实 timer-core / session-storage 防作弊实测 -------------------- */

test('shop-core: 真实 timer-core 运行中 1min 改 90min 结算只得 1 币（三条完成路径）', () => {
  // 路径 1：自然 tick 完成
  let state = TimerCore.createInitialState({
    durations: { focus: 1, shortBreak: 5, longBreak: 15 },
  });
  state = TimerCore.startTimer(state, NOW);
  const applied = TimerCore.applySettings(state, {
    durations: { focus: 90, shortBreak: 5, longBreak: 15 },
  });
  assert.equal(applied.valid, true);
  assert.equal(applied.appliedImmediately, false);
  assert.equal(applied.state.durations.focus, 90);
  assert.equal(applied.state.totalMs, 1 * MINUTE);
  const ticked = TimerCore.tickTimer(applied.state, NOW + MINUTE);
  assert.equal(ticked.justCompleted, true);
  assert.equal(ticked.completedMode, 'focus');
  assert.equal(ticked.state.totalMs, 1 * MINUTE);
  assert.equal(ticked.state.durations.focus, 90);
  let shop = ShopCore.createDefaultState();
  let reward = ShopCore.applyFocusCompletion(shop, {
    mode: ticked.completedMode,
    token: 'session:s_tick_1',
    totalMs: ticked.state.totalMs,
    atMs: NOW + MINUTE,
  });
  assert.equal(reward.ok, true);
  assert.equal(reward.durationMinutes, 1);
  assert.equal(reward.gainedCoins, 1, '1min 只发 1 币，不能按中途改的 90min 发 102 币');

  // 路径 2：到期瞬间暂停
  const pausedAtExpiry = TimerCore.pauseTimer(applied.state, NOW + MINUTE);
  assert.equal(pausedAtExpiry.status, 'completed');
  assert.equal(pausedAtExpiry.totalMs, 1 * MINUTE);
  reward = ShopCore.applyFocusCompletion(shop, {
    mode: 'focus',
    token: 'session:s_pause_1',
    totalMs: pausedAtExpiry.totalMs,
    atMs: NOW + MINUTE,
  });
  assert.equal(reward.ok, true);
  assert.equal(reward.gainedCoins, 1);

  // 路径 3：冷启动补结算（持久化设置已改为 90min，但记录 totalMs 仍为 1min）
  const storage = new MemoryStorage();
  const started = TimerCore.startTimer(
    TimerCore.createInitialState({ durations: { focus: 1, shortBreak: 5, longBreak: 15 } }),
    NOW
  );
  assert.equal(SessionStorage.saveRunningSession(storage, started, 's_restore_1', NOW), true);
  const baseWithNewSettings = TimerCore.createInitialState({
    durations: { focus: 90, shortBreak: 5, longBreak: 15 },
  });
  const restored = SessionStorage.restoreOnLaunch(storage, baseWithNewSettings, NOW + 2 * MINUTE);
  assert.equal(restored.settled, true);
  assert.equal(restored.state.status, 'completed');
  assert.equal(restored.state.totalMs, 1 * MINUTE);
  assert.equal(restored.state.durations.focus, 90);
  reward = ShopCore.applyFocusCompletion(shop, {
    mode: restored.completedMode,
    token: 'session:' + restored.sessionId,
    totalMs: restored.state.totalMs,
    atMs: NOW + 2 * MINUTE,
  });
  assert.equal(reward.ok, true);
  assert.equal(reward.gainedCoins, 1);
});

test('shop-core: 跳过/重置/切模式/休息完成/跨日陈旧恢复严格 0 金币', () => {
  let shop = ShopCore.createDefaultState();
  // 休息完成 mode 非 focus
  ['shortBreak', 'longBreak'].forEach((mode) => {
    const result = ShopCore.applyFocusCompletion(shop, {
      mode: mode,
      token: 'break-' + mode,
      totalMs: 5 * MINUTE,
    });
    assert.equal(result.ok, false);
    assert.equal(result.reason, 'invalid-mode');
    assert.equal(result.gainedCoins, 0);
  });

  // 跳过 / 重置 / 切模式只回到 idle，不产生完成结算
  const started = TimerCore.startTimer(
    TimerCore.createInitialState({ durations: { focus: 25, shortBreak: 5, longBreak: 15 } }),
    NOW
  );
  assert.equal(TimerCore.skipPhase(started).status, 'idle');
  assert.equal(TimerCore.resetTimer(started).status, 'idle');
  assert.equal(TimerCore.switchMode(started, 'shortBreak').status, 'idle');

  // 跨自然日陈旧会话恢复：settled=false，不触发商店发币
  const storage = new MemoryStorage();
  const record = {
    schemaVersion: 1,
    sessionId: 's_stale_1',
    mode: 'focus',
    status: 'running',
    totalMs: 25 * MINUTE,
    remainingMs: 20 * MINUTE,
    endTimestamp: NOW - 5 * MINUTE,
    dateKey: TimerCore.getLocalDateKey(new Date(NOW - 24 * HOUR)),
    savedAt: NOW - 30 * MINUTE,
    settledSessionId: null,
  };
  storage.setItem('timeDemo.session.v1', JSON.stringify(record));
  const restored = SessionStorage.restoreOnLaunch(storage, makeTimerState(), NOW);
  assert.equal(restored.settled, false);
  assert.equal(restored.restored, false);
  assert.equal(restored.kind, 'expired-stale');
  // 应用层只在 settled:true 时调用 onFocusCompleted；此处状态仍无金币
  assert.equal(ShopCore.getCoins(shop), 0);

  // 同日超 12h 同样不结算
  const storage2 = new MemoryStorage();
  storage2.setItem(
    'timeDemo.session.v1',
    JSON.stringify(Object.assign({}, record, {
      sessionId: 's_stale_2',
      dateKey: TimerCore.getLocalDateKey(new Date(NOW)),
      endTimestamp: NOW - 12 * HOUR - 1000,
      savedAt: NOW - 12 * HOUR - 2 * MINUTE,
    }))
  );
  const tooOld = SessionStorage.restoreOnLaunch(storage2, makeTimerState(), NOW);
  assert.equal(tooOld.settled, false);
  assert.equal(tooOld.kind, 'expired-stale');
});

test('shop-core: 篡改 session totalMs=999min 时钳制为 90 分钟（封顶 102 币）', () => {
  const storage = new MemoryStorage();
  storage.setItem(
    'timeDemo.session.v1',
    JSON.stringify({
      schemaVersion: 1,
      sessionId: 's_tamper_999',
      mode: 'focus',
      status: 'running',
      totalMs: 999 * MINUTE,
      remainingMs: 0,
      endTimestamp: NOW - 1000,
      dateKey: TimerCore.getLocalDateKey(new Date(NOW)),
      savedAt: NOW - 2 * MINUTE,
      settledSessionId: null,
    })
  );
  const restored = SessionStorage.restoreOnLaunch(storage, makeTimerState(), NOW);
  assert.equal(restored.settled, true);
  assert.equal(restored.state.totalMs, 999 * MINUTE);
  const reward = ShopCore.applyFocusCompletion(ShopCore.createDefaultState(), {
    mode: restored.completedMode,
    token: 'session:' + restored.sessionId,
    totalMs: restored.state.totalMs,
  });
  assert.equal(reward.ok, true);
  assert.equal(reward.durationMinutes, 90);
  assert.equal(reward.gainedCoins, 102);
});

/* -------------------- 5. 购买、库存上限与消耗 -------------------- */

test('shop-core: buySpecialTreat 扣币/加库存/上限 9/余额不足/非法 ID 与不可变更新', () => {
  let state = ShopCore.normalizeState({ coins: 50 });
  const snapshot = JSON.stringify(state);

  // 买 15 币草莓大福 → 35 币，持有 1
  let buy = ShopCore.buySpecialTreat(state, 'strawberryDaifuku');
  assert.equal(buy.ok, true);
  assert.equal(buy.reason, 'ok');
  assert.equal(buy.coinsBefore, 50);
  assert.equal(buy.coinsAfter, 35);
  assert.equal(buy.ownedBefore, 0);
  assert.equal(buy.ownedAfter, 1);
  assert.equal(buy.price, 15);
  assert.equal(buy.state.coins, 35);
  assert.equal(buy.state.inventory.strawberryDaifuku, 1);
  assert.equal(buy.state.totalSpent, 15);
  assert.equal(JSON.stringify(state), snapshot, '原始状态不可变');
  state = buy.state;

  // 再买 30 币星光饼干 → 5 币
  buy = ShopCore.buySpecialTreat(state, 'honeyStarCookie');
  assert.equal(buy.ok, true);
  assert.equal(buy.coinsAfter, 5);
  state = buy.state;

  // 余额不足买 40 币彩虹马卡龙
  const poor = ShopCore.buySpecialTreat(state, 'rainbowMacaron');
  assert.equal(poor.ok, false);
  assert.equal(poor.reason, 'insufficient-coins');
  assert.equal(poor.coinsAfter, 5);
  assert.equal(poor.ownedAfter, 0);
  assert.equal(poor.state, state);

  // 非法 ID
  const invalid = ShopCore.buySpecialTreat(state, 'goldenMystery');
  assert.equal(invalid.ok, false);
  assert.equal(invalid.reason, 'invalid-treat');
  assert.equal(invalid.state, state);

  // 库存上限 9：已满 9 时拒绝且不扣币
  const almostFull = ShopCore.normalizeState({
    coins: 500,
    inventory: { strawberryDaifuku: 8 },
  });
  const toNine = ShopCore.buySpecialTreat(almostFull, 'strawberryDaifuku');
  assert.equal(toNine.ok, true);
  assert.equal(toNine.ownedAfter, 9);
  const fullState = toNine.state;
  const rejectedFull = ShopCore.buySpecialTreat(fullState, 'strawberryDaifuku');
  assert.equal(rejectedFull.ok, false);
  assert.equal(rejectedFull.reason, 'inventory-full');
  assert.equal(rejectedFull.coinsAfter, fullState.coins);
  assert.equal(rejectedFull.ownedAfter, 9);
  assert.equal(rejectedFull.state, fullState);

  // 购买保留运行期 lastRewardToken
  const withRuntimeToken = ShopCore.normalizeState({ coins: 100 });
  const focused = ShopCore.applyFocusCompletion(withRuntimeToken, {
    mode: 'focus',
    token: 'keep-me',
    totalMs: 25 * MINUTE,
  }).state;
  const boughtAfterFocus = ShopCore.buySpecialTreat(focused, 'strawberryDaifuku');
  assert.equal(boughtAfterFocus.ok, true);
  assert.equal(boughtAfterFocus.state.lastRewardToken, 'keep-me');
});

test('shop-core: consumeSpecialTreat 扣库存/空库存拒绝/保留运行期 token', () => {
  let state = ShopCore.normalizeState({
    coins: 20,
    inventory: { strawberryDaifuku: 2, honeyStarCookie: 1 },
  });
  const snapshot = JSON.stringify(state);

  const consume = ShopCore.consumeSpecialTreat(state, 'strawberryDaifuku');
  assert.equal(consume.ok, true);
  assert.equal(consume.ownedBefore, 2);
  assert.equal(consume.ownedAfter, 1);
  assert.equal(consume.coinsBefore, 20);
  assert.equal(consume.coinsAfter, 20);
  assert.equal(consume.state.inventory.strawberryDaifuku, 1);
  assert.equal(consume.state.inventory.honeyStarCookie, 1);
  assert.equal(JSON.stringify(state), snapshot);
  state = consume.state;

  const empty = ShopCore.consumeSpecialTreat(state, 'rainbowMacaron');
  assert.equal(empty.ok, false);
  assert.equal(empty.reason, 'empty');
  assert.equal(empty.state, state);

  const invalid = ShopCore.consumeSpecialTreat(state, 'nope');
  assert.equal(invalid.ok, false);
  assert.equal(invalid.reason, 'invalid-treat');
  assert.equal(invalid.state, state);

  const focused = ShopCore.applyFocusCompletion(ShopCore.createDefaultState(), {
    mode: 'focus',
    token: 'consume-token',
    totalMs: 25 * MINUTE,
  }).state;
  const withTreat = ShopCore.buySpecialTreat(focused, 'strawberryDaifuku');
  assert.equal(withTreat.state.lastRewardToken, 'consume-token');
  const consumedAfterFocus = ShopCore.consumeSpecialTreat(withTreat.state, 'strawberryDaifuku');
  assert.equal(consumedAfterFocus.ok, true);
  assert.equal(consumedAfterFocus.state.lastRewardToken, 'consume-token');
});

/* -------------------- 6. shop-storage 持久化 -------------------- */

test('shop-storage: 独立键 timeDemo.shop.v1、跨日不归零、剔除运行期字段与坏存储兜底', () => {
  assert.equal(ShopStorage.SHOP_STORAGE_KEY, SHOP_KEY);
  assert.equal(ShopStorage.STORAGE_KEY, SHOP_KEY);
  assert.equal(ShopStorage.SCHEMA_VERSION, 1);

  const storage = new MemoryStorage();
  assert.deepEqual(ShopStorage.loadShopState(storage), ShopCore.createDefaultState());
  assert.equal(ShopStorage.loadShopState(null).coins, 0);
  assert.equal(ShopStorage.loadShopState(undefined).coins, 0);
  assert.equal(ShopStorage.loadShopState({}).coins, 0);

  // 保存/读取往返；只写 timeDemo.shop.v1，不触碰其他键
  let state = ShopCore.createDefaultState();
  state = ShopCore.applyFocusCompletion(state, {
    mode: 'focus',
    token: 'day1',
    totalMs: 50 * MINUTE,
  }).state;
  state = ShopCore.buySpecialTreat(state, 'strawberryDaifuku').state;
  state = ShopCore.buySpecialTreat(state, 'honeyStarCookie').state;
  assert.equal(ShopStorage.saveShopState(storage, state), true);
  assert.equal(storage.getItem('timeDemo.pomodoro.v1'), null);
  assert.equal(storage.getItem('timeDemo.pet.v1'), null);
  assert.equal(storage.getItem('timeDemo.bond.v1'), null);
  const raw = JSON.parse(storage.getItem(SHOP_KEY));
  assert.deepEqual(Object.keys(raw), [
    'schemaVersion',
    'coins',
    'inventory',
    'totalEarned',
    'totalSpent',
    'recentRewardTokens',
  ]);
  assert.equal(Object.prototype.hasOwnProperty.call(raw, 'date'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(raw, 'lastRewardToken'), false);
  assert.equal(raw.coins, 62 - 15 - 30);
  assert.equal(raw.coins, 17);
  assert.equal(raw.inventory.strawberryDaifuku, 1);
  assert.equal(raw.inventory.honeyStarCookie, 1);
  assert.equal(raw.totalEarned, 62);
  assert.equal(raw.totalSpent, 45);

  // 模拟跨日：仅修改番茄钟快照的旧日期，再读 shop 数据保持不变、不归零
  storage.setItem(
    'timeDemo.pomodoro.v1',
    JSON.stringify({
      date: '2025-01-01',
      todayCompletedCount: 4,
      cycleCount: 4,
      soundEnabled: true,
      notificationsEnabled: false,
      durations: { focus: 25, shortBreak: 5, longBreak: 15 },
    })
  );
  const loadedNextDay = ShopStorage.loadShopState(storage);
  assert.equal(loadedNextDay.coins, 17);
  assert.equal(loadedNextDay.inventory.strawberryDaifuku, 1);
  assert.equal(loadedNextDay.inventory.honeyStarCookie, 1);
  assert.deepEqual(loadedNextDay, ShopCore.normalizeState(state));

  // 坏 JSON / 空白 / 非法结构安全回退默认值
  const badJson = new MemoryStorage({ [SHOP_KEY]: '{not valid json' });
  assert.deepEqual(ShopStorage.loadShopState(badJson), ShopCore.createDefaultState());
  const blank = new MemoryStorage({ [SHOP_KEY]: '   ' });
  assert.deepEqual(ShopStorage.loadShopState(blank), ShopCore.createDefaultState());
  const broken = new MemoryStorage({
    [SHOP_KEY]: JSON.stringify({
      schemaVersion: 0,
      coins: -50,
      inventory: { strawberryDaifuku: 99, honeyStarCookie: -2, bogus: 7 },
      totalEarned: 'x',
      totalSpent: Infinity,
      recentRewardTokens: ['   ', 'ok', 7, 'ok2'],
      lastRewardToken: 'leak',
      date: '2025-01-01',
    }),
  });
  const normalized = ShopStorage.loadShopState(broken);
  assert.equal(normalized.schemaVersion, 1);
  assert.equal(normalized.coins, 0);
  assert.equal(normalized.inventory.strawberryDaifuku, 9);
  assert.equal(normalized.inventory.honeyStarCookie, 0);
  assert.equal(Object.prototype.hasOwnProperty.call(normalized.inventory, 'bogus'), false);
  assert.equal(normalized.totalEarned, 0);
  assert.equal(normalized.totalSpent, 0);
  assert.deepEqual(Array.from(normalized.recentRewardTokens), ['ok', 'ok2']);
  assert.equal(normalized.lastRewardToken, undefined);
  assert.equal(Object.prototype.hasOwnProperty.call(normalized, 'date'), false);

  // storage 抛异常 / 缺失 / 写入抛错：零崩溃
  const blocked = new MemoryStorage();
  blocked.failGet = true;
  assert.deepEqual(ShopStorage.loadShopState(blocked), ShopCore.createDefaultState());
  assert.equal(ShopStorage.saveShopState(blocked, state), true);
  blocked.failSet = true;
  assert.equal(ShopStorage.saveShopState(blocked, state), false);
  assert.equal(ShopStorage.saveShopState(null, state), false);
  assert.equal(ShopStorage.saveShopState(undefined, state), false);
  assert.equal(ShopStorage.saveShopState({}, state), false);
});

/* -------------------- 7. EXTRA_TREATS 像素与 allowSignaturePreview / 彩虹粒子 -------------------- */

test('shop-core: EXTRA_TREATS 4 款 10×8 像素合规且不破坏既有 TREATS 4 键与 TREAT_BY_SPECIES', () => {
  assert.equal(Object.keys(Pixels.TREATS).length, 4);
  assert.deepEqual(Object.assign({}, Pixels.TREAT_BY_SPECIES), {
    cat: 'driedFish',
    dog: 'boneBiscuit',
    redPanda: 'bambooShoot',
    penguin: 'silverFish',
  });
  const extraIds = Object.keys(Pixels.EXTRA_TREATS);
  assert.deepEqual(extraIds, [
    'strawberryDaifuku',
    'honeyStarCookie',
    'rainbowMacaron',
    'royalBento',
  ]);
  assert.deepEqual(extraIds, Array.from(ShopCore.SPECIAL_TREAT_IDS));
  extraIds.forEach((id) => {
    const treat = Pixels.EXTRA_TREATS[id];
    assert.ok(Object.isFrozen(treat));
    assert.equal(treat.id, id);
    assert.match(treat.crumbColor, /^#[0-9A-Fa-f]{6}$/);
    assert.equal(treat.grid.length, Pixels.TREAT_HEIGHT);
    let inked = 0;
    treat.grid.forEach((row, rowIndex) => {
      assert.equal(row.length, Pixels.TREAT_WIDTH, `${id} row ${rowIndex}`);
      for (let col = 0; col < row.length; col += 1) {
        const ch = row[col];
        assert.ok(
          ch === '.' || Object.prototype.hasOwnProperty.call(treat.palette, ch),
          `${id}[${rowIndex}][${col}] unknown char ${ch}`
        );
        if (ch !== '.') inked += 1;
      }
    });
    assert.ok(inked > 24, `${id} substantial pixels`);
    assert.equal(treat.palette.k, '#5A392B');
    Object.keys(treat.palette).forEach((key) => {
      assert.match(treat.palette[key], /^#[0-9A-Fa-f]{6}$/);
      assert.notEqual(treat.palette[key].toUpperCase(), '#000000');
    });
    assert.equal(Pixels.getTreat(id), treat);
    // 与商店目录语义一致
    const catalog = ShopCore.getSpecialTreat(id);
    assert.equal(treat.name, catalog.name);
    assert.equal(treat.price, catalog.price);
    assert.equal(treat.affectionGain, catalog.affectionGain);
    assert.equal(treat.effect, catalog.effect);
  });
  assert.equal(Pixels.getTreat('driedFish'), Pixels.TREATS.driedFish);
  assert.equal(Pixels.getTreat('unknown'), null);
  assert.equal(Pixels.getTreat(''), null);
  assert.equal(Pixels.getTreat(null), null);

  // 普通零食吃饭碎屑颜色行为不变
  const normalState = Pixels.createPixelStageState({ stageWidth: 120, species: 'dog' });
  Pixels.triggerPixelReaction(normalState, 'eat', { treatId: 'boneBiscuit', domFly: true }, fixedRng(0.5));
  assert.equal(normalState.reaction.treat.id, 'boneBiscuit');
  assert.equal(normalState.reaction.treat.landX > 0, true);
});

test('shop-core: allowSignaturePreview 仅对带标记的调用放行 Lv.0 招牌动作，日常门槛不变', () => {
  const lv0 = Pixels.createPixelStageState({ stageWidth: 120, species: 'cat' });
  Pixels.triggerPixelReaction(lv0, 'signature', null, fixedRng(0.5));
  assert.equal(lv0.reaction.type, 'pet', '日常 Lv.0 3连摸仍降级');

  const preview = Pixels.createPixelStageState({ stageWidth: 120, species: 'cat' });
  preview.modifiers.levelIndex = 0;
  Pixels.triggerPixelReaction(
    preview,
    'signature',
    { allowSignaturePreview: true, durationMs: 1750 },
    fixedRng(0.5)
  );
  assert.equal(preview.reaction.type, 'signature');
  assert.equal(preview.reaction.duration, 1.75);
  Pixels.stepPixelStage(preview, 50, fixedRng(0.5));
  assert.ok(preview.pose === 'sig1' || preview.pose === 'sig2');

  // 低等级 heartPose / parade 默认门槛仍保持不变
  const hp2 = Pixels.createPixelStageState({ stageWidth: 120 });
  hp2.modifiers.levelIndex = 2;
  Pixels.triggerPixelReaction(hp2, 'heartPose', null, fixedRng(0.5));
  assert.equal(hp2.reaction.type, 'pet');
  const pa3 = Pixels.createPixelStageState({ stageWidth: 120 });
  pa3.modifiers.levelIndex = 3;
  Pixels.triggerPixelReaction(pa3, 'parade', null, fixedRng(0.5));
  assert.equal(pa3.reaction.type, 'celebrate');

  // 特殊零食特效预览：低等级也可触发 heartPose 并生成彩虹粒子着色
  const rainbow = Pixels.createPixelStageState({ stageWidth: 120, species: 'redPanda' });
  rainbow.modifiers.levelIndex = 0;
  Pixels.triggerPixelReaction(
    rainbow,
    'heartPose',
    { allowReactionPreview: true, fx: 'rainbowRain', durationMs: 1600 },
    fixedRng(0.5)
  );
  assert.equal(rainbow.reaction.type, 'heartPose');
  const stars = rainbow.particles.filter((p) => p.kind === 'star');
  const hearts = rainbow.particles.filter((p) => p.kind === 'bigHeart');
  const confetti = rainbow.particles.filter((p) => p.kind === 'confetti');
  assert.ok(stars.length >= 1 && hearts.length >= 1 && confetti.length >= 1);
  assert.ok(stars.some((p) => p.color !== '#F6C453'), 'rainbow star uses custom color');
  assert.ok(stars.length + hearts.length + confetti.length <= 28, 'particle pool cap <= 28');
  assert.ok(rainbow.particles.length <= 28);

  // reduced-motion 下 fx 不生成任何粒子
  const reduced = Pixels.createPixelStageState({
    stageWidth: 120,
    species: 'cat',
    reducedMotion: true,
  });
  Pixels.triggerPixelReaction(
    reduced,
    'celebrate',
    { allowReactionPreview: true, fx: 'goldenFeast' },
    fixedRng(0.5)
  );
  assert.equal(reduced.particles.length, 0);
});

/* -------------------- 8. bond-core.applySpecialFeed -------------------- */

test('shop-core: bond-core.applySpecialFeed 数值/冷却/上限/不可变与 5 键存储结构', () => {
  const base = BondCore.createDefaultState();
  const snapshot = JSON.stringify(base);
  const result = BondCore.applySpecialFeed(base, {
    treatId: 'honeyStarCookie',
    treatName: '蜂蜜星光饼干',
    affectionGain: 18,
    atMs: 5000,
  });
  assert.equal(result.ok, true);
  assert.equal(result.reason, 'ok');
  assert.equal(result.petId, 'cat');
  assert.equal(result.treatId, 'honeyStarCookie');
  assert.equal(result.treatName, '蜂蜜星光饼干');
  assert.equal(result.gainedAffection, 18);
  assert.equal(result.affectionBefore, 0);
  assert.equal(result.affectionAfter, 18);
  assert.equal(result.levelIndexBefore, 0);
  assert.equal(result.levelIndexAfter, 1, '18 恰好触发熟悉');
  assert.equal(result.leveledUp, true);
  assert.equal(result.gainedTreats, 0);
  assert.equal(result.treatsBefore, 3);
  assert.equal(result.treatsAfter, 3, '特殊零食不消耗普通零食袋');
  assert.equal(result.state.treats, 3);
  assert.equal(result.state.lastFedAt, 5000);
  assert.equal(result.state.pets.cat.affection, 18);
  assert.equal(result.state.pets.cat.fedCount, 1);
  assert.deepEqual(Object.keys(BondCore.serializeState(result.state)), [
    'schemaVersion',
    'treats',
    'activePetId',
    'lastFedAt',
    'pets',
  ]);
  assert.equal(JSON.stringify(base), snapshot, '原始 bond 状态不可变');
  assert.equal(BondCore.applyFeed(base, { atMs: 1000 }).ok, true, '普通投喂仍正常');

  // 共享 1000ms 冷却：999ms 拒绝、1000ms 通过；冷却拒绝不更新状态
  const atSame = BondCore.applySpecialFeed(result.state, {
    treatId: 'royalBento',
    treatName: '黄金豪华便当',
    affectionGain: 30,
    atMs: 5000,
  });
  assert.equal(atSame.ok, false);
  assert.equal(atSame.reason, 'cooldown');
  assert.equal(atSame.cooldownRemainingMs, 1000);
  assert.equal(atSame.state, result.state);
  const at999 = BondCore.applySpecialFeed(result.state, {
    treatId: 'royalBento',
    treatName: '黄金豪华便当',
    affectionGain: 30,
    atMs: 5999,
  });
  assert.equal(at999.ok, false);
  assert.equal(at999.reason, 'cooldown');
  assert.equal(at999.cooldownRemainingMs, 1);
  const at1000 = BondCore.applySpecialFeed(result.state, {
    treatId: 'royalBento',
    treatName: '黄金豪华便当',
    affectionGain: 30,
    atMs: 6000,
  });
  assert.equal(at1000.ok, true);
  assert.equal(at1000.affectionAfter, 48);
  assert.equal(at1000.state.pets.cat.fedCount, 2);
  assert.equal(at1000.levelIndexAfter, 1);
  assert.equal(at1000.leveledUp, false);

  // 与普通投喂共享冷却
  const ordinary = BondCore.applyFeed(BondCore.createDefaultState(), { atMs: 10000 });
  assert.equal(ordinary.ok, true);
  const specialBlocked = BondCore.applySpecialFeed(ordinary.state, {
    treatId: 'strawberryDaifuku',
    treatName: '草莓奶油大福',
    affectionGain: 12,
    atMs: 10500,
  });
  assert.equal(specialBlocked.ok, false);
  assert.equal(specialBlocked.reason, 'cooldown');

  // affectionGain 校验 [1, 50] 整数
  [0, -1, 51, 100, 12.5, NaN, Infinity, '18', null, undefined].forEach((gain) => {
    const res = BondCore.applySpecialFeed(base, {
      treatId: 'honeyStarCookie',
      treatName: '蜂蜜星光饼干',
      affectionGain: gain,
      atMs: 5000,
    });
    assert.equal(res.ok, false, `gain=${String(gain)}`);
    assert.equal(res.reason, 'invalid-affection');
    assert.equal(res.state, base);
  });

  // 非法 treatId / atMs
  assert.equal(
    BondCore.applySpecialFeed(base, { treatId: '', treatName: 'x', affectionGain: 10, atMs: 1 }).reason,
    'invalid-treat'
  );
  assert.equal(
    BondCore.applySpecialFeed(base, { treatId: 'x', treatName: 'x', affectionGain: 10, atMs: NaN }).reason,
    'invalid-time'
  );

  // 上限 999 封顶、运行期 token 保留
  const focused = BondCore.applyFocusCompletion(BondCore.createDefaultState(), {
    mode: 'focus',
    token: 'bond-keep',
  }).state;
  const cappedBase = {
    schemaVersion: 1,
    treats: 4,
    activePetId: 'cat',
    lastFedAt: 0,
    pets: { cat: { affection: 990, fedCount: 0, focusCompletedCount: 0 } },
  };
  const capped = BondCore.applySpecialFeed(cappedBase, {
    treatId: 'royalBento',
    treatName: '黄金豪华便当',
    affectionGain: 30,
    atMs: 1000,
  });
  assert.equal(capped.ok, true);
  assert.equal(capped.affectionAfter, 999);
  assert.equal(capped.gainedAffection, 9);
  const withToken = BondCore.applySpecialFeed(focused, {
    treatId: 'strawberryDaifuku',
    treatName: '草莓奶油大福',
    affectionGain: 12,
    atMs: 1000,
  });
  assert.equal(withToken.ok, true);
  assert.equal(withToken.state.lastRewardToken, 'bond-keep');
  assert.equal(
    Object.prototype.hasOwnProperty.call(BondCore.serializeState(withToken.state), 'lastRewardToken'),
    false
  );
});

/* -------------------- 9. 视图层 Node 无 DOM 冒烟与音频 6 键保护 -------------------- */

test('shop-core: shop-view / bond-view Node 无 DOM 安全冒烟，音频仍保持 6 键导出', async () => {
  assert.equal(typeof document, 'undefined');
  assert.ok(Object.isFrozen(ShopView));
  assert.equal(typeof ShopView.onFocusCompleted, 'function');
  assert.equal(typeof ShopView.getView, 'function');
  assert.equal(typeof ShopView.openShop, 'function');
  assert.equal(typeof ShopView.closeShop, 'function');
  assert.equal(ShopView.openShop(), false);
  assert.equal(ShopView.closeShop(), false);

  const initial = ShopView.getView('cat');
  assert.equal(initial.coins, 0);
  assert.equal(initial.totalSpecial, 0);
  assert.equal(initial.treatCatalog.length, 4);
  assert.equal(initial.treatCatalog[0].id, 'strawberryDaifuku');

  const ok = ShopView.onFocusCompleted({
    mode: 'focus',
    token: 'node-shop-1',
    atMs: 1000,
    totalMs: 25 * MINUTE,
    soundEnabled: false,
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.gainedCoins, 30);
  assert.equal(ShopView.getView('cat').coins, 30);

  const dup = ShopView.onFocusCompleted({
    mode: 'focus',
    token: 'node-shop-1',
    atMs: 2000,
    totalMs: 25 * MINUTE,
    soundEnabled: false,
  });
  assert.equal(dup.ok, false);
  assert.equal(dup.reason, 'duplicate-token');
  assert.equal(ShopView.getView('cat').coins, 30);

  const breakResult = ShopView.onFocusCompleted({
    mode: 'shortBreak',
    token: 'node-break-1',
    atMs: 3000,
    totalMs: 5 * MINUTE,
  });
  assert.equal(breakResult.ok, false);
  assert.equal(breakResult.reason, 'invalid-mode');
  assert.equal(breakResult.gainedCoins, 0);

  const badDuration = ShopView.onFocusCompleted({
    mode: 'focus',
    token: 'node-bad-dur',
    atMs: 4000,
    totalMs: 500,
  });
  assert.equal(badDuration.ok, false);
  assert.equal(badDuration.reason, 'invalid-duration');
  assert.equal(badDuration.gainedCoins, 0);

  // bond-view Node 安全桩
  assert.equal(typeof BondView.feedSpecialTreat, 'function');
  const bondStub = BondView.feedSpecialTreat({ treatId: 'strawberryDaifuku' });
  assert.equal(bondStub.ok, false);
  assert.equal(bondStub.reason, 'unavailable');

  // pet-view Node 无 DOM 安全
  assert.equal(PetView.drawTreatLayer, undefined);
  assert.equal(typeof PetView.triggerReaction, 'function');
  assert.equal(PetView.triggerReaction('eat', { treatId: 'strawberryDaifuku' }), false);

  // 音频导出严格 6 键；新 variant 在 Node 下安全返回 Promise<false>
  assert.deepEqual(Object.keys(Audio), [
    'unlockAudio',
    'playCompletionChime',
    'isNotificationSupported',
    'sendBrowserNotification',
    'playTreatFeedback',
    'playLevelUpCheer',
  ]);
  for (const variant of ['shopBuy', 'coinGain', 'specialMagic', 'specialFeast']) {
    const promise = Audio.playTreatFeedback({ variant: variant });
    assert.ok(promise instanceof Promise);
    assert.equal(await promise, false);
  }
  assert.equal(await Audio.playTreatFeedback({ variant: 'bogus' }), false);
});

/* -------------------- 10. 特殊零食特效与整体联动烟雾校验 -------------------- */

test('shop-core: 4 款特殊零食喂食互不影响、各特效像素反应与状态可跑通（Node 纯核心）', () => {
  const effects = ['doubleHeart', 'signature', 'rainbowRain', 'goldenFeast'];
  ShopCore.SPECIAL_TREAT_IDS.forEach((id, index) => {
    const treat = ShopCore.getSpecialTreat(id);
    assert.equal(treat.effect, effects[index]);
    const state = Pixels.createPixelStageState({ stageWidth: 120, species: SPECIES[index] });
    state.modifiers.levelIndex = 0;
    Pixels.triggerPixelReaction(
      state,
      'celebrate',
      {
        allowSignaturePreview: true,
        allowReactionPreview: true,
        fx: treat.effect,
        durationMs: 1200,
      },
      fixedRng(0.5)
    );
    assert.ok(state.particles.length > 0, `${id} should emit fx particles`);
    assert.ok(state.particles.length <= 28);
    assert.ok(state.particles.every((p) => typeof p.color === 'string' && p.color.length === 7));
  });
});
