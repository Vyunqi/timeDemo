'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const Pixels = require('../src/pet-pixels.js');
const Play = require('../src/pet-play.js');
const Audio = require('../src/audio.js');
const BondCore = require('../src/bond-core.js');
const ShopCore = require('../src/shop-core.js');

const ROOT = path.resolve(__dirname, '..');
const SPECIES = ['cat', 'dog', 'redPanda', 'penguin'];
const V2_POSES = [
  'groom1',
  'groom2',
  'wag1',
  'wag2',
  'pounce1',
  'pounce2',
  'purr1',
  'purr2',
  'nuzzle1',
  'nuzzle2',
  'dangle1',
  'dangle2',
];

function fixedRng(value) {
  return function () {
    return value;
  };
}

function seqRng(values) {
  let i = 0;
  return function () {
    const v = values[Math.min(i, values.length - 1)];
    i += 1;
    return v;
  };
}

function makeStage(overrides) {
  return Object.assign(
    {
      x: 43,
      y: Play.PET_GROUND_Y,
      facing: 1,
      pose: 'sit',
      subState: 'sit',
      subTimer: 999,
      microPose: null,
      microLeft: 0,
      time: 0,
      particles: [],
      reaction: null,
      targetX: null,
      ambientAction: 'idle',
      stageWidth: 120,
      minX: 14,
      maxX: 82,
      reducedMotion: false,
    },
    overrides || {}
  );
}

function makePlay(overrides) {
  return Play.createPlayState(
    Object.assign(
      {
        species: 'cat',
        mode: 'focus',
        status: 'idle',
        levelIndex: 3,
        stageWidth: 120,
        hourBucket: 1,
      },
      overrides || {}
    )
  );
}

function stepMany(play, stage, totalMs, stepMs, rng, onStep) {
  let elapsed = 0;
  const events = [];
  while (elapsed < totalMs) {
    const dt = Math.min(stepMs, totalMs - elapsed);
    const ev = Play.stepPlayState(play, dt, { stage: stage }, rng || fixedRng(0.5));
    if (ev && ev.length) ev.forEach((e) => events.push(e));
    elapsed += dt;
    if (onStep) onStep(play, stage, elapsed);
  }
  return events;
}

function inked(grid) {
  let n = 0;
  for (const row of grid) {
    for (const ch of row) if (ch !== '.') n += 1;
  }
  return n;
}

