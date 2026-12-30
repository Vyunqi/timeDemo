'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const AI = require('../shared/pet-scene-ai.js');
const BG = require('../shared/pet-backgrounds.js');

function makeStage(overrides) {
  return Object.assign(
    {
      x: 46,
      y: 7,
      facing: 1,
      pose: 'stand',
      subState: 'walk',
      time: 0,
      minX: 4,
      maxX: 88,
      stageWidth: 116,
    },
    overrides || {}
  );
}

function makeRng(values) {
  let i = 0;
  const list = values && values.length ? values : [0.5];
  return function () {
    const value = list[i % list.length];
    i += 1;
    return value;
  };
}

function stepUntilPhase(ai, bg, stage, mode, targetPhase, opts, maxSteps) {
  const events = [];
  const limit = maxSteps || 1000;
  for (let i = 0; i < limit; i += 1) {
    const ev = AI.stepSceneAi(ai, bg, stage, mode, 0.05, opts || { rng: makeRng([0.5]) });
    events.push(...ev);
    if (ai.phase === targetPhase) return events;
  }
  throw new Error('did not reach phase ' + targetPhase + ' (current ' + ai.phase + ')');
}

/* -------------------- 1. 状态创建 / 模式与物件过滤 -------------------- */

test('pet-scene-ai: 初始冷却 10–18s、模式过滤与 none 无物件', () => {
  assert.equal(AI.AUTO_COOLDOWN_MIN, 10);
  assert.equal(AI.AUTO_COOLDOWN_MAX, 18);
  assert.equal(AI.SCENE_AI_VERSION, 1);
  assert.equal(AI.isModeAllowed('idle'), true);
  assert.equal(AI.isModeAllowed('shortBreak'), true);
  assert.equal(AI.isModeAllowed('focus'), false);
  assert.equal(AI.isModeAllowed('longBreak'), false);
  for (let i = 0; i < 40; i += 1) {
    const rng = makeRng([i / 40]);
    const cd = AI.randomCooldown(rng);
    assert.ok(cd >= 10 && cd <= 18, 'cooldown in [10,18]: ' + cd);
  }
  const ai = AI.createSceneAiState({ cooldownSec: 12 });
  assert.equal(ai.phase, 'cooldown');
  assert.equal(ai.cooldownLeft, 12);
  assert.equal(ai.targetProp, null);
  assert.equal(ai.emote, null);
  assert.equal(Object.isFrozen(AI), true);
  assert.equal(AI.getEligibleProps(BG.getBackground('creamDesk'), 'idle').length, 3);
  assert.equal(AI.getEligibleProps(BG.getBackground('creamDesk'), 'shortBreak').length, 3);
  assert.equal(AI.getEligibleProps(BG.getBackground('creamDesk'), 'focus').length, 0);
  assert.equal(AI.getEligibleProps(BG.getBackground('creamDesk'), 'longBreak').length, 0);
  assert.equal(AI.getEligibleProps(BG.getBackground('none'), 'idle').length, 0);
});

/* -------------------- 2. 宽跑道自主漫游 / 停坐 / 转向 -------------------- */

