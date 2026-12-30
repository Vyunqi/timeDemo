'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const Pixels = require('../src/pet-pixels.js');
const ShopCore = require('../src/shop-core.js');
const ShopStorage = require('../src/shop-storage.js');
const ShopView = require('../src/shop-view.js');

const E = Pixels.WeatherEngine;
const HEX = /^#[0-9A-Fa-f]{6}$/;
const SHOP_KEY = 'timeDemo.shop.v1';
const BG_KEY = 'timeDemo.backgrounds.v1';
const MINUTE = 60 * 1000;

class MemoryStorage {
  constructor(initial) {
    this.map = new Map(Object.entries(initial || {}));
    this.failGet = false;
    this.failSet = false;
    this.failKeys = null;
    this.setLog = [];
  }
  getItem(key) {
    if (this.failGet) throw new Error('get blocked');
    return this.map.has(key) ? this.map.get(key) : null;
  }
  setItem(key, value) {
    if (this.failSet) throw new Error('set blocked');
    if (Array.isArray(this.failKeys) && this.failKeys.indexOf(key) !== -1) {
      throw new Error('set blocked for ' + key);
    }
    this.setLog.push(key);
    this.map.set(String(key), String(value));
  }
  removeItem(key) {
    this.map.delete(key);
  }
}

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
      ops.push({ x: x, y: y, w: w, h: h, color: String(fillStyle) });
    },
  };
}

function collectSkyOps(minutesOfDay, weatherWeights, reducedMotion, propAnim, time) {
  const ctx = makeMockCtx();
  const state = {
    mode: 'focus',
    reducedMotion: reducedMotion === true,
    time: typeof time === 'number' ? time : 5.25,
    particleTime: typeof time === 'number' ? time : 5.25,
    minutesOfDay: minutesOfDay,
    weatherWeights: weatherWeights,
    propAnim: propAnim || null,
  };
  E.drawSkyHorizonBackdrop(ctx, state);
  E.drawSkyHorizonForeground(ctx, state);
  return ctx.ops;
}

function assertSkyOpsValid(ops, label) {
  for (let i = 0; i < ops.length; i += 1) {
    const op = ops[i];
    assert.equal(Number.isInteger(op.x), true, label + ' non-integer x ' + JSON.stringify(op));
    assert.equal(Number.isInteger(op.y), true, label + ' non-integer y ' + JSON.stringify(op));
    assert.equal(Number.isInteger(op.w), true, label + ' non-integer w ' + JSON.stringify(op));
    assert.equal(Number.isInteger(op.h), true, label + ' non-integer h ' + JSON.stringify(op));
    assert.ok(op.w > 0 && op.h > 0, label + ' non-positive rect');
    assert.match(op.color, HEX, label + ' invalid color ' + op.color);
    assert.notEqual(op.color.toUpperCase(), '#000000', label + ' pure black forbidden');
    assert.ok(
      op.x >= 0 && op.y >= 0 && op.x + op.w <= 116 && op.y + op.h <= 36,
      label + ' out of canvas ' + JSON.stringify(op)
    );
    for (let yy = op.y; yy < op.y + op.h; yy += 1) {
      for (let xx = op.x; xx < op.x + op.w; xx += 1) {
        assert.ok(
          E.pointInRects(xx, yy, E.SKY_HORIZON_RECTS),
          label + ' pixel (' + xx + ',' + yy + ') outside hitRects'
        );
      }
    }
  }
}

/* -------------------- 1. 9 关键帧连续昼夜引擎 -------------------- */

