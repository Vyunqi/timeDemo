'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

const Core = require('../src/bond-core.js');
const Pixels = require('../src/pet-pixels.js');
const Audio = require('../src/audio.js');
const PetView = require('../src/pet-view.js');
const BondView = require('../src/bond-view.js');

const SPECIES = ['cat', 'dog', 'redPanda', 'penguin'];
const AUDIO_PATH = require.resolve('../src/audio.js');

function createFakeAudioEnv() {
  const oscillators = [];
  class FakeAudioContext {
    constructor() {
      this.currentTime = 0;
      this.state = 'running';
      this.destination = {};
    }
    createOscillator() {
      const osc = {
        type: 'sine',
        startTime: null,
        stopTime: null,
        gainNode: null,
        frequency: {
          events: [],
          setValueAtTime(value, time) {
            this.events.push({ type: 'set', value: value, time: time });
          },
          linearRampToValueAtTime(value, time) {
            this.events.push({ type: 'ramp', value: value, time: time });
          },
        },
        connect(node) {
          osc.gainNode = node;
        },
        start(time) {
          osc.startTime = time;
        },
        stop(time) {
          osc.stopTime = time;
        },
      };
      oscillators.push(osc);
      return osc;
    }
    createGain() {
      const node = {
        gain: {
          events: [],
          setValueAtTime(value, time) {
            node.gain.events.push({ type: 'set', value: value, time: time });
          },
          linearRampToValueAtTime(value, time) {
            node.gain.events.push({ type: 'ramp', value: value, time: time });
          },
          exponentialRampToValueAtTime(value, time) {
            node.gain.events.push({ type: 'exp', value: value, time: time });
          },
        },
        connect() {},
      };
      return node;
    }
  }
  return { FakeAudioContext: FakeAudioContext, oscillators: oscillators };
}

function withFreshAudio(FakeAudioContext, fn) {
  delete require.cache[AUDIO_PATH];
  const previousWindow = global.window;
  global.window = { AudioContext: FakeAudioContext };
  try {
    const fresh = require('../src/audio.js');
    return fn(fresh);
  } finally {
    if (typeof previousWindow === 'undefined') {
      delete global.window;
    } else {
      global.window = previousWindow;
    }
    delete require.cache[AUDIO_PATH];
  }
}

function peakOf(osc) {
  let peak = 0;
  osc.gainNode.gain.events.forEach((ev) => {
    if (ev.type === 'ramp' || ev.type === 'set') {
      if (ev.value > peak) peak = ev.value;
    }
  });
  return peak;
}

function firstFreq(osc) {
  const set = osc.frequency.events.find((ev) => ev.type === 'set');
  return set ? set.value : null;
}

