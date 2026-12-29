'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

const Dpi = require('../shared/dpi-canvas.js');

function approx(actual, expected, epsilon) {
  const eps = typeof epsilon === 'number' ? epsilon : 1e-6;
  assert.ok(
    Math.abs(actual - expected) <= eps,
    `expected ${actual} ≈ ${expected} (±${eps})`
  );
}

test('dpi-canvas: 通用 84px 目标整数倍率表（24 逻辑精灵）', () => {
  const cases = [
    { dpr: 1.0, S: 4, backing: 96, css: 96.0 },
    { dpr: 1.25, S: 4, backing: 96, css: 76.8 },
    { dpr: 1.5, S: 5, backing: 120, css: 80.0 },
    { dpr: 1.75, S: 6, backing: 144, css: 144 / 1.75 },
    { dpr: 2.0, S: 7, backing: 168, css: 84.0 },
  ];
  cases.forEach((item) => {
    const metrics = Dpi.computeDpiCanvasMetrics({
      dpr: item.dpr,
      logicalSize: 24,
      targetCssSprite: 84,
    });
    assert.equal(metrics.pixelScale, item.S, `dpr=${item.dpr} S`);
    assert.equal(metrics.backingPx, item.backing);
    approx(metrics.cssPx * metrics.dpr, metrics.backingPx, 1e-9);
  });
});

test('dpi-canvas: 非法/缺失参数回退安全默认值', () => {
  const fallback = Dpi.computeDpiCanvasMetrics({ dpr: 0 });
  assert.equal(fallback.dpr, 1);
  assert.equal(fallback.pixelScale, 4);
  const tiny = Dpi.computeDpiCanvasMetrics({ dpr: 1, targetCssSprite: 24 });
  assert.equal(tiny.pixelScale, 2, 'minScale 至少为 2');
  const huge = Dpi.computeDpiCanvasMetrics({ dpr: NaN, logicalSize: 0, targetCssSprite: -10 });
  assert.equal(huge.dpr, 1);
  assert.equal(huge.logicalSize, 24);
  assert.equal(huge.targetCssSprite, 84);
  assert.equal(Dpi.COMPACT_TARGET_CSS_SPRITE, 48);
  assert.equal(Dpi.COMPACT_CANVAS_WIDTH, 116);
  assert.equal(Dpi.COMPACT_CANVAS_HEIGHT, 36);
  assert.equal(Dpi.COMPACT_CANVAS_CSS_WIDTH, 232);
  assert.equal(Dpi.COMPACT_CANVAS_CSS_HEIGHT, 72);
  assert.equal(Dpi.COMPACT_FOOT_ROW, 28);
  assert.equal(Dpi.COMPACT_FOOT_BOTTOM_CSS, 76);
  assert.equal(Dpi.COMPACT_WINDOW_WIDTH, 260);
  assert.equal(Dpi.COMPACT_WINDOW_HEIGHT, 152);
});

test('dpi-canvas: 紧凑宽幅 116×36 固定 CSS 232×72 + 5 档 DPR 整数超采样 S=2/3/3/4/4', () => {
  const cases = [
    { dpr: 1.0, S: 2, backingW: 232, backingH: 72, phys: 2.0 },
    { dpr: 1.25, S: 3, backingW: 348, backingH: 108, phys: 2.5 },
    { dpr: 1.5, S: 3, backingW: 348, backingH: 108, phys: 3.0 },
    { dpr: 1.75, S: 4, backingW: 464, backingH: 144, phys: 3.5 },
    { dpr: 2.0, S: 4, backingW: 464, backingH: 144, phys: 4.0 },
  ];
  cases.forEach((item) => {
    const p = Dpi.computePetCanvasPlacement({
      dpr: item.dpr,
      windowWidth: 260,
      windowHeight: 152,
      footBottomCss: 76,
      targetCssSprite: 48,
      spriteSize: 24,
      logicalWidth: 116,
      logicalHeight: 36,
      footRow: 28,
    });
    const m = p.metrics;
    assert.equal(m.pixelScale, item.S, `dpr=${item.dpr} S`);
    assert.equal(m.backingWidth, item.backingW);
    assert.equal(m.backingHeight, item.backingH);
    assert.equal(m.cssWidth, 232, 'CSS 宽度固定 232，不随 DPR 改变');
    assert.equal(m.cssHeight, 72, 'CSS 高度固定 72，不随 DPR 改变');
    assert.equal(m.cssPerLogical, 2);
    assert.equal(m.fixedCss, true);
    approx(m.displayPhysicalPerLogical, item.phys, 1e-9);
    assert.equal(p.width, 232);
    assert.equal(p.height, 72);
    assert.equal(p.left, 14);
    assert.equal(p.top, 20);
    assert.equal(p.footRow, 28);
    assert.equal(p.footBottomCss, 76);
    assert.equal(p.bottomOffset, 60);
    // 宠物视觉恒 48×48 CSS（24 逻辑 × 2 CSS）
    assert.equal(24 * m.cssPerLogical, 48);
    // 脚底行 28 = 20 + 28×2 = 76；脚下保留 8 逻辑行（16 CSS）桌沿/阴影
    approx(p.top + 28 * 2, 76, 1e-9);
    approx(p.top + p.height, 92, 1e-9);
    approx(p.height - 28 * 2, 16, 1e-9);
  });
});

test('dpi-canvas: footRow 可显式配置（不再写死 shadowRows=4）', () => {
  const p = Dpi.computePetCanvasPlacement({
    dpr: 1,
    windowWidth: 260,
    windowHeight: 152,
    footBottomCss: 76,
    targetCssSprite: 48,
    logicalWidth: 116,
    logicalHeight: 36,
    footRow: 32,
  });
  assert.equal(p.top, 76 - 32 * 2);
  assert.equal(p.footRow, 32);
  const defaults = Dpi.computePetCanvasPlacement();
  assert.equal(defaults.metrics.logicalWidth, 116);
  assert.equal(defaults.metrics.logicalHeight, 36);
  assert.equal(defaults.width, 232);
  assert.equal(defaults.height, 72);
  assert.equal(defaults.left, 14);
  assert.equal(defaults.top, 20);
  assert.equal(defaults.footRow, 28);
  assert.equal(defaults.metrics.pixelScale, 2);
});

test('dpi-canvas: 15 个缩放档位下 backing 始终为整数物理像素', () => {
  const dprs = [1, 1.1, 1.25, 1.3, 1.4, 1.5, 1.6, 1.75, 1.8, 2, 2.25, 2.5, 2.75, 3, 4];
  dprs.forEach((dpr) => {
    const p = Dpi.computePetCanvasPlacement({ dpr: dpr });
    assert.equal(Number.isInteger(p.metrics.pixelScale), true);
    assert.equal(Number.isInteger(p.metrics.backingWidth), true);
    assert.equal(Number.isInteger(p.metrics.backingHeight), true);
    assert.equal(p.width, 232);
    assert.equal(p.height, 72);
    assert.equal(p.top, 20);
  });
});
