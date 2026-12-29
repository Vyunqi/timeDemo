'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

const Core = require('../src/bond-core.js');
const BondStorage = require('../src/bond-storage.js');
const Audio = require('../src/audio.js');

class MemoryStorage {
  constructor(initial) {
    this.store = new Map();
    if (initial && typeof initial === 'object') {
      Object.keys(initial).forEach((key) => {
        this.store.set(key, String(initial[key]));
      });
    }
    this.failGet = false;
    this.failSet = false;
    this.getItemCalls = 0;
    this.setItemCalls = 0;
  }

  getItem(key) {
    this.getItemCalls += 1;
    if (this.failGet) {
      throw new Error('getItem blocked');
    }
    return this.store.has(key) ? this.store.get(key) : null;
  }

  setItem(key, value) {
    this.setItemCalls += 1;
    if (this.failSet) {
      throw new Error('setItem blocked');
    }
    this.store.set(key, String(value));
  }

  removeItem(key) {
    this.store.delete(key);
  }

  clear() {
    this.store.clear();
  }
}

const BOND_KEY = 'timeDemo.bond.v1';

function makeState(patch) {
  const base = Core.createDefaultState();
  const merged = Object.assign({}, base, patch || {});
  if (!Object.prototype.hasOwnProperty.call(patch || {}, 'pets')) {
    merged.pets = base.pets;
  }
  return Core.normalizeState(merged);
}

function stateWithPet({ species = 'cat', affection = 0, treats = 3, lastFedAt = 0, pets = null } = {}) {
  const buckets = pets || {};
  if (!pets) {
    buckets[species] = {
      affection: affection,
      fedCount: 0,
      focusCompletedCount: 0,
    };
  }
  return Core.normalizeState({
    schemaVersion: 1,
    treats: treats,
    activePetId: species,
    lastFedAt: lastFedAt,
    pets: buckets,
  });
}

function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) {
    return value;
  }
  Object.freeze(value);
  Object.keys(value).forEach((key) => {
    deepFreeze(value[key]);
  });
  return value;
}

/* -------------------- 常量与冻结表 -------------------- */

test('bond-core 导出常量精确符合蓝图冻结值', () => {
  assert.equal(Core.BOND_SCHEMA_VERSION, 1);
  assert.equal(Core.BOND_STORAGE_KEY, 'timeDemo.bond.v1');
  assert.equal(Core.DEFAULT_PET_ID, 'cat');
  assert.equal(Core.INITIAL_TREATS, 3);
  assert.equal(Core.TREAT_CAP, 9);
  assert.equal(Core.FOCUS_TREAT_GAIN, 1);
  assert.equal(Core.FOCUS_AFFECTION_GAIN, 4);
  assert.equal(Core.FEED_AFFECTION_GAIN, 6);
  assert.equal(Core.FEED_COOLDOWN_MS, 1000);
  assert.equal(Core.MAX_AFFECTION, 999);
  assert.equal(Core.MAX_PET_BUCKETS, 8);
  assert.equal(Core.PET_ID_PATTERN instanceof RegExp, true);
  assert.deepEqual(Array.from(Core.PET_IDS), ['cat', 'dog', 'redPanda', 'penguin']);
  assert.deepEqual(
    Object.assign({}, Core.TREAT_NAMES),
    { cat: '小鱼干', dog: '骨头饼干', redPanda: '脆竹笋', penguin: '小银鱼' }
  );
  assert.deepEqual(
    Object.assign({}, Core.TREAT_IDS),
    { cat: 'driedFish', dog: 'boneBiscuit', redPanda: 'bambooShoot', penguin: 'silverFish' }
  );
  assert.equal(Core.getTreatName('cat'), '小鱼干');
  assert.equal(Core.getTreatName('dog'), '骨头饼干');
  assert.equal(Core.getTreatName('redPanda'), '脆竹笋');
  assert.equal(Core.getTreatName('penguin'), '小银鱼');
  assert.equal(Core.getTreatName('unknown'), '小鱼干');
  assert.equal(Core.getTreatId('redPanda'), 'bambooShoot');
  assert.equal(Core.getTreatId(null), 'driedFish');

  // 5 档等级表冻结且阈值精确
  assert.equal(Core.LEVELS.length, 5);
  assert.ok(Object.isFrozen(Core.LEVELS));
  const expectedLevels = [
    [0, 'stranger', '初识', 0],
    [1, 'familiar', '熟悉', 18],
    [2, 'close', '亲密', 50],
    [3, 'bestFriend', '挚友', 100],
    [4, 'soulmate', '灵魂伴侣', 180],
  ];
  expectedLevels.forEach(([index, id, name, threshold]) => {
    const level = Core.LEVELS[index];
    assert.ok(Object.isFrozen(level));
    assert.ok(Object.isFrozen(level.modifiers));
    assert.ok(Object.isFrozen(level.modifiers.accessories));
    assert.ok(Object.isFrozen(level.behaviors));
    assert.equal(level.index, index);
    assert.equal(level.id, id);
    assert.equal(level.name, name);
    assert.equal(level.threshold, threshold);
  });
});

test('createDefaultState 初始结构与蓝图 Schema 完全一致', () => {
  const state = Core.createDefaultState();
  assert.deepEqual(state, {
    schemaVersion: 1,
    treats: 3,
    activePetId: 'cat',
    lastFedAt: 0,
    pets: {
      cat: { affection: 0, fedCount: 0, focusCompletedCount: 0 },
    },
  });
  assert.equal(Object.prototype.hasOwnProperty.call(state, 'lastRewardToken'), false);
  // 每次返回全新对象，互不共享引用
  const second = Core.createDefaultState();
  assert.notEqual(state, second);
  assert.notEqual(state.pets, second.pets);
  assert.notEqual(state.pets.cat, second.pets.cat);
  state.pets.cat.affection = 99;
  assert.equal(second.pets.cat.affection, 0);
});

/* -------------------- 归一化 -------------------- */