test('bond-feedback: LEVEL_PERKS 与既有 LEVELS 配饰严格同源、每级均有真实新增量且全部冻结', () => {
  assert.equal(Core.LEVEL_PERKS.length, 5);
  assert.ok(Object.isFrozen(Core.LEVEL_PERKS));
  assert.ok(Object.isFrozen(Core.ACCESSORY_NAMES));
  assert.ok(Object.isFrozen(Core.SIGNATURE_ACTION_IDS));
  assert.ok(Object.isFrozen(Core.SIGNATURE_ACTION_NAMES));
  Core.LEVEL_PERKS.forEach((entry, index) => {
    assert.ok(Object.isFrozen(entry));
    assert.ok(Object.isFrozen(entry.accessories));
    assert.ok(Object.isFrozen(entry.actions));
    assert.ok(Object.isFrozen(entry.companions));
    assert.ok(Object.isFrozen(entry.tags));
    assert.equal(entry.levelIndex, index);
    assert.deepEqual(
      Array.from(entry.accessories),
      Array.from(Core.LEVELS[index].modifiers.accessories),
      'level ' + index + ' accessories must match LEVELS'
    );
    const perks = Core.getLevelPerks(index, 'cat');
    assert.deepEqual(perks.accessories, Core.LEVELS[index].modifiers.accessories);
    assert.equal(perks.accessoryNames.length, perks.accessories.length);
    perks.accessories.forEach((id, i) => {
      assert.equal(perks.accessoryNames[i], Core.ACCESSORY_NAMES[id]);
    });
    assert.ok(perks.tags.length > 0);
    assert.ok(perks.actions.length > 0);
    assert.ok(perks.companions.length > 0);
    assert.equal(perks.badgeText, Core.getLevelBadgeText(index));
    assert.equal(perks.line, Core.getLevelUpLine(index));
  });
  // 1→4 每一级都有新配饰，消除 Lv.2→Lv.3 空档
  for (let i = 1; i <= 4; i++) {
    const perks = Core.getLevelPerks(i, 'cat');
    assert.equal(perks.newAccessories.length, 1, 'level ' + i + ' unlocks exactly one new accessory');
  }
  assert.deepEqual(Core.getLevelPerks(1).newAccessories, ['collar']);
  assert.deepEqual(Core.getLevelPerks(2).newAccessories, ['charm']);
  assert.deepEqual(Core.getLevelPerks(3).newAccessories, ['sparkle']);
  assert.deepEqual(Core.getLevelPerks(4).newAccessories, ['crown']);
  assert.deepEqual(Core.getLevelPerks(0).newAccessories, []);
  assert.deepEqual(Core.getLevelPerks(0).tags, [
    '基础踱步与停坐眨眼',
    '好奇张望 / 专注慢眨眼',
    '基础摸头与投喂',
  ]);
});

test('bond-feedback: getLevelPerks 四物种招牌注入、未知兜底、索引钳制与返回副本不可变', () => {
  const expectedNames = {
    cat: '翻肚皮打滚',
    dog: '兴奋转圈摇尾',
    redPanda: '立起高举双爪',
    penguin: '肚皮贴桌滑行',
  };
  SPECIES.forEach((sp) => {
    const perks = Core.getLevelPerks(2, sp);
    assert.equal(perks.signatureName, expectedNames[sp]);
    assert.equal(perks.signatureId, Pixels.SPECIES_SIGNATURE_META[sp].id);
    assert.ok(perks.actions.some((a) => a.indexOf('3连摸触发「' + expectedNames[sp] + '」') !== -1));
    assert.ok(perks.tags.some((t) => t === '🐾 3连摸触发「' + expectedNames[sp] + '」'));
    assert.equal(perks.newAccessories.length, 1);
    assert.deepEqual(perks.newAccessories, ['charm']);
    assert.deepEqual(perks.newAccessoryNames, ['金色小铃铛']);
    assert.ok(perks.companions.indexOf('柔光脉动环') !== -1);
    assert.ok(perks.companions.indexOf('亲密甜美台词') !== -1);
    assert.equal(perks.title, undefined);
  });
  // 未知物种兜底 cat
  assert.equal(Core.getLevelPerks(2, 'unknown').signatureName, expectedNames.cat);
  assert.equal(Core.getLevelPerks(2, null).signatureName, expectedNames.cat);
  // 越界索引钳制
  assert.equal(Core.getLevelPerks(-3).levelIndex, 0);
  assert.equal(Core.getLevelPerks(99).levelIndex, 4);
  assert.equal(Core.getLevelPerks('2').levelIndex, 0);
  // 返回副本：篡改结果不污染冻结表
  const copy = Core.getLevelPerks(4, 'cat');
  copy.accessories.push('mutated');
  copy.actions.push('mutated');
  copy.tags.push('mutated');
  copy.companions.push('mutated');
  const fresh = Core.getLevelPerks(4, 'cat');
  assert.deepEqual(fresh.accessories, ['collar', 'charm', 'sparkle', 'crown']);
  assert.equal(fresh.actions.includes('mutated'), false);
  assert.equal(fresh.tags.includes('mutated'), false);
  assert.equal(fresh.companions.includes('mutated'), false);
  // Lv.1 / Lv.3 / Lv.4 文案真实且不虚标
  assert.ok(Core.getLevelPerks(1).actions.includes('连摸 2 连撒娇'));
  assert.ok(Core.getLevelPerks(3).actions.includes('主动比心撒娇'));
  assert.ok(Core.getLevelPerks(3).actions.includes('专注偶发比心加油'));
  assert.ok(Core.getLevelPerks(3).actions.includes('庆祝双连跳'));
  assert.ok(Core.getLevelPerks(4).actions.includes('星光大巡游 & 终极欢呼'));
});