test('scene-weather: 9 关键帧 1440 分钟连续昼夜相邻分钟 RGB 通道差 ≤2 且 0 纯黑', () => {
  assert.equal(E.DAY_NIGHT_KEYFRAMES.length, 9);
  assert.deepEqual(
    E.DAY_NIGHT_KEYFRAMES.map((k) => k.minute),
    [0, 330, 405, 510, 720, 930, 1095, 1185, 1290]
  );
  const keys = Object.keys(E.DAY_NIGHT_KEYFRAMES[0].colors);
  assert.ok(keys.length >= 20, '关键帧色板应覆盖完整场景元素');
  let prev = null;
  let maxDelta = 0;
  for (let minute = 0; minute < 1440; minute += 1) {
    const sample = E.sampleDayNightPalette(minute);
    assert.equal(sample.minutes, minute);
    assert.equal(typeof sample.phase, 'string');
    assert.equal(typeof sample.phaseLabel, 'string');
    assert.ok(sample.dayFactor >= 0 && sample.dayFactor <= 1);
    assert.ok(sample.lampFactor >= 0 && sample.lampFactor <= 1);
    assert.ok(sample.starFactor >= 0 && sample.starFactor <= 1);
    keys.forEach((key) => {
      const hex = sample.colors[key];
      assert.match(hex, HEX, key + ' @ ' + minute);
      assert.notEqual(hex.toUpperCase(), '#000000', key + ' @ ' + minute + ' 禁止纯黑');
      const n = parseInt(hex.slice(1), 16);
      for (const shift of [16, 8, 0]) {
        assert.ok(((n >> shift) & 255) >= 0x1a, key + ' @ ' + minute + ' 通道下限');
      }
    });
    if (prev) {
      keys.forEach((key) => {
        const a = parseInt(prev.colors[key].slice(1), 16);
        const b = parseInt(sample.colors[key].slice(1), 16);
        for (const shift of [16, 8, 0]) {
          const delta = Math.abs(((a >> shift) & 255) - ((b >> shift) & 255));
          if (delta > maxDelta) maxDelta = delta;
          assert.ok(delta <= 2, key + ' @ ' + minute + ' 通道跳变 ' + delta);
        }
      });
    }
    prev = sample;
  }
  assert.ok(maxDelta <= 2, '相邻分钟最大通道变化 ' + maxDelta + ' 应 ≤2');

  // 跨午夜闭环：1440 回到 0，任意小数分钟连续
  const wrap = E.sampleDayNightPalette(1440);
  const zero = E.sampleDayNightPalette(0);
  assert.equal(wrap.minutes, 0);
  assert.deepEqual(wrap.colors, zero.colors);
  const nearEnd = E.sampleDayNightPalette(1439.99);
  const start = E.sampleDayNightPalette(0);
  keys.forEach((key) => {
    assert.ok(E.mixHex(nearEnd.colors[key], start.colors[key], 0.5).length === 7);
  });
  // 非法输入安全回退默认 08:30
  assert.equal(E.sampleDayNightPalette(NaN).minutes, 510);
  assert.equal(E.sampleDayNightPalette(-60).minutes, 1380);
});

test('scene-weather: 太阳/弯月连续弧线、繁星与暖灯按昼夜平滑渐亮', () => {
  const noon = E.sampleDayNightPalette(720);
  assert.equal(noon.sun.visible, true);
  assert.ok(noon.sun.x >= 54 && noon.sun.x <= 56, '正午太阳居中偏右');
  assert.ok(noon.sun.y <= 7, '正午太阳应贴近弧顶');
  assert.equal(noon.moon.visible, false);
  assert.equal(noon.starFactor, 0);
  assert.equal(noon.lampFactor, 0);

  const midnight = E.sampleDayNightPalette(0);
  assert.equal(midnight.sun.visible, false);
  assert.equal(midnight.moon.visible, true);
  assert.equal(midnight.starFactor, 1);
  assert.equal(midnight.lampFactor, 1);

  // 太阳升落相邻分钟位移 ≤1，且升落边缘 alpha 平滑淡入淡出
  let prevSun = null;
  for (let m = 340; m <= 1130; m += 1) {
    const sun = E.sampleDayNightPalette(m).sun;
    if (prevSun && sun.visible && prevSun.visible) {
      assert.ok(Math.abs(sun.x - prevSun.x) <= 1, 'sun x @ ' + m);
      assert.ok(Math.abs(sun.y - prevSun.y) <= 1, 'sun y @ ' + m);
      assert.ok(Math.abs(sun.alpha - prevSun.alpha) <= 0.03, 'sun alpha @ ' + m);
    }
    prevSun = sun;
  }
  // 星星：黄昏 18:15 → 21:30 渐亮；暖灯：正午 0 → 深夜 1 渐亮
  assert.ok(E.sampleDayNightPalette(1095).starFactor < E.sampleDayNightPalette(1185).starFactor);
  assert.ok(E.sampleDayNightPalette(1185).starFactor < E.sampleDayNightPalette(1290).starFactor);
  assert.ok(E.sampleDayNightPalette(0).lampFactor > E.sampleDayNightPalette(405).lampFactor);
  assert.ok(E.sampleDayNightPalette(405).lampFactor > E.sampleDayNightPalette(720).lampFactor);
});

/* -------------------- 2. 8 秒 C2 smootherstep 四天气平滑 crossfade -------------------- */

