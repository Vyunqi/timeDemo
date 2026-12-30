'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const BG = require('../shared/pet-backgrounds.js');
const C = require('../shared/contract.js');
const Dpi = require('../shared/dpi-canvas.js');
const ShopCore = require('../../src/shop-core.js');

const MODES = ['focus', 'shortBreak', 'longBreak'];
const HEX = /^#[0-9A-Fa-f]{6}$/;
const SCENES = ['creamDesk', 'windowNook', 'starryBalcony', 'bambooGarden', 'skyHorizon'];
const EXPECTED_PROPS = {
  creamDesk: ['deskLamp', 'teaCup', 'miniPlant'],
  windowNook: ['sunWindow', 'yarnBasket', 'succulent'],
  starryBalcony: ['warmLantern', 'moonRail', 'starJar'],
  bambooGarden: ['bambooGrove', 'teaPot', 'stoneLantern'],
  skyHorizon: ['weatherChime', 'skyLantern', 'rainSaucerPlant'],
  none: [],
};

function makeMockCtx() {
  const ops = [];
  let fillStyle = '';
  return {
    ops: ops,
    get fillStyle() {
      return fillStyle;
    },
    set fillStyle(value) {
      fillStyle = value;
    },
    fillRect: function (x, y, w, h) {
      ops.push({ x: x, y: y, w: w, h: h, color: fillStyle });
    },
  };
}

function drawState(mode, overrides) {
  return Object.assign(
    { mode: mode, status: 'running', reducedMotion: false, time: 1.25, species: 'cat', propAnim: null },
    overrides || {}
  );
}

function pixelCovered(rects, x, y) {
  for (let i = 0; i < rects.length; i += 1) {
    const r = rects[i];
    if (x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) return true;
  }
  return false;
}

function assertOpsInsideHitRects(bg, layer, ops) {
  for (let i = 0; i < ops.length; i += 1) {
    const op = ops[i];
    assert.equal(Number.isInteger(op.x), true, bg.id + '.' + layer + ' non-integer x: ' + JSON.stringify(op));
    assert.equal(Number.isInteger(op.y), true, bg.id + '.' + layer + ' non-integer y: ' + JSON.stringify(op));
    assert.equal(Number.isInteger(op.w), true, bg.id + '.' + layer + ' non-integer w: ' + JSON.stringify(op));
    assert.equal(Number.isInteger(op.h), true, bg.id + '.' + layer + ' non-integer h: ' + JSON.stringify(op));
    assert.ok(op.w > 0 && op.h > 0, bg.id + '.' + layer + ' non-positive size: ' + JSON.stringify(op));
    assert.ok(
      op.x >= 0 && op.y >= 0 && op.x + op.w <= BG.CANVAS_WIDTH && op.y + op.h <= BG.CANVAS_HEIGHT,
      bg.id + '.' + layer + ' out of canvas: ' + JSON.stringify(op)
    );
    assert.match(op.color, HEX, bg.id + '.' + layer + ' invalid color: ' + JSON.stringify(op));
    assert.notEqual(op.color.toUpperCase(), '#000000', bg.id + '.' + layer + ' pure black forbidden');
    for (let y = op.y; y < op.y + op.h; y += 1) {
      for (let x = op.x; x < op.x + op.w; x += 1) {
        assert.ok(
          pixelCovered(bg.hitRects, x, y),
          bg.id + '.' + layer + ' pixel (' + x + ',' + y + ') outside hitRects: ' + JSON.stringify(op)
        );
      }
    }
  }
}

function collectOps(id, layer, state) {
  const ctx = makeMockCtx();
  const drawn = BG.drawBackgroundLayer(ctx, id, layer, state);
  return { drawn: drawn, ops: ctx.ops };
}