test('bond-feedback: getLevelUnlockSummary 标题/新增配饰/动作/陪伴/台词逐级精确', () => {
  const expected = [
    {
      prev: 0,
      next: 1,
      title: '✨ 亲密度提升！Lv.1 → Lv.2【熟悉】',
      acc: ['collar'],
      accNames: ['暖红小项圈'],
      mustTag: ['🎁 暖红小项圈', '🐾 伸懒腰 & 打哈欠微动作', '🐾 投喂雀跃跳 & 召唤举爪', '💫 暖晕光环'],
      mustAction: ['伸懒腰 & 打哈欠微动作', '投喂雀跃跳 & 召唤举爪', '连摸 2 连撒娇'],
      mustCompanion: ['暖晕光环'],
    },
    {
      prev: 1,
      next: 2,
      title: '✨ 亲密度提升！Lv.2 → Lv.3【亲密】',
      acc: ['charm'],
      accNames: ['金色小铃铛'],
      mustTag: ['🎁 金色小铃铛', '🐾 3连摸触发「翻肚皮打滚」', '💫 柔光脉动环', '💬 亲密甜美台词'],
      mustAction: ['3连摸触发「翻肚皮打滚」', '投喂音叠五度尾音'],
      mustCompanion: ['柔光脉动环', '亲密甜美台词'],
    },
    {
      prev: 2,
      next: 3,
      title: '✨ 亲密度提升！Lv.3 → Lv.4【挚友】',
      acc: ['sparkle'],
      accNames: ['环绕点点微星'],
      mustTag: ['🎁 环绕点点微星', '🐾 主动比心撒娇', '🐾 专注偶发比心加油 & 双连跳', '💬 挚友贴贴台词'],
      mustAction: ['主动比心撒娇', '专注偶发比心加油', '庆祝双连跳'],
      mustCompanion: ['头顶粉金星芒', '挚友贴贴台词'],
    },
    {
      prev: 3,
      next: 4,
      title: '✨ 亲密度提升！Lv.4 → Lv.5【灵魂伴侣】',
      acc: ['crown'],
      accNames: ['专属金色小皇冠'],
      mustTag: ['🎁 专属金色小皇冠', '🐾 星光大巡游 & 终极欢呼', '💫 满级鎏金光环 & 满屏星心礼花'],
      mustAction: ['星光大巡游 & 终极欢呼'],
      mustCompanion: ['满级鎏金光环 & 满屏星心礼花'],
    },
  ];
  expected.forEach((item) => {
    const summary = Core.getLevelUnlockSummary(item.prev, item.next, 'cat');
    assert.equal(summary.unlocked, true);
    assert.equal(summary.prevIndex, item.prev);
    assert.equal(summary.newIndex, item.next);
    assert.equal(summary.title, item.title);
    assert.equal(summary.prevBadgeText, Core.getLevelBadgeText(item.prev));
    assert.equal(summary.newBadgeText, Core.getLevelBadgeText(item.next));
    assert.deepEqual(summary.newAccessories, item.acc);
    assert.deepEqual(summary.newAccessoryNames, item.accNames);
    assert.deepEqual(summary.tags, item.mustTag);
    assert.deepEqual(summary.actions, item.mustAction);
    assert.deepEqual(summary.companions, item.mustCompanion);
    assert.deepEqual(summary.accessories, Core.LEVELS[item.next].modifiers.accessories);
    assert.equal(summary.line, Core.getLevelUpLine(item.next));
    item.mustTag.forEach((tag) => assert.ok(summary.tags.indexOf(tag) !== -1));
  });
  // 物种招牌注入到摘要与标题
  const penguinSummary = Core.getLevelUnlockSummary(1, 2, 'penguin');
  assert.equal(penguinSummary.signatureName, '肚皮贴桌滑行');
  assert.ok(penguinSummary.tags.indexOf('🐾 3连摸触发「肚皮贴桌滑行」') !== -1);
  assert.deepEqual(penguinSummary.newAccessories, ['charm']);
  // 未升级/同级/倒退：unlocked=false 且增量为空
  const same = Core.getLevelUnlockSummary(2, 2, 'cat');
  assert.equal(same.unlocked, false);
  assert.deepEqual(same.newAccessories, []);
  assert.deepEqual(same.newAccessoryNames, []);
  assert.deepEqual(same.actions, []);
  assert.deepEqual(same.companions, []);
  assert.deepEqual(same.tags, []);
  const back = Core.getLevelUnlockSummary(3, 1, 'cat');
  assert.equal(back.unlocked, false);
  assert.deepEqual(back.newAccessories, []);
  // 越界钳制：-5 → 0，99 → 4 跨多级
  const clamp = Core.getLevelUnlockSummary(-5, 99, 'invalid');
  assert.equal(clamp.prevIndex, 0);
  assert.equal(clamp.newIndex, 4);
  assert.equal(clamp.unlocked, true);
  assert.deepEqual(clamp.newAccessories, ['collar', 'charm', 'sparkle', 'crown']);
  assert.equal(clamp.title, '✨ 亲密度提升！Lv.1 → Lv.5【灵魂伴侣】');
  // 返回副本不可污染内部表
  const copy = Core.getLevelUnlockSummary(0, 1, 'cat');
  copy.tags.push('x');
  copy.newAccessories.push('x');
  const fresh = Core.getLevelUnlockSummary(0, 1, 'cat');
  assert.equal(fresh.tags.includes('x'), false);
  assert.deepEqual(fresh.newAccessories, ['collar']);
});