test('scene-weather: 四天气 8 秒 smootherstep 权重守恒、零跳变、可中途改目标', () => {
  assert.deepEqual(Array.from(E.WEATHER_TYPES), ['clear', 'cloudy', 'rain', 'snow']);
  assert.equal(E.smootherstep(0), 0);
  assert.equal(E.smootherstep(0.5), 0.5);
  assert.equal(E.smootherstep(1), 1);
  assert.ok(Math.abs(E.smootherstep(0.25) - 0.103515625) < 1e-9, 'C2 smootherstep 采样');
  assert.ok(E.smootherstep(0.01) < 0.0001, '起步速度趋近 0（非瞬切）');

  let state = E.createWeatherState('clear', { durationSec: 8, autoEnabled: false });
  assert.equal(state.transitioning, false);
  assert.equal(state.weights.clear, 1);
  state = E.setTargetWeather(state, 'rain', 8);
  assert.equal(state.transitioning, true);
  assert.equal(state.weights.clear, 1, '起步仍完全晴，绝不瞬切');

  const samples = [];
  for (let i = 0; i < 40; i += 1) {
    state = E.stepWeatherState(state, 0.2, { reducedMotion: false });
    const sum = state.weights.clear + state.weights.cloudy + state.weights.rain + state.weights.snow;
    assert.ok(Math.abs(sum - 1) < 1e-9, '权重和恒为 1');
    samples.push({ t: (i + 1) * 0.2, w: Object.assign({}, state.weights), particleTime: state.particleTime });
  }
  // 过渡中点（4s smootherstep(0.5)=0.5）雨权重 0.5
  const mid = samples.find((s) => Math.abs(s.t - 4) < 1e-6);
  assert.ok(Math.abs(mid.w.rain - 0.5) < 1e-6);
  // 8s 完成：完全到达 rain，无残留
  assert.equal(state.transitioning, false);
  assert.equal(state.weights.rain, 1);
  assert.equal(state.weights.clear, 0);
  assert.ok(state.particleTime > 7);
  // 每 0.2s 最大权重变化远小于 1（无闪切）
  let prevRain = 0;
  samples.forEach((s) => {
    assert.ok(Math.abs(s.w.rain - prevRain) <= 0.2, '单步权重变化应连续');
    prevRain = s.w.rain;
  });

  // 过渡中途随时改目标：快照当前权重零跳变
  let midState = E.setTargetWeather(E.createWeatherState('clear', { durationSec: 8, autoEnabled: false }), 'rain', 8);
  for (let i = 0; i < 10; i += 1) midState = E.stepWeatherState(midState, 0.2, {});
  const before = Object.assign({}, midState.weights);
  const retarget = E.setTargetWeather(midState, 'snow', 8);
  assert.deepEqual(retarget.weights, before, '中途改目标不得跳变');
  assert.equal(retarget.fromWeights.rain, before.rain);
  assert.equal(retarget.target, 'snow');
  assert.equal(retarget.transitioning, true);
});

test('scene-weather: 自动天气轮转、reducedMotion 冻结粒子时间与非法输入兜底', () => {
  let state = E.createWeatherState('clear', { durationSec: 8, autoEnabled: true, autoIntervalSec: 20 });
  assert.equal(state.autoEnabled, true);
  for (let i = 0; i < 100; i += 1) state = E.stepWeatherState(state, 0.25, {});
  // 20s 后自动切换目标到下一态（cloudy），再过 8s 完成
  assert.equal(state.target, 'cloudy');
  for (let i = 0; i < 40; i += 1) state = E.stepWeatherState(state, 0.25, {});
  assert.ok(state.weights.cloudy > 0.9, '自动轮转平滑到达 cloudy');

  const frozen = E.stepWeatherState(state, 5, { reducedMotion: true });
  assert.equal(frozen.particleTime, state.particleTime, 'reducedMotion 下粒子相位冻结');
  assert.equal(E.createWeatherState('bogus').target, 'clear');
  assert.equal(E.setTargetWeather(state, 'bogus', 8).target, 'clear');
  // 过渡时长钳制 6..12
  assert.equal(E.createWeatherState('clear', { durationSec: 1 }).durationSec, 6);
  assert.equal(E.createWeatherState('clear', { durationSec: 99 }).durationSec, 12);
  assert.equal(E.WEATHER_META.rain.name, '细雨绵绵');
  assert.equal(E.WEATHER_META.snow.short, '轻雪');
});

/* -------------------- 3. 动态环境色板 + 116×36 像素合同 -------------------- */