function cloneDefinition(base) {
  const palette = {};
  MODES.forEach((mode) => {
    palette[mode] = Object.assign({}, base.palette[mode]);
  });
  return {
    id: base.id,
    name: base.name,
    subtitle: base.subtitle,
    kind: base.kind,
    tags: base.tags.slice(),
    unlockSource: base.unlockSource,
    priceCoins: base.priceCoins,
    unlockLabel: base.unlockLabel,
    defaultUnlocked: base.defaultUnlocked,
    canvasSize: { width: base.canvasSize.width, height: base.canvasSize.height },
    footRow: base.footRow,
    walkBounds: Object.assign({}, base.walkBounds),
    hitPadding: base.hitPadding,
    hitRects: base.hitRects.map((r) => Object.assign({}, r)),
    reducedMotionSafe: true,
    palette: palette,
    props: base.props.map((p) => Object.assign({}, p, {
      poses: p.poses.slice(),
      lines: p.lines.slice(),
      allowedModes: p.allowedModes.slice(),
    })),
    drawBackdrop: base.drawBackdrop,
    drawForeground: base.drawForeground,
  };
}

/* -------------------- 1. 注册表结构、宽幅常量与扩展字段 -------------------- */

test('pet-backgrounds: 116×36 宽幅 6 档注册表（5 免费 + 1 商店限定）、15 个 props 与商店扩展元数据', () => {
  assert.deepEqual(BG.validateRegistry(), { ok: true, errors: [] });
  assert.equal(BG.SCHEMA_VERSION, 2);
  assert.equal(BG.CANVAS_WIDTH, 116);
  assert.equal(BG.CANVAS_HEIGHT, 36);
  assert.equal(BG.FOOT_ROW, 28);
  assert.equal(BG.DEFAULT_FOOT_ROW, 28);
  assert.equal(BG.STAGE_OFFSET_X, 0);
  assert.equal(BG.STAGE_OFFSET_Y, 0);
  assert.equal(BG.DEFAULT_BACKGROUND_ID, 'creamDesk');
  assert.deepEqual(
    Array.from(BG.BACKGROUND_ORDER),
    ['creamDesk', 'windowNook', 'starryBalcony', 'bambooGarden', 'none', 'skyHorizon']
  );
  assert.deepEqual(Array.from(BG.PROP_ANIM_KINDS), [
    'lampGlow',
    'steamRise',
    'plantWiggle',
    'cloudDrift',
    'basketBounce',
    'lanternSway',
    'starTwinkle',
    'jarGlow',
    'bambooRustle',
  ]);
  assert.equal(Object.isFrozen(BG), true);
  assert.equal(Object.isFrozen(BG.PET_BACKGROUNDS), true);
  assert.equal(Object.isFrozen(BG.BACKGROUND_ORDER), true);

  let propTotal = 0;
  BG.BACKGROUND_ORDER.forEach((id) => {
    const bg = BG.PET_BACKGROUNDS[id];
    assert.ok(bg, 'missing ' + id);
    assert.equal(bg.id, id);
    assert.equal(typeof bg.name, 'string');
    assert.ok(bg.name.trim().length > 0);
    assert.equal(typeof bg.subtitle, 'string');
    assert.ok(bg.tags.length >= 1);
    if (id === 'skyHorizon') {
      assert.equal(bg.unlockSource, 'shop');
      assert.equal(bg.priceCoins, 120);
      assert.equal(bg.unlockLabel, '商店 · 120 金币');
      assert.equal(bg.defaultUnlocked, false);
      assert.equal(bg.dynamic, true);
    } else {
      assert.equal(bg.unlockSource, 'builtin');
      assert.equal(bg.priceCoins, 0);
      assert.equal(bg.unlockLabel, '');
      assert.equal(bg.defaultUnlocked, true);
    }
    assert.equal(bg.canvasSize.width, 116);
    assert.equal(bg.canvasSize.height, 36);
    assert.equal(bg.footRow, 28);
    assert.equal(bg.walkBounds.footRow, 28);
    assert.equal(bg.reducedMotionSafe, true);
    assert.equal(BG.validateBackground(bg).ok, true, id + ' validateBackground failed');
    assert.equal(Object.isFrozen(bg), true, id + ' should be frozen');
    assert.equal(Object.isFrozen(bg.tags), true);
    assert.equal(Object.isFrozen(bg.canvasSize), true);
    assert.equal(Object.isFrozen(bg.walkBounds), true);
    assert.equal(Object.isFrozen(bg.hitRects), true);
    assert.equal(Object.isFrozen(bg.props), true);
    assert.equal(Object.isFrozen(bg.palette), true);
    bg.hitRects.forEach((r) => assert.equal(Object.isFrozen(r), true));
    MODES.forEach((mode) => {
      assert.equal(Object.isFrozen(bg.palette[mode]), true);
      Object.keys(bg.palette[mode]).forEach((key) => {
        const value = bg.palette[mode][key];
        assert.match(value, HEX, id + '.' + mode + '.' + key);
        assert.notEqual(value.toUpperCase(), '#000000', id + '.' + mode + '.' + key + ' 禁止纯黑');
      });
    });
    assert.deepEqual(bg.props.map((p) => p.id), EXPECTED_PROPS[id], id + ' props 清单');
    propTotal += bg.props.length;
    bg.props.forEach((prop) => {
      assert.equal(Object.isFrozen(prop), true);
      assert.equal(Object.isFrozen(prop.poses), true);
      assert.equal(Object.isFrozen(prop.lines), true);
      assert.equal(Object.isFrozen(prop.allowedModes), true);
      assert.equal(prop.allowedModes.includes('idle') || prop.allowedModes.includes('shortBreak'), true);
      assert.equal(prop.allowedModes.includes('focus'), false);
      assert.equal(prop.allowedModes.includes('longBreak'), false);
      assert.ok(prop.standX >= bg.walkBounds.minX && prop.standX <= bg.walkBounds.maxX);
      assert.ok(prop.width > 0 && prop.height > 0);
      assert.ok(prop.x >= 0 && prop.y >= 0 && prop.x + prop.width <= 116 && prop.y + prop.height <= 36);
      for (let yy = prop.y; yy < prop.y + prop.height; yy += 1) {
        for (let xx = prop.x; xx < prop.x + prop.width; xx += 1) {
          assert.ok(pixelCovered(bg.hitRects, xx, yy), id + '.' + prop.id + ' click rect outside hitRects');
        }
      }
    });
    if (id === 'none') {
      assert.equal(bg.kind, 'none');
      assert.equal(bg.hitRects.length, 0);
      assert.equal(bg.props.length, 0);
      assert.deepEqual({ ...bg.walkBounds }, { minX: 28, maxX: 64, footRow: 28 });
      assert.equal(bg.drawBackdrop, null);
      assert.equal(bg.drawForeground, null);
    } else {
      assert.equal(bg.kind, 'scene');
      assert.equal(bg.hitRects.length, 5, id + ' 应为 5 块阶梯 hitRects');
      assert.equal(bg.props.length, 3, id + ' 应为 3 个可交互物件');
      assert.ok(bg.hitPadding >= 0 && bg.hitPadding <= 2);
      assert.equal(bg.walkBounds.minX, 4);
      assert.equal(bg.walkBounds.maxX, 88);
      assert.equal(bg.walkBounds.maxX - bg.walkBounds.minX, 84, '跑道 84 逻辑 px = 3.5× 身宽');
      assert.equal(typeof bg.drawBackdrop, 'function');
      assert.equal(typeof bg.drawForeground, 'function');
    }
  });
  assert.equal(propTotal, 15);
});