test('bond-feedback: advanceFeedCombo 3500ms 窗口、×2~×4 封顶、冷却失败不计入与边界', () => {
  assert.equal(Core.FEED_COMBO_WINDOW_MS, 3500);
  assert.equal(Core.FEED_COMBO_MAX, 4);
  let state = Core.advanceFeedCombo(null, 1000);
  assert.deepEqual(state, { count: 1, lastAt: 1000 });
  state = Core.advanceFeedCombo(state, 2000);
  assert.deepEqual(state, { count: 2, lastAt: 2000 });
  state = Core.advanceFeedCombo(state, 3000);
  assert.deepEqual(state, { count: 3, lastAt: 3000 });
  state = Core.advanceFeedCombo(state, 4000);
  assert.deepEqual(state, { count: 4, lastAt: 4000 });
  // 封顶 ×4，继续连喂仍保持 ×4
  state = Core.advanceFeedCombo(state, 5000);
  assert.deepEqual(state, { count: 4, lastAt: 5000 });
  // 超过 3500ms 窗口重置为 ×1；恰好 3500ms 仍连击
  assert.deepEqual(Core.advanceFeedCombo({ count: 2, lastAt: 1000 }, 4500), { count: 3, lastAt: 4500 });
  assert.deepEqual(Core.advanceFeedCombo({ count: 2, lastAt: 1000 }, 4501), { count: 1, lastAt: 4501 });
  // 非法时间/时钟回拨安全兜底且不修改入参
  const frozen = Object.freeze({ count: 2, lastAt: 1000 });
  assert.deepEqual(Core.advanceFeedCombo(frozen, NaN), { count: 0, lastAt: 0 });
  assert.deepEqual(Core.advanceFeedCombo(frozen, 0), { count: 0, lastAt: 0 });
  assert.deepEqual(Core.advanceFeedCombo(frozen, -5), { count: 0, lastAt: 0 });
  assert.deepEqual(Core.advanceFeedCombo(frozen, 500), { count: 1, lastAt: 500 });
  assert.equal(frozen.count, 2);
  assert.deepEqual(Core.advanceFeedCombo({ count: 99, lastAt: 10 }, 20), { count: 4, lastAt: 20 });
  assert.deepEqual(Core.advanceFeedCombo({ count: 0, lastAt: 10 }, 20), { count: 1, lastAt: 20 });
});