test('scene-weather: 昼夜 × 天气 × 过渡态色板 0 纯黑，云量/雨雪/暖灯观测量连续有效', () => {
  const weightsCases = [
    { clear: 1, cloudy: 0, rain: 0, snow: 0 },
    { clear: 0, cloudy: 1, rain: 0, snow: 0 },
    { clear: 0, cloudy: 0, rain: 1, snow: 0 },
    { clear: 0, cloudy: 0, rain: 0, snow: 1 },
    { clear: 0.25, cloudy: 0.25, rain: 0.25, snow: 0.25 },
    { clear: 0.5, cloudy: 0.1, rain: 0.3, snow: 0.1 },
  ];
  weightsCases.forEach((w) => {
    for (let m = 0; m < 1440; m += 13) {
      const env = E.computeDynamicEnvironment(m, w);
      assert.ok(env.cloudCover >= 0 && env.cloudCover <= 1);
      assert.ok(env.wetSheen >= 0 && env.wetSheen <= 1);
      assert.ok(env.frostCover >= 0 && env.frostCover <= 1);
      assert.ok(env.lampGlow >= 0 && env.lampGlow <= 1);
      assert.ok(env.starVis >= 0 && env.starVis <= 1);
      const sum = env.weights.clear + env.weights.cloudy + env.weights.rain + env.weights.snow;
      assert.ok(Math.abs(sum - 1) < 1e-9);
      Object.keys(env.colors).forEach((key) => {
        const hex = env.colors[key];
        assert.match(hex, HEX, key + ' @ ' + m);
        assert.notEqual(hex.toUpperCase(), '#000000', key + ' @ ' + m);
      });
    }
  });
  // 雨雪天即便白天暖灯也会自动柔和亮起；阴雨云量高于晴天
  const noonClear = E.computeDynamicEnvironment(720, { clear: 1, cloudy: 0, rain: 0, snow: 0 });
  const noonRain = E.computeDynamicEnvironment(720, { clear: 0, cloudy: 0, rain: 1, snow: 0 });
  assert.equal(noonClear.lampGlow, 0);
  assert.ok(noonRain.lampGlow > 0.4, '白天雨天暖灯自动增亮');
  assert.ok(noonRain.cloudCover > noonClear.cloudCover);
  assert.ok(noonRain.starVis <= noonClear.starVis);
});

test('scene-weather: skyHorizon 全天候 × 全天气 × 物件微动画 0 纯黑 / 0 越界 / 全在 hitRects 内', () => {
  const minutesCases = [0, 200, 330, 405, 510, 720, 930, 1095, 1185, 1290, 1439];
  const weightsCases = [
    { clear: 1, cloudy: 0, rain: 0, snow: 0 },
    { clear: 0, cloudy: 1, rain: 0, snow: 0 },
    { clear: 0, cloudy: 0, rain: 1, snow: 0 },
    { clear: 0, cloudy: 0, rain: 0, snow: 1 },
    { clear: 0.3, cloudy: 0.3, rain: 0.2, snow: 0.2 },
  ];
  const propAnims = [
    null,
    { propId: 'weatherChime', kind: 'lanternSway', elapsed: 0.05, duration: 2.6 },
    { propId: 'skyLantern', kind: 'starTwinkle', elapsed: 0.3, duration: 2.8 },
    { propId: 'rainSaucerPlant', kind: 'plantWiggle', elapsed: 0.3, duration: 2.5 },
  ];
  let scans = 0;
  let minOps = Infinity;
  let maxOps = 0;
  minutesCases.forEach((minutesOfDay) => {
    weightsCases.forEach((weatherWeights) => {
      propAnims.forEach((propAnim) => {
        const ops = collectSkyOps(minutesOfDay, weatherWeights, false, propAnim, 12.4);
        assertSkyOpsValid(ops, 'skyHorizon ' + minutesOfDay + ' ' + JSON.stringify(weatherWeights));
        minOps = Math.min(minOps, ops.length);
        maxOps = Math.max(maxOps, ops.length);
        scans += 1;
      });
    });
  });
  assert.equal(scans, 11 * 5 * 4);
  assert.ok(minOps > 100, '背景层光栅指令应丰富，实际 ' + minOps);
  assert.ok(maxOps < 900, '单帧指令应受控，实际 ' + maxOps);
});