test('normalizeState 对非法数据、缺失字段与越界值安全归一化', () => {
  assert.deepEqual(Core.normalizeState(null), Core.createDefaultState());
  assert.deepEqual(Core.normalizeState(undefined), Core.createDefaultState());
  assert.deepEqual(Core.normalizeState('text'), Core.createDefaultState());
  assert.deepEqual(Core.normalizeState([]), Core.createDefaultState());
  assert.deepEqual(Core.normalizeState(123), Core.createDefaultState());
  assert.deepEqual(Core.normalizeState({}), Core.createDefaultState());

  // schemaVersion 非正整数回退 1，正整数保留
  assert.equal(Core.normalizeState({ schemaVersion: 0 }).schemaVersion, 1);
  assert.equal(Core.normalizeState({ schemaVersion: -3 }).schemaVersion, 1);
  assert.equal(Core.normalizeState({ schemaVersion: 1.5 }).schemaVersion, 1);
  assert.equal(Core.normalizeState({ schemaVersion: '1' }).schemaVersion, 1);
  assert.equal(Core.normalizeState({ schemaVersion: 2 }).schemaVersion, 2);

  // treats 取整钳制 [0, 9]，缺失/非法默认 3
  assert.equal(Core.normalizeState({ treats: 12 }).treats, 9);
  assert.equal(Core.normalizeState({ treats: 99 }).treats, 9);
  assert.equal(Core.normalizeState({ treats: -3 }).treats, 0);
  assert.equal(Core.normalizeState({ treats: 4.9 }).treats, 4);
  assert.equal(Core.normalizeState({ treats: 0 }).treats, 0);
  assert.equal(Core.normalizeState({ treats: null }).treats, 3);
  assert.equal(Core.normalizeState({ treats: '4' }).treats, 3);
  assert.equal(Core.normalizeState({ treats: NaN }).treats, 3);
  assert.equal(Core.normalizeState({}).treats, 3);

  // activePetId 正则校验（必须允许驼峰 redPanda）
  assert.equal(Core.normalizeState({ activePetId: 'redPanda' }).activePetId, 'redPanda');
  assert.equal(Core.normalizeState({ activePetId: 'RedPanda' }).activePetId, 'cat');
  assert.equal(Core.normalizeState({ activePetId: 'red panda' }).activePetId, 'cat');
  assert.equal(Core.normalizeState({ activePetId: '1cat' }).activePetId, 'cat');
  assert.equal(Core.normalizeState({ activePetId: 'a'.repeat(24) }).activePetId, 'a'.repeat(24));
  assert.equal(Core.normalizeState({ activePetId: 'a'.repeat(25) }).activePetId, 'cat');

  // lastFedAt 非负有限整数，非法回退 0
  assert.equal(Core.normalizeState({ lastFedAt: 1234 }).lastFedAt, 1234);
  assert.equal(Core.normalizeState({ lastFedAt: 0 }).lastFedAt, 0);
  assert.equal(Core.normalizeState({ lastFedAt: -1 }).lastFedAt, 0);
  assert.equal(Core.normalizeState({ lastFedAt: 1.5 }).lastFedAt, 0);
  assert.equal(Core.normalizeState({ lastFedAt: '100' }).lastFedAt, 0);
  assert.equal(Core.normalizeState({ lastFedAt: Infinity }).lastFedAt, 0);
  assert.equal(Core.normalizeState({ lastFedAt: NaN }).lastFedAt, 0);

  // 宠物桶：键白名单、字段钳制、驼峰保留、非法键丢弃
  const normalized = Core.normalizeState({
    activePetId: 'redPanda',
    treats: 2,
    lastFedAt: 50,
    pets: {
      redPanda: { affection: 1200, fedCount: 3.8, focusCompletedCount: -4 },
      cat: { affection: 12.9, fedCount: 2, focusCompletedCount: 1 },
      BAD: { affection: 10 },
      '1dog': { affection: 10 },
      dog: 'not-an-object',
    },
  });
  assert.deepEqual(normalized, {
    schemaVersion: 1,
    treats: 2,
    activePetId: 'redPanda',
    lastFedAt: 50,
    pets: {
      redPanda: { affection: 999, fedCount: 3, focusCompletedCount: 0 },
      cat: { affection: 12, fedCount: 2, focusCompletedCount: 1 },
      dog: { affection: 0, fedCount: 0, focusCompletedCount: 0 },
    },
  });

  // 桶上限 8 个，防止脏数据膨胀；activePetId 桶保证存在
  const manyPets = {};
  const keys = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9', 'p10'];
  keys.forEach((key, index) => {
    manyPets[key] = { affection: index, fedCount: 0, focusCompletedCount: 0 };
  });
  const capped = Core.normalizeState({ activePetId: 'p1', pets: manyPets });
  assert.equal(Object.keys(capped.pets).length, 8);
  assert.deepEqual(Object.keys(capped.pets), ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8']);
  assert.equal(capped.pets.p1.affection, 0);
  assert.equal(capped.pets.p8.affection, 7);

  const cappedWithMissingActive = Core.normalizeState({ activePetId: 'zebra', pets: manyPets });
  assert.equal(Object.keys(cappedWithMissingActive.pets).length, 8);
  assert.equal(cappedWithMissingActive.pets.zebra.affection, 0);
  assert.equal(Object.prototype.hasOwnProperty.call(cappedWithMissingActive.pets, 'p8'), false);
});

test('lastRewardToken 仅存运行期内存，归一化与序列化均剔除', () => {
  const raw = Object.assign({}, Core.createDefaultState(), { lastRewardToken: 'leaked' });
  const normalized = Core.normalizeState(raw);
  assert.equal(Object.prototype.hasOwnProperty.call(normalized, 'lastRewardToken'), false);
  assert.equal(normalized.lastRewardToken, undefined);

  const focused = Core.applyFocusCompletion(Core.createDefaultState(), {
    mode: 'focus',
    token: 'c1',
    atMs: 1000,
  });
  assert.equal(focused.ok, true);
  assert.equal(focused.state.lastRewardToken, 'c1');
  assert.equal(focused.state.pets.cat.affection, 4);

  const serialized = Core.serializeState(focused.state);
  assert.equal(Object.prototype.hasOwnProperty.call(serialized, 'lastRewardToken'), false);
  assert.equal(JSON.stringify(serialized).includes('lastRewardToken'), false);
  assert.deepEqual(serialized, {
    schemaVersion: 1,
    treats: 4,
    activePetId: 'cat',
    lastFedAt: 0,
    pets: {
      cat: { affection: 4, fedCount: 0, focusCompletedCount: 1 },
    },
  });

  // 归一化后的状态不再保留旧 token
  const reNormalized = Core.normalizeState(focused.state);
  assert.equal(Object.prototype.hasOwnProperty.call(reNormalized, 'lastRewardToken'), false);
});

/* -------------------- 专注奖励与零奖励红线 -------------------- */

test('自然专注完成：+1 零食、+4 好感、记录专注次数且不可变更新', () => {
  const state = Core.createDefaultState();
  const snapshot = JSON.stringify(state);
  const result = Core.applyFocusCompletion(state, {
    mode: 'focus',
    token: 'c1',
    atMs: 1700000000000,
  });

  assert.equal(result.ok, true);
  assert.equal(result.reason, 'ok');
  assert.equal(result.petId, 'cat');
  assert.equal(result.treatName, '小鱼干');
  assert.equal(result.gainedTreats, 1);
  assert.equal(result.gainedAffection, 4);
  assert.equal(result.treatsBefore, 3);
  assert.equal(result.treatsAfter, 4);
  assert.equal(result.treatsCapped, false);
  assert.equal(result.affectionBefore, 0);
  assert.equal(result.affectionAfter, 4);
  assert.equal(result.levelBefore.index, 0);
  assert.equal(result.levelAfter.index, 0);
  assert.equal(result.leveledUp, false);
  assert.equal(result.atMs, 1700000000000);
  assert.deepEqual(result.modifiers, {
    tier: 0,
    accessories: [],
    aura: 'none',
    actionBoost: 1,
    levelIndex: 0,
  });

  assert.equal(result.state.treats, 4);
  assert.deepEqual(result.state.pets.cat, {
    affection: 4,
    fedCount: 0,
    focusCompletedCount: 1,
  });
  assert.equal(result.state.lastRewardToken, 'c1');

  // 不可变更新：原状态完全未被修改，嵌套引用重新创建
  assert.equal(JSON.stringify(state), snapshot);
  assert.notEqual(result.state, state);
  assert.notEqual(result.state.pets, state.pets);
  assert.notEqual(result.state.pets.cat, state.pets.cat);
});

test('满袋完成专注：treats=9 不溢出但好感照常 +4；8→9 正常 +1', () => {
  const cappedState = stateWithPet({ affection: 16, treats: 9 });
  const capped = Core.applyFocusCompletion(cappedState, { mode: 'focus', token: 'c-full' });
  assert.equal(capped.ok, true);
  assert.equal(capped.treatsBefore, 9);
  assert.equal(capped.treatsAfter, 9);
  assert.equal(capped.gainedTreats, 0);
  assert.equal(capped.treatsCapped, true);
  assert.equal(capped.gainedAffection, 4);
  assert.equal(capped.affectionAfter, 20);
  assert.equal(capped.state.treats, 9);
  assert.equal(capped.state.pets.cat.affection, 20);
  assert.equal(capped.state.pets.cat.focusCompletedCount, 1);
  assert.equal(capped.leveledUp, true); // 16→20 跨过 18 熟悉

  const nearFull = Core.applyFocusCompletion(stateWithPet({ treats: 8 }), {
    mode: 'focus',
    token: 'c-8to9',
  });
  assert.equal(nearFull.gainedTreats, 1);
  assert.equal(nearFull.treatsAfter, 9);
  assert.equal(nearFull.treatsCapped, false);
});

test('好感度硬上限 999：封顶不再增长、进度保持满级且不再升级', () => {
  const state = stateWithPet({ affection: 997, treats: 0 });
  const result = Core.applyFocusCompletion(state, { mode: 'focus', token: 'c-cap' });
  assert.equal(result.ok, true);
  assert.equal(result.affectionAfter, 999);
  assert.equal(result.gainedAffection, 2);
  assert.equal(result.levelIndexBefore, 4);
  assert.equal(result.levelIndexAfter, 4);
  assert.equal(result.leveledUp, false);
  assert.equal(result.treatsAfter, 1);
  assert.equal(Core.getProgress(999).isMax, true);
  assert.equal(Core.getProgress(999).text, '180 · MAX');
});

test('零奖励红线：非 focus 模式（shortBreak / longBreak / skip / 非法值）严格不发奖', () => {
  const state = stateWithPet({ affection: 12, treats: 4, lastFedAt: 100 });
  const snapshot = JSON.stringify(state);
  const invalidModes = [
    'shortBreak',
    'longBreak',
    'skip',
    '',
    'Focus',
    'focus ',
    null,
    undefined,
    0,
    {},
  ];
  invalidModes.forEach((mode) => {
    const result = Core.applyFocusCompletion(state, { mode: mode, token: 'c-any', atMs: 999 });
    assert.equal(result.ok, false, `mode=${String(mode)} 应拒绝`);
    assert.equal(result.reason, 'invalid-mode');
    assert.equal(result.gainedTreats, 0);
    assert.equal(result.gainedAffection, 0);
    assert.equal(result.treatsBefore, 4);
    assert.equal(result.treatsAfter, 4);
    assert.equal(result.affectionBefore, 12);
    assert.equal(result.affectionAfter, 12);
    assert.equal(result.leveledUp, false);
    assert.equal(result.state, state);
    assert.equal(JSON.stringify(state), snapshot);
  });
  assert.equal(Core.applyFocusCompletion(state, null).ok, false);
  assert.equal(Core.applyFocusCompletion(state, undefined).reason, 'invalid-mode');
});

test('空 token 或非字符串 token 严格零奖励', () => {
  const state = Core.createDefaultState();
  const snapshot = JSON.stringify(state);
  const badTokens = ['', '   ', '\n\t', null, undefined, 0, 1, true, {}, []];
  badTokens.forEach((token) => {
    const result = Core.applyFocusCompletion(state, { mode: 'focus', token: token, atMs: 1 });
    assert.equal(result.ok, false, `token=${String(token)} 应拒绝`);
    assert.equal(result.reason, 'empty-token');
    assert.equal(result.gainedTreats, 0);
    assert.equal(result.gainedAffection, 0);
    assert.equal(result.state, state);
    assert.equal(state.pets.cat.affection, 0);
    assert.equal(state.treats, 3);
    assert.equal(JSON.stringify(state), snapshot);
  });
});

test('重复 token 严格零奖励；不同 token 正常发奖；token 跨投喂/切宠仍防重复', () => {
  const first = Core.applyFocusCompletion(Core.createDefaultState(), {
    mode: 'focus',
    token: 'c1',
    atMs: 1000,
  });
  assert.equal(first.ok, true);
  const stateAfterFirst = first.state;

  const duplicate = Core.applyFocusCompletion(stateAfterFirst, {
    mode: 'focus',
    token: 'c1',
    atMs: 2000,
  });
  assert.equal(duplicate.ok, false);
  assert.equal(duplicate.reason, 'duplicate-token');
  assert.equal(duplicate.gainedTreats, 0);
  assert.equal(duplicate.gainedAffection, 0);
  assert.equal(duplicate.state, stateAfterFirst);
  assert.equal(stateAfterFirst.pets.cat.affection, 4);
  assert.equal(stateAfterFirst.treats, 4);

  const second = Core.applyFocusCompletion(stateAfterFirst, {
    mode: 'focus',
    token: 'c2',
    atMs: 2000,
  });
  assert.equal(second.ok, true);
  assert.equal(second.state.pets.cat.affection, 8);
  assert.equal(second.state.treats, 5);
  assert.equal(second.state.lastRewardToken, 'c2');

  // 投喂后 token 仍保留在运行期内存中
  const fed = Core.applyFeed(second.state, { atMs: 3000 });
  assert.equal(fed.ok, true);
  assert.equal(fed.state.lastRewardToken, 'c2');
  assert.equal(fed.state.pets.cat.affection, 14);
  const dupAfterFeed = Core.applyFocusCompletion(fed.state, {
    mode: 'focus',
    token: 'c2',
    atMs: 4000,
  });
  assert.equal(dupAfterFeed.ok, false);
  assert.equal(dupAfterFeed.reason, 'duplicate-token');
  assert.equal(dupAfterFeed.state, fed.state);

  // 切换宠物后 token 仍保留
  const switched = Core.setActivePet(second.state, 'dog');
  assert.equal(switched.ok, true);
  assert.equal(switched.state.lastRewardToken, 'c2');
  const dupAfterSwitch = Core.applyFocusCompletion(switched.state, {
    mode: 'focus',
    token: 'c2',
    atMs: 4000,
  });
  assert.equal(dupAfterSwitch.ok, false);
  assert.equal(dupAfterSwitch.reason, 'duplicate-token');

  // 模拟刷新（反序列化剔除 token）后，新运行期 token 不再冲突
  const reloaded = Core.normalizeState(second.state);
  assert.equal(reloaded.lastRewardToken, undefined);
  const afterReload = Core.applyFocusCompletion(reloaded, {
    mode: 'focus',
    token: 'c2',
    atMs: 5000,
  });
  assert.equal(afterReload.ok, true);
});

/* -------------------- 投喂与冷却 -------------------- */

test('投喂：消耗 1 份零食、当前宠物好感 +6、fedCount +1 且不可变更新', () => {
  const state = Core.createDefaultState();
  const snapshot = JSON.stringify(state);
  const result = Core.applyFeed(state, { atMs: 5000 });

  assert.equal(result.ok, true);
  assert.equal(result.reason, 'ok');
  assert.equal(result.petId, 'cat');
  assert.equal(result.treatName, '小鱼干');
  assert.equal(result.treatsBefore, 3);
  assert.equal(result.treatsAfter, 2);
  assert.equal(result.treatsConsumed, 1);
  assert.equal(result.gainedAffection, 6);
  assert.equal(result.affectionBefore, 0);
  assert.equal(result.affectionAfter, 6);
  assert.equal(result.levelBefore.index, 0);
  assert.equal(result.levelAfter.index, 0);
  assert.equal(result.leveledUp, false);
  assert.equal(result.cooldownRemainingMs, 1000);

  assert.equal(result.state.treats, 2);
  assert.equal(result.state.lastFedAt, 5000);
  assert.deepEqual(result.state.pets.cat, {
    affection: 6,
    fedCount: 1,
    focusCompletedCount: 0,
  });
  assert.equal(JSON.stringify(state), snapshot);
  assert.notEqual(result.state, state);
});

test('库存为 0 时投喂拒绝（empty），不改变状态且不产生负数', () => {
  const emptyState = stateWithPet({ treats: 0, affection: 12 });
  const snapshot = JSON.stringify(emptyState);
  const result = Core.applyFeed(emptyState, { atMs: 9000 });
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'empty');
  assert.equal(result.treatsBefore, 0);
  assert.equal(result.treatsAfter, 0);
  assert.equal(result.gainedAffection, 0);
  assert.equal(result.affectionBefore, 12);
  assert.equal(result.affectionAfter, 12);
  assert.equal(result.state, emptyState);
  assert.equal(JSON.stringify(emptyState), snapshot);

  const negativeNormalized = Core.normalizeState({ treats: -9 });
  assert.equal(negativeNormalized.treats, 0);
  assert.equal(Core.applyFeed(negativeNormalized, { atMs: 1 }).reason, 'empty');
});