test('pet-scene-ai: 宽跑道 [4,88] idle 15px/s、shortBreak 20px/s 漫游并在边界折返', () => {
  const bg = BG.getBackground('creamDesk');
  const idle = AI.createSceneAiState({ cooldownSec: 100, strollTimer: 50 });
  const s1 = makeStage({ x: 40, facing: 1, subState: 'walk' });
  AI.stepSceneAi(idle, bg, s1, 'idle', 1.0, { rng: makeRng([0.5]) });
  assert.equal(s1.x, 55);
  assert.equal(s1.facing, 1);
  assert.equal(s1.pose === 'walk1' || s1.pose === 'walk2', true);

  const sb = AI.createSceneAiState({ cooldownSec: 100, strollTimer: 50 });
  const s2 = makeStage({ x: 40, facing: -1, subState: 'walk' });
  AI.stepSceneAi(sb, bg, s2, 'shortBreak', 1.0, { rng: makeRng([0.5]) });
  assert.equal(s2.x, 20);
  assert.equal(s2.facing, -1);

  // 边界折返
  const edge = AI.createSceneAiState({ cooldownSec: 100, strollTimer: 50 });
  const s3 = makeStage({ x: 87, facing: 1, subState: 'walk' });
  AI.stepSceneAi(edge, bg, s3, 'idle', 1.0, { rng: makeRng([0.5]) });
  assert.equal(s3.x, 88);
  assert.equal(s3.facing, -1);
  AI.stepSceneAi(edge, bg, s3, 'idle', 1.0, { rng: makeRng([0.5]) });
  assert.equal(s3.x, 73);

  const leftEdge = AI.createSceneAiState({ cooldownSec: 100, strollTimer: 50 });
  const s4 = makeStage({ x: 5, facing: -1, subState: 'walk' });
  AI.stepSceneAi(leftEdge, bg, s4, 'idle', 1.0, { rng: makeRng([0.5]) });
  assert.equal(s4.x, 4);
  assert.equal(s4.facing, 1);

  // 停坐态不位移并显示 sit/sitBlink
  const sit = AI.createSceneAiState({ cooldownSec: 100, strollTimer: 50 });
  const s5 = makeStage({ x: 46, facing: 1, subState: 'sit', time: 1.0 });
  AI.stepSceneAi(sit, bg, s5, 'idle', 0.5, { rng: makeRng([0.5]) });
  assert.equal(s5.x, 46);
  assert.equal(s5.pose === 'sit' || s5.pose === 'sitBlink', true);
  assert.equal(s5.subState, 'sit');
});

test('pet-scene-ai:  strollTimer 到期在 walk/sit 间切换并可能转向', () => {
  const bg = BG.getBackground('creamDesk');
  const ai = AI.createSceneAiState({ cooldownSec: 100, strollTimer: 0.2 });
  const stage = makeStage({ x: 46, facing: 1, subState: 'walk' });
  // rng 0.1 满足转向 <0.48；从 walk 切换为 sit
  API_stepFor(ai, bg, stage, 'idle', 0.3, [0.1]);
  assert.equal(stage.subState, 'sit');
  assert.equal(ai.strollTimer > 1.5 && ai.strollTimer <= 3.5, true);
  API_stepFor(ai, bg, stage, 'idle', 3.5, [0.1]);
  // 从 sit 切回 walk 并转向
  assert.equal(stage.subState, 'walk');
  assert.equal(stage.facing, -1);
});

function API_stepFor(ai, bg, stage, mode, seconds, rngValues) {
  const steps = Math.max(1, Math.ceil(seconds / 0.05));
  for (let i = 0; i < steps; i += 1) {
    AI.stepSceneAi(ai, bg, stage, mode, 0.05, { rng: makeRng(rngValues || [0.5]) });
  }
}

/* -------------------- 3. 随机物件调度 10–18s / 权重 / 避开上次 -------------------- */

test('pet-scene-ai: 冷却到点自动挑选 prop、避开上次并受 10–18s 随机冷却约束', () => {
  const bg = BG.getBackground('creamDesk');
  const ai = AI.createSceneAiState({ cooldownSec: 0.1, strollTimer: 50 });
  ai.lastPropId = 'deskLamp';
  const stage = makeStage({ x: 46, subState: 'sit' });
  const events = AI.stepSceneAi(ai, bg, stage, 'idle', 0.2, { rng: makeRng([0.0]) });
  assert.equal(events.length, 1);
  assert.equal(events[0].type, 'autoPick');
  assert.notEqual(events[0].prop.id, 'deskLamp', '应避开上一次物件');
  assert.equal(ai.phase, 'travel');
  assert.equal(ai.source, 'auto');
  assert.equal(ai.targetProp.id, events[0].prop.id);

  // 交互结束后冷却应落在 10–18 秒
  stepUntilPhase(ai, bg, stage, 'idle', 'interact', { rng: makeRng([0.5]) }, 500);
  const endEvents = stepUntilPhase(ai, bg, stage, 'idle', 'cooldown', { rng: makeRng([0.25]) }, 500);
  assert.ok(endEvents.some((e) => e.type === 'interactEnd'));
  assert.ok(ai.cooldownLeft >= 10 && ai.cooldownLeft <= 18, 'cooldown=' + ai.cooldownLeft);
});