test('pet-backgrounds: listBackgrounds 返回可 JSON 序列化的纯目录（含 propCount 与商店字段与锁态）', () => {
  const list = BG.listBackgrounds();
  assert.equal(list.length, 6);
  assert.deepEqual(
    list.map((bg) => bg.id),
    ['creamDesk', 'windowNook', 'starryBalcony', 'bambooGarden', 'none', 'skyHorizon']
  );
  list.forEach((bg) => {
    assert.equal(typeof bg.id, 'string');
    assert.equal(typeof bg.name, 'string');
    assert.equal(typeof bg.subtitle, 'string');
    if (bg.id === 'skyHorizon') {
      assert.equal(bg.unlocked, false);
      assert.equal(bg.defaultUnlocked, false);
      assert.equal(bg.unlockSource, 'shop');
      assert.equal(bg.priceCoins, 120);
      assert.equal(bg.unlockLabel, '商店 · 120 金币');
    } else {
      assert.equal(bg.unlocked, true);
      assert.equal(bg.defaultUnlocked, true);
      assert.equal(bg.unlockSource, 'builtin');
      assert.equal(bg.priceCoins, 0);
    }
    assert.equal(bg.propCount, bg.id === 'none' ? 0 : 3);
    assert.equal(bg.hitCount, bg.id === 'none' ? 0 : 5);
    assert.equal('drawBackdrop' in bg, false);
    assert.equal('drawForeground' in bg, false);
    assert.equal('palette' in bg, false);
    assert.equal('props' in bg, false);
  });
  const roundtrip = JSON.parse(JSON.stringify(list));
  assert.equal(roundtrip.length, 6);
  assert.equal(roundtrip[0].propCount, 3);
  assert.equal(BG.listBackgrounds({ unlockedOnly: true }).length, 5);
  assert.equal(
    BG.listBackgrounds({ unlockedIds: ['skyHorizon'] }).filter((bg) => bg.unlocked).length,
    6
  );
  assert.equal(
    BG.listBackgrounds({ unlockedIds: ['skyHorizon'], unlockedOnly: true }).length,
    6
  );
  list[0].name = 'tampered';
  assert.equal(BG.PET_BACKGROUNDS.creamDesk.name, '奶油迷你书桌');
});