test('投喂冷却：999ms 拒绝、1000ms 通过；冷却内拒绝不扣零食不加好感', () => {
  const base = Core.createDefaultState();
  const first = Core.applyFeed(base, { atMs: 10000 });
  assert.equal(first.ok, true);
  assert.equal(first.state.lastFedAt, 10000);

  const atSame = Core.applyFeed(first.state, { atMs: 10000 });
  assert.equal(atSame.ok, false);
  assert.equal(atSame.reason, 'cooldown');
  assert.equal(atSame.cooldownRemainingMs, 1000);
  assert.equal(atSame.state, first.state);

  const at999 = Core.applyFeed(first.state, { atMs: 10999 });
  assert.equal(at999.ok, false);
  assert.equal(at999.reason, 'cooldown');
  assert.equal(at999.cooldownRemainingMs, 1);
  assert.equal(at999.treatsAfter, 2);
  assert.equal(at999.affectionAfter, 6);

  const at999_5 = Core.applyFeed(first.state, { atMs: 10999.5 });
  assert.equal(at999_5.ok, false);
  assert.equal(at999_5.reason, 'cooldown');

  const at1000 = Core.applyFeed(first.state, { atMs: 11000 });
  assert.equal(at1000.ok, true);
  assert.equal(at1000.treatsAfter, 1);
  assert.equal(at1000.gainedAffection, 6);
  assert.equal(at1000.affectionAfter, 12);
  assert.equal(at1000.leveledUp, false); // 6→12 尚未到新阈值 18
  assert.equal(at1000.state.lastFedAt, 11000);

  // getCooldownRemaining 精确计算
  assert.equal(Core.getCooldownRemaining(first.state, 10000), 1000);
  assert.equal(Core.getCooldownRemaining(first.state, 10500), 500);
  assert.equal(Core.getCooldownRemaining(first.state, 10999), 1);
  assert.equal(Core.getCooldownRemaining(first.state, 11000), 0);
  assert.equal(Core.getCooldownRemaining(first.state, 12000), 0);
});