test('pet-scene-ai: 权重随机选择与单物件/空物件兜底', () => {
  const weightedBg = {
    props: [
      { id: 'a', allowedModes: ['idle'], weight: 1 },
      { id: 'b', allowedModes: ['idle'], weight: 3 },
    ],
  };
  const ai = AI.createSceneAiState({ cooldownSec: 10 });
  ai.lastPropId = null;
  assert.equal(AI.pickRandomProp(weightedBg, ai, 'idle', makeRng([0.1])).id, 'a');
  assert.equal(AI.pickRandomProp(weightedBg, ai, 'idle', makeRng([0.24])).id, 'a');
  assert.equal(AI.pickRandomProp(weightedBg, ai, 'idle', makeRng([0.26])).id, 'b');
  assert.equal(AI.pickRandomProp(weightedBg, ai, 'idle', makeRng([0.99])).id, 'b');
  assert.equal(AI.pickRandomProp({ props: [] }, ai, 'idle', makeRng([0.5])), null);
  assert.equal(AI.pickRandomProp({ props: [{ id: 'only', allowedModes: ['idle'], weight: 1 }] }, { lastPropId: 'only' }, 'idle', makeRng([0.5])).id, 'only');
});

/* -------------------- 4. 旅行 → 互动 → 表情/微动画生命周期 -------------------- */

test('pet-scene-ai: 自动小跑到 standX → 面向 facing → poses + 像素表情 + propAnim 微动画 → 结束', () => {
  const bg = BG.getBackground('creamDesk');
  const prop = bg.props.find((p) => p.id === 'miniPlant');
  const ai = AI.createSceneAiState({ cooldownSec: 50 });
  const stage = makeStage({ x: 20, facing: 1, subState: 'walk', time: 0.1 });
  const res = AI.requestPropInteraction(bg, ai, 'miniPlant', { source: 'auto', mode: 'idle', reducedMotion: false });
  assert.equal(res.ok, true);
  assert.equal(ai.phase, 'travel');
  assert.equal(AI.getPropAnim(ai), null, '旅行中不驱动物件微动画');
  const events = stepUntilPhase(ai, bg, stage, 'idle', 'interact', { rng: makeRng([0.5]) }, 500);
  assert.ok(events.some((e) => e.type === 'interactStart' && e.prop.id === 'miniPlant' && e.source === 'auto'));
  assert.equal(stage.x, prop.standX);
  assert.equal(stage.facing, prop.facing);
  assert.equal(AI.getEmote(ai).key, 'heart');
  assert.equal(AI.getEmote(ai).left > 0, true);
  const anim = AI.getPropAnim(ai);
  assert.equal(anim.propId, 'miniPlant');
  assert.equal(anim.kind, 'plantWiggle');
  assert.equal(anim.duration, prop.durationSec);
  assert.equal(anim.progress >= 0 && anim.progress <= 1, true);

  // 互动中姿势按 poses 推进
  const observed = [];
  for (let i = 0; i < 200 && ai.phase === 'interact'; i += 1) {
    AI.stepSceneAi(ai, bg, stage, 'idle', 0.05, { rng: makeRng([0.5]) });
    observed.push(stage.pose);
  }
  assert.ok(observed.includes('peekR'));
  assert.ok(observed.includes('petHappy'));
  assert.equal(ai.phase, 'cooldown');
  assert.equal(AI.getPropAnim(ai), null);
  assert.equal(stage.facing, prop.facing);
});

test('pet-scene-ai: 旅行超时 7s 保护仍会进入互动', () => {
  const bg = BG.getBackground('bambooGarden');
  const ai = AI.createSceneAiState({ cooldownSec: 50 });
  const stage = makeStage({ x: 4, subState: 'sit', facing: 1 });
  AI.requestPropInteraction(bg, ai, 'stoneLantern', { source: 'auto', mode: 'shortBreak' });
  let events = [];
  for (let i = 0; i < 8; i += 1) {
    events = AI.stepSceneAi(ai, bg, stage, 'shortBreak', 1.0, { rng: makeRng([0.5]) });
    if (events.some((e) => e.type === 'interactStart')) break;
  }
  assert.equal(ai.phase, 'interact');
  assert.ok(events.some((e) => e.type === 'interactStart'));
});