test('pet-backgrounds: 非法/未知 ID 回退默认 creamDesk，getProps 返回冻结清单', () => {
  assert.equal(BG.normalizeBackgroundId('windowNook'), 'windowNook');
  assert.equal(BG.normalizeBackgroundId('none'), 'none');
  assert.equal(BG.normalizeBackgroundId('unknownBg'), 'creamDesk');
  assert.equal(BG.normalizeBackgroundId('CREAMDESK'), 'creamDesk');
  assert.equal(BG.normalizeBackgroundId(''), 'creamDesk');
  assert.equal(BG.normalizeBackgroundId(null), 'creamDesk');
  assert.equal(BG.normalizeBackgroundId(123), 'creamDesk');
  assert.equal(BG.normalizeBackgroundId('__proto__'), 'creamDesk');
  assert.equal(BG.getBackground('missing').id, 'creamDesk');
  assert.equal(BG.getBackground('bambooGarden').name, '抹茶竹林小院');
  assert.equal(BG.getBackground('none').kind, 'none');
  assert.deepEqual(BG.getProps('none'), []);
  assert.deepEqual(BG.getProps('creamDesk').map((p) => p.id), ['deskLamp', 'teaCup', 'miniPlant']);
  assert.deepEqual(BG.getProps('skyHorizon').map((p) => p.id), [
    'weatherChime',
    'skyLantern',
    'rainSaucerPlant',
  ]);
  assert.equal(BG.getBackground('skyHorizon').name, '晴雨观景台');
  assert.equal(Object.isFrozen(BG.getProps('creamDesk')), true);
});

test('pet-backgrounds: validateBackground 捕获宽幅/props/允许模式/纯黑/越界等非法定义', () => {
  const base = BG.PET_BACKGROUNDS.creamDesk;
  assert.equal(BG.validateBackground(cloneDefinition(base)).ok, true);

  const badId = cloneDefinition(base);
  badId.id = 'Bad ID';
  assert.equal(BG.validateBackground(badId).ok, false);

  const black = cloneDefinition(base);
  black.palette.focus.wall = '#000000';
  assert.equal(BG.validateBackground(black).ok, false);

  const oob = cloneDefinition(base);
  oob.hitRects[0].x = 110;
  assert.equal(BG.validateBackground(oob).ok, false);

  const badCanvas = cloneDefinition(base);
  badCanvas.canvasSize.width = 48;
  assert.equal(BG.validateBackground(badCanvas).ok, false);

  const badWalk = cloneDefinition(base);
  badWalk.walkBounds.maxX = 200;
  assert.equal(BG.validateBackground(badWalk).ok, false);

  const noHook = cloneDefinition(base);
  noHook.drawBackdrop = null;
  assert.equal(BG.validateBackground(noHook).ok, false);

  const badPrice = cloneDefinition(base);
  badPrice.priceCoins = -1;
  assert.equal(BG.validateBackground(badPrice).ok, false);

  const propOutside = cloneDefinition(base);
  propOutside.props[0].x = 18; // deskLamp 热区移出 hitRects 边界外
  propOutside.props[0].width = 12;
  propOutside.props[0].x = 0;
  assert.equal(BG.validateBackground(propOutside).ok, false);

  const focusProp = cloneDefinition(base);
  focusProp.props[0].allowedModes = ['idle', 'focus'];
  assert.equal(BG.validateBackground(focusProp).ok, false);

  const badStand = cloneDefinition(base);
  badStand.props[0].standX = 100;
  assert.equal(BG.validateBackground(badStand).ok, false);

  const badAnim = cloneDefinition(base);
  badAnim.props[0].propAnimKind = 'sparkleExplosion';
  assert.equal(BG.validateBackground(badAnim).ok, false);

  const dupProp = cloneDefinition(base);
  dupProp.props[1].id = dupProp.props[0].id;
  assert.equal(BG.validateBackground(dupProp).ok, false);

  const noneWithProp = cloneDefinition(BG.PET_BACKGROUNDS.none);
  noneWithProp.props = [cloneDefinition(base).props[0]];
  assert.equal(BG.validateBackground(noneWithProp).ok, false);
});