function validateGridAsset(entry, label, minInked) {
  assert.ok(entry && typeof entry === 'object', label + ' object');
  assert.ok(Object.isFrozen(entry), label + ' frozen entry');
  assert.ok(Object.isFrozen(entry.palette), label + ' frozen palette');
  assert.ok(Object.isFrozen(entry.grid), label + ' frozen grid');
  assert.equal(entry.grid.length, 10, label + ' rows');
  let ink = 0;
  let hasK = false;
  entry.grid.forEach((row, y) => {
    assert.equal(row.length, 10, label + ' row ' + y + ' width');
    for (const ch of row) {
      if (ch === '.') continue;
      assert.ok(
        Object.prototype.hasOwnProperty.call(entry.palette, ch),
        label + ' unknown char ' + ch
      );
      ink += 1;
      if (ch === 'k') hasK = true;
    }
  });
  assert.ok(ink > minInked, label + ' inked=' + ink);
  assert.ok(hasK, label + ' needs k outline');
  Object.keys(entry.palette).forEach((key) => {
    const color = entry.palette[key];
    assert.match(color, /^#[0-9A-Fa-f]{6}$/, label + ' palette ' + key);
    assert.notEqual(color.toUpperCase(), '#000000', label + ' avoids pure black');
  });
}

/* -------------------- 1. 资产与像素矩阵 -------------------- */

test('pet-play: UMD 导出、冻结常量与 V2_POSES 规模（12×4=48，总缓存 304 ≤ 512）', () => {
  assert.equal(globalThis.PomodoroPetPlay, Play);
  assert.ok(Object.isFrozen(Play));
  assert.equal(typeof document, 'undefined');
  assert.equal(Play.PLAY_SCHEMA_VERSION, 1);
  assert.equal(Play.PLAY_STORAGE_KEY, 'timeDemo.play.v1');
  assert.equal(Play.SPRITE_SIZE, 24);
  assert.equal(Play.DESK_TOP_Y, 28);
  assert.equal(Play.PET_GROUND_Y, 7);
  assert.equal(Pixels.FRAME_CACHE_LIMIT, 512);
  assert.deepEqual(Array.from(Pixels.V2_POSES), V2_POSES);
  assert.equal(Pixels.V2_POSES.length, 12);
  assert.ok(Object.isFrozen(Pixels.V2_POSES));
  assert.ok(Object.isFrozen(Pixels.V2_FRAMES));
  assert.ok(Object.isFrozen(Pixels.V2_ANCHORS));
  SPECIES.forEach((sp) => {
    assert.deepEqual(
      Object.keys(Pixels.V2_FRAMES[sp]).sort(),
      V2_POSES.slice().sort()
    );
    assert.deepEqual(
      Object.keys(Pixels.V2_ANCHORS[sp]).sort(),
      V2_POSES.slice().sort()
    );
    assert.ok(Object.isFrozen(Pixels.V2_FRAMES[sp]));
    assert.ok(Object.isFrozen(Pixels.V2_ANCHORS[sp]));
    V2_POSES.forEach((pose) => {
      assert.ok(Object.isFrozen(Pixels.V2_FRAMES[sp][pose]));
      assert.ok(Object.isFrozen(Pixels.V2_ANCHORS[sp][pose]));
    });
  });
  // 旧 15 + 11 扩展 + 12 V2 = 38 姿势；4 物种 × 38 × 2 镜像 = 304 ≤ 512
  assert.equal(SPECIES.length * (Pixels.POSES.length + Pixels.EXTRA_POSES.length + V2_POSES.length), 152);
  assert.ok(SPECIES.length * 38 * 2 <= Pixels.FRAME_CACHE_LIMIT);
});

test('pet-play: V2 48 帧质量门禁（24×24、14 色键、无纯黑、暖棕 k、inked>60、冻结、确定性）', () => {
  let count = 0;
  SPECIES.forEach((sp) => {
    const palette = Pixels.PALETTES[sp];
    assert.equal(Object.keys(palette).length, 14);
    Object.keys(palette).forEach((key) => {
      assert.match(palette[key], /^#[0-9A-Fa-f]{6}$/);
      assert.notEqual(palette[key].toUpperCase(), '#000000');
    });
    V2_POSES.forEach((pose) => {
      const frame = Pixels.V2_FRAMES[sp][pose];
      assert.ok(Array.isArray(frame));
      assert.equal(frame.length, 24, sp + '.' + pose + ' rows');
      let ink = 0;
      let hasK = false;
      frame.forEach((row) => {
        assert.equal(row.length, 24, sp + '.' + pose + ' width');
        for (const ch of row) {
          assert.ok(
            ch === '.' || Object.prototype.hasOwnProperty.call(palette, ch),
            sp + '.' + pose + ' unknown char ' + ch
          );
          if (ch !== '.') {
            ink += 1;
            if (ch === 'k') hasK = true;
          }
        }
      });
      assert.ok(ink > 60, sp + '.' + pose + ' inked=' + ink);
      assert.ok(hasK, sp + '.' + pose + ' needs k');
      assert.equal(frame, Pixels.V2_FRAMES[sp][pose]);
      assert.equal(Pixels.getPoseFrame(sp, pose), frame);
      assert.deepEqual(Pixels.buildV2FrameGrid(sp, pose), frame);
      assert.equal(Pixels.hasPoseFrame(sp, pose), true);
      count += 1;
    });
  });
  assert.equal(count, 48);
});

test('pet-play: V2 锚点 8 字段、边界、hideNeck 与 Lv.4 全配饰不越界', () => {
  SPECIES.forEach((sp) => {
    V2_POSES.forEach((pose) => {
      const a = Pixels.V2_ANCHORS[sp][pose];
      assert.deepEqual(
        Object.keys(a).sort(),
        ['charmY', 'crownX', 'crownY', 'headY', 'isSleep', 'mouthX', 'mouthY', 'neckY']
      );
      assert.equal(a.charmY, Math.min(23, a.neckY + 1));
      assert.equal(a.mouthX, 12);
      assert.ok(a.neckY >= 0 && a.neckY <= 23);
      assert.ok(a.mouthY >= 0 && a.mouthY <= 23);
      assert.ok(a.crownY >= 0 && a.crownY <= 20);
      assert.ok(a.crownX >= 0 && a.crownX + 6 <= 23);
      assert.ok(a.crownY + 3 <= 23);
      assert.equal(typeof a.isSleep, 'boolean');
      assert.equal(Pixels.getPoseAnchor(sp, pose), a);
      const within = (x0, x1, y0, y1) => x0 >= 0 && x1 <= 23 && y0 >= 0 && y1 <= 23;
      if (!a.isSleep) {
        assert.ok(within(7, 16, a.neckY, a.neckY), sp + '.' + pose + ' collar');
        assert.ok(within(10, 13, a.charmY, a.charmY + 1), sp + '.' + pose + ' charm');
      }
      assert.ok(within(a.crownX, a.crownX + 6, a.crownY, a.crownY + 3), sp + '.' + pose + ' crown');
    });
    assert.equal(Pixels.V2_ANCHORS.cat.pounce1.isSleep, true);
    assert.equal(Pixels.V2_ANCHORS.dog.pounce1.isSleep, true);
    assert.equal(Pixels.V2_ANCHORS.redPanda.pounce1.isSleep, true);
    assert.equal(Pixels.V2_ANCHORS.penguin.pounce1.isSleep, false);
    ['groom1', 'groom2', 'wag1', 'wag2', 'purr1', 'purr2', 'nuzzle1', 'nuzzle2', 'dangle1', 'dangle2'].forEach((pose) => {
      assert.equal(Pixels.V2_ANCHORS.cat[pose].isSleep, false, pose);
    });
  });
});

test('pet-play: 查找顺序 FRAMES → EXTRA → V2 → stand，旧帧与 8 字段契约零回归', () => {
  assert.equal(Pixels.getPoseFrame('cat', 'stand'), Pixels.FRAMES.cat.stand);
  assert.equal(Pixels.getPoseFrame('cat', 'stretch1'), Pixels.EXTRA_FRAMES.cat.stretch1);
  assert.equal(Pixels.getPoseFrame('cat', 'groom1'), Pixels.V2_FRAMES.cat.groom1);
  assert.equal(Pixels.getPoseFrame('cat', 'nope'), Pixels.FRAMES.cat.stand);
  assert.equal(Pixels.getPoseFrame('unknown', 'groom1'), Pixels.V2_FRAMES.cat.groom1);
  assert.equal(Pixels.getPoseAnchor('dog', 'nope'), Pixels.ANCHORS.dog.stand);
  assert.equal(Pixels.getPoseAnchor('dog', 'groom1'), Pixels.V2_ANCHORS.dog.groom1);
  assert.equal(Pixels.hasPoseFrame('cat', 'nope'), false);
  assert.equal(Pixels.hasPoseFrame('cat', ''), false);
  assert.equal(Pixels.hasPoseFrame('cat', 'stand'), true);
  assert.equal(Pixels.hasPoseFrame('cat', 'stretch1'), true);
  assert.equal(Pixels.buildPetFrameGrid('cat', 'stand').join(''), Pixels.FRAMES.cat.stand.join(''));
  assert.equal(Object.keys(Pixels.FRAMES.cat).length, 15);
  assert.equal(Object.keys(Pixels.EXTRA_FRAMES.cat).length, 11);
});

test('pet-play: PLAY_TOYS 4 款 10×10 专属玩具与物种映射', () => {
  const ids = Object.keys(Play.PLAY_TOYS);
  assert.deepEqual(ids, ['yarnBall', 'bounceBall', 'bambooBall', 'snowBall']);
  ids.forEach((id) => {
    validateGridAsset(Play.PLAY_TOYS[id], 'toy.' + id, 24);
    assert.equal(Play.PLAY_TOYS[id].id, id);
    assert.ok(Play.PLAY_TOYS[id].restitution > 0 && Play.PLAY_TOYS[id].restitution < 1);
    assert.ok(Play.PLAY_TOYS[id].friction > 0 && Play.PLAY_TOYS[id].friction <= 1);
    assert.match(Play.PLAY_TOYS[id].particleColor, /^#[0-9A-Fa-f]{6}$/);
    assert.equal(Play.getToy(id), Play.PLAY_TOYS[id]);
  });
  assert.deepEqual(Object.assign({}, Play.SPECIES_TOY_MAP), {
    cat: 'yarnBall',
    dog: 'bounceBall',
    redPanda: 'bambooBall',
    penguin: 'snowBall',
  });
  SPECIES.forEach((sp) => {
    assert.equal(Play.getToyForSpecies(sp), Play.PLAY_TOYS[Play.SPECIES_TOY_MAP[sp]]);
  });
  assert.equal(Play.getToyForSpecies('unknown'), Play.PLAY_TOYS.yarnBall);
  assert.equal(Play.getToy('nope'), null);
  assert.equal(Play.getToy(''), null);
});

test('pet-play: EMOTE_ICONS 8 款 10×10 表情图标完整冻结', () => {
  const keys = Object.keys(Play.EMOTE_ICONS);
  assert.deepEqual(keys, ['heart', 'note', 'question', 'zzz', 'star', 'gift', 'blush', 'exclaim']);
  keys.forEach((key) => {
    validateGridAsset(Play.EMOTE_ICONS[key], 'emote.' + key, 8);
    assert.equal(Play.EMOTE_ICONS[key].key, key);
    assert.equal(Play.getEmote(key), Play.EMOTE_ICONS[key]);
  });
  assert.equal(Play.getEmote('unknown'), null);
});

test('pet-play: GIFT_ITEMS 4 物种 10×10 小礼物与白名单', () => {
  SPECIES.forEach((sp) => {
    validateGridAsset(Play.GIFT_ITEMS[sp], 'gift.' + sp, 24);
    assert.equal(Play.GIFT_ITEMS[sp].species, sp);
    assert.equal(Play.getGiftForSpecies(sp), Play.GIFT_ITEMS[sp]);
    assert.equal(Play.getGiftItem(sp), Play.GIFT_ITEMS[sp]);
  });
  assert.deepEqual(Object.keys(Play.GIFT_ITEMS), SPECIES);
  assert.equal(Play.getGiftForSpecies('unknown'), Play.GIFT_ITEMS.cat);
  // 绝不写入既有 TREATS / EXTRA_TREATS
  assert.equal(Object.keys(Pixels.TREATS).length, 4);
  assert.equal(Object.keys(Pixels.EXTRA_TREATS).length, 4);
});

test('pet-play: 部位命中区 SPECIES_PARTS 与 getPartAt 头顶/肚皮/尾巴/外部', () => {
  assert.ok(Object.isFrozen(Play.SPECIES_PARTS));
  SPECIES.forEach((sp) => {
    assert.ok(Object.isFrozen(Play.SPECIES_PARTS[sp]));
    assert.equal(Play.getPartAt(sp, 12, 4), 'head');
    assert.equal(Play.getPartAt(sp, 12, 11), 'head');
    assert.equal(Play.getPartAt(sp, 12, 15), 'belly');
    assert.equal(Play.getPartAt(sp, 6, 18), 'belly');
    assert.equal(Play.getPartAt(sp, 12, 22), 'tailOrPaw');
    assert.equal(Play.getPartAt(sp, 2, 16), 'tailOrPaw');
    assert.equal(Play.getPartAt(sp, 40, 40), null);
    assert.equal(Play.getPartAt(sp, 12, 30), null);
    assert.equal(Play.getPartAt(sp, NaN, 4), null);
  });
  assert.equal(Play.getPartAt('unknown', 12, 4), 'head');
  assert.equal(Play.getSpeciesParts('unknown'), Play.SPECIES_PARTS.cat);
});

test('pet-play: INTIMACY_PERKS 独立冻结 5 档、getIntimacyUnlocks 副本与钳制', () => {
  assert.equal(Play.INTIMACY_PERKS.length, 5);
  assert.ok(Object.isFrozen(Play.INTIMACY_PERKS));
  Play.INTIMACY_PERKS.forEach((entry, idx) => {
    assert.ok(Object.isFrozen(entry));
    assert.ok(Object.isFrozen(entry.actions));
    assert.ok(Object.isFrozen(entry.companions));
    assert.ok(Object.isFrozen(entry.tags));
    assert.equal(entry.levelIndex, idx);
    assert.ok(entry.actions.length > 0);
    assert.ok(entry.companions.length > 0);
    assert.ok(entry.tags.length > 0);
    const view = Play.getIntimacyUnlocks(idx);
    assert.equal(view.levelIndex, idx);
    assert.deepEqual(view.tags, entry.tags);
    view.tags.push('mutated');
    view.actions.push('mutated');
    view.companions.push('mutated');
    assert.equal(Play.getIntimacyUnlocks(idx).tags.includes('mutated'), false);
  });
  assert.ok(Play.getIntimacyUnlocks(1).tags.some((t) => t.includes('长按')));
  assert.ok(Play.getIntimacyUnlocks(2).tags.some((t) => t.includes('贴贴')));
  assert.ok(Play.getIntimacyUnlocks(3).tags.some((t) => t.includes('礼物')));
  assert.ok(Play.getIntimacyUnlocks(4).tags.some((t) => t.includes('重逢')));
  assert.equal(Play.getIntimacyUnlocks(-5).levelIndex, 0);
  assert.equal(Play.getIntimacyUnlocks(99).levelIndex, 4);
  assert.equal(Play.getIntimacyUnlocks('2').levelIndex, 0);
  // 既有 LEVEL_PERKS / getLevelUnlockSummary 零改动
  assert.equal(BondCore.LEVEL_PERKS.length, 5);
  const summary = BondCore.getLevelUnlockSummary(0, 2, 'cat');
  assert.deepEqual(summary.tags, [
    '🎁 金色小铃铛',
    '🐾 3连摸触发「翻肚皮打滚」',
    '💫 柔光脉动环',
    '💬 亲密甜美台词',
  ]);
});

test('pet-play: PLAY_LINES 四物种全套情感短句、纸条与解锁提示', () => {
  const requiredKeys = [
    'head',
    'belly',
    'tail',
    'purr',
    'nuzzle',
    'lift',
    'land',
    'toy',
    'gift',
    'welcome',
    'groom',
    'wag',
    'pounce',
    'doze',
    'focusBlock',
    'sleepBlock',
    'giftCooldown',
    'fortuneOpen',
    'fortunes',
  ];
  SPECIES.forEach((sp) => {
    requiredKeys.forEach((key) => {
      const arr = Play.PLAY_LINES[sp][key];
      assert.ok(Array.isArray(arr) && arr.length >= 1, sp + '.' + key);
      arr.forEach((line) => assert.ok(typeof line === 'string' && line.trim().length > 0));
    });
    assert.ok(Play.PLAY_LINES[sp].fortunes.length >= 2);
    assert.equal(Play.pickPlayLine(sp, 'head', 0), Play.PLAY_LINES[sp].head[0]);
    assert.equal(Play.pickPlayLine(sp, 'head', 99), Play.PLAY_LINES[sp].head[1]);
    assert.ok(Play.pickFortune(sp, 0).indexOf('幸运纸条') !== -1);
  });
  assert.equal(Play.pickPlayLine('unknown', 'head', 0), Play.PLAY_LINES.cat.head[0]);
  assert.equal(Play.pickPlayLine('cat', 'nope', 0), '');
  ['purr', 'nuzzle', 'toy', 'gift', 'welcome', 'lift'].forEach((feature) => {
    assert.ok(Play.getUnlockHint(feature).length > 0, feature);
  });
  assert.equal(Play.getUnlockHint('nope'), '');
});

test('pet-play: 物种性格权重 × 时段微调节（归一化、Lv.0 禁用扑跃、午后打盹加权）', () => {
  SPECIES.forEach((sp) => {
    [0, 1, 2, 3].forEach((hour) => {
      [0, 2, 4].forEach((level) => {
        const w = Play.getSpeciesAmbientWeights(sp, level, hour);
        const sum = w.groom + w.wag + w.pounce + w.doze;
        assert.ok(Math.abs(sum - 1) < 0.001, sp + ' sum ' + sum);
        assert.ok(w.groom >= 0 && w.wag >= 0 && w.pounce >= 0 && w.doze >= 0);
        if (level === 0) assert.equal(w.pounce, 0, 'Lv.0 no pounce');
      });
    });
  });
  assert.ok(Play.getSpeciesAmbientWeights('cat', 3, 2).doze > Play.getSpeciesAmbientWeights('cat', 3, 1).doze);
  const catAfternoon = Play.getSpeciesAmbientWeights('cat', 3, 2);
  const catNoon = Play.getSpeciesAmbientWeights('cat', 3, 1);
  assert.ok(catAfternoon.doze / catAfternoon.groom > catNoon.doze / catNoon.groom);
  assert.ok(Play.getSpeciesAmbientWeights('redPanda', 3, 2).doze > Play.getSpeciesAmbientWeights('redPanda', 3, 1).doze);
  assert.ok(Play.getSpeciesAmbientWeights('penguin', 3, 2).doze > Play.getSpeciesAmbientWeights('penguin', 3, 1).doze);
  const dog = Play.getSpeciesAmbientWeights('dog', 3, 1);
  assert.ok(dog.wag > dog.groom && dog.wag > dog.doze && dog.wag > dog.pounce);
  const penguin = Play.getSpeciesAmbientWeights('penguin', 3, 1);
  assert.ok(penguin.wag > penguin.pounce);
  // 非法兜底
  assert.ok(Math.abs(Play.getSpeciesAmbientWeights('bogus', 99, 99).wag - Play.getSpeciesAmbientWeights('cat', 4, 3).wag) < 1e-9);
  assert.equal(Play.normalizeLevelIndex(-2), 0);
  assert.equal(Play.normalizeLevelIndex('3'), 0);
  assert.equal(Play.normalizeHourBucket(9), 3);
  assert.equal(Play.getHourBucketForHour(8), 0);
  assert.equal(Play.getHourBucketForHour(12), 1);
  assert.equal(Play.getHourBucketForHour(15), 2);
  assert.equal(Play.getHourBucketForHour(22), 3);
  // pickAmbientType 确定性且 Lv.0 永不返回 pounce
  const picked = new Set();
  for (let i = 0; i < 40; i += 1) {
    picked.add(Play.pickAmbientType('cat', 0, 1, fixedRng(i / 40)));
  }
  assert.equal(picked.has('pounce'), false);
  assert.ok(picked.size >= 1);
  assert.equal(Play.pickAmbientType('cat', 3, 1, fixedRng(0)), 'groom');
  assert.equal(Play.pickAmbientType('cat', 3, 1, fixedRng(0.9999)), 'doze');
});

test('pet-play: 专注纪念物阈值（只读 focusCompletedCount，0/1/5/10/25）', () => {
  assert.deepEqual(Array.from(Play.MEMENTO_THRESHOLDS), [1, 5, 10, 25]);
  assert.equal(Play.getMementoTier(0), 0);
  assert.equal(Play.getMementoTier(1), 1);
  assert.equal(Play.getMementoTier(4), 1);
  assert.equal(Play.getMementoTier(5), 2);
  assert.equal(Play.getMementoTier(10), 3);
  assert.equal(Play.getMementoTier(24), 3);
  assert.equal(Play.getMementoTier(25), 4);
  assert.equal(Play.getMementoTier(9999), 4);
  assert.equal(Play.getMementoTier(-3), 0);
  assert.equal(Play.getMementoTier('x'), 0);
  const list = Play.getMementos(10);
  assert.equal(list.length, 4);
  assert.ok(Object.isFrozen(list));
  assert.deepEqual(
    list.map((m) => m.unlocked),
    [true, true, true, false]
  );
});

/* -------------------- 2. 存储与状态 -------------------- */

class MemoryStorage {
  constructor(seed) {
    this.map = Object.assign({}, seed || {});
    this.getItemCalls = 0;
    this.getItemCallsByKey = {};
    this.setItemCalls = 0;
    this.failGet = false;
    this.failSet = false;
  }
  getItem(key) {
    this.getItemCalls += 1;
    this.getItemCallsByKey[key] = (this.getItemCallsByKey[key] || 0) + 1;
    if (this.failGet) throw new Error('get blocked');
    return Object.prototype.hasOwnProperty.call(this.map, key) ? this.map[key] : null;
  }
  setItem(key, value) {
    this.setItemCalls += 1;
    if (this.failSet) throw new Error('set blocked');
    this.map[key] = String(value);
  }
}

test('pet-play: timeDemo.play.v1 默认/归一化/往返/坏 JSON/异常/跨日与不污染既有键', () => {
  const key = Play.PLAY_STORAGE_KEY;
  assert.equal(key, 'timeDemo.play.v1');
  const def = Play.createDefaultPlayStorage();
  assert.deepEqual(Object.keys(def), [
    'schemaVersion',
    'lastSeenAt',
    'lastReunionAt',
    'dateKey',
    'fortunesOpenedToday',
  ]);
  assert.equal(def.fortunesOpenedToday, 0);
  const dirty = Play.normalizePlayStorage({
    schemaVersion: 0,
    lastSeenAt: -5,
    lastReunionAt: 'x',
    dateKey: 123,
    fortunesOpenedToday: 99999,
  });
  assert.equal(dirty.schemaVersion, 1);
  assert.equal(dirty.lastSeenAt, 0);
  assert.equal(dirty.lastReunionAt, 0);
  assert.equal(dirty.dateKey, '');
  assert.equal(dirty.fortunesOpenedToday, 9999);

  const storage = new MemoryStorage({
    'timeDemo.bond.v1': '{"keep":"bond"}',
    'timeDemo.shop.v1': '{"keep":"shop"}',
  });
  assert.equal(Play.loadPlayStorage(storage, '2026-01-02').lastSeenAt, 0);
  const state = Play.updateLastSeen(Play.createDefaultPlayStorage(), 1700000000000);
  assert.equal(Play.savePlayStorage(storage, state, '2026-01-02'), true);
  assert.equal(storage.getItemCallsByKey[key], 1);
  assert.equal(storage.getItem('timeDemo.bond.v1'), '{"keep":"bond"}');
  assert.equal(storage.getItem('timeDemo.shop.v1'), '{"keep":"shop"}');
  const raw = JSON.parse(storage.getItem(key));
  assert.deepEqual(raw, {
    schemaVersion: 1,
    lastSeenAt: 1700000000000,
    lastReunionAt: 0,
    dateKey: '2026-01-02',
    fortunesOpenedToday: 0,
  });
  const loaded = Play.loadPlayStorage(storage, '2026-01-02');
  assert.deepEqual(loaded, raw);

  // 跨日重置今日已拆纸条数，但保留重逢时间戳
  const opened = Play.recordFortuneOpened(loaded, '2026-01-02', 1700000005000);
  assert.equal(opened.fortunesOpenedToday, 1);
  assert.equal(opened.lastSeenAt, 1700000005000);
  const nextDay = Play.normalizePlayStorage(opened, '2026-01-03');
  assert.equal(nextDay.dateKey, '2026-01-03');
  assert.equal(nextDay.fortunesOpenedToday, 0);
  assert.equal(nextDay.lastSeenAt, 1700000005000);

  // 坏 JSON / 空 / 非对象回退默认
  ['{bad', '', 'null', '[]', '"x"'].forEach((payload) => {
    const s = new MemoryStorage({ [key]: payload });
    assert.deepEqual(
      Play.loadPlayStorage(s, '2026-01-02'),
      Play.normalizePlayStorage(Play.createDefaultPlayStorage(), '2026-01-02')
    );
  });
  const blockedRead = new MemoryStorage();
  blockedRead.failGet = true;
  assert.deepEqual(Play.loadPlayStorage(blockedRead), Play.createDefaultPlayStorage());
  const blockedWrite = new MemoryStorage();
  blockedWrite.failSet = true;
  assert.equal(Play.savePlayStorage(blockedWrite, state), false);
  assert.equal(Play.savePlayStorage(null, state), false);
  assert.deepEqual(Play.loadPlayStorage(null), Play.createDefaultPlayStorage());

  // 重逢判定 ≥6h
  const base = Play.normalizePlayStorage({ lastSeenAt: 1000 });
  const gap = Play.REUNION_GAP_MS;
  assert.equal(Play.shouldTriggerReunion(base, 0), false);
  assert.equal(Play.shouldTriggerReunion(Play.createDefaultPlayStorage(), gap + 1000), false);
  assert.equal(Play.shouldTriggerReunion(base, 1000 + gap - 1), false);
  assert.equal(Play.shouldTriggerReunion(base, 1000 + gap), true);
  const reunited = Play.recordReunion(base, 50000);
  assert.equal(reunited.lastReunionAt, 50000);
  assert.equal(reunited.lastSeenAt, 50000);
});

test('pet-play: createPlayState 默认值、syncPlayContext 钳制与不污染既有状态', () => {
  const play = Play.createPlayState();
  assert.equal(play.species, 'cat');
  assert.equal(play.mode, 'focus');
  assert.equal(play.status, 'idle');
  assert.equal(play.levelIndex, 0);
  assert.equal(play.reducedMotion, false);
  assert.equal(play.stageWidth, 120);
  assert.equal(play.minX, 14);
  assert.equal(play.maxX, 82);
  assert.equal(play.ambientTimer, Play.AMBIENT_INITIAL);
  assert.ok(play.ambientTimer >= 6.8);
  assert.equal(play.toy, null);
  assert.equal(play.gift, null);
  assert.equal(play.purr, null);
  assert.equal(play.reaction, null);
  assert.equal(play.emote, null);
  assert.equal(play.overlayPose, null);
  assert.equal(play.gesture.active, false);
  assert.equal(play.focusCount, 0);
  assert.equal(Object.prototype.hasOwnProperty.call(play, 'coins'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(play, 'affection'), false);

  const weird = Play.createPlayState({
    species: 'alien',
    mode: 'weird',
    status: 'weird',
    levelIndex: 99,
    stageWidth: 20,
    hourBucket: 99,
  });
  assert.equal(weird.species, 'cat');
  assert.equal(weird.mode, 'focus');
  assert.equal(weird.status, 'idle');
  assert.equal(weird.levelIndex, 4);
  assert.equal(weird.stageWidth, 120);
  assert.equal(weird.hourBucket, 3);
  Play.syncPlayContext(weird, {
    species: 'penguin',
    mode: 'shortBreak',
    status: 'running',
    levelIndex: 2,
    stageWidth: 999,
    focusCount: 12,
    hourBucket: 2,
    reducedMotion: true,
  });
  assert.equal(weird.species, 'penguin');
  assert.equal(weird.mode, 'shortBreak');
  assert.equal(weird.status, 'running');
  assert.equal(weird.levelIndex, 2);
  assert.equal(weird.stageWidth, 180);
  assert.equal(weird.maxX, 142);
  assert.equal(weird.focusCount, 12);
  assert.equal(weird.hourBucket, 2);
  assert.equal(weird.reducedMotion, true);
  Play.syncPlayContext(weird, { stageWidth: 10 });
  assert.equal(weird.stageWidth, 180);
});

/* -------------------- 3. 玩具物理与 5 阶段 AI -------------------- */

test('pet-play: 玩具物理重力/弹跳/摩擦/边界/静止/过期（4 款参数差异）', () => {
  SPECIES.forEach((sp) => {
    const play = makePlay({ species: sp, levelIndex: 3, status: 'idle' });
    const stage = makeStage({ x: 43 });
    const res = Play.throwToy(play, stage, {});
    assert.equal(res.ok, true);
    assert.equal(play.toy.id, Play.SPECIES_TOY_MAP[sp]);
    assert.equal(play.toy.aiPhase, 'notice');
    assert.ok(play.toy.vx !== 0 && play.toy.vy < 0);
    // 关闭 AI 专测物理
    play.toy.aiPhase = 'done';
    const startY = play.toy.y;
    Play.stepPlayState(play, 50, { stage: stage }, fixedRng(0.5));
    assert.ok(play.toy.vy > -52, 'gravity accelerates vy');
    assert.ok(play.toy.y !== startY || play.toy.vy !== -52);
    // 落地弹起
    play.toy.y = Play.TOY_REST_Y - 1;
    play.toy.vy = 60;
    play.toy.vx = 40;
    play.toy.resting = false;
    const bounceEvents = [];
    for (let i = 0; i < 8; i += 1) {
      const ev = Play.stepPlayState(play, 16, { stage: stage }, fixedRng(0.5));
      if (ev) ev.forEach((e) => bounceEvents.push(e));
    }
    assert.ok(play.toy.y <= Play.TOY_REST_Y + 1);
    assert.ok(bounceEvents.some((e) => e.type === 'sound' && e.variant === 'toyBounce'));
    // 边界反弹
    play.toy.x = 1;
    play.toy.vx = -80;
    play.toy.y = 10;
    play.toy.vy = 0;
    Play.stepPlayState(play, 50, { stage: stage }, fixedRng(0.5));
    assert.ok(play.toy.x >= Play.TOY_MIN_X);
    assert.ok(play.toy.vx >= 0);
    play.toy.x = 119;
    play.toy.vx = 120;
    Play.stepPlayState(play, 50, { stage: stage }, fixedRng(0.5));
    assert.ok(play.toy.x <= play.stageWidth - Play.TOY_RIGHT_MARGIN);
    assert.ok(play.toy.vx <= 0);
    // 摩擦差异：雪球摩擦最高
    assert.ok(Play.PLAY_TOYS.snowBall.friction > Play.PLAY_TOYS.yarnBall.friction);
    assert.ok(Play.PLAY_TOYS.bounceBall.restitution > Play.PLAY_TOYS.bambooBall.restitution);
    // 过期自动移除
    play.toy.ttl = 0.01;
    Play.stepPlayState(play, 50, { stage: stage }, fixedRng(0.5));
    assert.equal(play.toy, null);
  });
});

test('pet-play: 小宠 5 阶段追逐 AI（notice→chase→pounce1→pounce2→bat→settle→done）与拍飞上限', () => {
  const play = makePlay({ species: 'dog', levelIndex: 3, status: 'idle' });
  const stage = makeStage({ x: 43, y: 7, facing: 1 });
  const res = Play.throwToy(play, stage, {});
  assert.equal(res.ok, true);
  assert.equal(play.toy.id, 'bounceBall');
  const events = [];
  res.events.forEach((e) => events.push(e));
  const phases = new Set();
  const emoteKeys = new Set();
  let maxBats = 0;
  for (let i = 0; i < 200; i += 1) {
    const ev = Play.stepPlayState(play, 40, { stage: stage }, fixedRng(0.5));
    if (ev) ev.forEach((e) => events.push(e));
    if (play.toy) {
      phases.add(play.toy.aiPhase);
      maxBats = Math.max(maxBats, play.toy.bats);
      if (play.emote) emoteKeys.add(play.emote.key);
      if (play.toy.aiPhase === 'done') break;
    }
  }
  ['notice', 'chase', 'pounce1', 'pounce2', 'settle', 'done'].forEach((phase) => {
    assert.ok(phases.has(phase), 'missing phase ' + phase);
  });
  assert.equal(maxBats, Play.TOY_BATS_MAX);
  assert.ok(events.some((e) => e.type === 'sound' && e.variant === 'toyBounce'));
  assert.ok(events.some((e) => e.type === 'speech' && e.key === 'toy'));
  assert.ok(emoteKeys.has('star'));
  // 已完成 AI 的玩具停留桌面，不再被随机待机打断
  play.ambientTimer = 0.01;
  Play.stepPlayState(play, 50, { stage: stage }, fixedRng(0.5));
  assert.equal(play.ambient, null);
});

test('pet-play: 玩具门槛（Lv.3）/专注态自动收起/长休保护/reduced-motion 静置降级', () => {
  const low = makePlay({ levelIndex: 1, status: 'idle' });
  const lowStage = makeStage();
  const lowRes = Play.throwToy(low, lowStage, {});
  assert.equal(lowRes.ok, false);
  assert.equal(lowRes.reason, 'level');
  assert.equal(lowRes.events[0].type, 'blocked');
  assert.equal(lowRes.events[0].feature, 'toy');

  const focusPlay = makePlay({ levelIndex: 3, mode: 'focus', status: 'running' });
  const focusStage = makeStage();
  const focusRes = Play.throwToy(focusPlay, focusStage, {});
  assert.equal(focusRes.ok, false);
  assert.equal(focusRes.reason, 'focus');

  const longPlay = makePlay({ levelIndex: 3, mode: 'longBreak', status: 'running' });
  const longStage = makeStage({ ambientAction: 'longBreak' });
  const longRes = Play.throwToy(longPlay, longStage, {});
  assert.equal(longRes.ok, false);
  assert.equal(longRes.reason, 'longBreak');

  // 已有玩具 → 切到专注运行中自动收起
  const p = makePlay({ levelIndex: 3, mode: 'focus', status: 'idle' });
  const st = makeStage();
  Play.throwToy(p, st, {});
  assert.ok(p.toy);
  p.mode = 'focus';
  p.status = 'running';
  const awayEvents = [];
  for (let i = 0; i < 4; i += 1) {
    const ev = Play.stepPlayState(p, 50, { stage: st }, fixedRng(0.5));
    if (ev) ev.forEach((e) => awayEvents.push(e));
  }
  assert.equal(p.toy, null);
  assert.ok(awayEvents.some((e) => e.type === 'toyPutAway'));

  // reduced-motion：玩具静置宠物身旁，无弹跳物理
  const red = makePlay({ levelIndex: 3, reducedMotion: true, status: 'idle' });
  const redStage = makeStage({ reducedMotion: true });
  const redRes = Play.throwToy(red, redStage, {});
  assert.equal(redRes.ok, true);
  assert.equal(redRes.reduced, true);
  assert.equal(red.toy.resting, true);
  assert.equal(red.toy.aiPhase, 'done');
  assert.ok(red.reaction);
  assert.equal(red.reaction.type, 'pet');
  const tx = red.toy.x;
  const ty = red.toy.y;
  stepMany(red, redStage, 500, 50, fixedRng(0.5));
  assert.equal(red.toy.x, tx);
  assert.equal(red.toy.y, ty);
  assert.equal(redStage.particles.length, 0);
});

/* -------------------- 4. 亲密动作与礼物 -------------------- */

test('pet-play: Lv.1+ 长按撸毛呼噜（门控、循环、心/音效节拍、4s 上限、松手收尾、reduced 静态）', () => {
  const stage0 = makeStage();
  const low = makePlay({ levelIndex: 0, status: 'idle' });
  const blocked = Play.startPurr(low, stage0, {});
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, 'level');

  const focusPlay = makePlay({ levelIndex: 3, mode: 'focus', status: 'running' });
  assert.equal(Play.startPurr(focusPlay, stage0, {}).reason, 'focus');
  const longPlay = makePlay({ levelIndex: 3, mode: 'longBreak', status: 'running' });
  assert.equal(Play.startPurr(longPlay, stage0, {}).reason, 'longBreak');

  const play = makePlay({ levelIndex: 1, status: 'idle' });
  const stage = makeStage();
  const start = Play.startPurr(play, stage, {});
  assert.equal(start.ok, true);
  assert.equal(play.purr.active, true);
  assert.equal(play.purr.autoDuration, 0);
  assert.ok(start.events.some((e) => e.type === 'sound' && e.variant === 'purr'));
  assert.ok(start.events.some((e) => e.type === 'speech' && e.key === 'purr'));
  assert.equal(play.emote.key, 'heart');
  assert.ok(stage.particles.length >= 2);
  assert.equal(stage.pose, 'purr1');
  const poses = new Set();
  const events = [];
  let elapsed = 0;
  while (elapsed < 5200) {
    const ev = Play.stepPlayState(play, 50, { stage: stage }, fixedRng(0.5));
    if (ev) ev.forEach((e) => events.push(e));
    poses.add(stage.pose);
    elapsed += 50;
    if (!play.purr) break;
  }
  assert.ok(poses.has('purr1') && poses.has('purr2'));
  assert.ok(events.some((e) => e.type === 'sound' && e.variant === 'purr'));
  assert.ok(events.some((e) => e.type === 'purrEnd'));
  assert.equal(play.purr, null);
  assert.ok(play.reaction && play.reaction.type === 'pet');
  // 手动结束
  const p2 = makePlay({ levelIndex: 2, status: 'idle' });
  const s2 = makeStage();
  Play.startPurr(p2, s2, { autoDuration: 1.5 });
  const endEvents = Play.endPurr(p2, s2, {});
  assert.equal(p2.purr, null);
  assert.equal(p2.reaction.type, 'pet');
  assert.ok(endEvents.some((e) => e.type === 'purrEnd'));

  // reduced-motion 静态 purr1 + 轻柔音效 + 零粒子
  const red = makePlay({ levelIndex: 2, reducedMotion: true, status: 'idle' });
  const redStage = makeStage({ reducedMotion: true });
  const redStart = Play.startPurr(red, redStage, {});
  assert.equal(redStart.ok, true);
  assert.equal(redStage.particles.length, 0);
  Play.stepPlayState(red, 50, { stage: redStage }, fixedRng(0.5));
  assert.equal(redStage.pose, 'purr1');
  assert.equal(redStage.y, Play.PET_GROUND_Y);
});

test('pet-play: Lv.3+ 双击贴贴比心（门控、1.35s、Lv.5 星光、专业克制、reduced 静态）', () => {
  const stage0 = makeStage();
  const low = makePlay({ levelIndex: 1, status: 'idle' });
  assert.equal(Play.startNuzzle(low, stage0, {}).reason, 'level');
  const focusPlay = makePlay({ levelIndex: 3, mode: 'focus', status: 'running' });
  assert.equal(Play.startNuzzle(focusPlay, stage0, {}).reason, 'focus');
  const longPlay = makePlay({ levelIndex: 3, mode: 'longBreak', status: 'running' });
  assert.equal(Play.startNuzzle(longPlay, stage0, {}).reason, 'longBreak');

  const lv3 = makePlay({ levelIndex: 2, status: 'idle' });
  const s3 = makeStage();
  const res3 = Play.startNuzzle(lv3, s3, {});
  assert.equal(res3.ok, true);
  assert.equal(lv3.reaction.type, 'nuzzle');
  assert.equal(lv3.reaction.duration, 1.35);
  assert.ok(res3.events.some((e) => e.type === 'nuzzle'));
  assert.ok(res3.events.some((e) => e.type === 'sound' && e.variant === 'nuzzle'));
  assert.equal(lv3.emote.key, 'heart');
  assert.equal(s3.particles.filter((p) => p.kind === 'star').length, 0);
  const poses = new Set();
  for (let i = 0; i < 30; i += 1) {
    Play.stepPlayState(lv3, 50, { stage: s3 }, fixedRng(0.5));
    poses.add(s3.pose);
    if (!lv3.reaction) break;
  }
  assert.ok(poses.has('nuzzle1') && poses.has('nuzzle2'));
  assert.equal(lv3.reaction, null);

  const lv5 = makePlay({ levelIndex: 4, status: 'idle' });
  const s5 = makeStage();
  Play.startNuzzle(lv5, s5, {});
  assert.equal(s5.particles.filter((p) => p.kind === 'bigHeart').length, 3);
  assert.equal(s5.particles.filter((p) => p.kind === 'star').length, 4);

  const red = makePlay({ levelIndex: 3, reducedMotion: true, status: 'idle' });
  const rs = makeStage({ reducedMotion: true });
  Play.startNuzzle(red, rs, {});
  assert.equal(rs.particles.length, 0);
  Play.stepPlayState(red, 50, { stage: rs }, fixedRng(0.5));
  assert.equal(rs.pose, 'nuzzle1');
  assert.equal(red.emote.key, 'heart');
});

test('pet-play: 部位差异反应（肚皮害羞轻跳 / 尾巴摇尾拍翅）+ 600ms 冷却由手势层控制', () => {
  const play = makePlay({ levelIndex: 0, status: 'idle' });
  const stage = makeStage();
  const belly = Play.startTickle(play, stage, {});
  assert.equal(belly.ok, true);
  assert.equal(play.reaction.type, 'tickle');
  assert.equal(play.reaction.duration, 0.95);
  assert.ok(belly.events.some((e) => e.type === 'part' && e.part === 'belly'));
  assert.ok(belly.events.some((e) => e.type === 'speech' && e.key === 'belly'));
  assert.equal(play.emote.key, 'blush');
  Play.stepPlayState(play, 50, { stage: stage }, fixedRng(0.5));
  assert.equal(stage.pose, 'petSquish');
  stepMany(play, stage, 250, 50, fixedRng(0.5));
  assert.equal(stage.pose, 'petHappy');
  assert.equal(stage.y, Play.PET_GROUND_Y - 2);

  const tailPlay = makePlay({ levelIndex: 0, status: 'idle' });
  const tailStage = makeStage();
  const tail = Play.startWagReaction(tailPlay, tailStage, {});
  assert.equal(tail.ok, true);
  assert.equal(tailPlay.reaction.type, 'wag');
  assert.equal(tailPlay.reaction.duration, 1.15);
  assert.ok(tail.events.some((e) => e.type === 'part' && e.part === 'tailOrPaw'));
  assert.equal(tailPlay.emote.key, 'note');
  Play.stepPlayState(tailPlay, 50, { stage: tailStage }, fixedRng(0.5));
  assert.ok(tailStage.pose === 'wag1' || tailStage.pose === 'wag2');

  // 专注/长休保护
  const focusPlay = makePlay({ levelIndex: 3, mode: 'focus', status: 'running' });
  assert.equal(Play.startTickle(focusPlay, makeStage(), {}).reason, 'focus');
  assert.equal(Play.startWagReaction(focusPlay, makeStage(), {}).reason, 'focus');
  // reduced-motion 静态
  const red = makePlay({ levelIndex: 2, reducedMotion: true, status: 'idle' });
  const rs = makeStage({ reducedMotion: true });
  Play.startTickle(red, rs, {});
  Play.stepPlayState(red, 50, { stage: rs }, fixedRng(0.5));
  assert.equal(rs.pose, 'petHappy');
  assert.equal(rs.particles.length, 0);
});

test('pet-play: Lv.4 叼礼物状态机（12s/专注后自动、4 分钟冷却、拆纸条、reduced 静置）', () => {
  const stage0 = makeStage();
  assert.equal(Play.startGiftDelivery(makePlay({ levelIndex: 2, status: 'idle' }), stage0, {}).reason, 'level');
  assert.equal(
    Play.startGiftDelivery(makePlay({ levelIndex: 3, mode: 'focus', status: 'running' }), stage0, {}).reason,
    'focus'
  );
  assert.equal(
    Play.startGiftDelivery(makePlay({ levelIndex: 3, mode: 'longBreak', status: 'running' }), stage0, {}).reason,
    'longBreak'
  );

  const play = makePlay({ levelIndex: 3, species: 'cat', status: 'idle' });
  const stage = makeStage({ x: 43, facing: 1 });
  const res = Play.startGiftDelivery(play, stage, {});
  assert.equal(res.ok, true);
  assert.equal(play.gift.phase, 'fetch');
  assert.equal(play.lastGiftTime, 0);
  const events = [];
  let elapsed = 0;
  while (play.gift && play.gift.phase !== 'placed' && elapsed < 8000) {
    const ev = Play.stepPlayState(play, 50, { stage: stage }, fixedRng(0.5));
    if (ev) ev.forEach((e) => events.push(e));
    elapsed += 50;
  }
  assert.equal(play.gift.phase, 'placed');
  assert.ok(events.some((e) => e.type === 'sound' && e.variant === 'gift'));
  assert.ok(events.some((e) => e.type === 'speech' && e.key === 'gift'));
  assert.equal(play.emote.key, 'gift');
  const placedX = play.gift.x;
  const placedY = play.gift.y;
  assert.equal(placedY, Play.DESK_TOP_Y - 8);
  const opened = Play.openGiftOnDesk(play, stage, {});
  assert.equal(opened.ok, true);
  assert.ok(opened.fortune.indexOf('幸运纸条') !== -1);
  assert.ok(opened.events.some((e) => e.type === 'fortune' && e.text === opened.fortune));
  assert.ok(opened.events.some((e) => e.type === 'sound' && e.variant === 'gift'));
  assert.equal(play.gift, null);
  assert.equal(play.fortuneIdx, 1);
  assert.equal(play.reaction.type, 'celebrate');
  assert.ok(stage.particles.some((p) => p.kind === 'star'));
  assert.ok(stage.particles.some((p) => p.kind === 'heart'));
  assert.equal(Play.openGiftOnDesk(play, stage, {}).ok, false);

  // 4 分钟冷却
  stepMany(play, stage, 1500, 50, fixedRng(0.5));
  const cd = Play.startGiftDelivery(play, stage, {});
  assert.equal(cd.ok, false);
  assert.equal(cd.reason, 'cooldown');
  assert.ok(cd.events.some((e) => e.type === 'giftCooldown'));
  play.time = play.lastGiftTime + Play.GIFT_COOLDOWN_MS / 1000;
  const again = Play.startGiftDelivery(play, stage, {});
  assert.equal(again.ok, true);

  // 闲置 12s 自动触发
  const autoPlay = makePlay({ levelIndex: 3, status: 'idle' });
  const autoStage = makeStage();
  autoPlay.giftTimer = 0.01;
  const autoEvents = [];
  for (let i = 0; i < 5; i += 1) {
    const ev = Play.stepPlayState(autoPlay, 50, { stage: autoStage }, fixedRng(0.5));
    if (ev) ev.forEach((e) => autoEvents.push(e));
  }
  assert.ok(autoPlay.gift);
  assert.ok(autoEvents.some((e) => e.type === 'giftAuto'));

  // 专注运行 / reduced-motion：不自动触发礼物
  const autoFocus = makePlay({ levelIndex: 3, mode: 'focus', status: 'running' });
  autoFocus.giftTimer = 0.01;
  stepMany(autoFocus, makeStage(), 500, 50, fixedRng(0.5));
  assert.equal(autoFocus.gift, null);
  const autoRed = makePlay({ levelIndex: 3, reducedMotion: true, status: 'idle' });
  autoRed.giftTimer = 0.01;
  stepMany(autoRed, makeStage({ reducedMotion: true }), 500, 50, fixedRng(0.5));
  assert.equal(autoRed.gift, null);

  // reduced-motion 手动礼物静置已放置
  const red = makePlay({ levelIndex: 3, reducedMotion: true, status: 'idle' });
  const rs = makeStage({ reducedMotion: true, x: 43 });
  const redRes = Play.startGiftDelivery(red, rs, {});
  assert.equal(redRes.ok, true);
  assert.equal(redRes.placed, true);
  assert.equal(red.gift.phase, 'placed');
  assert.equal(rs.particles.length, 0);
  const redOpen = Play.openGiftOnDesk(red, rs, {});
  assert.equal(redOpen.ok, true);
  assert.equal(rs.particles.length, 0);
});

test('pet-play: Lv.5 久别重逢迎接（奔跑→贴贴→heartPose、reduced 静态、专注保护）', () => {
  const stage0 = makeStage();
  assert.equal(Play.startWelcome(makePlay({ levelIndex: 3, status: 'idle' }), stage0, {}).reason, 'level');
  assert.equal(
    Play.startWelcome(makePlay({ levelIndex: 4, mode: 'focus', status: 'running' }), stage0, {}).reason,
    'focus'
  );
  const play = makePlay({ levelIndex: 4, status: 'idle', species: 'penguin' });
  const stage = makeStage({ x: 70, facing: -1 });
  const res = Play.startWelcome(play, stage, {});
  assert.equal(res.ok, true);
  assert.equal(play.reaction.type, 'welcome');
  assert.equal(play.reaction.duration, 1.7);
  assert.equal(stage.x, play.minX);
  assert.ok(res.events.some((e) => e.type === 'sound' && e.variant === 'welcome'));
  assert.ok(res.events.some((e) => e.type === 'speech' && e.key === 'welcome'));
  const poses = new Set();
  let moved = false;
  const startX = stage.x;
  for (let i = 0; i < 50; i += 1) {
    Play.stepPlayState(play, 40, { stage: stage }, fixedRng(0.5));
    poses.add(stage.pose);
    if (stage.x !== startX) moved = true;
    if (!play.reaction) break;
  }
  assert.ok(moved);
  assert.ok(poses.has('walk1') || poses.has('stand') || poses.has('walk2'));
  assert.ok(poses.has('nuzzle1') || poses.has('nuzzle2'));
  assert.ok(poses.has('heartPose'));
  assert.equal(play.reaction, null);

  const red = makePlay({ levelIndex: 4, reducedMotion: true, status: 'idle' });
  const rs = makeStage({ reducedMotion: true, x: 70 });
  const redRes = Play.startWelcome(red, rs, {});
  assert.equal(redRes.ok, true);
  assert.equal(rs.x, 70);
  assert.equal(rs.particles.length, 0);
  Play.stepPlayState(red, 50, { stage: rs }, fixedRng(0.5));
  assert.equal(rs.pose, 'nuzzle1');
});

/* -------------------- 5. 待机、光标与拎起 -------------------- */

test('pet-play: V2 待机调度仅在 idle 坐姿/shortBreak 且无反应/无微动作/非专注时触发（独立随机流）', () => {
  const stage = makeStage({ ambientAction: 'idle', subState: 'sit', microLeft: 0 });
  const play = makePlay({ levelIndex: 3, status: 'idle', hourBucket: 1 });
  play.ambientTimer = 0.01;
  const events = Play.stepPlayState(play, 50, { stage: stage }, seqRng([0.1, 0.2, 0.3, 0.4]));
  assert.ok(play.ambient, 'ambient triggered');
  assert.ok(Play.AMBIENT_TYPES.includes(play.ambient.type));
  assert.ok(events.some((e) => e.type === 'speech' && e.ambient === true));
  assert.equal(play.ambientTimer >= Play.AMBIENT_RESET_MIN, true);
  assert.ok(stage.pose === Play.getAmbientPose(play.ambient.type, 0).pose);
  const type = play.ambient.type;
  // 播完自动回稳
  const phaseEvents = stepMany(play, stage, 2000, 50, fixedRng(0.5));
  assert.equal(play.ambient, null);
  assert.equal(play.overlayActive, false);
  assert.equal(play.ambientTimer > 0, true);
  void phaseEvents;
  void type;

  // 不满足条件：待机行走 / micro 中 / 核心反应中 / 专注进行中 / 长休 / reduced-motion
  const cases = [
    { stage: makeStage({ subState: 'walk' }), play: { levelIndex: 3, status: 'idle' } },
    { stage: makeStage({ microLeft: 0.5 }), play: { levelIndex: 3, status: 'idle' } },
    { stage: makeStage({ reaction: { type: 'pet' } }), play: { levelIndex: 3, status: 'idle' } },
    { stage: makeStage(), play: { levelIndex: 3, mode: 'focus', status: 'running' } },
    { stage: makeStage({ ambientAction: 'longBreak' }), play: { levelIndex: 3, mode: 'longBreak', status: 'running' } },
    { stage: makeStage({ reducedMotion: true }), play: { levelIndex: 3, status: 'idle', reducedMotion: true } },
  ];
  cases.forEach((c) => {
    const p = makePlay(Object.assign({ hourBucket: 1 }, c.play));
    p.ambientTimer = 0.01;
    stepMany(p, c.stage, 200, 50, fixedRng(0.5));
    assert.equal(p.ambient, null);
    assert.equal(p.ambientTimer, 0.01);
  });

  // shortBreak 无 subState 限制
  const sbStage = makeStage({ ambientAction: 'shortBreak', subState: 'walk' });
  const sbPlay = makePlay({ levelIndex: 3, mode: 'shortBreak', status: 'running' });
  sbPlay.ambientTimer = 0.01;
  const sbEvents = Play.stepPlayState(sbPlay, 50, { stage: sbStage }, seqRng([0.1, 0.2]));
  assert.ok(sbPlay.ambient);
  assert.ok(sbEvents.some((e) => e.type === 'speech' && e.ambient === true));
  // doze 使用既有 sleep1/sleep2 静态帧
  const dozePlay = makePlay({ levelIndex: 2, status: 'idle' });
  const dozeStage = makeStage();
  Play.startAmbient(dozePlay, dozeStage, 'doze', { rng: fixedRng(0.5) });
  Play.stepPlayState(dozePlay, 50, { stage: dozeStage }, fixedRng(0.5));
  assert.ok(dozeStage.pose === 'sleep1' || dozeStage.pose === 'sleep2');
  assert.equal(dozePlay.emote.key, 'zzz');
});

test('pet-play: 光标轻跟随只在 idle/shortBreak 坐姿且无反应时转头，0.45s 后自动回正', () => {
  const play = makePlay({ levelIndex: 3, status: 'idle' });
  const stage = makeStage();
  play.hoverLook = { dir: 1, left: 0.45 };
  Play.stepPlayState(play, 50, { stage: stage }, fixedRng(0.5));
  assert.equal(stage.pose, 'peekR');
  assert.equal(stage.x, 43);
  assert.equal(stage.y, Play.PET_GROUND_Y);
  assert.equal(stage.particles.length, 0);
  const events = stepMany(play, stage, 500, 50, fixedRng(0.5));
  assert.equal(events.length, 0);
  assert.equal(play.hoverLook, null);
  // 左向
  play.hoverLook = { dir: -1, left: 0.45 };
  Play.stepPlayState(play, 50, { stage: stage }, fixedRng(0.5));
  assert.equal(stage.pose, 'peekL');
  // 专注进行中不跟随
  const focusPlay = makePlay({ levelIndex: 3, mode: 'focus', status: 'running' });
  const focusStage = makeStage({ ambientAction: 'focus', x: 43 });
  focusPlay.hoverLook = { dir: 1, left: 0.45 };
  Play.stepPlayState(focusPlay, 50, { stage: focusStage }, fixedRng(0.5));
  assert.notEqual(focusStage.pose, 'peekR');
  // reduced-motion 不跟随
  const red = makePlay({ levelIndex: 3, reducedMotion: true, status: 'idle' });
  const rs = makeStage({ reducedMotion: true });
  red.hoverLook = { dir: 1, left: 0.45 };
  Play.stepPlayState(red, 50, { stage: rs }, fixedRng(0.5));
  assert.notEqual(rs.pose, 'peekR');
});

test('pet-play: 轻拎起/放下（dangle1/2、重力落回、petSquish 软弹、灰尘、安全兜底、专注禁用）', () => {
  const play = makePlay({ levelIndex: 3, status: 'idle' });
  const stage = makeStage({ x: 43 });
  const events = [];
  assert.equal(Play.startLift(play, stage, 60, 10, events), true);
  assert.equal(play.lifted, true);
  assert.equal(play.liftX, 48);
  assert.equal(play.liftY, 0);
  assert.equal(play.emote.key, 'exclaim');
  assert.ok(events.some((e) => e.type === 'sound' && e.variant === 'lift'));
  assert.ok(events.some((e) => e.type === 'speech' && e.key === 'lift'));
  const poses = new Set();
  for (let i = 0; i < 6; i += 1) {
    Play.stepPlayState(play, 50, { stage: stage }, fixedRng(0.5));
    poses.add(stage.pose);
  }
  assert.ok(poses.has('dangle1') || poses.has('dangle2'));
  assert.equal(stage.y, 0);
  Play.moveLift(play, stage, 999, -100);
  assert.equal(play.liftX, play.maxX);
  assert.equal(play.liftY, 0);
  const dropEvents = [];
  Play.dropLift(play, stage, dropEvents);
  assert.equal(play.dropping, true);
  assert.ok(dropEvents.some((e) => e.type === 'liftDrop'));
  const landEvents = [];
  for (let i = 0; i < 40 && play.dropping; i += 1) {
    const ev = Play.stepPlayState(play, 50, { stage: stage }, fixedRng(0.5));
    if (ev) ev.forEach((e) => landEvents.push(e));
  }
  assert.equal(play.dropping, false);
  assert.equal(stage.y, Play.PET_GROUND_Y);
  assert.ok(play.reaction && play.reaction.type === 'landSquish');
  assert.ok(landEvents.some((e) => e.type === 'sound' && e.variant === 'drop'));
  assert.ok(landEvents.some((e) => e.type === 'speech' && e.key === 'land'));
  assert.ok(stage.particles.some((p) => p.kind === 'dust'));

  // 安全兜底：悬空时切走/取消立即回地
  const p2 = makePlay({ levelIndex: 3, status: 'idle' });
  const s2 = makeStage();
  Play.startLift(p2, s2, 60, 10, []);
  Play.safeDrop(p2, s2, [], fixedRng(0.5));
  assert.equal(p2.lifted, false);
  assert.equal(s2.y, Play.PET_GROUND_Y);

  // 专注/长休/reduced 禁用
  const focusPlay = makePlay({ levelIndex: 3, mode: 'focus', status: 'running' });
  assert.equal(Play.startLift(focusPlay, makeStage(), 60, 10, []), false);
  const longPlay = makePlay({ levelIndex: 3, mode: 'longBreak', status: 'running' });
  assert.equal(Play.startLift(longPlay, makeStage(), 60, 10, []), false);
  const red = makePlay({ levelIndex: 3, reducedMotion: true, status: 'idle' });
  assert.equal(Play.startLift(red, makeStage({ reducedMotion: true }), 60, 10, []), false);
});

/* -------------------- 6. Pointer 手势消歧纯状态机 -------------------- */

test('pet-play: Pointer 手势单击部位消歧（头顶/肚皮/尾巴/空白/长休/反应期修复回退）', () => {
  const ctxBase = {
    levelIndex: 3,
    reducedMotion: false,
    stageWidth: 120,
    minX: 14,
    maxX: 82,
    toyExists: false,
    giftPlaced: false,
    hasReaction: false,
  };
  const down = (hit, lx, ly, nowMs, extra) =>
    Play.stepPointerGesture(
      extra && extra.prev,
      Object.assign(
        { type: 'down', pointerId: 1, isPrimary: true, pointerType: 'mouse', button: 0, lx: lx, ly: ly, nowMs: nowMs, hit: hit },
        extra && extra.downExtra
      ),
      Object.assign({}, ctxBase, extra && extra.ctx)
    );
  const up = (prev, lx, ly, nowMs, extra) =>
    Play.stepPointerGesture(
      prev,
      Object.assign(
        { type: 'up', pointerId: 1, lx: lx, ly: ly, nowMs: nowMs },
        extra && extra.upExtra
      ),
      Object.assign({}, ctxBase, extra && extra.ctx)
    );

  // 头顶单击（零延迟）
  let r = down('head', 55, 15, 1000);
  assert.equal(r.actions.length, 0);
  let u = up(r.state, 55, 15, 1080);
  assert.deepEqual(u.actions.map((a) => a.type), ['headTap']);
  assert.equal(u.actions[0].doubleTap, false);

  // 肚皮 / 尾巴 + 600ms 冷却
  r = down('belly', 55, 22, 2000, { prev: u.state });
  u = up(r.state, 55, 22, 2050);
  assert.deepEqual(u.actions.map((a) => a.type), ['bellyPoke']);
  r = down('belly', 55, 22, 2400, { prev: u.state });
  u = up(r.state, 55, 22, 2450);
  assert.equal(u.actions.length, 0, 'belly cooldown 600ms');
  r = down('belly', 55, 22, 2900, { prev: u.state });
  u = up(r.state, 55, 22, 2950);
  assert.deepEqual(u.actions.map((a) => a.type), ['bellyPoke']);
  r = down('tailOrPaw', 55, 28, 3700, { prev: u.state });
  u = up(r.state, 55, 28, 3750);
  assert.deepEqual(u.actions.map((a) => a.type), ['tailPoke']);

  // 空白召唤（targetX 钳制）
  r = down('desk', 100, 20, 4000, { prev: u.state });
  u = up(r.state, 100, 20, 4050);
  assert.deepEqual(u.actions.map((a) => a.type), ['deskSummon']);
  assert.equal(u.actions[0].targetX, 82);
  // 长休空白：温柔拒绝
  r = down('desk', 100, 20, 5000, { prev: u.state, ctx: { longBreak: true } });
  u = up(r.state, 100, 20, 5050, { ctx: { longBreak: true } });
  assert.equal(u.actions[0].type, 'blocked');
  assert.equal(u.actions[0].reason, 'longBreak');
  // 反应期空白点击：deskNoop 而不是回退摸头
  r = down('desk', 100, 20, 6000, { prev: u.state, ctx: { hasReaction: true } });
  u = up(r.state, 100, 20, 6050, { ctx: { hasReaction: true } });
  assert.deepEqual(u.actions.map((a) => a.type), ['deskNoop']);

  // 右键 / 非主指针忽略
  const rightDown = Play.stepPointerGesture(
    Play.createPointerState(),
    { type: 'down', pointerId: 2, isPrimary: true, pointerType: 'mouse', button: 2, lx: 55, ly: 15, nowMs: 7000, hit: 'head' },
    ctxBase
  );
  assert.equal(rightDown.state.active, false);
  const nonPrimary = Play.stepPointerGesture(
    Play.createPointerState(),
    { type: 'down', pointerId: 3, isPrimary: false, pointerType: 'touch', lx: 55, ly: 15, nowMs: 7100, hit: 'head' },
    ctxBase
  );
  assert.equal(nonPrimary.state.active, false);

  // 点击空白、礼物与玩具优先级
  r = down('gift', 50, 22, 8000, { ctx: { giftPlaced: true } });
  u = up(r.state, 50, 22, 8050, { ctx: { giftPlaced: true } });
  assert.deepEqual(u.actions.map((a) => a.type), ['openGift']);
  r = down('toy', 50, 22, 8100, { ctx: { toyExists: true } });
  u = up(r.state, 50, 22, 8150, { ctx: { toyExists: true } });
  assert.deepEqual(u.actions.map((a) => a.type), ['toyTap']);
  assert.equal(Play.shouldSuppressClick(u.state, 8200), true);
  assert.equal(Play.shouldSuppressClick(u.state, 9000), false);
});

test('pet-play: 双击贴贴与 2200ms 三连招牌互不干扰（Lv.2+ 双触发 headTap+nuzzle，Lv.1 不触发）', () => {
  const ctxBase = {
    levelIndex: 3,
    reducedMotion: false,
    stageWidth: 120,
    minX: 14,
    maxX: 82,
    toyExists: false,
    giftPlaced: false,
    hasReaction: false,
  };
  const tap = (prev, lx, ly, nowMs, ctx) => {
    const d = Play.stepPointerGesture(
      prev,
      { type: 'down', pointerId: 1, isPrimary: true, pointerType: 'mouse', button: 0, lx: lx, ly: ly, nowMs: nowMs, hit: 'head' },
      Object.assign({}, ctxBase, ctx || {})
    );
    return Play.stepPointerGesture(
      d.state,
      { type: 'up', pointerId: 1, lx: lx, ly: ly, nowMs: nowMs + 10 },
      Object.assign({}, ctxBase, ctx || {})
    );
  };
  // 第一下 headTap
  let first = tap(Play.createPointerState(), 55, 15, 1000);
  assert.deepEqual(first.actions.map((a) => a.type), ['headTap']);
  // 第二下 200ms 内同位置 Lv.3：headTap(combo 继续) + nuzzle
  let second = tap(first.state, 56, 15, 1200);
  assert.deepEqual(second.actions.map((a) => a.type), ['headTap', 'nuzzle']);
  assert.equal(second.actions[0].doubleTap, true);
  // 第三下（2200ms 窗口内，距离上次 doubleTapAt 重置为 0 后 300ms 外）→ headTap，三连窗口可继续
  let third = tap(second.state, 56, 15, 1700);
  assert.deepEqual(third.actions.map((a) => a.type), ['headTap']);
  // 第四下紧接（300ms 内）→ 再次双击
  let fourth = tap(third.state, 56, 15, 1900);
  assert.deepEqual(fourth.actions.map((a) => a.type), ['headTap', 'nuzzle']);

  // 间距 >10 或间隔 >300ms 不算双击
  let farFirst = tap(Play.createPointerState(), 55, 15, 3000);
  let farSecond = tap(farFirst.state, 70, 15, 3100);
  assert.deepEqual(farSecond.actions.map((a) => a.type), ['headTap']);
  let slowFirst = tap(Play.createPointerState(), 55, 15, 4000);
  let slowSecond = tap(slowFirst.state, 55, 15, 4400);
  assert.deepEqual(slowSecond.actions.map((a) => a.type), ['headTap']);

  // Lv.1 不触发贴贴
  let lv1First = tap(Play.createPointerState(), 55, 15, 5000, { levelIndex: 1 });
  let lv1Second = tap(lv1First.state, 55, 15, 5150, { levelIndex: 1 });
  assert.deepEqual(lv1Second.actions.map((a) => a.type), ['headTap']);
  // 专注进行中不触发贴贴
  let fFirst = tap(Play.createPointerState(), 55, 15, 6000, { focusRestrained: true });
  let fSecond = tap(fFirst.state, 55, 15, 6150, { focusRestrained: true });
  assert.deepEqual(fSecond.actions.map((a) => a.type), ['headTap']);
});

test('pet-play: 长按 ≥380ms 撸毛、拖拽 >8px 拎起/玩具甩出、cancel 安全落地与 reduced 降级', () => {
  const ctxBase = {
    levelIndex: 3,
    reducedMotion: false,
    stageWidth: 120,
    minX: 14,
    maxX: 82,
    toyExists: false,
    giftPlaced: false,
    hasReaction: false,
  };
  const down = (hit, lx, ly, t, ctx, extra) => {
    const d = Play.stepPointerGesture(
      Play.createPointerState(),
      Object.assign(
        { type: 'down', pointerId: 1, isPrimary: true, pointerType: 'touch', button: 0, lx: lx, ly: ly, nowMs: t, hit: hit },
        extra || {}
      ),
      Object.assign({}, ctxBase, ctx || {})
    );
    return d.state;
  };
  // 长按 379ms 不触发，380ms 触发
  let s = down('head', 55, 15, 1000);
  let h = Play.stepPointerGesture(s, { type: 'hold', pointerId: 1, nowMs: 1379 }, ctxBase);
  assert.equal(h.actions.length, 0);
  assert.equal(h.state.mode, 'pending');
  h = Play.stepPointerGesture(h.state, { type: 'hold', pointerId: 1, nowMs: 1380 }, ctxBase);
  assert.deepEqual(h.actions.map((a) => a.type), ['purrStart']);
  assert.equal(h.actions[0].autoDuration, 0);
  assert.equal(h.state.mode, 'purr');
  assert.equal(Play.shouldSuppressClick(h.state, 1450), true);
  const upPurr = Play.stepPointerGesture({ ...h.state, active: true }, { type: 'up', pointerId: 1, lx: 55, ly: 15, nowMs: 1500 }, ctxBase);
  assert.deepEqual(upPurr.actions.map((a) => a.type), ['purrEnd']);

  // 等级 / 专注 / 长休门控
  s = down('head', 55, 15, 2000);
  assert.equal(
    Play.stepPointerGesture(s, { type: 'hold', pointerId: 1, nowMs: 2400 }, Object.assign({}, ctxBase, { levelIndex: 0 })).actions[0].reason,
    'level'
  );
  assert.equal(
    Play.stepPointerGesture(s, { type: 'hold', pointerId: 1, nowMs: 2400 }, Object.assign({}, ctxBase, { focusRestrained: true })).actions[0].reason,
    'focus'
  );
  assert.equal(
    Play.stepPointerGesture(s, { type: 'hold', pointerId: 1, nowMs: 2400 }, Object.assign({}, ctxBase, { longBreak: true })).actions[0].reason,
    'longBreak'
  );
  // 移动超过阈值后不再触发长按
  s = down('head', 55, 20, 3000);
  let m = Play.stepPointerGesture(s, { type: 'move', pointerId: 1, lx: 55, ly: 4, nowMs: 3100 }, ctxBase);
  assert.equal(m.state.moved, true);
  assert.equal(m.state.mode, 'lift');
  const liftStart = m.actions.find((a) => a.type === 'liftStart');
  assert.ok(liftStart);
  assert.equal(liftStart.x, 43);
  assert.equal(liftStart.y, 0);
  assert.ok(m.actions.some((a) => a.type === 'liftMove'));
  h = Play.stepPointerGesture(m.state, { type: 'hold', pointerId: 1, nowMs: 3600 }, ctxBase);
  assert.equal(h.actions.length, 0);
  let upLift = Play.stepPointerGesture(m.state, { type: 'up', pointerId: 1, lx: 55, ly: 4, nowMs: 3700 }, ctxBase);
  assert.deepEqual(upLift.actions.map((a) => a.type), ['liftDrop']);
  // cancel 安全落地
  s = down('belly', 55, 22, 4000);
  m = Play.stepPointerGesture(s, { type: 'move', pointerId: 1, lx: 55, ly: 5, nowMs: 4100 }, ctxBase);
  let cancelLift = Play.stepPointerGesture(m.state, { type: 'cancel', pointerId: 1, lx: 55, ly: 5, nowMs: 4200 }, ctxBase);
  assert.deepEqual(cancelLift.actions.map((a) => a.type), ['liftDrop']);
  assert.equal(cancelLift.actions[0].cancelled, true);

  // reduced-motion 不拎起
  s = down('head', 55, 20, 5000, { reducedMotion: true });
  m = Play.stepPointerGesture(s, { type: 'move', pointerId: 1, lx: 55, ly: 4, nowMs: 5100 }, Object.assign({}, ctxBase, { reducedMotion: true }));
  assert.equal(m.actions.length, 0);
  assert.equal(m.state.mode, 'pending');

  // 玩具拖拽与甩出（向量钳制）
  s = down('toy', 30, 20, 6000, { toyExists: true });
  m = Play.stepPointerGesture(s, { type: 'move', pointerId: 1, lx: 45, ly: 15, nowMs: 6050 }, Object.assign({}, ctxBase, { toyExists: true }));
  assert.ok(m.actions.some((a) => a.type === 'toyDragStart'));
  const dragMove = m.actions.find((a) => a.type === 'toyDragMove');
  assert.ok(dragMove);
  assert.equal(dragMove.x, 40);
  assert.equal(dragMove.y, 10);
  const thrown = Play.stepPointerGesture(m.state, { type: 'up', pointerId: 1, lx: 45, ly: 15, nowMs: 6100 }, Object.assign({}, ctxBase, { toyExists: true }));
  assert.deepEqual(thrown.actions.map((a) => a.type), ['toyThrow']);
  assert.ok(thrown.actions[0].vx <= 150 && thrown.actions[0].vx >= -150);
  assert.ok(thrown.actions[0].vy <= 60 && thrown.actions[0].vy >= -110);
  // 玩具 cancel 不甩出
  s = down('toy', 30, 20, 6200, { toyExists: true });
  m = Play.stepPointerGesture(s, { type: 'move', pointerId: 1, lx: 40, ly: 16, nowMs: 6250 }, Object.assign({}, ctxBase, { toyExists: true }));
  const cancelledToy = Play.stepPointerGesture(m.state, { type: 'cancel', pointerId: 1, lx: 40, ly: 16, nowMs: 6300 }, Object.assign({}, ctxBase, { toyExists: true }));
  assert.deepEqual(cancelledToy.actions.map((a) => a.type), ['toyDragCancel']);
});

test('pet-play: reduced-motion 静态表情/姿势映射与 drawEmoteBubble 绘制', () => {
  assert.equal(Play.getReducedPose('purr'), 'purr1');
  assert.equal(Play.getReducedPose('nuzzle'), 'nuzzle1');
  assert.equal(Play.getReducedPose('groom'), 'groom1');
  assert.equal(Play.getReducedPose('wag'), 'wag1');
  assert.equal(Play.getReducedPose('pounce'), 'pounce1');
  assert.equal(Play.getReducedPose('doze'), 'sleep1');
  assert.equal(Play.getReducedPose('tickle'), 'petHappy');
  assert.equal(Play.getReducedPose('welcome'), 'nuzzle1');
  assert.equal(Play.getReducedPose('nope'), 'petHappy');
  assert.equal(Play.getReactionPose('nuzzle', 0.5, { reducedMotion: true }).pose, 'nuzzle1');
  assert.equal(Play.getReactionPose('pet', 0.1, { reducedMotion: false }).pose, 'petSquish');
  assert.equal(Play.getReactionPose('pet', 0.3, { reducedMotion: false }).y, Play.PET_GROUND_Y - 2);
  assert.equal(Play.getAmbientPose('groom', 0.5).pose, 'groom2');
  assert.equal(Play.getAmbientPose('pounce', 0.7).pose, 'pounce2');
  assert.equal(Play.getAmbientPose('doze', 0.1).pose, 'sleep1');

  const calls = [];
  const fakeCtx = {
    fillStyle: '',
    fillRect(x, y, w, h) {
      calls.push([x, y, w, h]);
    },
  };
  assert.equal(Play.drawEmoteBubble(null, { key: 'heart' }, 40, 7, 0, 120), false);
  assert.equal(Play.drawEmoteBubble(fakeCtx, { key: 'nope' }, 40, 7, 0, 120), false);
  Object.keys(Play.EMOTE_ICONS).forEach((key) => {
    calls.length = 0;
    assert.equal(Play.drawEmoteBubble(fakeCtx, { key: key }, 40, 7, 0, 120, { time: 0.1 }), true);
    assert.ok(calls.length > 20, key + ' draws bubble+icon');
  });
  // 靠近右边界时翻到宠物左侧
  calls.length = 0;
  Play.drawEmoteBubble(fakeCtx, { key: 'heart' }, 105, 7, 0, 120, { reducedMotion: true });
  assert.ok(calls.some((c) => c[0] < 105));
  // drawPixelGrid 空参安全
  assert.equal(Play.drawPixelGrid(null, null, 0, 0, null), false);
  calls.length = 0;
  assert.equal(Play.drawPixelGrid(fakeCtx, ['.k', 'k.'], 2, 3, { k: '#5A392B' }), true);
  assert.equal(calls.length, 2);
});

/* -------------------- 7. 音频扩展与 6 键锁死 -------------------- */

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
          exponentialRampToValueAtTime(value, time) {
            this.events.push({ type: 'exp', value: value, time: time });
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
  const audioPath = require.resolve('../src/audio.js');
  delete require.cache[audioPath];
  const previousWindow = global.window;
  global.window = { AudioContext: FakeAudioContext };
  try {
    const fresh = require('../src/audio.js');
    return fn(fresh);
  } finally {
    if (typeof previousWindow === 'undefined') delete global.window;
    else global.window = previousWindow;
    delete require.cache[audioPath];
  }
}

function peakOf(osc) {
  let peak = 0;
  osc.gainNode.gain.events.forEach((ev) => {
    if ((ev.type === 'ramp' || ev.type === 'set') && ev.value > peak) peak = ev.value;
  });
  return peak;
}

function firstFreq(osc) {
  const set = osc.frequency.events.find((ev) => ev.type === 'set');
  return set ? set.value : null;
}

test('pet-play: audio 严格 6 键导出、Node 安全返回 Promise<false> 与 7 个新 variant 轻柔波形', async () => {
  assert.deepEqual(Object.keys(Audio), [
    'unlockAudio',
    'playCompletionChime',
    'isNotificationSupported',
    'sendBrowserNotification',
    'playTreatFeedback',
    'playLevelUpCheer',
  ]);
  for (const variant of ['purr', 'nuzzle', 'lift', 'drop', 'toyBounce', 'gift', 'welcome']) {
    const p = Audio.playTreatFeedback({ variant: variant });
    assert.ok(p instanceof Promise);
    assert.equal(await p, false);
  }
  const env = createFakeAudioEnv();
  await new Promise((resolve, reject) => {
    try {
      withFreshAudio(env.FakeAudioContext, async (fresh) => {
        assert.equal(await fresh.unlockAudio(), true);
        const expected = {
          purr: { count: 2, types: ['triangle', 'sine'], freq: 118 },
          nuzzle: { count: 2, types: ['sine', 'sine'], freq: 659.25 },
          lift: { count: 1, types: ['triangle'], freq: 240 },
          drop: { count: 1, types: ['sine'], freq: 300 },
          toyBounce: { count: 1, types: ['triangle'], freq: 320 },
          gift: { count: 3, types: ['sine', 'sine', 'sine'], freq: 783.99 },
          welcome: { count: 2, types: ['sine', 'sine'], freq: 523.25 },
        };
        for (const variant of Object.keys(expected)) {
          env.oscillators.length = 0;
          assert.equal(await fresh.playTreatFeedback({ variant: variant }), true, variant);
          const spec = expected[variant];
          assert.equal(env.oscillators.length, spec.count, variant + ' osc count');
          assert.deepEqual(env.oscillators.map((o) => o.type), spec.types, variant + ' types');
          assert.ok(Math.abs(firstFreq(env.oscillators[0]) - spec.freq) < 1e-6, variant + ' first freq');
          env.oscillators.forEach((o) => {
            assert.ok(peakOf(o) <= 0.08, variant + ' peak <= 0.08');
            assert.ok(peakOf(o) > 0.03, variant + ' peak > 0.03');
            assert.ok(o.stopTime > o.startTime);
          });
        }
        // 既有 variant 与未知回退保持不变
        env.oscillators.length = 0;
        await fresh.playTreatFeedback({ variant: 'bogus' });
        assert.equal(env.oscillators.length, 3);
        assert.ok(env.oscillators.every((o) => o.type === 'triangle'));
        env.oscillators.length = 0;
        await fresh.playTreatFeedback({ variant: 'pet', combo: 2 });
        assert.equal(env.oscillators.length, 1);
        assert.equal(env.oscillators[0].type, 'sine');
        assert.equal(firstFreq(env.oscillators[0]), 630);
        env.oscillators.length = 0;
        await fresh.playTreatFeedback({ variant: 'signature' });
        assert.equal(env.oscillators.length, 4);
        env.oscillators.length = 0;
        await fresh.playTreatFeedback();
        assert.equal(env.oscillators.length, 3);
        resolve();
      });
    } catch (error) {
      reject(error);
    }
  });
});

/* -------------------- 8. 零破坏集成与纯情感反馈 -------------------- */

test('pet-play: 纯情感反馈零金币零好感、不写入 bond/shop 状态，专注纪念物只读既有字段', () => {
  const storage = new MemoryStorage({
    'timeDemo.bond.v1': '{"schemaVersion":1,"treats":3,"activePetId":"cat","lastFedAt":0,"pets":{"cat":{"affection":60,"fedCount":0,"focusCompletedCount":7}}}',
    'timeDemo.shop.v1': '{"schemaVersion":1,"coins":30,"inventory":{"strawberryDaifuku":1},"totalEarned":30,"totalSpent":0,"recentRewardTokens":[]}',
  });
  const before = storage.getItem('timeDemo.bond.v1') + '|' + storage.getItem('timeDemo.shop.v1');
  const play = makePlay({ levelIndex: 4, focusCount: 7, status: 'idle' });
  const stage = makeStage();
  Play.startTickle(play, stage, {});
  Play.startPurr(play, stage, { autoDuration: 1 });
  Play.startNuzzle(play, stage, {});
  Play.startGiftDelivery(play, stage, {});
  Play.throwToy(play, stage, {});
  stepMany(play, stage, 4000, 50, fixedRng(0.5));
  // 只允许写独立 play 键
  play.lastGiftOpenedAt = 0;
  Play.savePlayStorage(storage, Play.recordFortuneOpened(Play.updateLastSeen(Play.createDefaultPlayStorage(), 12345), '2026-01-02', 12345), '2026-01-02');
  assert.equal(storage.getItem('timeDemo.bond.v1') + '|' + storage.getItem('timeDemo.shop.v1'), before);
  assert.equal(Object.prototype.hasOwnProperty.call(play, 'coins'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(play, 'affection'), false);
  assert.equal(Play.getMementoTier(7), 2);
  // 商店/好感核心常量阈值未被改动
  assert.deepEqual(Array.from(BondCore.LEVELS).map((l) => l.threshold), [0, 18, 50, 100, 180]);
  assert.equal(ShopCore.SPECIAL_TREAT_IDS.length, 4);
});

test('pet-play: 集成契约（index/sw 新文件顺序、桥接 getPlaySnapshot/performPetLongPress、PiP 同步修复）', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.indexOf('href="./pet-play.css"') > html.indexOf('href="./desktop-pet.css"'));
  const playScript = html.indexOf('src="./src/pet-play.js"');
  const pixelsScript = html.indexOf('src="./src/pet-pixels.js"');
  const viewScript = html.indexOf('src="./src/pet-view.js"');
  assert.ok(playScript > pixelsScript && playScript < viewScript);
  assert.ok(html.indexOf('src="./src/pet-play.js"') > 0);
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.match(sw, /const CACHE_NAME = 'timedemo-shell-v8';/);
  assert.ok(sw.includes("'./pet-play.css'"));
  assert.ok(sw.includes("'./src/pet-play.js'"));
  const petViewSrc = fs.readFileSync(path.join(ROOT, 'src/pet-view.js'), 'utf8');
  assert.ok(petViewSrc.includes('bridge.getPlaySnapshot = getPlaySnapshot'));
  assert.ok(petViewSrc.includes('bridge.performPetLongPress = performPetLongPress'));
  assert.ok(petViewSrc.includes('FRAME_CACHE_LIMIT'));
  assert.ok(petViewSrc.includes('hasPoseFrame'));
  const desktopSrc = fs.readFileSync(path.join(ROOT, 'src/desktop-pet.js'), 'utf8');
  assert.ok(desktopSrc.includes('FRAME_CACHE_LIMIT'));
  assert.ok(desktopSrc.includes('hasPoseFrame'));
  assert.ok(desktopSrc.includes('Pixels.getTreat'));
  assert.ok(desktopSrc.includes('drawPipEmoteLayer'));
  assert.ok(desktopSrc.includes('getPlaySnapshot'));
  const bondViewSrc = fs.readFileSync(path.join(ROOT, 'src/bond-view.js'), 'utf8');
  assert.ok(bondViewSrc.includes('getIntimacyUnlocks'));
  assert.ok(bondViewSrc.includes('focusCompletedCount'));
  const css = fs.readFileSync(path.join(ROOT, 'pet-play.css'), 'utf8');
  assert.ok(css.includes('prefers-reduced-motion: reduce'));
  assert.ok(css.includes('44px') || css.includes('inset: -8px'));
  assert.ok(css.includes('pet-quick-toolbar') && css.includes('pet-fortune-card'));
});