/* -------------------- 5. 用户点击召唤（summonToProp）多种调用方式 -------------------- */

test('pet-scene-ai: summonToProp / requestPropInteraction 支持用户点击，立即覆盖冷却并加快小跑', () => {
  const bg = BG.getBackground('creamDesk');
  const ai = AI.createSceneAiState({ cooldownSec: 50 });
  const stage = makeStage({ x: 50, subState: 'sit' });
  // 标准签名 (bg, ai, propId, opts)
  let res = AI.summonToProp(bg, ai, 'deskLamp', { source: 'user', mode: 'idle', reducedMotion: false });
  assert.equal(res.ok, true);
  assert.equal(ai.phase, 'travel');
  assert.equal(ai.source, 'user');
  assert.equal(ai.targetProp.id, 'deskLamp');
  // 用户速度 46 px/s：0.2s 推进 9.2 逻辑 px
  const beforeX = stage.x;
  AI.stepSceneAi(ai, bg, stage, 'idle', 0.2, { rng: makeRng([0.5]) });
  assert.ok(Math.abs(stage.x - (beforeX - 9.2)) < 0.01, '用户点击小跑速度 46/s，向左接近 standX=18');
  assert.equal(stage.facing, -1);
  // 立即到达互动
  const events = stepUntilPhase(ai, bg, stage, 'idle', 'interact', { rng: makeRng([0.5]) }, 200);
  assert.ok(events.some((e) => e.type === 'interactStart' && e.source === 'user'));

  // 简写签名 (ai, propId, { background, mode, reducedMotion })
  const ai2 = AI.createSceneAiState({ cooldownSec: 50 });
  const stage2 = makeStage({ x: 50 });
  res = AI.summonToProp(ai2, 'teaCup', { background: bg, source: 'user', mode: 'shortBreak', reducedMotion: false });
  assert.equal(res.ok, true);
  assert.equal(ai2.targetProp.id, 'teaCup');
  // state 包装签名 ({ ai, background, mode, reducedMotion }, propId)
  const ai3 = AI.createSceneAiState({ cooldownSec: 50 });
  res = AI.summonToProp({ ai: ai3, background: bg, mode: 'idle', reducedMotion: false }, 'miniPlant');
  assert.equal(res.ok, true);
  assert.equal(ai3.targetProp.id, 'miniPlant');
  assert.equal(ai3.source, 'user');
  // 旅行/互动过程中点击同一背景另一个物件可立即重定向
  res = AI.requestPropInteraction(bg, ai2, 'deskLamp', { source: 'user', mode: 'shortBreak' });
  assert.equal(res.ok, true);
  assert.equal(ai2.phase, 'travel');
  assert.equal(ai2.targetProp.id, 'deskLamp');
  assert.equal(ai2.source, 'user');
  // 不属于当前背景的物件应拒绝
  assert.equal(AI.summonToProp(ai2, 'succulent', { background: bg, mode: 'shortBreak' }).ok, false);
  assert.equal(AI.summonToProp(bg, ai3, 'notAProp', { source: 'user', mode: 'idle' }).ok, false);
});

/* -------------------- 6. 专注 / 长休严格禁扰 + reduced-motion -------------------- */