/* -------------------- 2. 全部场景 × 三态 × 12 物件微动画像素扫描 -------------------- */

test('pet-backgrounds: 6 档 × 3 态 × 15 物件微动画 0 越界、0 #000000、全在 hitRects 内', () => {
  let totalOps = 0;
  let propScans = 0;
  BG.BACKGROUND_ORDER.forEach((id) => {
    const bg = BG.PET_BACKGROUNDS[id];
    MODES.forEach((mode) => {
      const base = drawState(mode);
      const backdrop = collectOps(id, 'backdrop', base);
      const foreground = collectOps(id, 'foreground', base);
      if (id === 'none') {
        assert.equal(backdrop.drawn, false);
        assert.equal(foreground.drawn, false);
        assert.equal(backdrop.ops.length, 0);
        assert.equal(foreground.ops.length, 0);
      } else {
        assert.equal(backdrop.drawn, true);
        assert.equal(foreground.drawn, true);
        assert.ok(backdrop.ops.length > 100);
        assert.ok(foreground.ops.length > 0);
        assertOpsInsideHitRects(bg, 'backdrop', backdrop.ops);
        assertOpsInsideHitRects(bg, 'foreground', foreground.ops);
        totalOps += backdrop.ops.length + foreground.ops.length;
        bg.props.forEach((prop) => {
          [0.05, 0.3].forEach((elapsed) => {
            const state = drawState(mode, {
              time: 1.25 + elapsed,
              propAnim: { propId: prop.id, kind: prop.propAnimKind, elapsed: elapsed, duration: 2.5 },
            });
            const b = collectOps(id, 'backdrop', state);
            const f = collectOps(id, 'foreground', state);
            assertOpsInsideHitRects(bg, 'backdrop:' + prop.id, b.ops);
            assertOpsInsideHitRects(bg, 'foreground:' + prop.id, f.ops);
            propScans += 1;
            totalOps += b.ops.length + f.ops.length;
          });
        });
      }
    });
  });
  assert.equal(propScans, 5 * 3 * 3 * 2, '5 场景 × 3 态 × 3 物件 × 2 相位 = 90 次动画扫描');
  assert.ok(totalOps > 2000);
});

test('pet-backgrounds: 15 个物件微动画在 phase0/phase1 均产生可观察像素变化', () => {
  SCENES.forEach((id) => {
    const bg = BG.PET_BACKGROUNDS[id];
    bg.props.forEach((prop) => {
      const inactive = collectOps(id, 'backdrop', drawState('focus', { time: 1.25 })).ops;
      const a = collectOps(id, 'backdrop', drawState('focus', {
        propAnim: { propId: prop.id, kind: prop.propAnimKind, elapsed: 0.05, duration: 2.5 },
      })).ops;
      const b = collectOps(id, 'backdrop', drawState('focus', {
        propAnim: { propId: prop.id, kind: prop.propAnimKind, elapsed: 0.3, duration: 2.5 },
      })).ops;
      const changed = JSON.stringify(a) !== JSON.stringify(inactive) || JSON.stringify(b) !== JSON.stringify(inactive);
      assert.equal(changed, true, id + '.' + prop.id + ' (' + prop.propAnimKind + ') 应有微动画变化');
    });
  });
});