test('scene-weather: skyHorizon reducedMotion 静态降级（无飘雨/飘雪/云飘移且双时刻完全一致）', () => {
  const weights = { clear: 0.1, cloudy: 0.2, rain: 0.4, snow: 0.3 };
  const propAnim = { propId: 'skyLantern', kind: 'starTwinkle', elapsed: 0.3, duration: 2.8 };
  const a = collectSkyOps(1095, weights, true, propAnim, 0);
  const b = collectSkyOps(1095, weights, true, propAnim, 37.125);
  assert.deepEqual(a, b, 'reducedMotion 下画布输出必须与时间完全解耦');
  assertSkyOpsValid(a, 'skyHorizon reduced');

  // 雨雪粒子在 reducedMotion 下仍按权重静态显形（密度随权重增长）
  const dry = collectSkyOps(720, { clear: 1, cloudy: 0, rain: 0, snow: 0 }, true, null, 0);
  const wet = collectSkyOps(720, { clear: 0, cloudy: 0, rain: 1, snow: 0 }, true, null, 0);
  const snowy = collectSkyOps(720, { clear: 0, cloudy: 0, rain: 0, snow: 1 }, true, null, 0);
  assert.ok(wet.length > dry.length, '雨态静态指令多于晴态');
  assert.ok(snowy.length > dry.length, '雪态静态指令多于晴态');
});

test('scene-weather: 3 个 props 命中选择姿态与动画种类合规，动效相位 0/1 有像素变化', () => {
  assert.deepEqual(
    E.SKY_HORIZON_PROPS.map((p) => p.id),
    ['weatherChime', 'skyLantern', 'rainSaucerPlant']
  );
  assert.deepEqual(
    E.SKY_HORIZON_PROPS.map((p) => p.propAnimKind),
    ['lanternSway', 'starTwinkle', 'plantWiggle']
  );
  E.SKY_HORIZON_PROPS.forEach((prop) => {
    assert.deepEqual(Array.from(prop.allowedModes), ['idle', 'shortBreak']);
    assert.ok(prop.standX >= 4 && prop.standX <= 88);
    assert.ok(prop.x >= 5 && prop.x + prop.width <= 111);
    assert.ok(prop.y >= 11 && prop.y + prop.height <= 28);
    const inactive = collectSkyOps(720, { clear: 1, cloudy: 0, rain: 0, snow: 0 }, false, null, 9.25);
    const phase0 = collectSkyOps(720, { clear: 1, cloudy: 0, rain: 0, snow: 0 }, false, {
      propId: prop.id,
      kind: prop.propAnimKind,
      elapsed: 0.05,
      duration: prop.durationSec,
    }, 9.25);
    const phase1 = collectSkyOps(720, { clear: 1, cloudy: 0, rain: 0, snow: 0 }, false, {
      propId: prop.id,
      kind: prop.propAnimKind,
      elapsed: 0.3,
      duration: prop.durationSec,
    }, 9.25);
    assert.notEqual(
      JSON.stringify(phase0) + JSON.stringify(phase1),
      JSON.stringify(inactive) + JSON.stringify(inactive),
      prop.id + ' 应有可观察微动画变化'
    );
  });
});

test('scene-weather: 网页主窗 drawWebDynamicDesk 自适应宽幅（88/168/320）0 纯黑 / 0 越界 / 保留桌顶 28', () => {
  const widths = [88, 168, 320];
  const weights = { clear: 0.2, cloudy: 0.2, rain: 0.3, snow: 0.3 };
  widths.forEach((w) => {
    const ctx = makeMockCtx();
    const env = E.drawWebDynamicDesk(ctx, w, {
      reducedMotion: false,
      minutesOfDay: 1095,
      weatherWeights: weights,
      particleTime: 8.5,
    });
    assert.ok(env && env.colors, '应返回动态环境供书桌摆件/宠物复用');
    assert.ok(ctx.ops.length > 20);
    ctx.ops.forEach((op) => {
      assert.equal(Number.isInteger(op.x) && Number.isInteger(op.y) && Number.isInteger(op.w) && Number.isInteger(op.h), true);
      assert.ok(op.w > 0 && op.h > 0);
      assert.ok(op.x >= 0 && op.x + op.w <= w, '宽 ' + w + ' 越界 ' + JSON.stringify(op));
      assert.ok(op.y >= 0 && op.y + op.h <= 36, '高越界 ' + JSON.stringify(op));
      assert.match(op.color, HEX);
      assert.notEqual(op.color.toUpperCase(), '#000000');
    });
    // 桌面从 DESK_TOP_Y=28 开始铺色
    assert.ok(ctx.ops.some((op) => op.y === 28 && op.x === 0 && op.w === w), '保留桌顶 28 行');
  });
  // reducedMotion 下与时间解耦
  const a = makeMockCtx();
  const b = makeMockCtx();
  E.drawWebDynamicDesk(a, 168, {
    reducedMotion: true,
    minutesOfDay: 720,
    weatherWeights: { clear: 0, cloudy: 0, rain: 1, snow: 0 },
    particleTime: 0,
  });
  E.drawWebDynamicDesk(b, 168, {
    reducedMotion: true,
    minutesOfDay: 720,
    weatherWeights: { clear: 0, cloudy: 0, rain: 1, snow: 0 },
    particleTime: 37.125,
  });
  assert.deepEqual(a.ops, b.ops);
  assert.ok(a.ops.every((op) => op.color.toUpperCase() !== '#000000'));
});