test('时钟回拨视为冷却结束且投喂后重置 lastFedAt；非法 atMs 拒绝', () => {
  const first = Core.applyFeed(Core.createDefaultState(), { atMs: 10000 });
  assert.equal(first.state.lastFedAt, 10000);
  assert.equal(Core.getCooldownRemaining(first.state, 9000), 0);

  const rollback = Core.applyFeed(first.state, { atMs: 9000 });
  assert.equal(rollback.ok, true);
  assert.equal(rollback.state.lastFedAt, 9000);
  assert.equal(rollback.treatsAfter, 1);
  assert.equal(rollback.affectionAfter, 12);

  // 回拨后的新时间点重新开始计算冷却
  const locked = Core.applyFeed(rollback.state, { atMs: 9500 });
  assert.equal(locked.ok, false);
  assert.equal(locked.reason, 'cooldown');
  assert.equal(locked.cooldownRemainingMs, 500);

  const unlocked = Core.applyFeed(rollback.state, { atMs: 10000 });
  assert.equal(unlocked.ok, true);
  assert.equal(unlocked.state.lastFedAt, 10000);

  const state = Core.createDefaultState();
  [undefined, null, NaN, Infinity, -Infinity, '1000', {}].forEach((atMs) => {
    const result = Core.applyFeed(state, { atMs: atMs });
    assert.equal(result.ok, false);
    assert.equal(result.reason, 'invalid-time');
    assert.equal(result.state, state);
    assert.equal(result.treatsAfter, 3);
  });
  assert.equal(Core.applyFeed(state, null).reason, 'invalid-time');
});

/* -------------------- 等级、修饰器与进度 -------------------- */

test('5 档好感阈值边界（0/17/18/49/50/99/100/179/180/250/999）精准映射', () => {
  const cases = [
    [0, 0, 'stranger', '初识'],
    [17, 0, 'stranger', '初识'],
    [18, 1, 'familiar', '熟悉'],
    [49, 1, 'familiar', '熟悉'],
    [50, 2, 'close', '亲密'],
    [99, 2, 'close', '亲密'],
    [100, 3, 'bestFriend', '挚友'],
    [179, 3, 'bestFriend', '挚友'],
    [180, 4, 'soulmate', '灵魂伴侣'],
    [250, 4, 'soulmate', '灵魂伴侣'],
    [999, 4, 'soulmate', '灵魂伴侣'],
  ];
  cases.forEach(([affection, index, id, name]) => {
    assert.equal(Core.getLevelIndex(affection), index, `affection=${affection}`);
    const level = Core.getLevelForAffection(affection);
    assert.equal(level.index, index);
    assert.equal(level.id, id);
    assert.equal(level.name, name);
    assert.equal(Core.getLevelByIndex(index), level);
  });
  // 非法好感值兜底 0
  [-1, NaN, '30', null, undefined, Infinity].forEach((value) => {
    assert.equal(Core.getLevelIndex(value), 0);
  });
  assert.equal(Core.getLevelByIndex(9).index, 4);
  assert.equal(Core.getLevelByIndex(-2).index, 0);
  assert.equal(Core.getLevelByIndex('2').index, 0);
});

test('5 档 modifiers 精准映射（tier / accessories / aura / actionBoost / levelIndex）', () => {
  const expected = [
    { tier: 0, accessories: [], aura: 'none', actionBoost: 1, levelIndex: 0 },
    { tier: 1, accessories: ['collar'], aura: 'warm', actionBoost: 1.15, levelIndex: 1 },
    { tier: 2, accessories: ['collar', 'charm'], aura: 'glow', actionBoost: 1.3, levelIndex: 2 },
    {
      tier: 2,
      accessories: ['collar', 'charm', 'sparkle'],
      aura: 'glow',
      actionBoost: 1.45,
      levelIndex: 3,
    },
    {
      tier: 3,
      accessories: ['collar', 'charm', 'sparkle', 'crown'],
      aura: 'radiant',
      actionBoost: 1.6,
      levelIndex: 4,
    },
  ];
  expected.forEach((mods, index) => {
    assert.deepEqual(Core.getModifiers(index), mods, `level ${index}`);
  });
  assert.deepEqual(Core.getModifiers(99), expected[4]);
  assert.deepEqual(Core.getModifiers(-1), expected[0]);
  assert.deepEqual(Core.getModifiers(undefined), expected[0]);
  assert.deepEqual(Core.getModifiers('2'), expected[0]);

  // 返回副本，修改结果不会污染冻结等级表
  const mods = Core.getModifiers(4);
  mods.accessories.push('mutated');
  mods.tier = 0;
  assert.deepEqual(Core.getModifiers(4).accessories, ['collar', 'charm', 'sparkle', 'crown']);
  assert.equal(Core.getModifiers(4).tier, 3);
});