test('pet-backgrounds: reducedMotion 下全部场景与物件动画完全确定性静态输出', () => {
  BG.BACKGROUND_ORDER.forEach((id) => {
    if (id === 'none') return;
    const bg = BG.PET_BACKGROUNDS[id];
    MODES.forEach((mode) => {
      const propAnim = bg.props.length
        ? { propId: bg.props[0].id, kind: bg.props[0].propAnimKind, elapsed: 0.3, duration: 2.5 }
        : null;
      ['backdrop', 'foreground'].forEach((layer) => {
        const a = collectOps(id, layer, drawState(mode, { reducedMotion: true, time: 0, propAnim: propAnim }));
        const b = collectOps(id, layer, drawState(mode, { reducedMotion: true, time: 37.125, propAnim: propAnim }));
        assert.deepEqual(a.ops, b.ops, id + '.' + mode + '.' + layer + ' reducedMotion 应静态确定');
      });
    });
  });
});

test('pet-backgrounds: drawBackgroundLayer 兼容 4 参数与 3 参数调用', () => {
  const state = drawState('focus');
  const modeA = makeMockCtx();
  assert.equal(BG.drawBackgroundLayer(modeA, 'creamDesk', 'backdrop', state), true);
  const modeB = makeMockCtx();
  assert.equal(BG.drawBackgroundLayer(modeB, 'creamDesk', state), true);
  assert.deepEqual(modeA.ops, modeB.ops);

  const fgA = makeMockCtx();
  assert.equal(BG.drawBackgroundLayer(fgA, 'creamDesk', 'foreground', state), true);
  const fgB = makeMockCtx();
  assert.equal(BG.drawBackgroundLayer(fgB, 'creamDesk', Object.assign({ layer: 'foreground' }, state)), true);
  assert.deepEqual(fgA.ops, fgB.ops);
  assert.notDeepEqual(modeA.ops, fgA.ops);
  assert.equal(BG.drawBackgroundLayer(makeMockCtx(), 'none', 'backdrop', state), false);
  assert.equal(BG.drawBackgroundLayer(null, 'creamDesk', 'backdrop', state), false);
});

/* -------------------- 3. 宽幅 hitRects 与 260×152 布局契约 -------------------- */