/* -------------------- 4. 商店目录、120 金币扣费与独立键 timeDemo.backgrounds.v1 -------------------- */

test('scene-weather: 商店场景目录 skyHorizon 120 金币 + 纯扣费（余额不足/重复解锁/不可变/6 键零污染）', () => {
  const catalog = ShopCore.listShopBackgrounds();
  assert.equal(catalog.length, 1);
  assert.equal(catalog[0].id, 'skyHorizon');
  assert.equal(catalog[0].name, '晴雨观景台');
  assert.equal(catalog[0].price, 120);
  assert.equal(catalog[0].priceCoins, 120);
  assert.equal(catalog[0].unlockSource, 'shop');
  assert.ok(Object.isFrozen(ShopCore.BACKGROUND_CATALOG));
  assert.ok(Object.isFrozen(catalog[0].weatherModes));
  assert.deepEqual(Array.from(ShopCore.BACKGROUND_WEATHER_MODES), ['auto', 'clear', 'cloudy', 'rain', 'snow']);
  assert.equal(ShopCore.getShopBackground('unknown'), null);

  // 余额不足（119 币）拒绝且状态引用不变
  const poor = ShopCore.normalizeState({ coins: 119, totalSpent: 5 });
  const poorSnapshot = JSON.stringify(poor);
  const denied = ShopCore.buyBackground(poor, 'skyHorizon', []);
  assert.equal(denied.ok, false);
  assert.equal(denied.reason, 'insufficient-coins');
  assert.equal(denied.shortfall, 1);
  assert.equal(denied.state, poor);
  assert.equal(denied.coinsAfter, 119);
  assert.equal(JSON.stringify(poor), poorSnapshot, '拒绝购买不得改变原状态');

  // 恰好 120 币：扣至 0、totalSpent +120、仍严格精确 6 键、保留运行期 token
  const focused = ShopCore.applyFocusCompletion(ShopCore.createDefaultState(), {
    mode: 'focus',
    token: 'scene-buy-token',
    totalMs: 50 * MINUTE,
  }).state;
  assert.equal(focused.coins, 62);
  const withCoins = ShopCore.normalizeState(Object.assign({}, focused, { coins: 125 }));
  const withRuntime = Object.assign({}, withCoins, { lastRewardToken: 'scene-buy-token' });
  const bought = ShopCore.buyBackground(withRuntime, 'skyHorizon', []);
  assert.equal(bought.ok, true);
  assert.equal(bought.reason, 'ok');
  assert.equal(bought.price, 120);
  assert.equal(bought.coinsBefore, 125);
  assert.equal(bought.coinsAfter, 5);
  assert.equal(bought.backgroundId, 'skyHorizon');
  assert.equal(bought.state.coins, 5);
  assert.equal(bought.state.totalSpent, 120);
  assert.equal(bought.state.totalEarned, 62);
  assert.equal(bought.state.lastRewardToken, 'scene-buy-token');
  // 持久化结构仍精确 6 键（运行期 lastRewardToken 由 serializeState 剔除）
  assert.deepEqual(Object.keys(ShopCore.serializeState(bought.state)), [
    'schemaVersion',
    'coins',
    'inventory',
    'totalEarned',
    'totalSpent',
    'recentRewardTokens',
  ]);
  // 无运行期 token 时返回对象本身也严格 6 键
  const plainBought = ShopCore.buyBackground(withCoins, 'skyHorizon', []);
  assert.equal(plainBought.ok, true);
  assert.deepEqual(Object.keys(plainBought.state), [
    'schemaVersion',
    'coins',
    'inventory',
    'totalEarned',
    'totalSpent',
    'recentRewardTokens',
  ]);
  assert.equal(Object.prototype.hasOwnProperty.call(ShopCore.serializeState(bought.state), 'unlockedBackgrounds'), false);
  // 原状态不可变
  assert.equal(withRuntime.coins, 125);
  assert.equal(withRuntime.totalSpent, withCoins.totalSpent);

  // 重复解锁幂等拒绝
  const dup = ShopCore.buyBackground(bought.state, 'skyHorizon', ['skyHorizon']);
  assert.equal(dup.ok, false);
  assert.equal(dup.reason, 'already-owned');
  assert.equal(dup.state, bought.state);
  assert.equal(dup.coinsAfter, 5);

  // 非法背景 id
  const invalid = ShopCore.buyBackground(bought.state, 'not-a-bg', []);
  assert.equal(invalid.ok, false);
  assert.equal(invalid.reason, 'invalid-background');
  assert.equal(invalid.state, bought.state);
  // 空闲态状态默认 deepEqual 原 6 键零破坏
  assert.deepEqual(ShopCore.createDefaultState(), {
    schemaVersion: 1,
    coins: 0,
    inventory: { strawberryDaifuku: 0, honeyStarCookie: 0, rainbowMacaron: 0, royalBento: 0 },
    totalEarned: 0,
    totalSpent: 0,
    recentRewardTokens: [],
  });
});