test('leveledUp 跨级判定：投喂与专注跨越阈值时精确触发', () => {
  // 投喂 12→18：初识→熟悉
  const feedCross = Core.applyFeed(stateWithPet({ affection: 12 }), { atMs: 2000 });
  assert.equal(feedCross.ok, true);
  assert.equal(feedCross.affectionAfter, 18);
  assert.equal(feedCross.levelIndexBefore, 0);
  assert.equal(feedCross.levelIndexAfter, 1);
  assert.equal(feedCross.leveledUp, true);
  assert.deepEqual(feedCross.modifiers, {
    tier: 1,
    accessories: ['collar'],
    aura: 'warm',
    actionBoost: 1.15,
    levelIndex: 1,
  });

  // 投喂 0→6：不升级
  const feedNoCross = Core.applyFeed(stateWithPet({ affection: 0 }), { atMs: 2000 });
  assert.equal(feedNoCross.leveledUp, false);
  assert.equal(feedNoCross.affectionAfter, 6);

  // 投喂 44→50：熟悉→亲密；94→100：亲密→挚友；176→182：挚友→灵魂伴侣；180→186 满级不再升级
  assert.equal(Core.applyFeed(stateWithPet({ affection: 44 }), { atMs: 1 }).leveledUp, true);
  assert.equal(Core.applyFeed(stateWithPet({ affection: 44 }), { atMs: 1 }).levelIndexAfter, 2);
  assert.equal(Core.applyFeed(stateWithPet({ affection: 94 }), { atMs: 1 }).leveledUp, true);
  assert.equal(Core.applyFeed(stateWithPet({ affection: 94 }), { atMs: 1 }).levelIndexAfter, 3);
  assert.equal(Core.applyFeed(stateWithPet({ affection: 176 }), { atMs: 1 }).leveledUp, true);
  assert.equal(Core.applyFeed(stateWithPet({ affection: 176 }), { atMs: 1 }).levelIndexAfter, 4);
  const maxed = Core.applyFeed(stateWithPet({ affection: 180 }), { atMs: 1 });
  assert.equal(maxed.levelIndexAfter, 4);
  assert.equal(maxed.leveledUp, false);
  assert.equal(maxed.affectionAfter, 186);

  // 专注 14→18：跨越熟悉；13→17：不升级；176→180：挚友→灵魂伴侣
  const focusCross = Core.applyFocusCompletion(stateWithPet({ affection: 14 }), {
    mode: 'focus',
    token: 'f1',
  });
  assert.equal(focusCross.affectionAfter, 18);
  assert.equal(focusCross.leveledUp, true);
  assert.equal(focusCross.levelIndexAfter, 1);
  const focusNoCross = Core.applyFocusCompletion(stateWithPet({ affection: 13 }), {
    mode: 'focus',
    token: 'f2',
  });
  assert.equal(focusNoCross.affectionAfter, 17);
  assert.equal(focusNoCross.leveledUp, false);
  const focusTop = Core.applyFocusCompletion(stateWithPet({ affection: 176 }), {
    mode: 'focus',
    token: 'f3',
  });
  assert.equal(focusTop.affectionAfter, 180);
  assert.equal(focusTop.leveledUp, true);
  assert.equal(focusTop.levelIndexAfter, 4);
  assert.equal(focusTop.modifiers.aura, 'radiant');
});

test('getProgress 进度条数值与满级显示文案', () => {
  assert.deepEqual(
    {
      levelIndex: Core.getProgress(0).levelIndex,
      current: Core.getProgress(0).current,
      max: Core.getProgress(0).max,
      percent: Core.getProgress(0).percent,
      isMax: Core.getProgress(0).isMax,
      text: Core.getProgress(0).text,
    },
    { levelIndex: 0, current: 0, max: 18, percent: 0, isMax: false, text: '0/18' }
  );
  assert.equal(Core.getProgress(6).text, '6/18');
  assert.equal(Core.getProgress(6).percent, 33);

  const familiar = Core.getProgress(18);
  assert.equal(familiar.levelIndex, 1);
  assert.equal(familiar.current, 18);
  assert.equal(familiar.max, 50);
  assert.equal(familiar.percent, 36);
  assert.equal(familiar.text, '18/50');
  assert.equal(familiar.isMax, false);

  assert.equal(Core.getProgress(50).max, 100);
  assert.equal(Core.getProgress(50).percent, 50);
  assert.equal(Core.getProgress(100).max, 180);
  assert.equal(Core.getProgress(100).percent, 56);
  assert.equal(Core.getProgress(179).percent, 99);
  assert.equal(Core.getProgress(179).text, '179/180');

  [180, 250, 999].forEach((value) => {
    const maxed = Core.getProgress(value);
    assert.equal(maxed.isMax, true);
    assert.equal(maxed.levelIndex, 4);
    assert.equal(maxed.current, 180);
    assert.equal(maxed.max, 180);
    assert.equal(maxed.percent, 100);
    assert.equal(maxed.text, '180 · MAX');
  });
  assert.equal(Core.getProgress(-5).text, '0/18');
  assert.equal(Core.getProgress('18').text, '0/18');
});

test('getLevelBadgeText 与 getUnlockedBehaviors 展示与解锁信息', () => {
  const badges = ['Lv.1 初识', 'Lv.2 熟悉', 'Lv.3 亲密', 'Lv.4 挚友', 'Lv.5 灵魂伴侣'];
  badges.forEach((badge, index) => {
    assert.equal(Core.getLevelBadgeText(index), badge);
  });
  assert.equal(Core.getLevelBadgeText(99), 'Lv.5 灵魂伴侣');
  assert.equal(Core.getLevelBadgeText(-3), 'Lv.1 初识');

  assert.deepEqual(Core.getUnlockedBehaviors(0), [
    'basic-companionship',
    'basic-pet-lines',
    'basic-feed',
    'basic-focus-feedback',
  ]);
  assert.ok(Core.getUnlockedBehaviors(1).includes('collar'));
  assert.ok(Core.getUnlockedBehaviors(2).includes('charm'));
  assert.ok(Core.getUnlockedBehaviors(3).includes('sparkle'));
  assert.ok(Core.getUnlockedBehaviors(4).includes('crown'));
  assert.ok(Core.getUnlockedBehaviors(4).includes('radiant-aura'));
  const copy = Core.getUnlockedBehaviors(4);
  copy.push('mutated');
  assert.equal(Core.getUnlockedBehaviors(4).includes('mutated'), false);
});

/* -------------------- 多宠物独立桶 + 全局零食 + 跨日 -------------------- */

test('多宠物独立好感桶（含驼峰 redPanda）与全局共享零食袋', () => {
  let state = Core.createDefaultState();
  // 小猫投喂：全局零食 3→2，小猫好感 0→6
  let result = Core.applyFeed(state, { atMs: 1000 });
  assert.equal(result.ok, true);
  state = result.state;
  assert.equal(state.treats, 2);
  assert.equal(state.pets.cat.affection, 6);

  // 切换到小熊猫（驼峰 id），新桶初始化为 0，共享零食 2
  let switched = Core.setActivePet(state, 'redPanda');
  assert.equal(switched.ok, true);
  assert.equal(switched.created, true);
  assert.equal(switched.affection, 0);
  assert.equal(switched.levelIndex, 0);
  assert.equal(switched.treatName, '脆竹笋');
  state = switched.state;
  assert.equal(state.activePetId, 'redPanda');
  assert.equal(state.treats, 2);
  assert.equal(state.pets.cat.affection, 6);
  assert.deepEqual(state.pets.redPanda, { affection: 0, fedCount: 0, focusCompletedCount: 0 });

  // 小熊猫投喂（1000ms 冷却已过）：共享零食 2→1，小熊猫好感 0→6，小猫不受影响
  result = Core.applyFeed(state, { atMs: 2000 });
  assert.equal(result.ok, true);
  assert.equal(result.treatsAfter, 1);
  assert.equal(result.petId, 'redPanda');
  state = result.state;
  assert.equal(state.pets.redPanda.affection, 6);
  assert.equal(state.pets.cat.affection, 6);

  // 切换小狗投喂：零食 1→0；小狗好感 6
  switched = Core.setActivePet(state, 'dog');
  state = switched.state;
  assert.equal(switched.treatName, '骨头饼干');
  result = Core.applyFeed(state, { atMs: 3000 });
  assert.equal(result.ok, true);
  assert.equal(result.treatsAfter, 0);
  state = result.state;
  assert.equal(state.pets.dog.affection, 6);

  // 切换小企鹅：零食共享为 0，投喂被拒绝（empty）
  switched = Core.setActivePet(state, 'penguin');
  state = switched.state;
  assert.equal(switched.treatName, '小银鱼');
  assert.equal(state.treats, 0);
  const emptyFeed = Core.applyFeed(state, { atMs: 4000 });
  assert.equal(emptyFeed.ok, false);
  assert.equal(emptyFeed.reason, 'empty');
  assert.equal(emptyFeed.petId, 'penguin');

  // 小企鹅自然完成专注：获得 1 份零食并独立积累好感
  const focus = Core.applyFocusCompletion(state, { mode: 'focus', token: 'penguin-c1' });
  assert.equal(focus.ok, true);
  assert.equal(focus.petId, 'penguin');
  assert.equal(focus.treatName, '小银鱼');
  assert.equal(focus.treatsAfter, 1);
  assert.equal(focus.affectionAfter, 4);
  state = focus.state;
  assert.equal(state.pets.penguin.affection, 4);
  assert.equal(state.pets.penguin.focusCompletedCount, 1);
  assert.equal(state.pets.cat.affection, 6);
  assert.equal(state.pets.redPanda.affection, 6);
  assert.equal(state.pets.dog.affection, 6);

  // 切回小猫：好感保持 6，全局零食共享 1
  switched = Core.setActivePet(state, 'cat');
  assert.equal(switched.created, false);
  assert.equal(switched.affection, 6);
  assert.equal(switched.bucket.fedCount, 1);
  assert.equal(switched.state.treats, 1);
  assert.equal(switched.state.pets.cat.affection, 6);

  // 序列化往返后所有宠物桶与驼峰 key 完好
  const reloaded = Core.normalizeState(JSON.parse(JSON.stringify(Core.serializeState(state))));
  assert.equal(reloaded.pets.redPanda.affection, 6);
  assert.equal(reloaded.pets.penguin.affection, 4);
  assert.equal(reloaded.pets.cat.affection, 6);
  assert.equal(reloaded.pets.dog.affection, 6);
  assert.equal(reloaded.treats, 1);
});