test('bond-feedback: 既有 bond-core 契约保持原样（LEVELS/getModifiers/getProgress/竞态奖励）', () => {
  assert.deepEqual(Core.getModifiers(0), {
    tier: 0,
    accessories: [],
    aura: 'none',
    actionBoost: 1,
    levelIndex: 0,
  });
  assert.deepEqual(Core.getModifiers(4), {
    tier: 3,
    accessories: ['collar', 'charm', 'sparkle', 'crown'],
    aura: 'radiant',
    actionBoost: 1.6,
    levelIndex: 4,
  });
  assert.deepEqual(Core.getUnlockedBehaviors(0), [
    'basic-companionship',
    'basic-pet-lines',
    'basic-feed',
    'basic-focus-feedback',
  ]);
  assert.equal(Core.getProgress(179).percent, 99);
  assert.equal(Core.getProgress(179).text, '179/180');
  assert.equal(Core.getProgress(999).text, '180 · MAX');
  assert.equal(Core.getLevelUpLine(2), '升到【亲密】啦！戴上闪亮小挂饰，你的每次专注我都超开心！');
  const feed = Core.applyFeed(Core.normalizeState({ treats: 3, activePetId: 'cat', pets: { cat: { affection: 12, fedCount: 0, focusCompletedCount: 0 } } }), { atMs: 1000 });
  assert.equal(feed.ok, true);
  assert.equal(feed.affectionAfter, 18);
  assert.equal(feed.levelIndexAfter, 1);
  assert.equal(feed.leveledUp, true);
});

test('bond-feedback: audio 导出严格 6 键且无参/带参/非法参数在 Node 安全返回 Promise<false>', async () => {
  assert.deepEqual(Object.keys(Audio), [
    'unlockAudio',
    'playCompletionChime',
    'isNotificationSupported',
    'sendBrowserNotification',
    'playTreatFeedback',
    'playLevelUpCheer',
  ]);
  assert.equal(Object.keys(Audio).length, 6);
  const calls = [
    () => Audio.playTreatFeedback(),
    () => Audio.playTreatFeedback({}),
    () => Audio.playTreatFeedback({ combo: 3, levelIndex: 2, species: 'cat' }),
    () => Audio.playTreatFeedback({ variant: 'cooldown' }),
    () => Audio.playTreatFeedback({ variant: 'pet', combo: 2 }),
    () => Audio.playTreatFeedback({ variant: 'signature' }),
    () => Audio.playTreatFeedback({ variant: 'unknown' }),
    () => Audio.playTreatFeedback('invalid'),
    () => Audio.playLevelUpCheer(),
    () => Audio.playLevelUpCheer({}),
    () => Audio.playLevelUpCheer({ levelIndex: 4 }),
    () => Audio.playLevelUpCheer({ levelIndex: 'bad' }),
  ];
  for (const call of calls) {
    const p = call();
    assert.ok(p instanceof Promise);
    assert.equal(await p, false);
  }
});

