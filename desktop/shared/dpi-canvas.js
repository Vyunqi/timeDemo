(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.PomodoroDesktopDpi = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const TARGET_CSS_SPRITE_DEFAULT = 84;
  const SPRITE_LOGICAL_SIZE_DEFAULT = 24;
  const COMPACT_TARGET_CSS_SPRITE = 48;
  const COMPACT_CANVAS_WIDTH = 116;
  const COMPACT_CANVAS_HEIGHT = 36;
  const COMPACT_CANVAS_CSS_WIDTH = 232;
  const COMPACT_CANVAS_CSS_HEIGHT = 72;
  const COMPACT_CELL_CSS = 2;
  const COMPACT_FOOT_ROW = 28;
  const COMPACT_FOOT_BOTTOM_CSS = 76;
  const COMPACT_WINDOW_WIDTH = 260;
  const COMPACT_WINDOW_HEIGHT = 152;

  function isFiniteNumber(value) {
    return typeof value === 'number' && isFinite(value);
  }

  /**
   * 通用整数倍率公式（逻辑精灵尺寸为 logicalSize，如 24）：
   *   S = max(2, round((targetCssSprite / logicalSize) * dpr))
   *   backing = logicalSize * S
   */
  function computeDpiCanvasMetrics(options) {
    const opts = options && typeof options === 'object' ? options : {};
    const dprRaw = opts.dpr;
    const dpr = isFiniteNumber(dprRaw) && dprRaw > 0 ? dprRaw : 1;
    const logicalSize =
      isFiniteNumber(opts.logicalSize) && opts.logicalSize > 0
        ? Math.floor(opts.logicalSize)
        : SPRITE_LOGICAL_SIZE_DEFAULT;
    const targetCssSprite =
      isFiniteNumber(opts.targetCssSprite) && opts.targetCssSprite > 0
        ? opts.targetCssSprite
        : TARGET_CSS_SPRITE_DEFAULT;
    const minScale =
      isFiniteNumber(opts.minScale) && opts.minScale >= 1 ? Math.floor(opts.minScale) : 2;
    const pixelScale = Math.max(2, minScale, Math.round((targetCssSprite / logicalSize) * dpr));
    const backingPx = logicalSize * pixelScale;
    const cssPx = backingPx / dpr;
    return {
      dpr: dpr,
      logicalSize: logicalSize,
      targetCssSprite: targetCssSprite,
      pixelScale: pixelScale,
      backingPx: backingPx,
      cssPx: cssPx,
      physicalPerLogical: pixelScale,
    };
  }

  /**
   * 紧凑宽幅桌宠（116×36 逻辑 / 固定 232×72 CSS / 48px 宠物）：
   *   S = max(2, round(2 * dpr)) → 100/125/150/175/200% = 2/3/3/4/4；
   *   backing = 116*S × 36*S；CSS 恒定 232×72（固定视觉大小，跨屏一致）。
   */
  function computePetCanvasMetrics(options) {
    const opts = options && typeof options === 'object' ? options : {};
    const logicalWidth =
      isFiniteNumber(opts.logicalWidth) && opts.logicalWidth > 0
        ? Math.floor(opts.logicalWidth)
        : COMPACT_CANVAS_WIDTH;
    const logicalHeight =
      isFiniteNumber(opts.logicalHeight) && opts.logicalHeight > 0
        ? Math.floor(opts.logicalHeight)
        : COMPACT_CANVAS_HEIGHT;
    const spriteSize =
      isFiniteNumber(opts.spriteSize) && opts.spriteSize > 0
        ? Math.floor(opts.spriteSize)
        : SPRITE_LOGICAL_SIZE_DEFAULT;
    const targetCssSprite =
      isFiniteNumber(opts.targetCssSprite) && opts.targetCssSprite > 0
        ? opts.targetCssSprite
        : COMPACT_TARGET_CSS_SPRITE;
    const base = computeDpiCanvasMetrics({
      dpr: opts.dpr,
      logicalSize: spriteSize,
      targetCssSprite: targetCssSprite,
      minScale: opts.minScale,
    });
    const pixelScale = base.pixelScale;
    const cellCss =
      isFiniteNumber(opts.cellCss) && opts.cellCss > 0 ? opts.cellCss : COMPACT_CELL_CSS;
    const cssWidth = logicalWidth * cellCss;
    const cssHeight = logicalHeight * cellCss;
    return {
      dpr: base.dpr,
      logicalWidth: logicalWidth,
      logicalHeight: logicalHeight,
      pixelScale: pixelScale,
      backingWidth: logicalWidth * pixelScale,
      backingHeight: logicalHeight * pixelScale,
      cssWidth: cssWidth,
      cssHeight: cssHeight,
      cellCss: cellCss,
      physicalPerLogical: pixelScale,
      backingPerLogical: pixelScale,
      cssPerLogical: cellCss,
      displayPhysicalPerLogical: cellCss * base.dpr,
      fixedCss: true,
    };
  }

  /**
   * 根据画布固定 CSS 尺寸、脚底行与脚底基准线计算左上角定位：
   *   canvasTop = footBottomCss - footRow * cellCss（不再写死 shadowRows=4）
   *   116×36 / footRow 28 / footBottom 76 / cellCss 2 → top=20；脚下另有 8 行（16px）桌沿/阴影。
   */
  function computePetCanvasPlacement(options) {
    const opts = options && typeof options === 'object' ? options : {};
    const windowWidth = isFiniteNumber(opts.windowWidth) ? opts.windowWidth : COMPACT_WINDOW_WIDTH;
    const windowHeight = isFiniteNumber(opts.windowHeight) ? opts.windowHeight : COMPACT_WINDOW_HEIGHT;
    const footBottomCss = isFiniteNumber(opts.footBottomCss)
      ? opts.footBottomCss
      : COMPACT_FOOT_BOTTOM_CSS;
    const footRow = isFiniteNumber(opts.footRow) ? opts.footRow : COMPACT_FOOT_ROW;
    const metrics = computePetCanvasMetrics(opts);
    const cellCss = metrics.cssWidth / metrics.logicalWidth;
    const footRowOffset = footRow * cellCss;
    const top = footBottomCss - footRowOffset;
    const bottomOffset = windowHeight - (top + metrics.cssHeight);
    return {
      metrics: metrics,
      left: (windowWidth - metrics.cssWidth) / 2,
      top: top,
      width: metrics.cssWidth,
      height: metrics.cssHeight,
      bottomOffset: bottomOffset,
      footBottomCss: footBottomCss,
      footRow: footRow,
      cellCss: cellCss,
    };
  }

  return Object.freeze({
    TARGET_CSS_SPRITE_DEFAULT: TARGET_CSS_SPRITE_DEFAULT,
    SPRITE_LOGICAL_SIZE_DEFAULT: SPRITE_LOGICAL_SIZE_DEFAULT,
    COMPACT_TARGET_CSS_SPRITE: COMPACT_TARGET_CSS_SPRITE,
    COMPACT_CANVAS_WIDTH: COMPACT_CANVAS_WIDTH,
    COMPACT_CANVAS_HEIGHT: COMPACT_CANVAS_HEIGHT,
    COMPACT_CANVAS_CSS_WIDTH: COMPACT_CANVAS_CSS_WIDTH,
    COMPACT_CANVAS_CSS_HEIGHT: COMPACT_CANVAS_CSS_HEIGHT,
    COMPACT_CELL_CSS: COMPACT_CELL_CSS,
    COMPACT_FOOT_ROW: COMPACT_FOOT_ROW,
    COMPACT_FOOT_BOTTOM_CSS: COMPACT_FOOT_BOTTOM_CSS,
    COMPACT_WINDOW_WIDTH: COMPACT_WINDOW_WIDTH,
    COMPACT_WINDOW_HEIGHT: COMPACT_WINDOW_HEIGHT,
    computeDpiCanvasMetrics: computeDpiCanvasMetrics,
    computePetCanvasMetrics: computePetCanvasMetrics,
    computePetCanvasPlacement: computePetCanvasPlacement,
  });
});