test('pet-scene-ai: focus 与 longBreak 严格禁扰（取消阶段/表情/动画，不移动不触发）', () => {
  const bg = BG.getBackground('creamDesk');
  ['focus', 'longBreak'].forEach((mode) => {
    const ai = AI.createSceneAiState({ cooldownSec: 0 });
    const stage = makeStage({ x: 30, facing: 1, subState: 'walk', pose: 'stand', time: 1 });
    // 先进入互动态
    AI.requestPropInteraction(bg, ai, 'deskLamp', { source: 'user', mode: 'idle' });
    stepUntilPhase(ai, bg, stage, 'idle', 'interact', { rng: makeRng([0.5]) }, 400);
    assert.equal(ai.phase, 'interact');
    const xBefore = stage.x;
    const poseBefore = stage.pose;
    const events = [];
    for (let i = 0; i < 100; i += 1) {
      events.push(...AI.stepSceneAi(ai, bg, stage, mode, 0.05, { rng: makeRng([0.0]) }));
    }
    assert.equal(events.length, 0, mode + ' 不应产生任何互动/选择事件');
    assert.equal(ai.phase, 'cooldown');
    assert.equal(ai.targetProp, null);
    assert.equal(ai.emote, null);
    assert.equal(AI.getPropAnim(ai), null);
    assert.equal(stage.x, xBefore, mode + ' 不应移动宠物');
    assert.equal(stage.pose, poseBefore);
    assert.equal(AI.requestPropInteraction(bg, ai, 'deskLamp', { source: 'user', mode: mode }).ok, false);
    assert.equal(AI.summonToProp(bg, ai, 'teaCup', { source: 'user', mode: mode }).ok, false);
  });
});

test('pet-scene-ai: reducedMotion 停止自动调度、位移与物件微动画，保持静态降级', () => {
  const bg = BG.getBackground('creamDesk');
  const ai = AI.createSceneAiState({ cooldownSec: 0.01, strollTimer: 0.01 });
  const stage = makeStage({ x: 46, facing: 1, subState: 'walk', pose: 'sit' });
  for (let i = 0; i < 20; i += 1) {
    const events = AI.stepSceneAi(ai, bg, stage, 'idle', 1.0, { reducedMotion: true, rng: makeRng([0.0]) });
    assert.equal(events.length, 0);
  }
  assert.equal(ai.phase, 'cooldown');
  assert.equal(ai.targetProp, null);
  assert.equal(ai.emote, null);
  assert.equal(AI.getPropAnim(ai), null);
  assert.equal(stage.x, 46, 'reducedMotion 不得位移');
  assert.equal(stage.pose, 'sit');
  assert.equal(AI.requestPropInteraction(bg, ai, 'deskLamp', { source: 'auto', mode: 'idle', reducedMotion: true }).ok, false);
  assert.equal(AI.summonToProp(bg, ai, 'deskLamp', { source: 'user', mode: 'idle', reducedMotion: true }).ok, false);
});

/* -------------------- 7. 点击热区 / 取消 / 零经济变动 -------------------- */

test('pet-scene-ai: findPropAt 命中逻辑与 clickable=false 过滤', () => {
  const bg = BG.getBackground('creamDesk');
  const canvasRect = { left: 14, top: 20, width: 232, height: 72 };
  // deskLamp 逻辑 x=8..17,y=11..27；取逻辑 (12,15) → CSS (14+24, 20+30)
  const hit = AI.findPropAt(bg, canvasRect, 38, 50, 0);
  assert.equal(hit && hit.id, 'deskLamp');
  // 空白点（逻辑 x=50,y=15）不命中任何物件
  assert.equal(AI.findPropAt(bg, canvasRect, 14 + 50 * 2, 20 + 15 * 2, 0), null);
  // 越界/空参安全
  assert.equal(AI.findPropAt(bg, null, 38, 50, 0), null);
  assert.equal(AI.findPropAt(bg, canvasRect, NaN, 50, 0), null);
  assert.equal(AI.findPropAt(null, canvasRect, 38, 50, 0), null);
  // clickable=false 的物件不被点击命中
  const noClick = {
    canvasSize: bg.canvasSize,
    props: [{ id: 'x', x: 8, y: 11, width: 10, height: 17, clickable: false }],
  };
  assert.equal(AI.findPropAt(noClick, canvasRect, 38, 50, 0), null);
  // none 无 props
  assert.equal(AI.findPropAt(BG.getBackground('none'), canvasRect, 100, 60, 0), null);
});

