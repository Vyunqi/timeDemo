'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const Pixels = require('../src/pet-pixels.js');
const PetCore = require('../src/pet-core.js');
const BondCore = require('../src/bond-core.js');

const SPECIES = ['cat', 'dog', 'redPanda', 'penguin'];
const CORE_POSES = [
  'stand',
  'walk1',
  'walk2',
  'sit',
  'sitBlink',
  'focus1',
  'focus2',
  'sleep1',
  'sleep2',
  'petSquish',
  'petHappy',
  'eat1',
  'eat2',
  'celebrate1',
  'celebrate2',
];
const EXTRA_POSES = [
  'stretch1',
  'stretch2',
  'yawn',
  'peekL',
  'peekR',
  'focusBlink',
  'heartPose',
  'sig1',
  'sig2',
  'parade1',
  'parade2',
];
const LEGACY_FRAME_SHA256 = 'cf72eb909206a02168666202735fcda8d5c70278ea93d0ab388d781e57697174';

function fixedRng(value) {
  return function () {
    return value;
  };
}

function rngSeq(values) {
  let i = 0;
  return function () {
    const v = values[Math.min(i, values.length - 1)];
    i += 1;
    return v;
  };
}

function stepMany(state, totalMs, stepMs, rng, onStep) {
  let elapsed = 0;
  while (elapsed < totalMs) {
    const dt = Math.min(stepMs, totalMs - elapsed);
    Pixels.stepPixelStage(state, dt, rng);
    elapsed += dt;
    if (onStep) onStep(state, elapsed);
  }
  return state;
}

function inkedCount(frame) {
  let n = 0;
  for (let y = 0; y < frame.length; y++) {
    for (let x = 0; x < frame[y].length; x++) {
      if (frame[y][x] !== '.') n += 1;
    }
  }
  return n;
}

test('pet-actions: 扩展姿势清单独立于既有 15 项核心姿势且全部冻结', () => {
  assert.deepEqual(Array.from(Pixels.POSES), CORE_POSES);
  assert.equal(Pixels.POSES.length, 15);
  assert.deepEqual(Array.from(Pixels.EXTRA_POSES), EXTRA_POSES);
  assert.equal(Pixels.EXTRA_POSES.length, 11);
  assert.ok(Object.isFrozen(Pixels.EXTRA_POSES));
  assert.ok(Object.isFrozen(Pixels.EXTRA_FRAMES));
  assert.ok(Object.isFrozen(Pixels.EXTRA_ANCHORS));
  SPECIES.forEach((sp) => {
    assert.deepEqual(
      Object.keys(Pixels.EXTRA_FRAMES[sp]).sort(),
      EXTRA_POSES.slice().sort(),
      sp + ' extra frame keys'
    );
    assert.deepEqual(
      Object.keys(Pixels.EXTRA_ANCHORS[sp]).sort(),
      EXTRA_POSES.slice().sort(),
      sp + ' extra anchor keys'
    );
    assert.ok(Object.isFrozen(Pixels.EXTRA_FRAMES[sp]));
    assert.ok(Object.isFrozen(Pixels.EXTRA_ANCHORS[sp]));
    EXTRA_POSES.forEach((pose) => {
      assert.ok(Object.isFrozen(Pixels.EXTRA_FRAMES[sp][pose]), sp + '.' + pose + ' frame frozen');
      assert.ok(Object.isFrozen(Pixels.EXTRA_ANCHORS[sp][pose]), sp + '.' + pose + ' anchor frozen');
    });
  });
  assert.equal(SPECIES.length * Pixels.EXTRA_POSES.length, 44);
  assert.equal(SPECIES.length * Pixels.POSES.length, 60);
});

test('pet-actions: 既有 60 帧逐像素零变化快照与旧锚点契约零回归', () => {
  const hash = crypto.createHash('sha256');
  let count = 0;
  SPECIES.forEach((sp) => {
    Pixels.POSES.forEach((pose) => {
      const frame = Pixels.FRAMES[sp][pose];
      hash.update(sp + '|' + pose + '|' + frame.join('/') + '\n');
      const anchor = Pixels.ANCHORS[sp][pose];
      assert.equal(anchor.charmY, anchor.neckY + 1);
      assert.equal(anchor.crownX, 9);
      assert.equal(anchor.crownX, Pixels.getPoseAnchor(sp, pose).crownX);
      assert.equal(anchor.mouthX, 12);
      assert.equal(anchor.crownY, Math.max(0, anchor.headY - 3));
      assert.ok(anchor.crownY >= 0 && anchor.crownY <= 20);
      assert.ok(anchor.neckY >= 0 && anchor.neckY <= 23);
      assert.ok(anchor.mouthY >= 0 && anchor.mouthY <= 23);
      assert.equal(anchor.isSleep, pose === 'sleep1' || pose === 'sleep2');
      count += 1;
    });
  });
  assert.equal(count, 60);
  assert.equal(hash.digest('hex'), LEGACY_FRAME_SHA256, 'legacy 60 frames must remain byte-identical');
  assert.equal(Pixels.getPoseFrame('cat', 'stand'), Pixels.FRAMES.cat.stand);
  assert.equal(Pixels.getPoseFrame('unknown', 'stand'), Pixels.FRAMES.cat.stand);
  assert.equal(Pixels.getPoseFrame('cat', 'nope'), Pixels.FRAMES.cat.stand);
  assert.equal(Pixels.getPoseAnchor('dog', 'nope'), Pixels.ANCHORS.dog.stand);
});