test('bond-feedback: audio 带参数扩展通过伪 AudioContext 验证分层调度（无参 100% 兼容旧波形）', async () => {
  const env = createFakeAudioEnv();
  await new Promise((resolve, reject) => {
    try {
      withFreshAudio(env.FakeAudioContext, async (fresh) => {
        // PR #4 合并后 playScheduledSound 仅使用已解锁的 audioContext，先按真实交互顺序解锁
        assert.equal(await fresh.unlockAudio(), true);
        // 1) 投喂无参：3 个三角波咀嚼音，频率/峰值/时序与旧实现一致
        env.oscillators.length = 0;
        assert.equal(await fresh.playTreatFeedback(), true);
        assert.equal(env.oscillators.length, 3);
        assert.deepEqual(
          env.oscillators.map((o) => o.type),
          ['triangle', 'triangle', 'triangle']
        );
        assert.deepEqual(
          env.oscillators.map((o) => firstFreq(o)),
          [260, 295, 360]
        );
        env.oscillators.forEach((o) => {
          const ramp = o.frequency.events.find((ev) => ev.type === 'ramp');
          assert.ok(ramp);
          assert.ok(ramp.value === 195 || ramp.value === 215 || ramp.value === 430);
          assert.ok(Math.abs(peakOf(o) - 0.1) < 1e-9);
          assert.ok(o.stopTime > o.startTime);
        });

        // 2) 连喂 ×3 + Lv.2：整体升调 1.13 + 高音铃 + 五度泛音（≤0.12）
        env.oscillators.length = 0;
        await fresh.playTreatFeedback({ combo: 3, levelIndex: 2, species: 'cat' });
        assert.equal(env.oscillators.length, 5);
        const baseStart = env.oscillators.slice(0, 3);
        baseStart.forEach((o) => {
          assert.equal(o.type, 'triangle');
          assert.ok(peakOf(o) <= 0.12);
        });
        assert.ok(Math.abs(firstFreq(baseStart[0]) - 260 * 1.13) < 1e-6);
        assert.ok(Math.abs(firstFreq(baseStart[1]) - 295 * 1.13) < 1e-6);
        assert.ok(Math.abs(firstFreq(baseStart[2]) - 360 * 1.13) < 1e-6);
        const extras = env.oscillators.slice(3);
        assert.deepEqual(extras.map((o) => o.type), ['sine', 'sine']);
        assert.ok(Math.abs(firstFreq(extras[0]) - 880) < 1e-6);
        assert.ok(Math.abs(firstFreq(extras[1]) - 659.25 * 1.13) < 1e-6);
        extras.forEach((o) => assert.ok(peakOf(o) <= 0.12));

        // 3) 物种微音色：企鹅正弦；小熊猫叠柔和泛音
        env.oscillators.length = 0;
        await fresh.playTreatFeedback({ species: 'penguin' });
        assert.equal(env.oscillators.length, 3);
        assert.ok(env.oscillators.every((o) => o.type === 'sine'));
        env.oscillators.length = 0;
        await fresh.playTreatFeedback({ species: 'redPanda' });
        assert.equal(env.oscillators.length, 4);
        assert.equal(env.oscillators[3].type, 'sine');

        // 4) variant：pet / signature / cooldown / 非法 variant 回退旧 feed
        env.oscillators.length = 0;
        await fresh.playTreatFeedback({ variant: 'cooldown' });
        assert.equal(env.oscillators.length, 1);
        assert.equal(env.oscillators[0].type, 'triangle');
        assert.equal(firstFreq(env.oscillators[0]), 190);
        env.oscillators.length = 0;
        await fresh.playTreatFeedback({ variant: 'pet', combo: 2 });
        assert.equal(env.oscillators.length, 1);
        assert.equal(env.oscillators[0].type, 'sine');
        assert.equal(firstFreq(env.oscillators[0]), 630);
        env.oscillators.length = 0;
        await fresh.playTreatFeedback({ variant: 'signature' });
        assert.equal(env.oscillators.length, 4);
        assert.deepEqual(
          env.oscillators.map((o) => firstFreq(o)),
          [587.33, 739.99, 880, 1174.66]
        );
        env.oscillators.length = 0;
        await fresh.playTreatFeedback({ variant: 'bogus' });
        assert.equal(env.oscillators.length, 3);
        assert.ok(env.oscillators.every((o) => o.type === 'triangle'));

        // 5) 升级欢呼：无参 4 音基准；Lv.1..4 逐级加厚；非法 levelIndex 退回基准
        const baseFreqs = [523.25, 659.25, 783.99, 1046.5];
        env.oscillators.length = 0;
        await fresh.playLevelUpCheer();
        assert.equal(env.oscillators.length, 4);
        assert.deepEqual(env.oscillators.map((o) => o.type), ['sine', 'sine', 'sine', 'sine']);
        assert.deepEqual(env.oscillators.map((o) => firstFreq(o)), baseFreqs);
        env.oscillators.forEach((o) => assert.ok(Math.abs(peakOf(o) - 0.13) < 1e-9));

        env.oscillators.length = 0;
        await fresh.playLevelUpCheer({ levelIndex: 1 });
        assert.equal(env.oscillators.length, 5);
        assert.equal(env.oscillators[4].type, 'triangle');
        assert.equal(firstFreq(env.oscillators[4]), 261.63);
        env.oscillators.length = 0;
        await fresh.playLevelUpCheer({});
        assert.equal(env.oscillators.length, 5, 'empty opts defaults levelIndex=1');

        env.oscillators.length = 0;
        await fresh.playLevelUpCheer({ levelIndex: 2 });
        assert.equal(env.oscillators.length, 6);
        assert.equal(firstFreq(env.oscillators[5]), 1318.51);

        env.oscillators.length = 0;
        await fresh.playLevelUpCheer({ levelIndex: 3 });
        assert.equal(env.oscillators.length, 8);
        env.oscillators.length = 0;
        await fresh.playLevelUpCheer({ levelIndex: 4 });
        assert.equal(env.oscillators.length, 10);
        assert.ok(env.oscillators.some((o) => firstFreq(o) === 2093));
        env.oscillators.forEach((o) => assert.ok(peakOf(o) <= 0.14));

        // 9 钳制为 4；字符串/NaN 非法参数退回 4 音基准
        env.oscillators.length = 0;
        await fresh.playLevelUpCheer({ levelIndex: 9 });
        assert.equal(env.oscillators.length, 10);
        env.oscillators.length = 0;
        await fresh.playLevelUpCheer({ levelIndex: 'bad' });
        assert.equal(env.oscillators.length, 4);
        env.oscillators.length = 0;
        await fresh.playLevelUpCheer({ levelIndex: NaN });
        assert.equal(env.oscillators.length, 4);
        resolve();
      });
    } catch (error) {
      reject(error);
    }
  });
});