test('pet-backgrounds: 宽幅阶梯 hitRects 换算为 CSS 矩形（含 hitPadding）并保留竹林顶部透明缺口', () => {
  const canvasRect = { left: 14, top: 20, width: 232, height: 72 };
  const cream = BG.getBackgroundHitRects('creamDesk', canvasRect);
  assert.equal(cream.length, 5);
  cream.forEach((r, idx) => {
    const logical = BG.PET_BACKGROUNDS.creamDesk.hitRects[idx];
    assert.equal(r.id, 'background:' + idx);
    assert.equal(r.role, 'background');
    assert.ok(Math.abs(r.x - (14 + logical.x * 2 - 1)) < 1e-9);
    assert.ok(Math.abs(r.y - (20 + logical.y * 2 - 1)) < 1e-9);
    assert.ok(Math.abs(r.w - (logical.w * 2 + 2)) < 1e-9);
    assert.ok(Math.abs(r.h - (logical.h * 2 + 2)) < 1e-9);
  });
  const bamboo = BG.getBackgroundHitRects('bambooGarden', canvasRect);
  assert.equal(bamboo.length, 5);
  // 顶部中央 x=36..77 逻辑（CSS 86..169）y=2..10 为真实透明镂空，不应被任何 hitRect 覆盖
  // 顶部中央镂空：CSS x∈[87,169]、y < 41（R2 主体从 y=41 带 padding 开始）
  const gapPoints = [[100, 30], [120, 36], [150, 40], [92, 38]];
  gapPoints.forEach(([x, y]) => {
    const hit = bamboo.some((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
    assert.equal(hit, false, '竹林顶部中央缺口 (' + x + ',' + y + ') 应可穿透');
  });
  assert.deepEqual(BG.getBackgroundHitRects('none', canvasRect), []);
  const canvasLike = { getBoundingClientRect: () => canvasRect };
  assert.equal(BG.getBackgroundHitRects('windowNook', canvasLike).length, 5);
  assert.deepEqual(BG.getBackgroundHitRects('starryBalcony', null), []);
});

test('pet-backgrounds: 宽幅背景 Region 合并进 computeHitRegions，none 仅保留宠物等动态区域', () => {
  const canvasRect = { left: 14, top: 20, width: 232, height: 72 };
  const bgRects = BG.getBackgroundHitRects('creamDesk', canvasRect);
  const petRect = {
    x: canvasRect.left + 4 * 2,
    y: canvasRect.top + 7 * 2,
    w: 24 * 2,
    h: 24 * 2,
  };
  const regions = C.computeHitRegions({
    backgroundRects: bgRects,
    showBackground: true,
    petRect: petRect,
    capsuleRect: { x: 80.77, y: 90, w: 98.47, h: 24 },
    showCapsule: true,
  });
  assert.equal(regions.length, 7, '5 背景阶梯 + 1 宠物 + 1 胶囊');
  assert.deepEqual(
    regions.slice(0, 5).map((r) => r.id),
    ['background:0', 'background:1', 'background:2', 'background:3', 'background:4']
  );
  assert.equal(regions[5].id, 'pet');
  assert.equal(regions[6].id, 'capsule');
  assert.equal(C.hitTestRegions(regions, 5, 5), false, '顶部透明角必须穿透');
  assert.equal(C.hitTestRegions(regions, 120, 70), true, '场景主体可命中');
  const noneRegions = C.computeHitRegions({
    backgroundRects: [],
    showBackground: false,
    petRect: petRect,
    capsuleRect: { x: 80.77, y: 90, w: 98.47, h: 24 },
    showCapsule: true,
  });
  assert.deepEqual(noneRegions.map((r) => r.id), ['pet', 'capsule']);
  assert.equal(C.hitTestRegions(noneRegions, 5, 5), false);
  assert.equal(C.hitTestRegions(noneRegions, 120, 70), false, 'none 下场景空白区不可拦截点击');
});

test('pet-backgrounds: 116×36 固定 CSS 布局、48px 宠与 3.5× 跑道契约', () => {
  assert.equal(C.CANVAS_LOGICAL_WIDTH, 116);
  assert.equal(C.CANVAS_LOGICAL_HEIGHT, 36);
  assert.equal(C.CANVAS_CSS_WIDTH, 232);
  assert.equal(C.CANVAS_CSS_HEIGHT, 72);
  assert.equal(C.PET_STAGE_WIDTH, 116);
  assert.equal(C.PET_STAGE_MIN_X, 4);
  assert.equal(C.PET_STAGE_MAX_X, 88);
  assert.equal(C.PET_STAGE_MAX_X - C.PET_STAGE_MIN_X, 84);
  assert.equal((C.PET_STAGE_MAX_X - C.PET_STAGE_MIN_X) / 24, 3.5);
  assert.equal(C.FOOT_ROW, 28);
  assert.equal(C.FOOT_BOTTOM_CSS, 76);
  const dprs = [1, 1.25, 1.5, 1.75, 2];
  const expectedS = [2, 3, 3, 4, 4];
  dprs.forEach((dpr, index) => {
    const p = Dpi.computePetCanvasPlacement({
      dpr: dpr,
      windowWidth: 260,
      windowHeight: 152,
      footBottomCss: 76,
      targetCssSprite: 48,
      spriteSize: 24,
      logicalWidth: 116,
      logicalHeight: 36,
      footRow: 28,
    });
    assert.equal(p.metrics.pixelScale, expectedS[index], `dpr=${dpr} S`);
    assert.equal(p.metrics.backingWidth, 116 * expectedS[index]);
    assert.equal(p.metrics.backingHeight, 36 * expectedS[index]);
    assert.equal(p.width, 232, '固定 CSS 宽');
    assert.equal(p.height, 72, '固定 CSS 高');
    assert.equal(p.left, 14);
    assert.equal(p.top, 20);
    assert.equal(p.bottomOffset, 60);
    assert.equal(p.footBottomCss, 76);
    assert.equal(p.footRow, 28);
    assert.ok(Math.abs(p.top + 28 * 2 - 76) < 1e-9, '脚底线 76 = 20 + 28*2');
    assert.equal(p.metrics.cssWidth / p.metrics.logicalWidth, 2);
  });
});

/* -------------------- 4. 付费限定场景 skyHorizon：定价防漂移、锁态与动态像素门禁 -------------------- */

test('pet-backgrounds: skyHorizon 定价 120 与商店目录防漂移、未解锁时不可选中', () => {
  const bg = BG.PET_BACKGROUNDS.skyHorizon;
  const catalog = ShopCore.getShopBackground('skyHorizon');
  assert.ok(catalog, 'shop-core 目录缺少 skyHorizon');
  assert.equal(catalog.price, 120);
  assert.equal(catalog.priceCoins, bg.priceCoins, '商店价格与背景注册表必须同源');
  assert.equal(catalog.name, bg.name, '商店名称与背景注册表必须一致');
  assert.equal(bg.unlockLabel, '商店 · 120 金币');
  assert.equal(bg.unlockSource, 'shop');
  assert.equal(bg.defaultUnlocked, false);
  assert.equal(bg.dynamic, true);

  const locked = BG.listBackgrounds();
  const paid = locked.find((entry) => entry.id === 'skyHorizon');
  assert.equal(paid.unlocked, false);
  assert.equal(paid.priceCoins, 120);
  assert.equal(paid.unlockLabel, '商店 · 120 金币');
  assert.equal(locked.filter((entry) => entry.unlocked).length, 5);

  const unlocked = BG.listBackgrounds({ unlockedIds: ['skyHorizon'] });
  const paidUnlocked = unlocked.find((entry) => entry.id === 'skyHorizon');
  assert.equal(paidUnlocked.unlocked, true);
  assert.equal(unlocked.every((entry) => entry.unlocked), true);

  // 未解锁场景不因 unlockSource/priceCoins 缺失而破坏 registry 校验
  assert.deepEqual(BG.validateRegistry(), { ok: true, errors: [] });
});

test('pet-backgrounds: skyHorizon 全天候 × 全天气 × 过渡态 0 纯黑 / 0 越界 / 全在 hitRects 内', () => {
  const bg = BG.PET_BACKGROUNDS.skyHorizon;
  const minutesCases = [0, 180, 330, 405, 510, 720, 930, 1095, 1185, 1290, 1439];
  const weightsCases = [
    { clear: 1, cloudy: 0, rain: 0, snow: 0 },
    { clear: 0, cloudy: 1, rain: 0, snow: 0 },
    { clear: 0, cloudy: 0, rain: 1, snow: 0 },
    { clear: 0, cloudy: 0, rain: 0, snow: 1 },
    { clear: 0.35, cloudy: 0.25, rain: 0.2, snow: 0.2 },
    { clear: 0.5, cloudy: 0.1, rain: 0.4, snow: 0 },
  ];
  let scans = 0;
  minutesCases.forEach((minutesOfDay) => {
    weightsCases.forEach((weatherWeights) => {
      ['backdrop', 'foreground'].forEach((layer) => {
        const state = drawState('focus', {
          reducedMotion: false,
          time: 3.7,
          particleTime: 3.7,
          minutesOfDay,
          weatherWeights,
        });
        const collected = collectOps('skyHorizon', layer, state);
        assert.equal(collected.drawn, true);
        assertOpsInsideHitRects(bg, 'skyHorizon.' + layer, collected.ops);
        scans += 1;
      });
    });
  });
  assert.equal(scans, 11 * 6 * 2);
});

test('pet-backgrounds: skyHorizon reducedMotion 下与时间解耦，固定时刻/天气输出完全一致', () => {
  const stateA = {
    mode: 'focus',
    status: 'running',
    reducedMotion: true,
    time: 0,
    particleTime: 0,
    minutesOfDay: 1095,
    weatherWeights: { clear: 0.2, cloudy: 0.2, rain: 0.4, snow: 0.2 },
    species: 'cat',
    propAnim: { propId: 'skyLantern', kind: 'starTwinkle', elapsed: 0.3, duration: 2.5 },
  };
  const stateB = Object.assign({}, stateA, { time: 37.125, particleTime: 37.125 });
  ['backdrop', 'foreground'].forEach((layer) => {
    const a = collectOps('skyHorizon', layer, stateA);
    const b = collectOps('skyHorizon', layer, stateB);
    assert.deepEqual(a.ops, b.ops, 'skyHorizon.' + layer + ' reducedMotion 必须确定性静态');
  });
});