test('pet-actions: 新 44 帧均为 24×24 奶油像素、暖棕描边、无纯黑、非透明像素 > 60 且确定性生成', () => {
  let count = 0;
  SPECIES.forEach((sp) => {
    const palette = Pixels.PALETTES[sp];
    Object.keys(palette).forEach((key) => {
      assert.match(palette[key], /^#[0-9A-Fa-f]{6}$/);
      assert.notEqual(palette[key].toUpperCase(), '#000000');
    });
    EXTRA_POSES.forEach((pose) => {
      const frame = Pixels.EXTRA_FRAMES[sp][pose];
      assert.ok(Array.isArray(frame), sp + '.' + pose);
      assert.equal(frame.length, 24);
      let inked = 0;
      frame.forEach((row) => {
        assert.equal(row.length, 24, sp + '.' + pose + ' row width');
        for (let col = 0; col < row.length; col++) {
          const ch = row[col];
          assert.ok(
            ch === '.' || Object.prototype.hasOwnProperty.call(palette, ch),
            sp + '.' + pose + ' unknown char ' + ch
          );
          if (ch !== '.') inked += 1;
        }
      });
      assert.ok(inked > 60, sp + '.' + pose + ' inked=' + inked);
      assert.ok(frame.join('').indexOf('k') !== -1, sp + '.' + pose + ' needs outline k');
      assert.equal(inkedCount(frame), inked);
      assert.deepEqual(frame, Pixels.buildExtraFrameGrid(sp, pose));
      assert.equal(frame, Pixels.EXTRA_FRAMES[sp][pose]);
      assert.equal(Pixels.getPoseFrame(sp, pose), frame);
      count += 1;
    });
  });
  assert.equal(count, 44);
});

test('pet-actions: 扩展锚点 8 字段、边界、hideNeck 语义与 Lv.4 全配饰不越界', () => {
  const allPoses = CORE_POSES.concat(EXTRA_POSES);
  SPECIES.forEach((sp) => {
    EXTRA_POSES.forEach((pose) => {
      const anchor = Pixels.EXTRA_ANCHORS[sp][pose];
      assert.deepEqual(
        Object.keys(anchor).sort(),
        ['charmY', 'crownX', 'crownY', 'headY', 'isSleep', 'mouthX', 'mouthY', 'neckY']
      );
      assert.equal(anchor.charmY, anchor.neckY + 1);
      assert.equal(anchor.mouthX, 12);
      assert.ok(anchor.neckY >= 0 && anchor.neckY <= 23);
      assert.ok(anchor.charmY >= 0 && anchor.charmY <= 23);
      assert.ok(anchor.mouthY >= 0 && anchor.mouthY <= 23);
      assert.ok(anchor.crownY >= 0 && anchor.crownY <= 20);
      assert.ok(anchor.crownX >= 0 && anchor.crownX + 6 <= 23);
      assert.ok(anchor.crownY + 3 <= 23);
      assert.equal(typeof anchor.isSleep, 'boolean');
      assert.equal(anchor, Pixels.getPoseAnchor(sp, pose));
    });
    // hideNeck 规则：猫/企鹅招牌与四足伸懒腰隐藏颈部配饰，其余完整佩戴
    assert.equal(Pixels.EXTRA_ANCHORS.cat.sig1.isSleep, true);
    assert.equal(Pixels.EXTRA_ANCHORS.cat.sig2.isSleep, true);
    assert.equal(Pixels.EXTRA_ANCHORS.penguin.sig1.isSleep, true);
    assert.equal(Pixels.EXTRA_ANCHORS.penguin.sig2.isSleep, true);
    assert.equal(Pixels.EXTRA_ANCHORS.dog.sig1.isSleep, false);
    assert.equal(Pixels.EXTRA_ANCHORS.redPanda.sig2.isSleep, false);
    ['cat', 'dog', 'redPanda'].forEach((s) => {
      assert.equal(Pixels.EXTRA_ANCHORS[s].stretch1.isSleep, true);
      assert.equal(Pixels.EXTRA_ANCHORS[s].stretch2.isSleep, true);
    });
    assert.equal(Pixels.EXTRA_ANCHORS.penguin.stretch1.isSleep, false);
    ['peekL', 'peekR', 'focusBlink', 'yawn', 'heartPose', 'parade1', 'parade2'].forEach((pose) => {
      assert.equal(Pixels.EXTRA_ANCHORS[sp][pose].isSleep, false, sp + '.' + pose);
    });
    assert.equal(
      Pixels.getPoseAnchor(sp, 'focusBlink').headY,
      Pixels.getPoseAnchor(sp, 'focus1').headY
    );
    assert.equal(Pixels.getPoseAnchor(sp, 'yawn').headY, Pixels.getPoseAnchor(sp, 'sit').headY);
    // Lv.4 全配饰叠合像素边界检查（含隐藏颈部配饰）
    allPoses.forEach((pose) => {
      const a = Pixels.EXTRA_ANCHORS[sp][pose] || Pixels.ANCHORS[sp][pose];
      const within = (x0, x1, y0, y1) =>
        x0 >= 0 && x1 <= 23 && y0 >= 0 && y1 <= 23;
      if (!a.isSleep) {
        assert.ok(within(7, 16, a.neckY, a.neckY), sp + '.' + pose + ' collar bounds');
        assert.ok(within(10, 13, a.charmY, a.charmY + 1), sp + '.' + pose + ' charm bounds');
      }
      assert.ok(within(1, 3, 4, 6), sp + '.' + pose + ' sparkleL bounds');
      assert.ok(within(21, 23, 3, 5), sp + '.' + pose + ' sparkleR bounds');
      assert.ok(within(a.crownX, a.crownX + 6, a.crownY, a.crownY + 3), sp + '.' + pose + ' crown bounds');
    });
  });
});

test('pet-actions: 物种招牌元数据与 bond-core 解锁名/ID 同源一致', () => {
  assert.deepEqual(Object.keys(Pixels.SPECIES_SIGNATURE_META).sort(), SPECIES.slice().sort());
  const expected = {
    cat: ['roll', '翻肚皮打滚'],
    dog: ['spin', '兴奋转圈摇尾'],
    redPanda: ['standWave', '立起高举双爪'],
    penguin: ['bellySlide', '肚皮贴桌滑行'],
  };
  SPECIES.forEach((sp) => {
    const meta = Pixels.SPECIES_SIGNATURE_META[sp];
    assert.ok(Object.isFrozen(meta));
    assert.equal(meta.id, expected[sp][0]);
    assert.equal(meta.name, expected[sp][1]);
    assert.equal(meta.minLevelIndex, 2);
    assert.deepEqual(Array.from(meta.poses), ['sig1', 'sig2']);
    assert.equal(BondCore.SIGNATURE_ACTION_IDS[sp], meta.id);
    assert.equal(BondCore.SIGNATURE_ACTION_NAMES[sp], meta.name);
  });
});

test('pet-actions: 新场景台词（召唤/连摸/招牌）四物种齐全且不破坏既有 lines.pet 两句轮换', () => {
  const requiredNew = ['summon', 'combo', 'signature'];
  const expectedSig = {
    cat: '翻出软软肚皮给你摸~ 呼噜呼噜踩奶中喵！',
    dog: '汪汪汪！开心到原地转圈圈，尾巴要起飞啦！',
    redPanda: '看我的高举双爪必杀技！哼哼，其实是在求贴贴~',
    penguin: '咻——肚皮滑行出动！滑到你身边加油打气！',
  };
  SPECIES.forEach((sp) => {
    assert.equal(PetCore.getLines(sp, 'pet').length, 2, sp + ' lines.pet length stays 2');
    requiredNew.forEach((scene) => {
      const lines = PetCore.getLines(sp, scene);
      assert.ok(Array.isArray(lines) && lines.length >= 1, sp + '.' + scene);
      assert.ok(lines[0].trim().length > 0);
    });
    assert.equal(PetCore.getLines(sp, 'signature')[0], expectedSig[sp]);
    assert.ok(Object.isFrozen(PetCore.getSpecies(sp).lines.signature));
    assert.equal(PetCore.getLines('unknown', 'signature')[0], expectedSig.cat);
  });
});

test('pet-actions: advancePetCombo 2200ms 窗口、3 连上限、第 4 下回稳、非法输入与不可变', () => {
  assert.equal(PetCore.PET_COMBO_WINDOW_MS, 2200);
  assert.equal(PetCore.PET_COMBO_MAX, 3);
  const prev = Object.freeze({ count: 0, lastAt: 0 });
  const c1 = PetCore.advancePetCombo(prev, 1000);
  assert.deepEqual(c1, { count: 1, lastAt: 1000 });
  const c2 = PetCore.advancePetCombo(c1, 2000);
  assert.deepEqual(c2, { count: 2, lastAt: 2000 });
  const c3 = PetCore.advancePetCombo(c2, 3000);
  assert.deepEqual(c3, { count: 3, lastAt: 3000 });
  // 第 4 下在窗口内平滑回稳重置为 1
  const c4 = PetCore.advancePetCombo(c3, 3500);
  assert.deepEqual(c4, { count: 1, lastAt: 3500 });
  // 恰好 2200ms 边界仍算连击，超过则重置
  assert.deepEqual(PetCore.advancePetCombo({ count: 1, lastAt: 1000 }, 3200), { count: 2, lastAt: 3200 });
  assert.deepEqual(PetCore.advancePetCombo({ count: 1, lastAt: 1000 }, 3201), { count: 1, lastAt: 3201 });
  // 新鲜对象、时钟回拨/非法时间安全兜底
  assert.notEqual(c1, prev);
  assert.deepEqual(PetCore.advancePetCombo(c3, 2500), { count: 1, lastAt: 2500 });
  assert.deepEqual(PetCore.advancePetCombo(null, NaN), { count: 1, lastAt: 0 });
  assert.deepEqual(PetCore.advancePetCombo(null, 0), { count: 1, lastAt: 0 });
  assert.deepEqual(PetCore.advancePetCombo({ count: 99, lastAt: 10 }, 20), { count: 1, lastAt: 20 });
  assert.equal(prev.count, 0);
});

test('pet-actions: 舞台默认状态扩展字段与 levelIndex 默认 0、旧行走节奏不变', () => {
  const state = Pixels.createPixelStageState({ stageWidth: 120 });
  assert.equal(state.modifiers.levelIndex, 0);
  assert.ok(state.microTimer >= 5.0);
  assert.equal(state.microPose, null);
  assert.equal(state.microLeft, 0);
  assert.ok(state.focusHeartTimer >= 18 && state.focusHeartTimer <= 26);
  assert.ok(state.focusBlinkTimer > 0);
  assert.equal(state.focusStayTimer, 0);
  assert.equal(state.cue, null);
  // 既有待机漫步 15px/s 与步态循环保持
  state.subState = 'walk';
  state.subTimer = 999;
  state.x = 40;
  state.facing = 1;
  const poses = new Set();
  stepMany(state, 1000, 50, fixedRng(0.5), (s) => poses.add(s.pose));
  assert.ok(Math.abs(state.x - 55) < 0.001, 'legacy idle walk speed remains 15px/s');
  ['walk1', 'walk2', 'stand'].forEach((p) => assert.ok(poses.has(p), p));
});

test('pet-actions: 全模式召唤 goto 消费（idle/focus/shortBreak）与长休拒绝、到达 cue', () => {
  // focus 到达：小跑 44px/s、到达 cue、focusStay 0.9s 后返回 studyX 继续专注
  const focus = Pixels.createPixelStageState({ stageWidth: 120, ambientAction: 'focus' });
  focus.x = 70;
  assert.equal(Pixels.commandWalkTo(focus, 110), true);
  assert.equal(focus.subState, 'goto');
  assert.equal(focus.targetX, 82);
  let arrived = null;
  for (let i = 0; i < 100 && focus.subState === 'goto'; i++) {
    Pixels.stepPixelStage(focus, 50, fixedRng(0.5));
    if (focus.subState !== 'goto' && arrived === null) arrived = { x: focus.x, pose: focus.pose, cue: focus.cue, stay: focus.focusStayTimer, y: focus.y };
  }
  assert.ok(arrived, 'focus goto must arrive');
  assert.equal(arrived.x, 82);
  assert.equal(arrived.pose, 'petHappy');
  assert.equal(arrived.cue.type, 'arrive');
  assert.ok(arrived.cue.seq > 0);
  assert.equal(arrived.stay, 0.9);
  assert.equal(arrived.y, Pixels.PET_GROUND_Y, 'Lv.0 arrival keeps legacy y');
  assert.equal(focus.targetX, null);
  assert.equal(focus.subState, 'sit');
  // 停留期保持 petHappy，随后走回 studyX 43 并回到 focus1/focus2
  Pixels.stepPixelStage(focus, 50, fixedRng(0.5));
  assert.equal(focus.pose, 'petHappy');
  stepMany(focus, 4000, 50, fixedRng(0.5));
  assert.equal(focus.x, 43);
  assert.ok(focus.pose === 'focus1' || focus.pose === 'focus2' || focus.pose === 'focusBlink');

  // shortBreak 到达（Lv.0 无额外粒子）
  const sb = Pixels.createPixelStageState({ stageWidth: 120, ambientAction: 'shortBreak' });
  assert.equal(Pixels.commandWalkTo(sb, 100), true);
  let sbArrived = false;
  for (let i = 0; i < 100 && sb.subState === 'goto'; i++) {
    Pixels.stepPixelStage(sb, 50, fixedRng(0.5));
    if (sb.subState !== 'goto' && sb.cue && sb.cue.type === 'arrive') sbArrived = true;
  }
  assert.equal(sbArrived, true);
  assert.equal(sb.x, 82);
  assert.equal(sb.particles.filter((p) => p.kind === 'note').length, 0, 'Lv.0 no arrival notes');

  // Lv.1+ 到达附带 2px 微跳与 2 颗音符粒子
  const lv1 = Pixels.createPixelStageState({ stageWidth: 120, ambientAction: 'idle' });
  lv1.modifiers.levelIndex = 1;
  lv1.x = 30;
  lv1.subState = 'sit';
  lv1.subTimer = 999;
  assert.equal(Pixels.commandWalkTo(lv1, 80), true);
  let lv1Arrived = null;
  for (let i = 0; i < 100 && lv1.subState === 'goto'; i++) {
    Pixels.stepPixelStage(lv1, 50, fixedRng(0.5));
    if (lv1.subState !== 'goto') lv1Arrived = { y: lv1.y, notes: lv1.particles.filter((p) => p.kind === 'note').length, cue: lv1.cue };
  }
  assert.ok(lv1Arrived);
  assert.equal(lv1Arrived.y, Pixels.PET_GROUND_Y - 2);
  assert.equal(lv1Arrived.notes, 2);
  assert.equal(lv1Arrived.cue.type, 'arrive');

  // 长休仍拒绝召唤，不消费残留 goto
  const lb = Pixels.createPixelStageState({ stageWidth: 120, ambientAction: 'longBreak' });
  lb.x = 50;
  assert.equal(Pixels.commandWalkTo(lb, 100), false);
  stepMany(lb, 1000, 50, fixedRng(0.5));
  assert.equal(lb.x, 50);
  assert.ok(lb.pose === 'sleep1' || lb.pose === 'sleep2');
});

test('pet-actions: 专注慢眨眼 focusBlink 与 Lv.3+ 偶发比心加油（低干扰、不出声不位移）', () => {
  // 默认 Lv.0 仍按既有 4s 测试窗口最终停在 focus1/focus2；慢眨眼周期内出现 focusBlink
  const state = Pixels.createPixelStageState({ stageWidth: 120, ambientAction: 'focus' });
  state.x = 43;
  const poses = new Set();
  stepMany(state, 4200, 50, fixedRng(0.5), (s) => poses.add(s.pose));
  assert.ok(poses.has('focusBlink'), 'focusBlink should appear in slow blink cycle');
  assert.ok(state.pose === 'focus1' || state.pose === 'focus2', 'blink ends and returns to focus loop');
  assert.equal(state.x, 43);

  // 精准时序：3.6s 后进入 focusBlink（140ms），随后恢复
  const precise = Pixels.createPixelStageState({ stageWidth: 120, ambientAction: 'focus' });
  precise.x = 43;
  stepMany(precise, 3640, 40, fixedRng(0.5));
  assert.equal(precise.pose, 'focusBlink');
  stepMany(precise, 200, 40, fixedRng(0.5));
  assert.ok(precise.pose === 'focus1' || precise.pose === 'focus2');

  // Lv.3+ 专注 heartPose 微加油 + 2 颗小爱心，不移动
  const lv3 = Pixels.createPixelStageState({ stageWidth: 120, ambientAction: 'focus' });
  lv3.x = 43;
  lv3.modifiers.levelIndex = 3;
  lv3.focusHeartTimer = 0.2;
  let sawHeart = false;
  stepMany(lv3, 600, 50, fixedRng(0.5), (s) => {
    if (s.pose === 'heartPose') sawHeart = true;
  });
  assert.equal(sawHeart, true);
  assert.ok(lv3.particles.filter((p) => p.kind === 'heart').length >= 2);
  assert.equal(lv3.x, 43);

  // Lv.2 及以下不触发专注比心
  const lv2 = Pixels.createPixelStageState({ stageWidth: 120, ambientAction: 'focus' });
  lv2.x = 43;
  lv2.modifiers.levelIndex = 2;
  lv2.focusHeartTimer = 0.2;
  const poses2 = new Set();
  stepMany(lv2, 800, 50, fixedRng(0.5), (s) => poses2.add(s.pose));
  assert.equal(poses2.has('heartPose'), false);
  assert.equal(lv2.particles.filter((p) => p.kind === 'heart').length, 0);
});

test('pet-actions: 待机微生活 peek/stretch/yawn/heartPose 按 levelIndex 门控且不破坏 rand 判定顺序', () => {
  function makeSit(levelIndex) {
    const s = Pixels.createPixelStageState({ stageWidth: 120 });
    s.subState = 'sit';
    s.subTimer = 999;
    s.x = 50;
    s.modifiers.levelIndex = levelIndex;
    s.microTimer = 0.01;
    return s;
  }
  // Lv.0 仅 peek：pick=floor(0.5*1)=0
  const lv0 = makeSit(0);
  Pixels.stepPixelStage(lv0, 16, fixedRng(0.5));
  assert.equal(lv0.microPose, 'peek');
  assert.ok(lv0.microLeft > 1.0 && lv0.microLeft <= 1.2);
  Pixels.stepPixelStage(lv0, 50, fixedRng(0.5));
  assert.equal(lv0.pose, 'peekL');
  stepMany(lv0, 700, 50, fixedRng(0.5));
  assert.equal(lv0.pose, 'peekR');

  // Lv.1 卡池 peek/stretch/yawn：rng=0.9 → floor(2.7)=2 → yawn
  const lv1 = makeSit(1);
  Pixels.stepPixelStage(lv1, 16, fixedRng(0.9));
  assert.equal(lv1.microPose, 'yawn');
  Pixels.stepPixelStage(lv1, 50, fixedRng(0.9));
  assert.equal(lv1.pose, 'yawn');

  // Lv.1 rng=0.5 → floor(1.5)=1 → stretch（两帧）
  const stretch = makeSit(1);
  Pixels.stepPixelStage(stretch, 16, fixedRng(0.5));
  assert.equal(stretch.microPose, 'stretch');
  assert.equal(stretch.microLeft, 1.5);
  Pixels.stepPixelStage(stretch, 50, fixedRng(0.5));
  assert.equal(stretch.pose, 'stretch1');
  stepMany(stretch, 800, 50, fixedRng(0.5));
  assert.equal(stretch.pose, 'stretch2');

  // Lv.3 卡池 4 项：rng=0.8 → floor(3.2)=3 → heartPose + 2 hearts
  const lv3 = makeSit(3);
  Pixels.stepPixelStage(lv3, 16, fixedRng(0.8));
  assert.equal(lv3.microPose, 'heartPose');
  assert.equal(lv3.particles.filter((p) => p.kind === 'heart').length, 2);
  Pixels.stepPixelStage(lv3, 50, fixedRng(0.8));
  assert.equal(lv3.pose, 'heartPose');

  // Lv.0 坐姿仍保持 sit/stand 交替兼容；Lv.1+ 平滑为 sit/sitBlink
  const lv0sit = Pixels.createPixelStageState({ stageWidth: 120 });
  lv0sit.subState = 'sit';
  lv0sit.subTimer = 999;
  lv0sit.blinkTimer = 999;
  lv0sit.walkTimer = 0.16 - 0.001;
  Pixels.stepPixelStage(lv0sit, 50, fixedRng(0.5));
  assert.equal(lv0sit.walkCycleIdx, 1);
  assert.equal(lv0sit.pose, 'sit');
  stepMany(lv0sit, 330, 50, fixedRng(0.5));
  assert.equal(lv0sit.pose, 'stand');

  // Lv.1+ 坐姿不抖动为 stand
  const lv1sit = Pixels.createPixelStageState({ stageWidth: 120 });
  lv1sit.subState = 'sit';
  lv1sit.subTimer = 999;
  lv1sit.blinkTimer = 999;
  lv1sit.modifiers.levelIndex = 1;
  const sitPoses = new Set();
  stepMany(lv1sit, 1000, 50, fixedRng(0.5), (s) => sitPoses.add(s.pose));
  assert.equal(sitPoses.has('stand'), false);
  assert.ok(sitPoses.has('sit'));
});

test('pet-actions: 待机坐→打盹前 yawn 过渡仅 Lv.1+ 生效', () => {
  function makeWalk(levelIndex) {
    const s = Pixels.createPixelStageState({ stageWidth: 120 });
    s.subState = 'walk';
    s.subTimer = 0.01;
    s.modifiers.levelIndex = levelIndex;
    return s;
  }
  const lv0 = makeWalk(0);
  Pixels.stepPixelStage(lv0, 16, fixedRng(0.95));
  assert.equal(lv0.subState, 'nap');
  assert.equal(lv0.microPose, null);
  Pixels.stepPixelStage(lv0, 50, fixedRng(0.95));
  assert.ok(lv0.pose === 'sleep1' || lv0.pose === 'sleep2');

  const lv1 = makeWalk(1);
  Pixels.stepPixelStage(lv1, 16, fixedRng(0.95));
  assert.equal(lv1.subState, 'nap');
  assert.equal(lv1.microPose, 'yawn');
  assert.equal(lv1.microLeft, 0.68);
  Pixels.stepPixelStage(lv1, 50, fixedRng(0.95));
  assert.equal(lv1.pose, 'yawn');
  stepMany(lv1, 900, 50, fixedRng(0.95));
  assert.ok(lv1.pose === 'sleep1' || lv1.pose === 'sleep2');
});

test('pet-actions: 短休舒展循环（Lv.0 peek / Lv.1+ stretch+yawn）兑现文案动作', () => {
  function collect(levelIndex) {
    const s = Pixels.createPixelStageState({ stageWidth: 120, ambientAction: 'shortBreak' });
    s.modifiers.levelIndex = levelIndex;
    const poses = new Set();
    stepMany(s, 6500, 50, fixedRng(0.5), (st) => poses.add(st.pose));
    return poses;
  }
  const lv0 = collect(0);
  assert.ok(lv0.has('sit') || lv0.has('sitBlink'));
  assert.ok(lv0.has('peekL') || lv0.has('peekR'));
  assert.ok(lv0.has('petHappy'));
  assert.equal(lv0.has('stretch1'), false);
  assert.equal(lv0.has('yawn'), false);

  const lv1 = collect(1);
  ['stretch1', 'stretch2', 'yawn', 'petHappy'].forEach((p) => assert.ok(lv1.has(p), 'Lv.1 shortBreak has ' + p));
  assert.ok(lv1.has('peekL') || lv1.has('peekR'));
});

test('pet-actions: levelIndex 门控 triggerPixelReaction（signature/heartPose/parade/combo）', () => {
  function make(levelIndex, species) {
    const s = Pixels.createPixelStageState({ stageWidth: 120, species: species || 'cat' });
    s.modifiers.levelIndex = levelIndex;
    return s;
  }
  // Lv.0/Lv.1 招牌降级为普通 pet
  [0, 1].forEach((lv) => {
    const s = make(lv);
    Pixels.triggerPixelReaction(s, 'signature', null, fixedRng(0.5));
    assert.equal(s.reaction.type, 'pet');
    assert.equal(s.reaction.duration, 1.1);
    assert.equal(s.particles.some((p) => p.kind === 'bigHeart'), false);
  });
  // Lv.2 招牌 1600ms、大爱心 3 + 星星 4
  const sig = make(2, 'cat');
  Pixels.triggerPixelReaction(sig, 'signature', null, fixedRng(0.5));
  assert.equal(sig.reaction.type, 'signature');
  assert.equal(sig.reaction.duration, 1.6);
  assert.equal(sig.particles.filter((p) => p.kind === 'bigHeart').length, 3);
  assert.equal(sig.particles.filter((p) => p.kind === 'star').length, 4);
  const sigPoses = new Set();
  stepMany(sig, 500, 50, fixedRng(0.5), (s) => sigPoses.add(s.pose));
  assert.ok(sigPoses.has('sig1') && sigPoses.has('sig2'));

  // 物种专属行为：dog 翻转朝向、penguin 滑行、redPanda 微跳、cat 原地
  const dog = make(2, 'dog');
  Pixels.triggerPixelReaction(dog, 'signature', null, fixedRng(0.5));
  const facings = new Set();
  stepMany(dog, 450, 45, fixedRng(0.5), (s) => facings.add(s.facing));
  assert.ok(facings.has(1) && facings.has(-1), 'dog spin flips facing');

  const penguin = make(2, 'penguin');
  penguin.x = 50;
  Pixels.triggerPixelReaction(penguin, 'signature', null, fixedRng(0.5));
  stepMany(penguin, 600, 50, fixedRng(0.5));
  assert.ok(penguin.x !== 50, 'penguin belly slide moves horizontally');
  assert.ok(penguin.x >= penguin.minX && penguin.x <= penguin.maxX);

  const panda = make(2, 'redPanda');
  Pixels.triggerPixelReaction(panda, 'signature', null, fixedRng(0.5));
  const ys = new Set();
  stepMany(panda, 500, 50, fixedRng(0.5), (s) => ys.add(s.y));
  assert.ok(ys.has(Pixels.PET_GROUND_Y) && ys.has(Pixels.PET_GROUND_Y - 1));

  // heartPose：Lv.2 降级，Lv.3 生效 1350ms + 3 大爱心
  const hp2 = make(2);
  Pixels.triggerPixelReaction(hp2, 'heartPose', null, fixedRng(0.5));
  assert.equal(hp2.reaction.type, 'pet');
  const hp3 = make(3);
  Pixels.triggerPixelReaction(hp3, 'heartPose', null, fixedRng(0.5));
  assert.equal(hp3.reaction.type, 'heartPose');
  assert.equal(hp3.reaction.duration, 1.35);
  assert.equal(hp3.particles.filter((p) => p.kind === 'bigHeart').length, 3);
  Pixels.stepPixelStage(hp3, 50, fixedRng(0.5));
  assert.equal(hp3.pose, 'heartPose');
  assert.equal(hp3.y, Pixels.PET_GROUND_Y - 2);

  // parade：Lv.3 降级为 celebrate；Lv.4 生效 2600ms、彩纸+7、星 4、parade1/parade2
  const pa3 = make(3);
  Pixels.triggerPixelReaction(pa3, 'parade', null, fixedRng(0.5));
  assert.equal(pa3.reaction.type, 'celebrate');
  const pa4 = make(4);
  pa4.modifiers.tier = 2;
  Pixels.triggerPixelReaction(pa4, 'parade', null, fixedRng(0.5));
  assert.equal(pa4.reaction.type, 'parade');
  assert.equal(pa4.reaction.duration, 2.6);
  assert.equal(pa4.particles.filter((p) => p.kind === 'confetti').length, 4 + 7);
  assert.equal(pa4.particles.filter((p) => p.kind === 'star').length, 4);
  const paradePoses = new Set();
  stepMany(pa4, 500, 50, fixedRng(0.5), (s) => paradePoses.add(s.pose));
  assert.ok(paradePoses.has('parade1') && paradePoses.has('parade2'));

  // 连摸 combo：Lv.0 忽略 combo；Lv.1+ 2 连启用 bigHeart 且 +1 颗
  const c0 = make(0);
  Pixels.triggerPixelReaction(c0, 'pet', { combo: 2 }, fixedRng(0.5));
  assert.equal(c0.reaction.combo, 1);
  assert.equal(c0.particles.filter((p) => p.kind === 'heart').length, 2);
  assert.equal(c0.particles.filter((p) => p.kind === 'bigHeart').length, 0);
  const c1 = make(1);
  Pixels.triggerPixelReaction(c1, 'pet', { combo: 2 }, fixedRng(0.5));
  assert.equal(c1.reaction.combo, 2);
  assert.equal(c1.particles.filter((p) => p.kind === 'bigHeart').length, 3);
  assert.equal(c1.particles.filter((p) => p.kind === 'heart').length, 0);
});

test('pet-actions: Lv.3 庆祝双连跳与 Lv.4 升级星光巡游姿态', () => {
  // Lv.0 旧节奏保持不变
  const c0 = Pixels.createPixelStageState({ stageWidth: 120 });
  Pixels.triggerPixelReaction(c0, 'celebrate', null, fixedRng(0.5));
  stepMany(c0, 250, 50, fixedRng(0.5));
  assert.equal(c0.pose, 'celebrate2');
  assert.equal(c0.y, Pixels.PET_GROUND_Y, 'legacy beat1 returns to ground');

  // Lv.3 double-hop：beat1 仍处于起跳
  const c3 = Pixels.createPixelStageState({ stageWidth: 120 });
  c3.modifiers.levelIndex = 3;
  Pixels.triggerPixelReaction(c3, 'celebrate', null, fixedRng(0.5));
  stepMany(c3, 250, 50, fixedRng(0.5));
  assert.equal(c3.pose, 'celebrate2');
  assert.equal(c3.y, Pixels.PET_GROUND_Y - 4, 'Lv.3 double-hop keeps lift on beat1');

  // Lv.4 levelUp 使用 parade1/parade2 姿态（时长仍 2.8s）
  const lv4 = Pixels.createPixelStageState({ stageWidth: 120 });
  lv4.modifiers.levelIndex = 4;
  lv4.modifiers.tier = 3;
  Pixels.triggerPixelReaction(lv4, 'levelUp', null, fixedRng(0.5));
  assert.equal(lv4.reaction.type, 'levelUp');
  assert.equal(lv4.reaction.duration, 2.8);
  const upPoses = new Set();
  stepMany(lv4, 600, 50, fixedRng(0.5), (s) => upPoses.add(s.pose));
  assert.ok(upPoses.has('parade1') && upPoses.has('parade2'));
  assert.equal(upPoses.has('celebrate1'), false);
});

test('pet-actions: 投喂 domFly 跨区交接 waitDomFly、完整 4 口与 eatFinished cue、碎屑取实际零食色', () => {
  const state = Pixels.createPixelStageState({ stageWidth: 120, species: 'cat' });
  Pixels.triggerPixelReaction(
    state,
    'eat',
    { treatId: 'boneBiscuit', domFly: true, handoffMs: 120, durationMs: 1400 },
    fixedRng(0.5)
  );
  const rx = state.reaction;
  assert.equal(rx.duration, 1.4);
  assert.equal(rx.treat.id, 'boneBiscuit');
  assert.equal(rx.treat.landed, true);
  assert.equal(rx.treat.x, rx.treat.landX);
  assert.equal(rx.treat.y, Pixels.DESK_TOP_Y - Pixels.TREAT_HEIGHT + 1);
  assert.ok(Math.abs(rx.treat.waitDomFly - 0.12) < 1e-9);
  const startX = state.x;
  Pixels.stepPixelStage(state, 50, fixedRng(0.5));
  assert.equal(rx.treat.waitDomFly > 0, true);
  assert.equal(state.x, startX, 'waits at handoff before scurry');
  assert.equal(state.pose, 'petHappy');
  let eat1 = false;
  let eat2 = false;
  let crumbColor = null;
  let finishedCue = null;
  let finishedAt = null;
  let t = 0;
  while (t < 1500) {
    Pixels.stepPixelStage(state, 50, fixedRng(0.5));
    t += 50;
    if (state.reaction && state.reaction.type === 'eat') {
      if (state.pose === 'eat1') eat1 = true;
      if (state.pose === 'eat2') eat2 = true;
      const crumb = state.particles.find((p) => p.kind === 'crumb');
      if (crumb) crumbColor = crumb.color;
    }
    if (state.cue && state.cue.type === 'eatFinished' && finishedCue === null) {
      finishedCue = state.cue;
      finishedAt = t;
    }
  }
  assert.ok(eat1 && eat2, '4 bites eat1/eat2 played');
  assert.ok(finishedCue, 'eatFinished cue emitted after last bite');
  assert.equal(finishedCue.treatId, 'boneBiscuit');
  assert.ok(finishedAt >= 700 && finishedAt <= 1500, 'finished within reaction window, got ' + finishedAt);
  assert.equal(crumbColor, Pixels.TREATS.boneBiscuit.crumbColor, 'crumb color matches actual treat');
  assert.equal(state.reaction, null);
  assert.equal(state.cue.type, 'eatFinished');
});

test('pet-actions: reduced-motion 下扩展反应静态降级、零粒子零位移，旧静态帧保持不变', () => {
  const idle = Pixels.createPixelStageState({ stageWidth: 120, reducedMotion: true });
  const x0 = idle.x;
  stepMany(idle, 2000, 40, fixedRng(0.5));
  assert.equal(idle.pose, 'stand');
  assert.equal(idle.x, x0);
  assert.equal(idle.particles.length, 0);

  const sig = Pixels.createPixelStageState({
    stageWidth: 120,
    species: 'penguin',
    reducedMotion: true,
  });
  sig.modifiers.levelIndex = 3;
  Pixels.triggerPixelReaction(sig, 'signature', null, fixedRng(0.5));
  assert.equal(sig.particles.length, 0);
  Pixels.stepPixelStage(sig, 50, fixedRng(0.5));
  assert.equal(sig.pose, 'sig1');
  assert.equal(sig.x, x0);

  const hp = Pixels.createPixelStageState({ stageWidth: 120, reducedMotion: true });
  hp.modifiers.levelIndex = 3;
  Pixels.triggerPixelReaction(hp, 'heartPose', null, fixedRng(0.5));
  Pixels.stepPixelStage(hp, 50, fixedRng(0.5));
  assert.equal(hp.pose, 'heartPose');
  assert.equal(hp.particles.length, 0);

  const parade = Pixels.createPixelStageState({ stageWidth: 120, reducedMotion: true });
  parade.modifiers.levelIndex = 4;
  Pixels.triggerPixelReaction(parade, 'parade', null, fixedRng(0.5));
  Pixels.stepPixelStage(parade, 50, fixedRng(0.5));
  assert.equal(parade.pose, 'parade2');
  assert.equal(parade.particles.length, 0);

  // 旧 3 类 reduced 映射未变
  const eat = Pixels.createPixelStageState({ stageWidth: 120, reducedMotion: true });
  Pixels.triggerPixelReaction(eat, 'eat', { domFly: true, treatId: 'driedFish' }, fixedRng(0.5));
  Pixels.stepPixelStage(eat, 50, fixedRng(0.5));
  assert.equal(eat.pose, 'eat2');
  assert.equal(eat.x, x0);

  // 空闲/短休/专注/长休静态帧保持
  const focus = Pixels.createPixelStageState({ stageWidth: 120, ambientAction: 'focus', reducedMotion: true });
  Pixels.stepPixelStage(focus, 400, fixedRng(0.5));
  assert.equal(focus.pose, 'focus1');
  const longBreak = Pixels.createPixelStageState({ stageWidth: 120, ambientAction: 'longBreak', reducedMotion: true });
  Pixels.stepPixelStage(longBreak, 400, fixedRng(0.5));
  assert.equal(longBreak.pose, 'sleep1');
  const shortBreak = Pixels.createPixelStageState({ stageWidth: 120, ambientAction: 'shortBreak', reducedMotion: true });
  Pixels.stepPixelStage(shortBreak, 400, fixedRng(0.5));
  assert.equal(shortBreak.pose, 'stand');
});