test('bond-feedback: 视图层 Node 无 DOM require 冒烟与新 API 安全兜底', async () => {
  // Node 环境不应有 document
  assert.equal(typeof document, 'undefined');
  assert.equal(typeof PetView.getSpecies, 'function');
  assert.equal(typeof PetView.setSpecies, 'function');
  assert.equal(typeof PetView.triggerReaction, 'function');
  assert.equal(typeof PetView.say, 'function');
  assert.equal(typeof PetView.setModifiers, 'function');
  assert.equal(typeof PetView.getModifiers, 'function');
  assert.equal(typeof PetView.getStageInfo, 'function');
  assert.equal(PetView.getStageInfo(), null);
  assert.equal(PetView.triggerReaction('signature', null), false);
  const mods = PetView.setModifiers({
    tier: 2,
    accessories: ['collar', 'charm'],
    aura: 'glow',
    actionBoost: 1.3,
    levelIndex: 2,
  });
  assert.deepEqual(mods, {
    tier: 2,
    accessories: ['collar', 'charm'],
    actionBoost: 1.3,
    aura: 'glow',
    levelIndex: 2,
  });

  assert.equal(typeof BondView.onFocusCompleted, 'function');
  assert.equal(typeof BondView.getView, 'function');
  const ok = BondView.onFocusCompleted({
    mode: 'focus',
    token: 'node-smoke-1',
    atMs: 1000,
    soundEnabled: false,
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.gainedAffection, 4);
  assert.equal(ok.gainedTreats, 1);
  const dup = BondView.onFocusCompleted({
    mode: 'focus',
    token: 'node-smoke-1',
    atMs: 2000,
    soundEnabled: false,
  });
  assert.equal(dup.ok, false);
  assert.equal(dup.reason, 'duplicate-token');
  const view = BondView.getView('cat');
  assert.ok(view);
  assert.equal(view.species, 'cat');
  assert.equal(view.badgeText, 'Lv.1 初识');
  assert.equal(view.levelIndex, 0);
  assert.equal(view.modifiers.tier, 0);
  assert.ok(Object.isFrozen(Core.LEVELS));
  assert.ok(view.levelPerks);
  assert.deepEqual(view.levelPerks.accessories, []);
  assert.ok(Array.isArray(view.unlockedBehaviors));
  assert.equal(typeof view.cooldownRemainingMs, 'number');
  assert.equal(view.progress.text, '4/18');
});