test('scene-weather: timeDemo.backgrounds.v1 独立键读写、跨日不归零、坏 JSON/未知 ID/天气模式兜底', () => {
  assert.equal(ShopStorage.BACKGROUND_STORAGE_KEY, BG_KEY);
  assert.equal(ShopStorage.BACKGROUND_STORAGE_KEY === SHOP_KEY, false);
  const storage = new MemoryStorage();
  assert.deepEqual(ShopStorage.loadBackgroundState(storage), {
    schemaVersion: 1,
    unlockedIds: [],
    unlockedBackgrounds: [],
    equippedWebBackgroundId: null,
    weatherMode: 'auto',
  });

  const next = {
    schemaVersion: 1,
    unlockedIds: ['skyHorizon'],
    unlockedBackgrounds: ['skyHorizon'],
    equippedWebBackgroundId: 'skyHorizon',
    weatherMode: 'rain',
  };
  assert.equal(ShopStorage.saveBackgroundState(storage, next), true);
  assert.equal(storage.getItem(SHOP_KEY), null, '不得触碰 timeDemo.shop.v1');
  assert.equal(storage.getItem('timeDemo.pomodoro.v1'), null);
  assert.equal(storage.getItem('timeDemo.pet.v1'), null);
  assert.equal(storage.getItem('timeDemo.bond.v1'), null);
  const loaded = ShopStorage.loadBackgroundState(storage);
  assert.deepEqual(loaded, next);
  const raw = JSON.parse(storage.getItem(BG_KEY));
  assert.deepEqual(Object.keys(raw), [
    'schemaVersion',
    'unlockedIds',
    'unlockedBackgrounds',
    'equippedWebBackgroundId',
    'weatherMode',
  ]);
  assert.equal(Object.prototype.hasOwnProperty.call(raw, 'date'), false, '跨日不归零：不写 date');

  // 兼容旧别名 unlockedBackgrounds 读取
  const legacy = new MemoryStorage({
    [BG_KEY]: JSON.stringify({ schemaVersion: 1, unlockedBackgrounds: ['skyHorizon'] }),
  });
  const legacyLoaded = ShopStorage.loadBackgroundState(legacy);
  assert.deepEqual(legacyLoaded.unlockedIds, ['skyHorizon']);
  assert.equal(legacyLoaded.equippedWebBackgroundId, null);
  assert.equal(legacyLoaded.weatherMode, 'auto');

  // 坏 JSON / 空白 / 非法结构 / 未知 ID / 未解锁却标记 equipped / 非法天气模式
  assert.deepEqual(
    ShopStorage.loadBackgroundState(new MemoryStorage({ [BG_KEY]: '{bad json' })),
    ShopStorage.createDefaultBackgroundState()
  );
  assert.deepEqual(
    ShopStorage.loadBackgroundState(new MemoryStorage({ [BG_KEY]: '   ' })),
    ShopStorage.createDefaultBackgroundState()
  );
  const broken = new MemoryStorage({
    [BG_KEY]: JSON.stringify({
      schemaVersion: 0,
      unlockedIds: ['bogus', 7, 'skyHorizon', 'skyHorizon', null],
      equippedWebBackgroundId: 'bogus',
      weatherMode: 'tornado',
      date: '2025-01-01',
    }),
  });
  const normalized = ShopStorage.loadBackgroundState(broken);
  assert.deepEqual(normalized.unlockedIds, ['skyHorizon']);
  assert.equal(normalized.equippedWebBackgroundId, null);
  assert.equal(normalized.weatherMode, 'auto');
  assert.equal(Object.prototype.hasOwnProperty.call(normalized, 'date'), false);

  // 存储异常零崩溃
  const failGet = new MemoryStorage();
  failGet.failGet = true;
  assert.deepEqual(ShopStorage.loadBackgroundState(failGet), ShopStorage.createDefaultBackgroundState());
  const failSet = new MemoryStorage();
  failSet.failSet = true;
  assert.equal(ShopStorage.saveBackgroundState(failSet, next), false);
  assert.equal(ShopStorage.saveBackgroundState(null, next), false);
  assert.equal(ShopStorage.saveBackgroundState({}, next), false);
  assert.equal(ShopStorage.loadBackgroundState(null).weatherMode, 'auto');
});