test('setActivePet 首次初始化、合法性校验与非法 petId 拒绝', () => {
  const state = Core.createDefaultState();
  const snapshot = JSON.stringify(state);

  const dog = Core.setActivePet(state, 'dog');
  assert.equal(dog.ok, true);
  assert.equal(dog.created, true);
  assert.equal(dog.activePetId, 'dog');
  assert.equal(dog.affection, 0);
  assert.equal(dog.levelIndex, 0);
  assert.equal(dog.state.activePetId, 'dog');
  assert.equal(dog.state.pets.dog.affection, 0);
  assert.equal(dog.state.pets.cat.affection, 0);
  assert.equal(JSON.stringify(state), snapshot);

  // 重复切换已存在宠物不重复创建
  const again = Core.setActivePet(dog.state, 'dog');
  assert.equal(again.ok, true);
  assert.equal(again.created, false);

  // 合法但未出现过的 id 也自动初始化（正则允许驼峰/数字/下划线/连字符）
  ['redPanda', 'pet_2', 'a-b', 'a'.repeat(24)].forEach((id) => {
    const res = Core.setActivePet(Core.createDefaultState(), id);
    assert.equal(res.ok, true, `${id} 应合法`);
    assert.equal(res.created, true);
    assert.equal(res.state.pets[id].affection, 0);
  });

  // 非法 petId 拒绝且不改状态
  ['', null, undefined, 'Cat', 'REDPANDA', ' cat', 'cat ', '1cat', '_cat', 'a'.repeat(25), 5, {}, []].forEach(
    (id) => {
      const res = Core.setActivePet(state, id);
      assert.equal(res.ok, false, `${String(id)} 应非法`);
      assert.equal(res.reason, 'invalid-pet');
      assert.equal(res.state, state);
      assert.equal(res.activePetId, 'cat');
    }
  );

  // 桶数量上限 8：切换到第 9 个合法 id 时保持上限
  const manyPets = {};
  for (let i = 1; i <= 8; i += 1) {
    manyPets['pet' + i] = { affection: i, fedCount: 0, focusCompletedCount: 0 };
  }
  const full = Core.normalizeState({ activePetId: 'pet1', pets: manyPets });
  const overflow = Core.setActivePet(full, 'zebra');
  assert.equal(overflow.ok, true);
  assert.equal(overflow.created, true);
  assert.equal(Object.keys(overflow.state.pets).length, 8);
  assert.equal(overflow.state.pets.zebra.affection, 0);
});

test('getPetBucket / getActivePetId 返回安全副本与兜底值', () => {
  const state = stateWithPet({ species: 'dog', affection: 18, treats: 4 });
  const bucket = Core.getPetBucket(state, 'dog');
  assert.deepEqual(bucket, { affection: 18, fedCount: 0, focusCompletedCount: 0 });
  bucket.affection = 999;
  assert.equal(Core.getPetBucket(state, 'dog').affection, 18);

  assert.deepEqual(Core.getPetBucket(state, 'cat'), {
    affection: 0,
    fedCount: 0,
    focusCompletedCount: 0,
  });
  assert.deepEqual(Core.getPetBucket(state, 'BAD ID'), {
    affection: 0,
    fedCount: 0,
    focusCompletedCount: 0,
  });
  assert.deepEqual(Core.getPetBucket(null, 'dog'), {
    affection: 0,
    fedCount: 0,
    focusCompletedCount: 0,
  });
  assert.equal(Core.getActivePetId(state), 'dog');
  assert.equal(Core.getActivePetId({}), 'cat');
  assert.equal(Core.getActivePetId(null), 'cat');
});

test('跨日不归零：好感与全局零食独立存储，无日期字段', () => {
  const storage = new MemoryStorage({
    'timeDemo.pomodoro.v1': JSON.stringify({
      date: '2025-01-01',
      todayCompletedCount: 4,
      cycleCount: 4,
      soundEnabled: true,
      notificationsEnabled: false,
      durations: { focus: 25, shortBreak: 5, longBreak: 15 },
    }),
  });

  let state = Core.createDefaultState();
  state = Core.applyFocusCompletion(state, { mode: 'focus', token: 'day1' }).state;
  state = Core.setActivePet(state, 'redPanda').state;
  state = Core.applyFeed(state, { atMs: 1000 }).state;
  state = Core.setActivePet(state, 'cat').state;

  assert.equal(BondStorage.saveBondState(storage, state), true);
  const raw = JSON.parse(storage.getItem(BOND_KEY));
  assert.deepEqual(Object.keys(raw), ['schemaVersion', 'treats', 'activePetId', 'lastFedAt', 'pets']);
  assert.equal(Object.prototype.hasOwnProperty.call(raw, 'date'), false);

  // 模拟跨日：只修改番茄钟快照日期，bond 数据保持原样并可完整读取
  storage.setItem(
    'timeDemo.pomodoro.v1',
    JSON.stringify({
      date: '2025-01-02',
      todayCompletedCount: 4,
      cycleCount: 4,
      soundEnabled: true,
      notificationsEnabled: false,
      durations: { focus: 25, shortBreak: 5, longBreak: 15 },
    })
  );
  const loaded = BondStorage.loadBondState(storage);
  assert.equal(loaded.treats, 3);
  assert.equal(loaded.activePetId, 'cat');
  assert.equal(loaded.pets.cat.affection, 4);
  assert.equal(loaded.pets.cat.focusCompletedCount, 1);
  assert.equal(loaded.pets.redPanda.affection, 6);
  assert.equal(loaded.pets.redPanda.fedCount, 1);
  assert.equal(loaded.lastFedAt, 1000);

  // 再模拟一个很远的未来日期读取同一份 bond 数据，依旧不归零
  storage.setItem(
    'timeDemo.pomodoro.v1',
    JSON.stringify({
      date: '2026-12-31',
      todayCompletedCount: 0,
      cycleCount: 0,
      soundEnabled: true,
      notificationsEnabled: false,
      durations: { focus: 25, shortBreak: 5, longBreak: 15 },
    })
  );
  const later = BondStorage.loadBondState(storage);
  assert.deepEqual(later, loaded);
});

/* -------------------- 分层文案 -------------------- */

test('升级祝贺台词（Lv.1–Lv.4）与 Lv.0 空值精确匹配蓝图', () => {
  assert.equal(Core.getLevelUpLine(0), '');
  assert.equal(Core.getLevelUpLine(1), '好感升到【熟悉】啦！解锁了小领巾，以后更黏你哦~');
  assert.equal(
    Core.getLevelUpLine(2),
    '升到【亲密】啦！戴上闪亮小挂饰，你的每次专注我都超开心！'
  );
  assert.equal(
    Core.getLevelUpLine(3),
    '我们是【挚友】啦！点点微星亮起来了，谢谢你一直陪我成长~'
  );
  assert.equal(
    Core.getLevelUpLine(4),
    '满级【灵魂伴侣】达成！戴上专属小皇冠，永远做你最忠实的专注拍档！'
  );
  assert.equal(Core.getLevelUpLine(9), Core.getLevelUpLine(4));
  assert.equal(Core.getLevelUpLine(-1), '');
  assert.equal(Core.getLevelUpLine('2'), '');
});

