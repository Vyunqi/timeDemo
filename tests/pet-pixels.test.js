'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

const Pixels = require('../src/pet-pixels.js');
const PetCore = require('../src/pet-core.js');

const SPECIES = ['cat', 'dog', 'redPanda', 'penguin'];
const POSES = [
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

function fixedRng(value) {
  return function () {
    return value;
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

test('pet-pixels: 常量与宠物核心物种清单严格一致', () => {
  assert.deepEqual(Array.from(Pixels.SPECIES_IDS), Array.from(PetCore.SPECIES_IDS));
  assert.deepEqual(Array.from(Pixels.SPECIES_IDS), SPECIES);
  assert.deepEqual(Array.from(Pixels.POSES), POSES);
  assert.equal(Pixels.POSES.length, 15);
  assert.deepEqual(Array.from(Pixels.WALK_CYCLE), ['walk1', 'stand', 'walk2', 'stand']);
  assert.equal(Pixels.SPRITE_SIZE, 24);
  assert.equal(Pixels.MINI_SIZE, 18);
  assert.equal(Pixels.TREAT_WIDTH, 10);
  assert.equal(Pixels.TREAT_HEIGHT, 8);
  assert.equal(Pixels.STAGE_LOGICAL_HEIGHT, 36);
  assert.equal(Pixels.DESK_TOP_Y, 28);
  assert.equal(Pixels.PET_GROUND_Y, 7);
  assert.equal(Pixels.PET_GROUND_Y + 21, Pixels.DESK_TOP_Y);
  assert.deepEqual(Pixels.FRAMES.cat.walk1, Pixels.buildPetFrameGrid('cat', 'walk1'));
});

test('pet-pixels: 4 物种 60 帧均为精确 24×24 且色板无未知字符', () => {
  let frameCount = 0;
  SPECIES.forEach((species) => {
    const palette = Pixels.PALETTES[species];
    assert.ok(palette, `palette missing for ${species}`);
    Object.keys(palette).forEach((key) => {
      assert.match(palette[key], /^#[0-9A-Fa-f]{6}$/, `${species}.${key} should be hex color`);
      assert.notEqual(palette[key].toUpperCase(), '#000000', 'palette must avoid pure black');
    });
    POSES.forEach((pose) => {
      const frame = Pixels.FRAMES[species][pose];
      assert.ok(Array.isArray(frame), `${species}.${pose} must be array`);
      assert.equal(frame.length, 24, `${species}.${pose} row count`);
      let inked = 0;
      frame.forEach((row, rowIndex) => {
        assert.equal(row.length, 24, `${species}.${pose}[${rowIndex}] width`);
        for (let col = 0; col < row.length; col++) {
          const ch = row[col];
          assert.ok(
            ch === '.' || Object.prototype.hasOwnProperty.call(palette, ch),
            `${species}.${pose}[${rowIndex}][${col}] unknown char "${ch}"`
          );
          if (ch !== '.') inked += 1;
        }
      });
      assert.ok(inked > 60, `${species}.${pose} should have substantial pixel body (${inked})`);
      assert.ok(frame.join('').indexOf('k') !== -1, `${species}.${pose} must include warm outline`);
      assert.deepEqual(frame, Pixels.buildPetFrameGrid(species, pose), 'frame grid must be deterministic');
      assert.equal(frame, Pixels.FRAMES[species][pose]);
      frameCount += 1;
    });
  });
  assert.equal(frameCount, 60);
  assert.ok(Object.isFrozen(Pixels.FRAMES));
  assert.ok(Object.isFrozen(Pixels.FRAMES.penguin));
});

test('pet-pixels: 4 物种 18×18 像素头像完整且 SVG 输出合法', () => {
  SPECIES.forEach((species) => {
    const grid = Pixels.MINI_HEADS[species];
    assert.equal(grid.length, 18, `${species} mini head rows`);
    const palette = Pixels.PALETTES[species];
    let inked = 0;
    grid.forEach((row, rowIndex) => {
      assert.equal(row.length, 18, `${species} mini head row ${rowIndex} width`);
      for (let col = 0; col < row.length; col++) {
        const ch = row[col];
        assert.ok(ch === '.' || Object.prototype.hasOwnProperty.call(palette, ch), `unknown mini char ${ch}`);
        if (ch !== '.') inked += 1;
      }
    });
    assert.ok(inked > 60, `${species} mini head should contain visible face pixels`);

    const svg = Pixels.buildMiniPixelSvg(species, 'pet-mini-svg');
    assert.match(svg, /^<svg class="pet-mini-svg" viewBox="0 0 18 18" shape-rendering="crispEdges" aria-hidden="true" focusable="false">/);
    assert.match(svg, /<\/svg>$/);
    assert.ok(svg.indexOf('<rect ') !== -1);
    const rectCount = (svg.match(/<rect /g) || []).length;
    assert.equal(rectCount, inked, `${species} svg rect count should equal inked pixels`);
  });

  const custom = Pixels.buildMiniPixelSvg('dog', 'custom-cls');
  assert.ok(custom.indexOf('class="custom-cls"') !== -1);
  assert.equal(Pixels.buildMiniPixelSvg('unknown-species'), Pixels.buildMiniPixelSvg('cat'));
  assert.equal(Pixels.buildMiniPixelSvg('penguin'), Pixels.buildMiniPixelSvg('penguin', 'pet-mini-svg'));
});

test('pet-pixels: 4 种 10×8 专属零食、物种映射与皇冠矩阵合法', () => {
  assert.deepEqual(
    Object.assign({}, Pixels.TREAT_BY_SPECIES),
    {
      cat: 'driedFish',
      dog: 'boneBiscuit',
      redPanda: 'bambooShoot',
      penguin: 'silverFish',
    }
  );
  const treatIds = Object.keys(Pixels.TREATS);
  assert.equal(treatIds.length, 4);
  SPECIES.forEach((species) => {
    const treatId = Pixels.TREAT_BY_SPECIES[species];
    const treat = Pixels.TREATS[treatId];
    assert.ok(treat, `treat missing for ${species}`);
    assert.match(treat.crumbColor, /^#[0-9A-Fa-f]{6}$/);
    assert.equal(treat.grid.length, Pixels.TREAT_HEIGHT);
    let inked = 0;
    treat.grid.forEach((row, rowIndex) => {
      assert.equal(row.length, Pixels.TREAT_WIDTH, `${treatId} row ${rowIndex} width`);
      for (let col = 0; col < row.length; col++) {
        const ch = row[col];
        assert.ok(
          ch === '.' || Object.prototype.hasOwnProperty.call(treat.palette, ch),
          `${treatId}[${rowIndex}][${col}] unknown char ${ch}`
        );
        if (ch !== '.') inked += 1;
      }
    });
    assert.ok(inked > 24, `${treatId} should have substantial pixels`);
  });

  assert.equal(Pixels.CROWN_GRID.length, 4);
  Pixels.CROWN_GRID.forEach((row, rowIndex) => {
    assert.equal(row.length, 7, `crown row ${rowIndex} width`);
    for (let col = 0; col < row.length; col++) {
      const ch = row[col];
      assert.ok(
        ch === '.' || ch === 'k' || ch === 'g' || ch === 'c',
        `crown unknown char ${ch}`
      );
    }
  });
});

test('pet-pixels: 3 种模式奶油书桌主题色板完整', () => {
  const required = [
    'wall',
    'win',
    'mullion',
    'desk',
    'edge',
    'shine',
    'pot',
    'potRim',
    'leaf',
    'book1',
    'book2',
    'page',
    'shadow',
    'lampGlow',
  ];
  ['focus', 'shortBreak', 'longBreak'].forEach((mode) => {
    const theme = Pixels.DESK_THEMES[mode];
    assert.ok(theme, `desk theme missing: ${mode}`);
    required.forEach((key) => {
      assert.equal(typeof theme[key], 'string', `${mode}.${key}`);
      assert.ok(theme[key].length > 0);
    });
  });
});

test('pet-pixels: 每物种每姿势锚点与蓝图对齐表一致且无越界', () => {
  const anchors = {
    cat: {
      stand: { headY: 5, neckY: 15, charmY: 16, crownY: 2, mouthY: 12 },
      walk2: { headY: 6, neckY: 16, charmY: 17, crownY: 3, mouthY: 13 },
      sitBlink: { headY: 6, neckY: 16, charmY: 17, crownY: 3, mouthY: 13 },
      petSquish: { headY: 7, neckY: 16, charmY: 17, crownY: 4, mouthY: 14 },
      focus1: { headY: 7, neckY: 17, charmY: 18, crownY: 4, mouthY: 14 },
      sleep1: { headY: 9, crownY: 6, isSleep: true },
      sleep2: { headY: 10, crownY: 7, isSleep: true },
      celebrate1: { headY: 3, neckY: 13, charmY: 14, crownY: 0, mouthY: 10 },
      celebrate2: { headY: 4, neckY: 14, charmY: 15, crownY: 1, mouthY: 11 },
      petHappy: { headY: 5, neckY: 15, charmY: 16, crownY: 2, mouthY: 12 },
      eat1: { headY: 5, neckY: 15, charmY: 16, crownY: 2, mouthY: 12 },
      eat2: { headY: 5, neckY: 15, charmY: 16, crownY: 2, mouthY: 12 },
    },
    penguin: {
      stand: { headY: 6, neckY: 15, charmY: 16, crownY: 3, mouthY: 13 },
      walk2: { headY: 7, neckY: 16, charmY: 17, crownY: 4, mouthY: 14 },
      petSquish: { headY: 8, neckY: 17, charmY: 18, crownY: 5, mouthY: 15 },
      focus1: { headY: 7, neckY: 16, charmY: 17, crownY: 4, mouthY: 14 },
      sleep1: { headY: 10, crownY: 7, isSleep: true },
      sleep2: { headY: 11, crownY: 8, isSleep: true },
      celebrate1: { headY: 4, neckY: 13, charmY: 14, crownY: 1, mouthY: 11 },
      celebrate2: { headY: 5, neckY: 14, charmY: 15, crownY: 2, mouthY: 12 },
    },
  };

  Object.keys(anchors).forEach((species) => {
    Object.keys(anchors[species]).forEach((pose) => {
      const actual = Pixels.getPoseMetrics(species, pose);
      const expected = anchors[species][pose];
      Object.keys(expected).forEach((key) => {
        assert.equal(actual[key], expected[key], `${species}.${pose}.${key}`);
      });
      assert.equal(actual.crownX, 9);
      assert.equal(actual.mouthX, 12);
      assert.deepEqual(actual, Pixels.ANCHORS[species][pose]);
    });
  });

  let count = 0;
  SPECIES.forEach((species) => {
    POSES.forEach((pose) => {
      const anchor = Pixels.ANCHORS[species][pose];
      assert.ok(anchor.crownY >= 0 && anchor.crownY <= 20, `${species}.${pose} crownY`);
      assert.ok(anchor.neckY >= 0 && anchor.neckY <= 23, `${species}.${pose} neckY`);
      assert.equal(anchor.charmY, anchor.neckY + 1);
      assert.equal(anchor.crownX, 9);
      assert.equal(anchor.mouthX, 12);
      assert.ok(anchor.mouthY >= 0 && anchor.mouthY <= 23, `${species}.${pose} mouthY`);
      assert.equal(anchor.isSleep, pose === 'sleep1' || pose === 'sleep2');
      count += 1;
    });
  });
  assert.equal(count, 60);
});

test('pet-pixels: createPixelStageState 默认值与 resizePixelStage 边界钳制', () => {
  const state = Pixels.createPixelStageState();
  assert.equal(state.species, 'cat');
  assert.equal(state.mode, 'focus');
  assert.equal(state.ambientAction, 'idle');
  assert.equal(state.reducedMotion, false);
  assert.equal(state.stageWidth, 120);
  assert.equal(state.minX, 14);
  assert.equal(state.maxX, 82);
  assert.equal(state.y, Pixels.PET_GROUND_Y);
  assert.equal(state.facing, 1);
  assert.equal(state.pose, 'stand');
  assert.equal(state.subState, 'walk');
  assert.equal(state.x, 43);

  const weird = Pixels.createPixelStageState({ species: 'nope', mode: 'nope', stageWidth: 40 });
  assert.equal(weird.species, 'cat');
  assert.equal(weird.mode, 'focus');
  assert.equal(weird.stageWidth, 120);

  const wide = Pixels.createPixelStageState({ species: 'penguin', mode: 'longBreak', stageWidth: 160 });
  assert.equal(wide.species, 'penguin');
  assert.equal(wide.mode, 'longBreak');
  assert.equal(wide.stageWidth, 160);
  assert.equal(wide.maxX, 122);

  Pixels.resizePixelStage(state, 20);
  assert.equal(state.stageWidth, 88);
  assert.equal(state.minX, 14);
  assert.equal(state.maxX, 50);
  Pixels.resizePixelStage(state, 999);
  assert.equal(state.stageWidth, 180);
  assert.equal(state.maxX, 142);
  assert.ok(state.x >= state.minX && state.x <= state.maxX);
  Pixels.resizePixelStage(wide, 100);
  assert.equal(wide.stageWidth, 100);
  assert.equal(wide.maxX, 62);
  assert.ok(wide.x <= 62);
});

test('pet-pixels: idle 待机自动踱步、步态循环与到边转向', () => {
  const state = Pixels.createPixelStageState({ stageWidth: 120 });
  state.subState = 'walk';
  state.subTimer = 999;
  state.x = 40;
  state.facing = 1;
  const x0 = state.x;
  const poses = new Set();
  stepMany(state, 1000, 50, fixedRng(0.5), (s) => poses.add(s.pose));
  assert.ok(state.x > x0, 'idle walk should move horizontally');
  assert.ok(Math.abs(state.x - (x0 + 15)) < 0.001, 'walk speed 15px/s expected');
  assert.ok(poses.has('walk1') && poses.has('stand'), 'walk cycle includes walk1/stand');
  assert.ok(poses.has('walk2'), 'walk cycle includes walk2');

  state.x = state.minX + 0.2;
  state.facing = -1;
  Pixels.stepPixelStage(state, 50, fixedRng(0.5));
  assert.equal(state.x, state.minX);
  assert.equal(state.facing, 1, 'left edge should flip facing to right');

  state.x = state.maxX - 0.2;
  state.facing = 1;
  Pixels.stepPixelStage(state, 50, fixedRng(0.5));
  assert.equal(state.x, state.maxX);
  assert.equal(state.facing, -1, 'right edge should flip facing to left');
});

test('pet-pixels: idle 可停坐眨眼并偶尔打盹', () => {
  const state = Pixels.createPixelStageState({ stageWidth: 120 });
  state.subState = 'walk';
  state.subTimer = 0.01;
  // 固定 rng=0.1：roll < 0.78 → 进入 sit
  Pixels.stepPixelStage(state, 16, fixedRng(0.1));
  assert.equal(state.subState, 'sit');
  assert.ok(state.subTimer > 1.9);

  const sitState = Pixels.createPixelStageState({ stageWidth: 120 });
  sitState.subState = 'sit';
  sitState.subTimer = 999;
  sitState.isBlinking = true;
  sitState.blinkTimer = 999;
  sitState.x = 50;
  sitState.facing = 1;
  Pixels.stepPixelStage(sitState, 50, fixedRng(0.5));
  assert.equal(sitState.pose, 'sitBlink');

  sitState.isBlinking = false;
  Pixels.stepPixelStage(sitState, 50, fixedRng(0.5));
  assert.ok(['sit', 'sitBlink', 'stand'].indexOf(sitState.pose) !== -1);

  const napState = Pixels.createPixelStageState({ stageWidth: 120 });
  napState.subState = 'walk';
  napState.subTimer = 0.01;
  Pixels.stepPixelStage(napState, 16, fixedRng(0.95));
  assert.equal(napState.subState, 'nap');
  const napPoses = new Set();
  stepMany(napState, 2000, 50, () => 0.95, (s) => napPoses.add(s.pose));
  assert.ok(napPoses.has('sleep1') && napPoses.has('sleep2'));
});

test('pet-pixels: commandWalkTo 精准走到目标后转坐姿', () => {
  const state = Pixels.createPixelStageState({ stageWidth: 120 });
  state.subTimer = 999;
  assert.equal(Pixels.commandWalkTo(state, 100), true);
  assert.equal(state.subState, 'goto');
  assert.equal(state.targetX, 82);

  let steps = 0;
  let reachedPose = null;
  while (state.subState === 'goto' && steps < 300) {
    Pixels.stepPixelStage(state, 50, fixedRng(0.5));
    if (state.subState !== 'goto') reachedPose = state.pose;
    steps += 1;
  }
  assert.ok(steps < 300, 'pet should finish walk within 15s');
  assert.equal(state.subState, 'sit');
  assert.equal(state.x, 82);
  assert.equal(state.targetX, null);
  assert.equal(reachedPose, 'petHappy');
  assert.ok(state.subTimer > 2 && state.subTimer <= 2.4);

  const leftState = Pixels.createPixelStageState({ stageWidth: 120 });
  assert.equal(Pixels.commandWalkTo(leftState, 4), true);
  assert.equal(leftState.targetX, 14, 'target clamped to minX');

  const reactionState = Pixels.createPixelStageState({ stageWidth: 120 });
  Pixels.triggerPixelReaction(reactionState, 'pet', null, fixedRng(0.5));
  assert.equal(Pixels.commandWalkTo(reactionState, 60), false);

  const breakState = Pixels.createPixelStageState({ stageWidth: 120, ambientAction: 'longBreak' });
  assert.equal(Pixels.commandWalkTo(breakState, 60), false);

  const reducedState = Pixels.createPixelStageState({ stageWidth: 120, reducedMotion: true });
  assert.equal(Pixels.commandWalkTo(reducedState, 60), false);
});

test('pet-pixels: focus 专注态移至书桌偏左落位并切换 focus1/focus2', () => {
  const state = Pixels.createPixelStageState({ stageWidth: 120, ambientAction: 'focus' });
  state.x = 70;
  const poses = new Set();
  let settledAt = null;
  stepMany(state, 4000, 50, fixedRng(0.5), (s) => {
    poses.add(s.pose);
    if (settledAt === null && s.x === 43) settledAt = s.time;
  });
  const studyX = Math.round(120 * 0.36);
  assert.equal(studyX, 43);
  assert.equal(state.x, studyX);
  assert.equal(state.facing, 1);
  assert.ok(settledAt !== null && settledAt < 2, 'should settle near study spot quickly');
  assert.ok(poses.has('focus1'), 'focus1 pose observed');
  assert.ok(poses.has('focus2'), 'focus2 pose observed');
  assert.ok(poses.has('walk1') || poses.has('stand'), 'walking over uses walk cycle');
  assert.ok(state.pose === 'focus1' || state.pose === 'focus2');
});

test('pet-pixels: longBreak 长休态蜷睡打盹并持续冒出像素 Zzz', () => {
  const state = Pixels.createPixelStageState({ stageWidth: 120, ambientAction: 'longBreak' });
  const x0 = state.x;
  const poses = new Set();
  stepMany(state, 2000, 50, fixedRng(0.0), (s) => poses.add(s.pose));
  assert.equal(state.x, x0, 'sleeping pet stays in place');
  assert.ok(poses.has('sleep1') && poses.has('sleep2'));
  const zzz = state.particles.filter((p) => p.kind === 'zzz');
  assert.ok(zzz.length > 0, 'should spawn zzz particles');
  assert.ok(state.particles.length <= 28, 'particle cap enforced');
  zzz.forEach((p) => {
    assert.equal(p.color, '#8F7A6E');
    assert.ok(p.vy < 0);
  });

  stepMany(state, 4000, 50, fixedRng(0.0));
  assert.ok(state.particles.length <= 28);
});

test('pet-pixels: 投喂 eat 反应完成抛物线飞行→小跑→四口咀嚼→碎屑与爱心→1600ms 收尾', () => {
  const state = Pixels.createPixelStageState({ stageWidth: 120 });
  assert.equal(state.x, 43);
  Pixels.triggerPixelReaction(state, 'eat', { treatId: 'boneBiscuit' }, fixedRng(0.5));
  const rx = state.reaction;
  assert.ok(rx);
  assert.equal(rx.type, 'eat');
  assert.equal(rx.duration, 1.6);
  assert.equal(rx.treat.id, 'boneBiscuit');
  assert.equal(rx.treat.landed, false);
  assert.equal(rx.treat.bites, 4);
  assert.equal(rx.treat.landY, Pixels.DESK_TOP_Y - Pixels.TREAT_HEIGHT + 1);
  assert.ok(rx.treat.landX > state.x, 'treat should land ahead to the right');
  assert.equal(state.particles.filter((p) => p.kind === 'crumb').length, 0);

  let sawFlying = false;
  let sawLanded = false;
  let sawRun = false;
  let sawEat1 = false;
  let sawEat2 = false;
  let sawCrumb = false;
  let sawHeart = false;
  let bitesZeroAt = null;
  let reactionClearedAt = null;
  const startX = state.x;

  stepMany(state, 2000, 25, () => 0.5, (s) => {
    if (s.reaction && s.reaction.treat) {
      const tr = s.reaction.treat;
      if (!tr.landed) sawFlying = true;
      else if (s.reaction && s.reaction.type === 'eat') sawLanded = true;
      if (tr.landed && s.x !== startX && tr.bites > 0) sawRun = true;
      if (s.pose === 'eat1') sawEat1 = true;
      if (s.pose === 'eat2') sawEat2 = true;
      if (tr.bites === 0 && bitesZeroAt === null) bitesZeroAt = s.reaction ? s.reaction.elapsed : null;
    }
    if (s.particles.some((p) => p.kind === 'crumb')) sawCrumb = true;
    if (s.particles.some((p) => p.kind === 'heart')) sawHeart = true;
    if (s.reaction === null && reactionClearedAt === null) reactionClearedAt = s.time;
  });

  assert.ok(sawFlying, 'treat should start in flight');
  assert.ok(sawLanded, 'treat should land on desk');
  assert.ok(sawRun, 'pet should scurry toward treat');
  assert.ok(sawEat1 && sawEat2, 'pet should alternate eat1/eat2 chewing poses');
  assert.ok(sawCrumb, 'chewing should emit crumb particles');
  assert.ok(sawHeart, 'finishing treat should emit heart particles');
  assert.ok(bitesZeroAt !== null && bitesZeroAt < 1.6, 'all 4 bites finished before 1600ms');
  assert.ok(reactionClearedAt !== null && reactionClearedAt <= 1.7, 'reaction ended within 1600ms window');
  assert.equal(state.reaction, null);
  assert.ok(state.x > startX && state.x < rx.treat.landX, 'pet runs up beside treat');
  assert.ok(state.particles.length === 0 || state.particles.every((p) => p.kind !== 'crumb' || p.life > 0));
});

test('pet-pixels: eat 反应按物种映射零食并支持 payload 覆盖/时长与 boost 钳制', () => {
  const panda = Pixels.createPixelStageState({ species: 'redPanda', stageWidth: 120 });
  Pixels.triggerPixelReaction(panda, 'eat', {}, fixedRng(0.5));
  assert.equal(panda.reaction.treat.id, Pixels.TREAT_BY_SPECIES.redPanda);
  assert.equal(panda.reaction.treat.id, 'bambooShoot');

  const penguin = Pixels.createPixelStageState({ species: 'penguin', stageWidth: 120 });
  Pixels.triggerPixelReaction(penguin, 'eat', { treatId: 'not-a-treat' }, fixedRng(0.5));
  assert.equal(penguin.reaction.treat.id, 'silverFish');

  const dog = Pixels.createPixelStageState({ species: 'dog', stageWidth: 120 });
  Pixels.triggerPixelReaction(dog, 'eat', { treatId: 'driedFish' }, fixedRng(0.5));
  assert.equal(dog.reaction.treat.id, 'driedFish');

  const custom = Pixels.createPixelStageState({ stageWidth: 120 });
  custom.modifiers.actionBoost = 99;
  Pixels.triggerPixelReaction(custom, 'pet', { durationMs: 500 }, fixedRng(0.5));
  assert.equal(custom.reaction.duration, 0.5);
  assert.equal(custom.reaction.boost, 2);

  const weak = Pixels.createPixelStageState({ stageWidth: 120 });
  weak.modifiers.actionBoost = 0.1;
  Pixels.triggerPixelReaction(weak, 'pet', { durationMs: -20 }, fixedRng(0.5));
  assert.equal(weak.reaction.duration, 1.1);
  assert.equal(weak.reaction.boost, 0.8);

  const defaults = { greet: 0.9, pet: 1.1, celebrate: 2.2, eat: 1.6, levelUp: 2.8 };
  Object.keys(defaults).forEach((type) => {
    const s = Pixels.createPixelStageState({ stageWidth: 120 });
    Pixels.triggerPixelReaction(s, type, null, fixedRng(0.5));
    assert.equal(s.reaction.duration, defaults[type], `${type} default duration`);
  });
});

test('pet-pixels: 摸头 pet 反应 0..160ms 压扁随后弹起眯眼笑并冒像素爱心', () => {
  const state = Pixels.createPixelStageState({ stageWidth: 120 });
  Pixels.triggerPixelReaction(state, 'pet', null, fixedRng(0.5));
  assert.equal(state.reaction.type, 'pet');
  assert.equal(state.reaction.duration, 1.1);
  const hearts = state.particles.filter((p) => p.kind === 'heart');
  assert.equal(hearts.length, 2, 'tier 0 spawns 2 heart particles');
  hearts.forEach((p) => assert.equal(p.color, '#E86161'));

  Pixels.stepPixelStage(state, 50, fixedRng(0.5));
  assert.equal(state.pose, 'petSquish');
  assert.equal(state.y, Pixels.PET_GROUND_Y);

  Pixels.stepPixelStage(state, 50, fixedRng(0.5));
  assert.equal(state.pose, 'petSquish');

  Pixels.stepPixelStage(state, 50, fixedRng(0.5));
  assert.equal(state.pose, 'petSquish');

  Pixels.stepPixelStage(state, 50, fixedRng(0.5));
  assert.equal(state.pose, 'petHappy');
  assert.equal(state.y, Pixels.PET_GROUND_Y - 2, 'happy hop lifts sprite 2px at boost 1');

  // 越过 0.48s 后落回桌面继续保持 petHappy
  stepMany(state, 300, 50, fixedRng(0.5));
  assert.equal(state.pose, 'petHappy');
  assert.equal(state.y, Pixels.PET_GROUND_Y);

  stepMany(state, 1000, 50, fixedRng(0.5));
  assert.equal(state.reaction, null);
});

test('pet-pixels: greet / celebrate / levelUp 跳跃欢呼与彩纸雨粒子', () => {
  const greet = Pixels.createPixelStageState({ stageWidth: 120 });
  Pixels.triggerPixelReaction(greet, 'greet', null, fixedRng(0.5));
  assert.equal(greet.reaction.duration, 0.9);
  Pixels.stepPixelStage(greet, 50, fixedRng(0.5));
  assert.equal(greet.pose, 'celebrate2');
  assert.equal(greet.y, Pixels.PET_GROUND_Y);
  Pixels.stepPixelStage(greet, 50, fixedRng(0.5));
  assert.equal(greet.pose, 'celebrate2');
  assert.ok(greet.y < Pixels.PET_GROUND_Y);
  stepMany(greet, 250, 50, fixedRng(0.5));
  assert.equal(greet.pose, 'petHappy');
  assert.equal(greet.y, Pixels.PET_GROUND_Y);

  const celebrate = Pixels.createPixelStageState({ stageWidth: 120 });
  celebrate.modifiers.tier = 3;
  Pixels.triggerPixelReaction(celebrate, 'celebrate', null, fixedRng(0.5));
  assert.equal(celebrate.reaction.duration, 2.2);
  const confetti = celebrate.particles.filter((p) => p.kind === 'confetti');
  assert.equal(confetti.length, 10, 'tier 3 celebrate spawns particleCount(6)+4 confetti');
  const allowed = ['#E25947', '#F6C453', '#6DC497', '#7BAEEB'];
  confetti.forEach((p) => assert.ok(allowed.indexOf(p.color) !== -1));

  const poses = new Set();
  const ys = new Set();
  stepMany(celebrate, 800, 50, fixedRng(0.5), (s) => {
    poses.add(s.pose);
    ys.add(s.y);
  });
  assert.ok(poses.has('celebrate1') && poses.has('celebrate2'));
  assert.ok(ys.has(Pixels.PET_GROUND_Y) && ys.has(Pixels.PET_GROUND_Y - 4));

  const levelUp = Pixels.createPixelStageState({ stageWidth: 120 });
  levelUp.modifiers.tier = 1;
  Pixels.triggerPixelReaction(levelUp, 'levelUp', null, fixedRng(0.5));
  assert.equal(levelUp.reaction.duration, 2.8);
  assert.equal(levelUp.particles.filter((p) => p.kind === 'confetti').length, 7);
  stepMany(levelUp, 2900, 50, fixedRng(0.5));
  assert.equal(levelUp.reaction, null);
});

test('pet-pixels: prefers-reduced-motion 静态萌帧不漂移、不跑循环、姿势正确', () => {
  const idle = Pixels.createPixelStageState({ stageWidth: 120, reducedMotion: true });
  const x0 = idle.x;
  stepMany(idle, 3000, 40, fixedRng(0.5));
  assert.equal(idle.x, x0);
  assert.equal(idle.y, Pixels.PET_GROUND_Y);
  assert.equal(idle.pose, 'stand');
  assert.equal(idle.particles.length, 0);

  const focus = Pixels.createPixelStageState({ stageWidth: 120, ambientAction: 'focus', reducedMotion: true });
  Pixels.stepPixelStage(focus, 400, fixedRng(0.5));
  assert.equal(focus.pose, 'focus1');
  assert.equal(focus.x, x0);

  const longBreak = Pixels.createPixelStageState({ stageWidth: 120, ambientAction: 'longBreak', reducedMotion: true });
  Pixels.stepPixelStage(longBreak, 400, fixedRng(0.5));
  assert.equal(longBreak.pose, 'sleep1');
  assert.equal(longBreak.particles.length, 0);

  const shortBreak = Pixels.createPixelStageState({ stageWidth: 120, ambientAction: 'shortBreak', reducedMotion: true });
  Pixels.stepPixelStage(shortBreak, 400, fixedRng(0.5));
  assert.equal(shortBreak.pose, 'stand');

  const pet = Pixels.createPixelStageState({ stageWidth: 120, reducedMotion: true });
  Pixels.triggerPixelReaction(pet, 'pet', null, fixedRng(0.5));
  assert.equal(pet.particles.length, 0, 'reduced motion suppresses particles');
  Pixels.stepPixelStage(pet, 50, fixedRng(0.5));
  assert.equal(pet.pose, 'petHappy');
  assert.equal(pet.y, Pixels.PET_GROUND_Y);
  stepMany(pet, 1200, 50, fixedRng(0.5));
  assert.equal(pet.reaction, null);

  const celebrate = Pixels.createPixelStageState({ stageWidth: 120, reducedMotion: true });
  Pixels.triggerPixelReaction(celebrate, 'celebrate', null, fixedRng(0.5));
  Pixels.stepPixelStage(celebrate, 50, fixedRng(0.5));
  assert.equal(celebrate.pose, 'celebrate2');
  assert.equal(celebrate.particles.length, 0);

  const eat = Pixels.createPixelStageState({ stageWidth: 120, reducedMotion: true });
  Pixels.triggerPixelReaction(eat, 'eat', { treatId: 'driedFish' }, fixedRng(0.5));
  Pixels.stepPixelStage(eat, 50, fixedRng(0.5));
  assert.equal(eat.pose, 'eat2');
  assert.equal(eat.reaction.treat.landed, true);
  assert.equal(eat.reaction.treat.y, eat.reaction.treat.landY);
  assert.equal(eat.reaction.treat.x, eat.x + 18);
  assert.equal(eat.x, x0);

  const eatLeft = Pixels.createPixelStageState({ stageWidth: 120, reducedMotion: true });
  eatLeft.facing = -1;
  Pixels.triggerPixelReaction(eatLeft, 'eat', null, fixedRng(0.5));
  Pixels.stepPixelStage(eatLeft, 50, fixedRng(0.5));
  assert.equal(eatLeft.reaction.treat.x, eatLeft.x - 4);
});

test('pet-pixels: 粒子生命周期推进、重力与上限', () => {
  const state = Pixels.createPixelStageState({ stageWidth: 120 });
  Pixels.triggerPixelReaction(state, 'celebrate', null, fixedRng(0.5));
  const before = state.particles.length;
  assert.ok(before > 0);
  const yBefore = state.particles[0].y;
  const vy = state.particles[0].vy;
  Pixels.stepPixelStage(state, 50, fixedRng(0.5));
  assert.ok(state.particles.length <= before);

  const crumbState = Pixels.createPixelStageState({ stageWidth: 120 });
  crumbState.particles.push({ x: 30, y: 10, vx: 0, vy: -5, life: 2, kind: 'crumb', color: '#F2B863' });
  const vy0 = crumbState.particles[0].vy;
  Pixels.stepPixelStage(crumbState, 50, fixedRng(0.5));
  assert.ok(crumbState.particles[0].vy > vy0, 'crumb particles accelerate downward');

  const expireState = Pixels.createPixelStageState({ stageWidth: 120 });
  expireState.particles.push({ x: 30, y: 10, vx: 0, vy: 0, life: 0.05, kind: 'heart', color: '#E86161' });
  Pixels.stepPixelStage(expireState, 50, fixedRng(0.5));
  assert.equal(expireState.particles.length, 0, 'expired particles are removed');

  const capState = Pixels.createPixelStageState({ stageWidth: 120, ambientAction: 'longBreak' });
  stepMany(capState, 8000, 50, fixedRng(0.0));
  assert.ok(capState.particles.length <= 28, 'particle array never exceeds 28');
});

test('pet-pixels: UMD 导出同时挂载 CommonJS 与 globalThis 且不依赖 DOM', () => {
  assert.equal(globalThis.PomodoroPetPixels, Pixels);
  assert.equal(typeof document, 'undefined');
  assert.equal(typeof Pixels.buildMiniPixelSvg, 'function');
  assert.equal(typeof Pixels.stepPixelStage, 'function');
  assert.equal(typeof Pixels.triggerPixelReaction, 'function');
  assert.equal(typeof Pixels.commandWalkTo, 'function');
  assert.equal(typeof Pixels.resizePixelStage, 'function');
  assert.equal(typeof Pixels.createPixelStageState, 'function');
  assert.equal(typeof Pixels.getPoseMetrics, 'function');
  assert.equal(typeof Pixels.buildPetFrameGrid, 'function');
});