test('scene-weather: 双键原子写入——扣费成功后解锁写盘失败必须回滚 shop.v1，不丢币不白嫖', () => {
  const storage = new MemoryStorage();
  const initialShop = ShopCore.normalizeState({ coins: 130 });
  assert.equal(ShopStorage.saveShopState(storage, initialShop), true);
  const shopBeforeRaw = storage.getItem(SHOP_KEY);

  const bought = ShopCore.buyBackground(initialShop, 'skyHorizon', []);
  assert.equal(bought.ok, true);
  const nextBg = {
    schemaVersion: 1,
    unlockedIds: ['skyHorizon'],
    unlockedBackgrounds: ['skyHorizon'],
    equippedWebBackgroundId: 'skyHorizon',
    weatherMode: 'auto',
  };

  // 模拟 background 键写盘失败：shop 扣费后必须回滚
  const partialFail = new MemoryStorage();
  partialFail.map.set(SHOP_KEY, shopBeforeRaw);
  partialFail.failKeys = [BG_KEY];
  const failed = ShopStorage.saveBackgroundPurchaseAtomic(partialFail, initialShop, bought.state, nextBg);
  assert.equal(failed.ok, false);
  assert.equal(failed.reason, 'background-save-failed');
  assert.equal(partialFail.getItem(BG_KEY), null, '解锁未写入');
  assert.equal(JSON.parse(partialFail.getItem(SHOP_KEY)).coins, 130, '金币必须回滚到扣费前');
  assert.equal(JSON.parse(partialFail.getItem(SHOP_KEY)).totalSpent, 0);

  // 成功路径：双键都落盘且 shop.v1 仍精确 6 键
  const okStorage = new MemoryStorage();
  okStorage.map.set(SHOP_KEY, shopBeforeRaw);
  const okResult = ShopStorage.saveBackgroundPurchaseAtomic(okStorage, initialShop, bought.state, nextBg);
  assert.equal(okResult.ok, true);
  assert.equal(okResult.persisted, true);
  const savedShop = JSON.parse(okStorage.getItem(SHOP_KEY));
  assert.equal(savedShop.coins, 10);
  assert.equal(savedShop.totalSpent, 120);
  assert.deepEqual(Object.keys(savedShop), [
    'schemaVersion',
    'coins',
    'inventory',
    'totalEarned',
    'totalSpent',
    'recentRewardTokens',
  ]);
  assert.deepEqual(okStorage.setLog, [SHOP_KEY, BG_KEY]);
  assert.deepEqual(ShopStorage.loadBackgroundState(okStorage).unlockedIds, ['skyHorizon']);
  // 购买后原 shop.v1 仍是可被既有 205 条契约正常解析的 6 键结构
  assert.equal(ShopCore.normalizeState(savedShop).coins, 10);
  assert.equal(ShopCore.normalizeState(savedShop).totalSpent, 120);

  // 无 storage 环境：best-effort 成功（内存态可用）
  const noStorage = ShopStorage.saveBackgroundPurchaseAtomic(null, initialShop, bought.state, nextBg);
  assert.equal(noStorage.ok, true);
  assert.equal(noStorage.persisted, false);
});

test('scene-weather: 无 DOM 视图层安全冒烟（getView 暴露背景解锁/天气字段且不污染既有字段）', () => {
  assert.equal(typeof document, 'undefined');
  const view = ShopView.getView('cat');
  assert.equal(view.coins, 0);
  assert.equal(view.treatCatalog.length, 4);
  assert.deepEqual(view.unlockedBackgrounds, []);
  assert.equal(view.equippedWebBackgroundId, null);
  assert.equal(view.weatherMode, 'auto');
  assert.equal(view.backgroundCatalog.length, 1);
  assert.equal(view.backgroundCatalog[0].id, 'skyHorizon');
  assert.equal(view.backgroundCatalog[0].price, 120);
  assert.equal(ShopView.openShop(), false);
});