test('专注完成奖励气泡按 5 档递进并支持 {treat} 替换与满袋变体', () => {
  assert.equal(
    Core.getFocusRewardLine(0, '小鱼干', true),
    '专注完成！收获 1 份小鱼干，我们更熟一点啦~'
  );
  assert.equal(
    Core.getFocusRewardLine(1, '骨头饼干'),
    '又拿下这一轮！收下 1 份骨头饼干，为你开心欢呼！'
  );
  assert.equal(
    Core.getFocusRewardLine(2, '脆竹笋', true),
    '太稳啦！奖励 1 份脆竹笋，和你一起专注真的好幸福~'
  );
  assert.equal(
    Core.getFocusRewardLine(3, '小银鱼', true),
    '默契满分！收获 1 份小银鱼，我的挚友今天也在闪闪发光！'
  );
  assert.equal(
    Core.getFocusRewardLine(4, '小鱼干', true),
    '不愧是我的灵魂伴侣！收获 1 份小鱼干，献上最热烈的皇冠礼花！'
  );

  // 满袋（treatGained=false）变体
  assert.equal(
    Core.getFocusRewardLine(0, '小鱼干', false),
    '专注完成！好感 +4，零食袋满满的记得喂我哦~'
  );
  assert.equal(
    Core.getFocusRewardLine(1, '骨头饼干', false),
    Core.FOCUS_REWARD_FULL_LINES[1]
  );
  assert.equal(
    Core.getFocusRewardLine(4, '小银鱼', false),
    '不愧是我的灵魂伴侣！零食袋已满，献上最热烈的皇冠礼花！'
  );

  // 非法等级与空零食名兜底
  assert.equal(
    Core.getFocusRewardLine(-3, '骨头饼干', true),
    '专注完成！收获 1 份骨头饼干，我们更熟一点啦~'
  );
  assert.equal(
    Core.getFocusRewardLine(2, '', true),
    '太稳啦！奖励 1 份小鱼干，和你一起专注真的好幸福~'
  );
  assert.equal(Core.getFocusRewardLine(2, null, true).includes('1 份小鱼干'), true);
});

test('投喂成功气泡按 4 物种 × 3 档好感精确匹配蓝图', () => {
  const expected = {
    cat: [
      '咔嚓咔嚓~ 小鱼干真香喵！',
      '最爱你喂的小鱼干了，蹭蹭你的手心~',
      '一边嚼小鱼干一边呼噜噜，有你真好喵！',
    ],
    dog: [
      '嗷呜！骨头饼干脆脆的，谢谢你汪！',
      '开心到转圈！每一块骨头饼干都甜到心里啦！',
      '你递来的骨头饼干是天下第一美味，汪呜最爱你！',
    ],
    redPanda: [
      '抱着脆竹笋啃啃啃，好清爽呀~',
      '举双爪接住脆竹笋！今天也要和你元气满满！',
      '把最嫩的脆竹笋时刻留给你，一辈子做你的小毛团！',
    ],
    penguin: [
      '咕咚！小银鱼鲜美极啦，拍翅感谢！',
      '吃到小银鱼开心得左右摇摆，最喜欢你啦！',
      '戴着皇冠享用你的小银鱼，我是世上最幸福的小企鹅！',
    ],
  };
  Object.keys(expected).forEach((species) => {
    const [low, mid, max] = expected[species];
    assert.equal(Core.getFeedLine(species, 0), low, `${species} Lv.0`);
    assert.equal(Core.getFeedLine(species, 1), low, `${species} Lv.1`);
    assert.equal(Core.getFeedLine(species, 2), mid, `${species} Lv.2`);
    assert.equal(Core.getFeedLine(species, 3), mid, `${species} Lv.3`);
    assert.equal(Core.getFeedLine(species, 4), max, `${species} Lv.4`);
  });
  assert.equal(Core.getFeedLine('unknown', 0), expected.cat[0]);
  assert.equal(Core.getFeedLine(null, 4), expected.cat[2]);
  assert.equal(Core.getFeedLine('cat', 99), expected.cat[2]);
  assert.equal(Core.getFeedLine('cat', -1), expected.cat[0]);
});

test('高好感轻抚专属气泡（Lv.1–Lv.4）与低好感空值', () => {
  assert.equal(Core.getHighBondPetLine(0), '');
  assert.equal(Core.getHighBondPetLine(1), '摸摸我的新小领巾，是不是很精神呀~');
  assert.equal(Core.getHighBondPetLine(2), '一被你碰到就忍不住开心，陪你专注一点都不累~');
  assert.equal(
    Core.getHighBondPetLine(3),
    '挚友专属贴贴！不管多难的任务，我们一轮一轮拿下它！'
  );
  assert.equal(
    Core.getHighBondPetLine(4),
    '星光和小皇冠都为你亮着呢，今天也要好好照顾自己呀~'
  );
  assert.equal(Core.getHighBondPetLine(99), Core.getHighBondPetLine(4));
  assert.equal(Core.getHighBondPetLine(-1), '');
  assert.equal(Core.getHighBondPetLine('2'), '');
});

/* -------------------- 不可变性 -------------------- */

test('核心转移对深冻结输入保持不可变且不抛错', () => {
  const frozenDefault = deepFreeze(Core.createDefaultState());
  const focus = Core.applyFocusCompletion(frozenDefault, {
    mode: 'focus',
    token: 'freeze-1',
    atMs: 1000,
  });
  assert.equal(focus.ok, true);
  assert.equal(frozenDefault.treats, 3);
  assert.equal(frozenDefault.pets.cat.affection, 0);

  const frozenFocused = deepFreeze(focus.state);
  const fed = Core.applyFeed(frozenFocused, { atMs: 5000 });
  assert.equal(fed.ok, true);
  assert.equal(frozenFocused.treats, 4);
  assert.equal(frozenFocused.pets.cat.affection, 4);

  const frozenFed = deepFreeze(fed.state);
  const switched = Core.setActivePet(frozenFed, 'redPanda');
  assert.equal(switched.ok, true);
  assert.equal(frozenFed.activePetId, 'cat');
  assert.equal(frozenFed.pets.cat.affection, 10);
  assert.equal(switched.state.pets.cat.affection, 10);

  const rejects = Core.applyFocusCompletion(frozenFocused, { mode: 'skip', token: 'x' });
  assert.equal(rejects.ok, false);
  assert.equal(rejects.state, frozenFocused);
  const rejectFeed = Core.applyFeed(frozenFocused, { atMs: 5000 });
  assert.equal(rejectFeed.ok, true); // 专注完成后首次投喂（lastFedAt=0）允许
  const cooldownReject = Core.applyFeed(deepFreeze(rejectFeed.state), { atMs: 5000 });
  assert.equal(cooldownReject.ok, false);
  assert.equal(cooldownReject.reason, 'cooldown');
  assert.equal(cooldownReject.treatsAfter, 3);
  assert.equal(cooldownReject.affectionAfter, 10);
});

/* -------------------- bond-storage 单元测试 -------------------- */