test('pet-scene-ai: cancelSceneAi 清空阶段/表情/目标并保留合法冷却；状态机 0 经济字段', () => {
  const bg = BG.getBackground('creamDesk');
  const ai = AI.createSceneAiState({ cooldownSec: 12 });
  const stage = makeStage({ x: 46 });
  AI.requestPropInteraction(bg, ai, 'deskLamp', { source: 'user', mode: 'idle' });
  stepUntilPhase(ai, bg, stage, 'idle', 'interact', { rng: makeRng([0.5]) }, 400);
  assert.equal(ai.phase, 'interact');
  AI.cancelSceneAi(ai);
  assert.equal(ai.phase, 'cooldown');
  assert.equal(ai.targetProp, null);
  assert.equal(ai.emote, null);
  assert.equal(AI.getPropAnim(ai), null);
  assert.ok(ai.cooldownLeft >= 0);
  // 状态与事件不得包含经济/音效/奖励字段
  const keys = Object.keys(ai);
  ['coins', 'affection', 'reward', 'audio', 'sound', 'score'].forEach((k) => {
    assert.equal(keys.includes(k), false, 'AI state 不应包含 ' + k);
  });
  const events = AI.stepSceneAi(ai, bg, stage, 'idle', 0.05, { rng: makeRng([0.5]) });
  const evText = JSON.stringify(events);
  ['coins', 'affection', 'reward', 'audio', 'sound'].forEach((k) => {
    assert.equal(evText.includes(k), false, 'AI events 不应包含 ' + k);
  });
  // reset 可用于切背景/回到初始
  AI.resetSceneAi(ai, { cooldownSec: 11 });
  assert.equal(ai.cooldownLeft, 11);
  assert.equal(ai.lastPropId, null);
  assert.equal(ai.phase, 'cooldown');
});

test('pet-scene-ai: skyHorizon 3 个气象物件均可召唤互动、跑位站位并驱动微动画', () => {
  const bg = BG.getBackground('skyHorizon');
  assert.ok(bg && bg.dynamic === true, '缺少 skyHorizon 动态背景');
  const propIds = ['weatherChime', 'skyLantern', 'rainSaucerPlant'];
  propIds.forEach((propId) => {
    const prop = bg.props.find((p) => p.id === propId);
    assert.ok(prop, '缺少 prop ' + propId);
    const ai = AI.createSceneAiState({ cooldownSec: 12 });
    const stage = makeStage({ x: prop.standX > 46 ? 20 : 80 });
    const requested = AI.requestPropInteraction(bg, ai, propId, {
      source: 'user',
      mode: 'idle',
      reducedMotion: false,
    });
    assert.equal(requested.ok, true, propId + ' 应允许用户点击召唤');
    const events = stepUntilPhase(ai, bg, stage, 'idle', 'interact', { rng: makeRng([0.5]) }, 800);
    const startEv = events.find((e) => e.type === 'interactStart' && e.prop.id === propId);
    assert.ok(startEv, propId + ' 应触发 interactStart');
    assert.equal(startEv.source, 'user');
    assert.equal(startEv.line, prop.lines[0]);
    assert.equal(stage.x, prop.standX, propId + ' 应小跑到 standX');
    assert.equal(stage.facing, prop.facing);
    AI.stepSceneAi(ai, bg, stage, 'idle', 0.1, { rng: makeRng([0.5]) });
    assert.ok(prop.poses.includes(stage.pose), propId + ' 进入互动姿态');
    const anim = AI.getPropAnim(ai);
    assert.equal(anim.propId, propId);
    assert.equal(anim.kind, prop.propAnimKind);
    const endEvents = stepUntilPhase(ai, bg, stage, 'idle', 'cooldown', { rng: makeRng([0.5]) }, 800);
    assert.ok(endEvents.some((e) => e.type === 'interactEnd' && e.prop.id === propId));

    // focus / longBreak 下仍严格禁扰
    const blockedAi = AI.createSceneAiState({ cooldownSec: 12 });
    assert.equal(
      AI.requestPropInteraction(bg, blockedAi, propId, { source: 'user', mode: 'focus', reducedMotion: false }).reason,
      'mode-blocked'
    );
    assert.equal(
      AI.requestPropInteraction(bg, blockedAi, propId, { source: 'user', mode: 'longBreak', reducedMotion: false }).reason,
      'mode-blocked'
    );
  });
});