test('bond-storage 键固定 timeDemo.bond.v1、导出完整且坏 JSON 回退默认', () => {
  assert.equal(BondStorage.BOND_STORAGE_KEY, BOND_KEY);
  assert.equal(BondStorage.STORAGE_KEY, BOND_KEY);
  assert.equal(BondStorage.SCHEMA_VERSION, 1);
  assert.equal(BondStorage.DEFAULT_PET_ID, 'cat');
  assert.equal(BondStorage.INITIAL_TREATS, 3);
  assert.equal(BondStorage.TREAT_CAP, 9);
  ['createDefaultState', 'normalizeBondState', 'serializeBondState', 'loadBondState', 'saveBondState'].forEach(
    (name) => {
      assert.equal(typeof BondStorage[name], 'function', `${name} 应为函数`);
    }
  );

  const empty = new MemoryStorage();
  assert.deepEqual(BondStorage.loadBondState(empty), Core.createDefaultState());
  assert.equal(empty.getItemCalls, 1);
  assert.deepEqual(BondStorage.loadBondState(null), Core.createDefaultState());
  assert.deepEqual(BondStorage.loadBondState(undefined), Core.createDefaultState());
  assert.deepEqual(BondStorage.loadBondState({}), Core.createDefaultState());
  assert.deepEqual(BondStorage.loadBondState({ getItem: () => null }), Core.createDefaultState());
  assert.deepEqual(BondStorage.loadBondState({ getItem: () => '   ' }), Core.createDefaultState());

  const invalidPayloads = [
    '{not valid json',
    '',
    '   ',
    'null',
    '[]',
    '123',
    '"text"',
    'true',
    '{"treats":',
  ];
  invalidPayloads.forEach((payload) => {
    const storage = new MemoryStorage({ [BOND_KEY]: payload });
    assert.deepEqual(
      BondStorage.loadBondState(storage),
      Core.createDefaultState(),
      `载荷 ${payload} 应回退默认`
    );
  });
});

test('bond-storage 保存读取往返一致、独立键且 lastRewardToken 永不落盘', () => {
  const storage = new MemoryStorage();
  let state = Core.createDefaultState();
  state = Core.applyFocusCompletion(state, { mode: 'focus', token: 'c1' }).state;
  state = Core.setActivePet(state, 'redPanda').state;
  state = Core.applyFeed(state, { atMs: 1000 }).state;
  assert.equal(state.lastRewardToken, 'c1');

  assert.equal(BondStorage.saveBondState(storage, state), true);
  const rawText = storage.getItem(BOND_KEY);
  assert.equal(rawText.includes('lastRewardToken'), false);
  const raw = JSON.parse(rawText);
  assert.deepEqual(raw, {
    schemaVersion: 1,
    treats: 3,
    activePetId: 'redPanda',
    lastFedAt: 1000,
    pets: {
      cat: { affection: 4, fedCount: 0, focusCompletedCount: 1 },
      redPanda: { affection: 6, fedCount: 1, focusCompletedCount: 0 },
    },
  });
  assert.equal(storage.getItem('timeDemo.pomodoro.v1'), null);
  assert.equal(storage.getItem('timeDemo.pet.v1'), null);

  const loaded = BondStorage.loadBondState(storage);
  assert.deepEqual(loaded, raw);
  assert.equal(Object.prototype.hasOwnProperty.call(loaded, 'lastRewardToken'), false);

  // 往返后所有 4 只宠物桶均可保存并读取
  ['cat', 'dog', 'redPanda', 'penguin'].forEach((species) => {
    const s = Core.setActivePet(Core.createDefaultState(), species).state;
    assert.equal(BondStorage.saveBondState(storage, s), true);
    assert.equal(JSON.parse(storage.getItem(BOND_KEY)).activePetId, species);
    assert.equal(BondStorage.loadBondState(storage).activePetId, species);
  });
});

test('bond-storage 脏数据归一化、存储异常与写入失败安全降级', () => {
  const dirty = new MemoryStorage({
    [BOND_KEY]: JSON.stringify({
      schemaVersion: 0,
      treats: 99,
      activePetId: 'RedPanda',
      lastFedAt: -20,
      lastRewardToken: 'leak',
      pets: {
        redPanda: { affection: 40, fedCount: 2, focusCompletedCount: 1 },
        BAD: { affection: 10 },
        dog: { affection: 'x', fedCount: -1, focusCompletedCount: 2.7 },
      },
    }),
  });
  const loaded = BondStorage.loadBondState(dirty);
  assert.equal(loaded.schemaVersion, 1);
  assert.equal(loaded.treats, 9);
  assert.equal(loaded.activePetId, 'cat');
  assert.equal(loaded.lastFedAt, 0);
  assert.equal(Object.prototype.hasOwnProperty.call(loaded, 'lastRewardToken'), false);
  assert.deepEqual(loaded.pets, {
    redPanda: { affection: 40, fedCount: 2, focusCompletedCount: 1 },
    dog: { affection: 0, fedCount: 0, focusCompletedCount: 2 },
    cat: { affection: 0, fedCount: 0, focusCompletedCount: 0 },
  });

  // getItem 抛异常 → 默认状态
  const readBlocked = new MemoryStorage();
  readBlocked.failGet = true;
  assert.deepEqual(BondStorage.loadBondState(readBlocked), Core.createDefaultState());

  // setItem 抛异常 / storage 缺失 → 返回 false 且保留已有数据
  const writeBlocked = new MemoryStorage();
  writeBlocked.failSet = true;
  assert.equal(BondStorage.saveBondState(writeBlocked, Core.createDefaultState()), false);
  assert.equal(BondStorage.saveBondState(null, Core.createDefaultState()), false);
  assert.equal(BondStorage.saveBondState(undefined, Core.createDefaultState()), false);
  assert.equal(BondStorage.saveBondState({}, Core.createDefaultState()), false);

  const storage = new MemoryStorage();
  const state = stateWithPet({ species: 'penguin', affection: 30, treats: 2 });
  assert.equal(BondStorage.saveBondState(storage, state), true);
  const before = storage.getItem(BOND_KEY);
  storage.failSet = true;
  assert.equal(BondStorage.saveBondState(storage, Core.createDefaultState()), false);
  assert.equal(storage.getItem(BOND_KEY), before);

  // 新存储从缺失到写入：不会误创建其他键
  const fresh = new MemoryStorage();
  assert.equal(BondStorage.saveBondState(fresh, state), true);
  assert.equal(fresh.getItem(BOND_KEY) !== null, true);
  assert.equal(fresh.getItem('timeDemo.pomodoro.v1'), null);
  assert.equal(fresh.getItem('timeDemo.pet.v1'), null);
});

/* -------------------- audio.js 新增导出冒烟 -------------------- */

test('audio 保持原 4 个导出不变并增量追加 playTreatFeedback / playLevelUpCheer', () => {
  assert.deepEqual(Object.keys(Audio), [
    'unlockAudio',
    'playCompletionChime',
    'isNotificationSupported',
    'sendBrowserNotification',
    'playTreatFeedback',
    'playLevelUpCheer',
  ]);
  assert.equal(typeof Audio.unlockAudio, 'function');
  assert.equal(typeof Audio.playCompletionChime, 'function');
  assert.equal(typeof Audio.isNotificationSupported, 'function');
  assert.equal(typeof Audio.sendBrowserNotification, 'function');
  assert.equal(typeof Audio.playTreatFeedback, 'function');
  assert.equal(typeof Audio.playLevelUpCheer, 'function');
  assert.equal(Object.keys(Audio).length, 6);
});

test('audio 新增音效在 Node 环境安全返回 Promise<false> 且永不抛错', async () => {
  const treatPromise = Audio.playTreatFeedback();
  const cheerPromise = Audio.playLevelUpCheer();
  assert.ok(treatPromise instanceof Promise);
  assert.ok(cheerPromise instanceof Promise);
  assert.equal(await treatPromise, false);
  assert.equal(await cheerPromise, false);

  // 原导出在 Node 环境同样安全
  const chime = await Audio.playCompletionChime();
  assert.equal(chime, false);
  const unlocked = await Audio.unlockAudio();
  assert.equal(unlocked, false);
  assert.equal(Audio.isNotificationSupported(), false);
  assert.equal(Audio.sendBrowserNotification('标题', '正文'), false);

  // 多次连续调用不会抛错
  for (let i = 0; i < 5; i += 1) {
    assert.equal(await Audio.playTreatFeedback(), false);
    assert.equal(await Audio.playLevelUpCheer(), false);
  }
});
