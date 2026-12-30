'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const Standby = require('../src/standby-mode.js');
const PetPixels = require('../src/pet-pixels.js');
const Core = require('../src/timer-core.js');

const ROOT = path.resolve(__dirname, '..');
const STANDBY_KEY = 'timeDemo.standby.v1';
const IPHONE_17_5_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const IPHONE_18_4_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.4 Mobile/15E148 Safari/604.1';
const IPHONE_18_5_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';

/* -------------------- 通用测试辅助 -------------------- */

class MemoryStorage {
  constructor(seed) {
    this.map = new Map(Object.entries(seed || {}));
    this.failGet = false;
    this.failSet = false;
  }

  getItem(key) {
    if (this.failGet) throw new Error('get blocked');
    return this.map.has(key) ? this.map.get(key) : null;
  }

  setItem(key, value) {
    if (this.failSet) throw new Error('set blocked');
    this.map.set(key, String(value));
  }

  removeItem(key) {
    this.map.delete(key);
  }

  keys() {
    return Array.from(this.map.keys());
  }
}

function createFakeTimers() {
  let nextId = 1;
  const timers = new Map();
  return {
    setTimeout: function (fn, ms) {
      const id = nextId++;
      timers.set(id, { fn: fn, ms: ms });
      return id;
    },
    clearTimeout: function (id) {
      timers.delete(id);
    },
    fire: function (id) {
      const entry = timers.get(id);
      if (!entry) return false;
      timers.delete(id);
      entry.fn();
      return true;
    },
    fireAll: function () {
      const entries = Array.from(timers.entries());
      timers.clear();
      entries.forEach(function (pair) {
        pair[1].fn();
      });
    },
    count: function () {
      return timers.size;
    },
    delays: function () {
      return Array.from(timers.values()).map(function (entry) {
        return entry.ms;
      });
    },
  };
}

function createFakeSentinel() {
  return {
    released: false,
    releasedListeners: [],
    addEventListener: function (type, fn) {
      if (type === 'release') this.releasedListeners.push(fn);
    },
    fireRelease: function () {
      const list = this.releasedListeners.slice();
      this.releasedListeners = [];
      this.released = true;
      list.forEach(function (fn) {
        fn();
      });
    },
    release: function () {
      this.released = true;
      const list = this.releasedListeners.slice();
      this.releasedListeners = [];
      list.forEach(function (fn) {
        fn();
      });
      return Promise.resolve();
    },
  };
}

function createDeferred() {
  let resolve;
  let reject;
  const promise = new Promise(function (res, rej) {
    resolve = res;
    reject = rej;
  });
  return { promise: promise, resolve: resolve, reject: reject };
}

function createFakeWakeNavigator(impl) {
  const calls = [];
  return {
    calls: calls,
    navigator: {
      wakeLock: {
        request: function (type) {
          calls.push(type);
          return impl(calls.length, type);
        },
      },
    },
  };
}

function createFakeDocument(initialVisibility) {
  const listeners = { visibilitychange: [] };
  return {
    visibilityState: initialVisibility || 'visible',
    listeners: listeners,
    addEventListener: function (type, fn) {
      if (!listeners[type]) listeners[type] = [];
      listeners[type].push(fn);
    },
    removeEventListener: function (type, fn) {
      if (!listeners[type]) return;
      listeners[type] = listeners[type].filter(function (item) {
        return item !== fn;
      });
    },
    setVisibility: function (next) {
      this.visibilityState = next;
      const list = listeners.visibilitychange.slice();
      list.forEach(function (fn) {
        fn();
      });
    },
  };
}

function flushMicrotasks() {
  return new Promise(function (resolve) {
    setImmediate(resolve);
  });
}

/* -------------------- 1. UMD 与纯核心常量 -------------------- */

test('standby: UMD 导出、冻结常量与 Node 无 DOM 安全 API', () => {
  assert.equal(typeof Standby, 'object');
  assert.equal(globalThis.PomodoroStandby, Standby);
  assert.equal(Standby.STANDBY_STORAGE_KEY, 'timeDemo.standby.v1');
  assert.equal(Standby.SCHEMA_VERSION, 1);
  assert.deepEqual(Array.from(Standby.THEMES), ['night', 'cream']);
  assert.equal(Standby.DEFAULT_THEME, 'night');
  assert.equal(Standby.DRIFT_INTERVAL_MS, 60000);
  assert.equal(Standby.CONTROLS_AUTO_HIDE_MS, 4000);
  assert.equal(Standby.SKIP_CONFIRM_TIMEOUT_MS, 5000);
  assert.deepEqual(Array.from(Standby.WAKE_LOCK_STATES), [
    'unsupported',
    'idle',
    'requesting',
    'active',
    'released',
    'denied',
  ]);
  assert.equal(Object.isFrozen(Standby.THEMES), true);
  assert.equal(Object.isFrozen(Standby.DRIFT_POINTS), true);
  assert.equal(Object.isFrozen(Standby.NIGHT_DESK_THEMES), true);
  assert.equal(Standby.DRIFT_POINTS.length, 9);
  Standby.DRIFT_POINTS.forEach(function (pt) {
    assert.ok(Math.abs(pt[0]) <= 2 && Math.abs(pt[1]) <= 2, 'drift point within ±2: ' + pt);
  });

  // 纯函数全部存在
  [
    'normalizeStandbyPreferences',
    'loadStandbyPreferences',
    'saveStandbyPreferences',
    'resolveStandbyEntryVisibility',
    'formatStandbyTime',
    'computeDriftOffset',
    'computeStandbyLayout',
    'parseIosVersion',
    'isAffectedIosStandalone',
    'resolveWakeLockHint',
    'createWakeLockController',
    'deriveStandbyViewModel',
    'createStandbyController',
  ].forEach(function (name) {
    assert.equal(typeof Standby[name], 'function', '缺少导出：' + name);
  });

  // Node 无 DOM 只读安全 API，不触碰 document/window
  assert.equal(Standby.init(), false);
  assert.equal(Standby.open(), false);
  assert.equal(Standby.close(), false);
  assert.equal(Standby.isOpen(), false);
  assert.deepEqual(Standby.getPreferences(), { schemaVersion: 1, theme: 'night' });
  const wakeState = Standby.getWakeLockState();
  assert.equal(wakeState.status, 'unsupported');
  assert.equal(wakeState.supported, false);
});

test('standby: NIGHT_DESK_THEMES 每态 14 键与既有三态同源，严禁纯黑', () => {
  ['focus', 'shortBreak', 'longBreak'].forEach(function (mode) {
    const night = Standby.NIGHT_DESK_THEMES[mode];
    const cream = PetPixels.DESK_THEMES[mode];
    assert.ok(night, '缺少夜间主题：' + mode);
    assert.ok(cream, '缺少奶油主题：' + mode);
    assert.equal(Object.isFrozen(night), true);
    assert.deepEqual(Object.keys(night).sort(), Object.keys(cream).sort());
    assert.equal(Object.keys(night).length, 14);
    Object.values(night).forEach(function (value) {
      assert.equal(typeof value, 'string');
      assert.ok(!/^#000000$/i.test(value), '禁止纯黑：' + value);
      assert.ok(!/^rgba?\(\s*0\s*,\s*0\s*,\s*0\b/i.test(value), '禁止纯黑 rgba：' + value);
      assert.ok(
        /^#[0-9A-Fa-f]{6}$/.test(value) || /^rgba\(\d+, \d+, \d+, [0-9.]+\)$/.test(value),
        '非法颜色：' + value
      );
    });
  });
  Object.values(Standby.NIGHT_THEME_COLORS).forEach(function (value) {
    assert.ok(/^#[0-9A-Fa-f]{6}$/.test(value) && !/^#000000$/i.test(value));
  });
});

/* -------------------- 2. 偏好持久化 timeDemo.standby.v1 -------------------- */

test('standby: timeDemo.standby.v1 默认值、往返读写与坏数据兜底', () => {
  const empty = new MemoryStorage();
  assert.deepEqual(Standby.loadStandbyPreferences(empty), { schemaVersion: 1, theme: 'night' });
  assert.deepEqual(Standby.normalizeStandbyPreferences(null), { schemaVersion: 1, theme: 'night' });
  assert.deepEqual(Standby.normalizeStandbyPreferences('junk'), { schemaVersion: 1, theme: 'night' });
  assert.deepEqual(Standby.normalizeStandbyPreferences({ theme: 'weird' }), {
    schemaVersion: 1,
    theme: 'night',
  });
  assert.deepEqual(Standby.normalizeStandbyPreferences({ theme: 'cream', date: '2026-01-01' }), {
    schemaVersion: 1,
    theme: 'cream',
  });

  assert.equal(Standby.saveStandbyPreferences(empty, { theme: 'cream' }), true);
  assert.equal(empty.getItem(STANDBY_KEY), '{"schemaVersion":1,"theme":"cream"}');
  const raw = JSON.parse(empty.getItem(STANDBY_KEY));
  assert.equal(Object.prototype.hasOwnProperty.call(raw, 'date'), false);
  assert.deepEqual(Array.from(empty.keys()), [STANDBY_KEY]);
  assert.deepEqual(Standby.loadStandbyPreferences(empty), { schemaVersion: 1, theme: 'cream' });

  // 非法 theme 写入时归一化
  Standby.saveStandbyPreferences(empty, { theme: 'alien' });
  assert.deepEqual(Standby.loadStandbyPreferences(empty), { schemaVersion: 1, theme: 'night' });

  // 坏 JSON / 空串 / 非对象结构
  const corrupt = new MemoryStorage({ [STANDBY_KEY]: '{bad json' });
  assert.deepEqual(Standby.loadStandbyPreferences(corrupt), { schemaVersion: 1, theme: 'night' });
  const blank = new MemoryStorage({ [STANDBY_KEY]: '   ' });
  assert.deepEqual(Standby.loadStandbyPreferences(blank), { schemaVersion: 1, theme: 'night' });
  const arrayJson = new MemoryStorage({ [STANDBY_KEY]: '["night"]' });
  assert.deepEqual(Standby.loadStandbyPreferences(arrayJson), { schemaVersion: 1, theme: 'night' });

  // 不触碰既有存储键
  const seeded = new MemoryStorage({
    'timeDemo.pomodoro.v1': '{"schemaVersion":1}',
    'timeDemo.pet.v1': '{"schemaVersion":1,"species":"dog"}',
    'timeDemo.bond.v1': '{"schemaVersion":1,"treats":2}',
  });
  Standby.saveStandbyPreferences(seeded, { theme: 'cream' });
  assert.equal(seeded.getItem('timeDemo.pomodoro.v1'), '{"schemaVersion":1}');
  assert.equal(seeded.getItem('timeDemo.pet.v1'), '{"schemaVersion":1,"species":"dog"}');
  assert.equal(seeded.getItem('timeDemo.bond.v1'), '{"schemaVersion":1,"treats":2}');
  assert.equal(seeded.keys().length, 4);
});

test('standby: 存储异常/缺失/写入失败均安全降级', () => {
  const blocked = new MemoryStorage({ [STANDBY_KEY]: '{"schemaVersion":1,"theme":"cream"}' });
  blocked.failGet = true;
  assert.deepEqual(Standby.loadStandbyPreferences(blocked), { schemaVersion: 1, theme: 'night' });
  blocked.failSet = true;
  assert.equal(Standby.saveStandbyPreferences(blocked, { theme: 'cream' }), false);
  assert.deepEqual(Standby.loadStandbyPreferences(null), { schemaVersion: 1, theme: 'night' });
  assert.equal(Standby.saveStandbyPreferences(null, { theme: 'cream' }), false);
  assert.deepEqual(Standby.loadStandbyPreferences({}), { schemaVersion: 1, theme: 'night' });
  assert.equal(Standby.saveStandbyPreferences({}, { theme: 'cream' }), false);
});

/* -------------------- 3. 入口显隐（Tauri 原生壳自动隐藏） -------------------- */

test('standby: Tauri 原生壳隐藏入口、普通移动/桌面/file:// 显示', () => {
  assert.deepEqual(Standby.resolveStandbyEntryVisibility({ isNative: true }), {
    visible: false,
    reason: 'native-desktop',
  });
  assert.equal(
    Standby.resolveStandbyEntryVisibility({ isNative: true }, { hideInNative: false }).visible,
    true
  );
  assert.deepEqual(Standby.resolveStandbyEntryVisibility({ isNative: false, isMobile: true }), {
    visible: true,
    reason: 'ok',
  });
  assert.equal(Standby.resolveStandbyEntryVisibility({ isFile: true, isMobile: false }).visible, true);
  assert.equal(Standby.resolveStandbyEntryVisibility(null).visible, true);
});

/* -------------------- 4. 时间格式化与防烧屏偏移 -------------------- */

test('standby: formatStandbyTime 与 PomodoroCore.formatTime 逐项一致', () => {
  const samples = [0, 1, 500, 999, 1000, 1499, 1500, 59000, 60000, 61000, 1500000, 5400000, -100, NaN, Infinity, undefined, null];
  samples.forEach(function (ms) {
    assert.equal(
      Standby.formatStandbyTime(ms),
      Core.formatTime(ms),
      'format 不一致：' + String(ms)
    );
  });
  assert.equal(Standby.formatStandbyTime(0), '00:00');
  assert.equal(Standby.formatStandbyTime(999), '00:01');
  assert.equal(Standby.formatStandbyTime(1500000), '25:00');
  assert.equal(Standby.formatStandbyTime(5400000), '90:00');
});

test('standby: computeDriftOffset 9 点循环确定性、±2px 上界与 reducedMotion 固定 0,0', () => {
  const expected = [
    [0, 0],
    [1, 1],
    [2, 0],
    [1, -1],
    [0, -2],
    [-1, -1],
    [-2, 0],
    [-1, 1],
    [0, 2],
  ];
  for (let i = 0; i < 9; i += 1) {
    const offset = Standby.computeDriftOffset(i, {});
    assert.deepEqual([offset.x, offset.y], expected[i]);
    assert.deepEqual([offset.x, offset.y], expected[i % 9]);
  }
  assert.deepEqual(Standby.computeDriftOffset(9, {}), { x: 0, y: 0 });
  assert.deepEqual(Standby.computeDriftOffset(-1, {}), { x: 0, y: 2 });
  assert.deepEqual(Standby.computeDriftOffset(NaN, {}), { x: 0, y: 0 });
  assert.deepEqual(Standby.computeDriftOffset('x', {}), { x: 0, y: 0 });
  for (let i = 0; i < 18; i += 1) {
    assert.deepEqual(Standby.computeDriftOffset(i, { reducedMotion: true }), { x: 0, y: 0 });
  }
});

/* -------------------- 5. 横竖屏布局计算 -------------------- */

test('standby: computeStandbyLayout 覆盖 7 个目标视口且舞台/字体合法', () => {
  const p359 = Standby.computeStandbyLayout({ width: 359, height: 667 });
  assert.equal(p359.orientation, 'portrait');
  assert.equal(p359.dualColumn, false);
  assert.equal(p359.compact, true);
  assert.equal(p359.stage.logicalWidth, 120);
  assert.equal(p359.stage.frameWidth, 323);
  assert.equal(p359.stage.canvasCssWidth, 309);
  assert.equal(p359.stage.cssHeight, 92.7);
  assert.equal(p359.stage.pixelScale, 5);
  assert.equal(p359.stage.canvasWidth, 600);
  assert.equal(p359.stage.canvasHeight, 180);
  assert.ok(Math.abs(p359.clockFontPx - 68.21) < 0.02);

  const p375 = Standby.computeStandbyLayout({ width: 375, height: 667 });
  assert.equal(p375.orientation, 'portrait');
  assert.equal(p375.stage.frameWidth, 328);
  assert.equal(p375.stage.canvasCssWidth, 314);
  assert.equal(p375.stage.cssHeight, 94.2);
  assert.ok(Math.abs(p375.clockFontPx - 71.25) < 0.02);

  const p375tall = Standby.computeStandbyLayout({ width: 375, height: 812 });
  assert.equal(p375tall.orientation, 'portrait');
  assert.equal(p375tall.compact, false);
  assert.equal(p375tall.stage.frameWidth, 328);
  assert.equal(p375tall.stage.canvasCssWidth, 310);
  assert.equal(p375tall.stage.cssHeight, 93);
  assert.ok(Math.abs(p375tall.clockFontPx - 71.25) < 0.02);

  const l667 = Standby.computeStandbyLayout({ width: 667, height: 375 });
  assert.equal(l667.orientation, 'landscape');
  assert.equal(l667.dualColumn, true);
  assert.equal(l667.stage.logicalWidth, 96);
  assert.equal(l667.stage.frameWidth, 274);
  assert.equal(l667.stage.canvasCssWidth, 256);
  assert.equal(l667.stage.cssHeight, 96);
  assert.equal(l667.stage.pixelScale, 5);
  assert.equal(l667.stage.canvasWidth, 480);
  assert.equal(l667.stage.canvasHeight, 180);
  assert.ok(Math.abs(l667.clockFontPx - 93.38) < 0.02);

  const l812 = Standby.computeStandbyLayout({ width: 812, height: 375 });
  assert.equal(l812.orientation, 'landscape');
  assert.equal(l812.dualColumn, true);
  assert.equal(l812.stage.logicalWidth, 96);
  assert.equal(l812.stage.frameWidth, 336);
  assert.equal(l812.stage.canvasCssWidth, 318);
  assert.equal(l812.stage.cssHeight, 119.25);
  assert.equal(l812.stage.pixelScale, 7);
  assert.equal(l812.stage.canvasWidth, 672);
  assert.equal(l812.stage.canvasHeight, 252);
  assert.ok(Math.abs(l812.clockFontPx - 93.75) < 0.02);

  const l844 = Standby.computeStandbyLayout({ width: 844, height: 390 });
  assert.equal(l844.stage.frameWidth, 336);
  assert.equal(l844.clockFontPx, 96);

  const d1280 = Standby.computeStandbyLayout({ width: 1280, height: 800 });
  assert.equal(d1280.orientation, 'landscape');
  assert.equal(d1280.dualColumn, true);
  assert.equal(d1280.stage.frameWidth, 336);
  assert.equal(d1280.clockFontPx, 116);

  const d1280short = Standby.computeStandbyLayout({ width: 1280, height: 720 });
  assert.equal(d1280short.clockFontPx, 116);

  // 所有目标视口：逻辑舞台宽 ∈ [88, 180]、画布整数倍、无负尺寸
  [p359, p375, p375tall, l667, l812, l844, d1280].forEach(function (layout) {
    assert.ok(layout.stage.logicalWidth >= 88 && layout.stage.logicalWidth <= 180);
    assert.ok(layout.stage.frameWidth > 0 && layout.stage.cssHeight > 0);
    assert.ok(layout.stage.pixelScale >= 2);
    assert.ok(Number.isInteger(layout.stage.canvasWidth));
    assert.ok(Number.isInteger(layout.stage.canvasHeight));
    assert.ok(layout.clockFontPx > 0);
    assert.ok(layout.contentWidth > 0 && layout.contentHeight > 0);
    assert.equal(layout.controls.autoHideMs, 4000);
    assert.equal(layout.controls.skipConfirmMs, 5000);
  });
});

test('standby: computeStandbyLayout 注入 safe-area 后仍不越界', () => {
  const portrait = Standby.computeStandbyLayout(
    { width: 375, height: 812 },
    { safeArea: { top: 59, right: 0, bottom: 34, left: 0 } }
  );
  assert.equal(portrait.orientation, 'portrait');
  assert.ok(portrait.contentWidth > 0);
  assert.ok(portrait.contentHeight > 0);
  assert.ok(portrait.stage.frameWidth <= portrait.contentWidth);
  assert.ok(portrait.stage.frameWidth <= 328);

  const landscape = Standby.computeStandbyLayout(
    { width: 812, height: 375 },
    { safeArea: { top: 0, right: 59, bottom: 21, left: 59 } }
  );
  assert.equal(landscape.dualColumn, true);
  assert.ok(landscape.stage.frameWidth < 336);
  assert.ok(landscape.stage.frameWidth > 200);
  assert.ok(landscape.stage.frameWidth <= landscape.contentWidth);
  assert.ok(landscape.contentHeight > 0);
  assert.equal(landscape.stage.logicalWidth, 96);
  assert.equal(landscape.stage.pixelScale >= 2, true);
});

test('standby: computeStandbyLayout 非法入参兜底', () => {
  const fallback = Standby.computeStandbyLayout(null);
  assert.equal(fallback.width, 375);
  assert.equal(fallback.height, 812);
  assert.equal(fallback.orientation, 'portrait');
  const narrowLandscape = Standby.computeStandbyLayout({ width: 480, height: 320 });
  assert.equal(narrowLandscape.orientation, 'landscape');
  assert.equal(narrowLandscape.dualColumn, false);
  assert.equal(narrowLandscape.stage.logicalWidth, 120);
  assert.ok(narrowLandscape.clockFontPx >= 44);
});

/* -------------------- 6. Wake Lock 状态机与提示 -------------------- */

test('standby: Wake Lock 缺少 API 或非安全上下文 -> unsupported 且不调用 request', async () => {
  let called = 0;
  const navOnly = {
    navigator: {
      wakeLock: {
        request: function () {
          called += 1;
          return Promise.resolve(createFakeSentinel());
        },
      },
    },
  };
  const insecure = Standby.createWakeLockController({
    navigator: navOnly.navigator,
    document: createFakeDocument('visible'),
    isSecureContext: false,
  });
  assert.equal(insecure.getState().status, 'unsupported');
  const state1 = await insecure.acquire();
  assert.equal(state1.status, 'unsupported');
  assert.equal(called, 0);

  const missing = Standby.createWakeLockController({
    navigator: {},
    document: createFakeDocument('visible'),
    isSecureContext: true,
  });
  assert.equal(missing.getState().status, 'unsupported');
  assert.equal((await missing.acquire()).status, 'unsupported');
});

test('standby: Wake Lock 申请成功 -> active，release 事件 -> released，退出释放 -> idle', async () => {
  const sentinel = createFakeSentinel();
  const fake = createFakeWakeNavigator(function () {
    return Promise.resolve(sentinel);
  });
  const states = [];
  const controller = Standby.createWakeLockController({
    navigator: fake.navigator,
    document: createFakeDocument('visible'),
    isSecureContext: true,
    onStateChange: function (state) {
      states.push(state.status);
    },
  });
  assert.equal(controller.getState().status, 'idle');
  const acquired = await controller.acquire();
  assert.equal(acquired.status, 'active');
  assert.equal(acquired.sentinelActive, true);
  assert.deepEqual(fake.calls, ['screen']);
  assert.ok(states.indexOf('requesting') !== -1 && states.indexOf('active') !== -1);

  sentinel.fireRelease();
  assert.equal(controller.getState().status, 'released');

  controller.release();
  assert.equal(controller.getState().status, 'idle');
  assert.equal(controller.getState().wanted, false);

  // 再次申请复用同一状态机
  const second = createFakeSentinel();
  const fake2 = createFakeWakeNavigator(function () {
    return Promise.resolve(second);
  });
  const controller2 = Standby.createWakeLockController({
    navigator: fake2.navigator,
    document: createFakeDocument('visible'),
    isSecureContext: true,
  });
  await controller2.acquire();
  assert.equal(controller2.getState().status, 'active');
  controller2.release();
  assert.equal(second.released, true);
  assert.equal(controller2.getState().status, 'idle');
});

test('standby: Wake Lock 拒绝 NotAllowedError -> denied 可重试；SecurityError -> unsupported', async () => {
  const denied = createFakeWakeNavigator(function () {
    const error = new Error('Permission was denied');
    error.name = 'NotAllowedError';
    return Promise.reject(error);
  });
  const controller = Standby.createWakeLockController({
    navigator: denied.navigator,
    document: createFakeDocument('visible'),
    isSecureContext: true,
  });
  const deniedState = await controller.acquire();
  assert.equal(deniedState.status, 'denied');
  assert.equal(deniedState.lastError.name, 'NotAllowedError');
  assert.equal(deniedState.supported, true);

  const retryNav = createFakeWakeNavigator(function () {
    return Promise.reject(Object.assign(new Error('blocked'), { name: 'SecurityError' }));
  });
  const controller2 = Standby.createWakeLockController({
    navigator: retryNav.navigator,
    document: createFakeDocument('visible'),
    isSecureContext: true,
  });
  const securityState = await controller2.acquire();
  assert.equal(securityState.status, 'unsupported');

  // request 同步抛错也必须兜底
  const throwing = Standby.createWakeLockController({
    navigator: {
      wakeLock: {
        request: function () {
          throw new Error('sync boom');
        },
      },
    },
    document: createFakeDocument('visible'),
    isSecureContext: true,
  });
  const thrownState = await throwing.acquire();
  assert.equal(thrownState.status, 'denied');
  assert.equal(thrownState.lastError.message, 'sync boom');
});

test('standby: Wake Lock single-flight 并发请求只发一次', async () => {
  const deferred = createDeferred();
  const sentinel = createFakeSentinel();
  const fake = createFakeWakeNavigator(function () {
    return deferred.promise;
  });
  const controller = Standby.createWakeLockController({
    navigator: fake.navigator,
    document: createFakeDocument('visible'),
    isSecureContext: true,
  });
  const p1 = controller.acquire();
  const p2 = controller.acquire();
  assert.equal(fake.calls.length, 1);
  assert.equal(controller.getState().status, 'requesting');
  deferred.resolve(sentinel);
  const [s1, s2] = await Promise.all([p1, p2]);
  assert.equal(s1.status, 'active');
  assert.equal(s2.status, 'active');
  assert.equal(fake.calls.length, 1);
});

test('standby: Wake Lock generation token：open 后快速 close，迟到 resolve 立即 release 且保持 idle', async () => {
  const deferred = createDeferred();
  const sentinel = createFakeSentinel();
  const fake = createFakeWakeNavigator(function () {
    return deferred.promise;
  });
  const controller = Standby.createWakeLockController({
    navigator: fake.navigator,
    document: createFakeDocument('visible'),
    isSecureContext: true,
  });
  const pending = controller.acquire();
  assert.equal(controller.getState().status, 'requesting');
  controller.release();
  assert.equal(controller.getState().status, 'idle');
  deferred.resolve(sentinel);
  await pending;
  await flushMicrotasks();
  assert.equal(sentinel.released, true);
  assert.equal(controller.getState().status, 'idle');
  assert.equal(controller.getState().sentinelActive, false);
});

test('standby: Wake Lock visibilitychange 回前台幂等重申请且不超过 2 次上限', async () => {
  const doc = createFakeDocument('visible');
  const sentinel = createFakeSentinel();
  let calls = 0;
  const fake = createFakeWakeNavigator(function () {
    calls += 1;
    if (calls === 1) return Promise.resolve(sentinel);
    const error = new Error('denied');
    error.name = 'NotAllowedError';
    return Promise.reject(error);
  });
  const controller = Standby.createWakeLockController({
    navigator: fake.navigator,
    document: doc,
    isSecureContext: true,
    maxRetries: 2,
  });
  await controller.acquire();
  assert.equal(calls, 1);
  assert.equal(controller.getState().status, 'active');

  // 切后台：浏览器自动释放 sentinel，触发 release 事件
  doc.setVisibility('hidden');
  sentinel.fireRelease();
  assert.equal(controller.getState().status, 'released');

  // 回到前台：第 1 次自动重试（被拒绝 -> denied）
  doc.setVisibility('visible');
  await flushMicrotasks();
  assert.equal(calls, 2);
  assert.equal(controller.getState().status, 'denied');
  assert.equal(controller.getState().retries, 1);

  // 再次回到前台：第 2 次自动重试
  doc.setVisibility('visible');
  await flushMicrotasks();
  assert.equal(calls, 3);
  assert.equal(controller.getState().retries, 2);

  // 达到 2 次重试上限后不再重试
  doc.setVisibility('visible');
  await flushMicrotasks();
  assert.equal(calls, 3);

  // 手动 retry 重置计数并允许再次尝试
  const manualPromise = controller.retry();
  await flushMicrotasks();
  await manualPromise;
  assert.equal(calls, 4);
  assert.equal(controller.getState().retries, 0);
});

test('standby: Wake Lock destroy 释放 sentinel 并移除 visibilitychange 监听', async () => {
  const doc = createFakeDocument('visible');
  const sentinel = createFakeSentinel();
  const fake = createFakeWakeNavigator(function () {
    return Promise.resolve(sentinel);
  });
  const controller = Standby.createWakeLockController({
    navigator: fake.navigator,
    document: doc,
    isSecureContext: true,
  });
  await controller.acquire();
  assert.equal(doc.listeners.visibilitychange.length, 1);
  controller.destroy();
  assert.equal(doc.listeners.visibilitychange.length, 0);
  assert.equal(sentinel.released, true);
  assert.equal(controller.getState().status, 'idle');
});

test('standby: iOS 版本解析与 16.4–18.3 standalone 提示边界', () => {
  assert.deepEqual(Standby.parseIosVersion(IPHONE_17_5_UA), { major: 17, minor: 5 });
  assert.deepEqual(Standby.parseIosVersion(IPHONE_18_4_UA), { major: 18, minor: 4 });
  assert.equal(Standby.parseIosVersion('Mozilla/5.0 (Windows NT 10.0)'), null);
  assert.equal(Standby.parseIosVersion(null), null);

  const affected = { isIos: true, isStandalone: true, userAgent: IPHONE_17_5_UA };
  assert.equal(Standby.isAffectedIosStandalone(affected), true);
  assert.equal(Standby.isAffectedIosStandalone({ isIos: true, isStandalone: false, userAgent: IPHONE_17_5_UA }), false);
  assert.equal(Standby.isAffectedIosStandalone({ isIos: true, isStandalone: true, userAgent: IPHONE_18_4_UA }), false);
  assert.equal(Standby.isAffectedIosStandalone({ isIos: true, isStandalone: true, userAgent: IPHONE_18_5_UA }), false);
  assert.equal(Standby.isAffectedIosStandalone(null), false);

  const iosDenied = Standby.resolveWakeLockHint('denied', { platform: affected });
  assert.equal(iosDenied.degraded, true);
  assert.equal(iosDenied.canRetry, true);
  assert.ok(iosDenied.text.includes('18.4+'));
  assert.ok(iosDenied.text.includes('Safari'));

  const normalDenied = Standby.resolveWakeLockHint('denied', {
    platform: { isIos: true, isStandalone: true, userAgent: IPHONE_18_4_UA },
  });
  assert.equal(normalDenied.text, '当前浏览器暂不支持常亮锁定，建议调长系统自动锁屏时间');
  assert.equal(normalDenied.canRetry, true);

  const unsupported = Standby.resolveWakeLockHint('unsupported', {});
  assert.equal(unsupported.degraded, true);
  assert.equal(unsupported.canRetry, false);

  const active = Standby.resolveWakeLockHint('active', {});
  assert.deepEqual(active, { text: '防息屏已开启', degraded: false, canRetry: false });
  assert.equal(Standby.resolveWakeLockHint('requesting', {}).degraded, false);
  assert.equal(Standby.resolveWakeLockHint('released', {}).canRetry, true);
  assert.equal(Standby.resolveWakeLockHint('idle', {}).degraded, false);
});

/* -------------------- 7. 视图模型与计时保护 -------------------- */

test('standby: deriveStandbyViewModel 三态文案、进度、主按钮与完成态闭环', () => {
  const running = Standby.deriveStandbyViewModel({
    timer: {
      mode: 'focus',
      status: 'running',
      remainingMs: 18 * 60 * 1000 + 42000,
      totalMs: 25 * 60 * 1000,
      cycleCount: 1,
      primary: { kind: 'pause', label: '暂停', next: null },
    },
    pet: { species: 'dog' },
    wakeLock: { status: 'active' },
    theme: 'night',
  });
  assert.equal(running.phaseText, '专注中 · 第 2 个番茄');
  assert.equal(running.timeText, '18:42');
  assert.equal(running.primaryLabel, '暂停');
  assert.equal(running.primaryKind, 'pause');
  assert.equal(running.progressPct, 25);
  assert.equal(running.dockMode, 'normal');
  assert.equal(running.forceDockVisible, false);
  assert.equal(running.canSkip, true);
  assert.equal(running.wakeText, '防息屏已开启');
  assert.equal(running.wakeDegraded, false);
  assert.equal(running.species, 'dog');
  assert.ok(running.petCaption.includes('小狗'));
  assert.ok(running.petCaption.includes('安静陪读中'));

  const idle = Standby.deriveStandbyViewModel({
    timer: { mode: 'focus', status: 'idle', remainingMs: 1500000, totalMs: 1500000, cycleCount: 0 },
    pet: { species: 'cat' },
  });
  assert.equal(idle.phaseText, '准备专注 · 第 1 个番茄');
  assert.equal(idle.timeText, '25:00');
  assert.equal(idle.progressPct, 2);
  assert.equal(idle.primaryLabel, '开始专注');
  assert.equal(idle.primaryKind, 'start');
  assert.equal(idle.forceDockVisible, true);
  assert.equal(idle.dockMode, 'normal');

  const paused = Standby.deriveStandbyViewModel({
    timer: {
      mode: 'shortBreak',
      status: 'paused',
      remainingMs: 4 * 60 * 1000,
      totalMs: 5 * 60 * 1000,
      cycleCount: 2,
      primary: { kind: 'resume', label: '继续' },
    },
    pet: { species: 'redPanda' },
  });
  assert.equal(paused.phaseText, '短休息 · 已暂停');
  assert.equal(paused.primaryLabel, '继续');
  assert.equal(paused.forceDockVisible, true);
  assert.ok(paused.petCaption.includes('小熊猫'));

  const completed = Standby.deriveStandbyViewModel({
    timer: {
      mode: 'focus',
      status: 'completed',
      remainingMs: 0,
      totalMs: 1500000,
      cycleCount: 3,
      primary: { kind: 'next', label: '开始短休息', next: 'shortBreak' },
    },
    pet: { species: 'penguin' },
    theme: 'cream',
  });
  assert.equal(completed.phaseText, '专注完成 · 第 3 个番茄');
  assert.equal(completed.completionCopy, '专注完成，休息一下吧');
  assert.equal(completed.dockMode, 'completed');
  assert.equal(completed.canSkip, false);
  assert.equal(completed.forceDockVisible, true);
  assert.equal(completed.primaryLabel, '开始短休息');
  assert.equal(completed.progressPct, 100);
  assert.equal(completed.theme, 'cream');
  assert.ok(completed.petCaption.includes('正在为你庆祝'));

  // 无 primary 时兜底：第 4 个番茄完成推荐长休息
  const completed4 = Standby.deriveStandbyViewModel({
    timer: { mode: 'focus', status: 'completed', remainingMs: 0, totalMs: 1500000, cycleCount: 4 },
    pet: { species: 'cat' },
  });
  assert.equal(completed4.phaseText, '专注完成 · 第 4 个番茄');
  assert.equal(completed4.primaryLabel, '开始长休息');
  assert.equal(completed4.primaryNext, 'longBreak');

  const breakCompleted = Standby.deriveStandbyViewModel({
    timer: { mode: 'shortBreak', status: 'completed', remainingMs: 0, totalMs: 300000, cycleCount: 2 },
    pet: { species: 'cat' },
  });
  assert.equal(breakCompleted.phaseText, '短休息完成');
  assert.equal(breakCompleted.completionCopy, '短休息结束，准备出发');
  assert.equal(breakCompleted.primaryLabel, '开始专注');
  assert.equal(breakCompleted.dockMode, 'completed');

  const longBreakCompleted = Standby.deriveStandbyViewModel({
    timer: { mode: 'longBreak', status: 'completed', remainingMs: 0, totalMs: 900000, cycleCount: 0 },
    pet: { species: 'cat' },
  });
  assert.equal(longBreakCompleted.phaseText, '长休息完成');
  assert.equal(longBreakCompleted.completionCopy, '长休息结束，新一轮就绪');

  const confirming = Standby.deriveStandbyViewModel({
    timer: { mode: 'focus', status: 'running', remainingMs: 1000000, totalMs: 1500000, cycleCount: 0 },
    pet: { species: 'cat' },
    confirmingSkip: true,
  });
  assert.equal(confirming.dockMode, 'confirm-skip');
  assert.equal(confirming.forceDockVisible, true);
  assert.equal(confirming.confirmingSkip, true);

  // 坏数据/空数据兜底
  const empty = Standby.deriveStandbyViewModel();
  assert.equal(empty.mode, 'focus');
  assert.equal(empty.status, 'idle');
  assert.equal(empty.timeText, '00:00');
  assert.equal(empty.species, 'cat');
  assert.ok(empty.speciesName.length > 0);
  assert.equal(empty.theme, 'night');
  assert.equal(empty.wakeDegraded, true);
  assert.equal(empty.dockMode, 'normal');

  const weird = Standby.deriveStandbyViewModel({
    timer: { mode: 'weird', status: 'weird', remainingMs: NaN, totalMs: -5, cycleCount: 99 },
    pet: { species: 'alien' },
    theme: 'neon',
  });
  assert.equal(weird.mode, 'focus');
  assert.equal(weird.status, 'idle');
  assert.equal(weird.cycleCount, 4);
  assert.equal(weird.species, 'cat');
  assert.equal(weird.theme, 'night');
  assert.equal(weird.timeText, '00:00');
});

test('standby: createStandbyController 开关不触碰计时器，仅申请/释放 Wake Lock', () => {
  const calls = { acquire: 0, release: 0, primaryAction: 0, skip: 0, reset: 0 };
  const timers = createFakeTimers();
  const storage = new MemoryStorage();
  const wakeLock = {
    acquire: function () {
      calls.acquire += 1;
      return Promise.resolve();
    },
    release: function () {
      calls.release += 1;
    },
  };
  const bridge = {
    getTimerSnapshot: function () {
      return { mode: 'focus', status: 'running', remainingMs: 1000000, totalMs: 1500000, cycleCount: 0 };
    },
    primaryAction: function () {
      calls.primaryAction += 1;
    },
    skip: function () {
      calls.skip += 1;
    },
    reset: function () {
      calls.reset += 1;
    },
  };

  const controller = Standby.createStandbyController({
    bridge: bridge,
    storage: storage,
    wakeLock: wakeLock,
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
  });

  assert.equal(controller.getState().open, false);
  const opened = controller.open();
  assert.equal(opened.open, true);
  assert.equal(opened.theme, 'night');
  assert.equal(opened.dockVisible, true);
  assert.equal(calls.acquire, 1);
  assert.equal(timers.count(), 1);
  assert.equal(timers.delays()[0], 4000);

  // 自动隐藏定时器到点后只隐藏控条
  timers.fireAll();
  assert.equal(controller.getState().dockVisible, false);
  assert.equal(controller.getState().open, true);

  // 轻触空白呼出控条并重新计时
  controller.toggleDock();
  assert.equal(controller.getState().dockVisible, true);
  assert.equal(timers.count(), 1);

  const closed = controller.close();
  assert.equal(closed.open, false);
  assert.equal(calls.release, 1);
  assert.equal(timers.count(), 0);
  assert.equal(calls.primaryAction, 0);
  assert.equal(calls.skip, 0);
  assert.equal(calls.reset, 0);
});

test('standby: createStandbyController 主题切换持久化 timeDemo.standby.v1', () => {
  const storage = new MemoryStorage();
  const controller = Standby.createStandbyController({ storage: storage });
  assert.equal(controller.getState().theme, 'night');
  controller.open();
  assert.equal(controller.toggleTheme(), 'cream');
  assert.equal(controller.getState().theme, 'cream');
  assert.equal(storage.getItem(STANDBY_KEY), '{"schemaVersion":1,"theme":"cream"}');
  assert.equal(controller.toggleTheme(), 'night');
  assert.equal(storage.getItem(STANDBY_KEY), '{"schemaVersion":1,"theme":"night"}');
  assert.equal(controller.setTheme('cream'), 'cream');
  assert.equal(controller.setTheme('bogus'), 'night');

  // 新控制器从存储恢复设置；写入失败不抛错
  controller.setTheme('cream');
  const another = Standby.createStandbyController({ storage: storage });
  assert.equal(another.getState().theme, 'cream');
  another.close();

  const failing = new MemoryStorage();
  failing.failSet = true;
  const failCtrl = Standby.createStandbyController({ storage: failing });
  assert.equal(failCtrl.setTheme('cream'), 'cream');
  assert.deepEqual(Standby.loadStandbyPreferences(failing), { schemaVersion: 1, theme: 'night' });
});

test('standby: 内联二次确认跳过状态机（running/paused 确认，idle 直接跳过，超时自动还原）', () => {
  const timers = createFakeTimers();
  const storage = new MemoryStorage();
  let timerState = { mode: 'focus', status: 'running', remainingMs: 1000000, totalMs: 1500000, cycleCount: 0 };
  let skipCalls = 0;
  const bridge = {
    getTimerSnapshot: function () {
      return timerState;
    },
    skip: function () {
      skipCalls += 1;
      timerState = { mode: 'shortBreak', status: 'idle', remainingMs: 300000, totalMs: 300000, cycleCount: 0 };
      return timerState;
    },
  };
  const controller = Standby.createStandbyController({
    bridge: bridge,
    storage: storage,
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
  });
  controller.open();
  // 自动隐藏计时器 1 个
  assert.equal(timers.count(), 1);

  const first = controller.requestSkip();
  assert.equal(first.skipped, false);
  assert.equal(first.confirming, true);
  assert.equal(controller.getState().confirmingSkip, true);
  assert.equal(controller.getState().dockVisible, true);
  assert.equal(skipCalls, 0);
  // 取消确认：不跳过，恢复自动隐藏计时
  controller.cancelSkip();
  assert.equal(controller.getState().confirmingSkip, false);
  assert.equal(skipCalls, 0);
  assert.equal(controller.getState().dockVisible, true);

  // 确认跳过：调用 bridge.skip 恰好一次
  controller.requestSkip();
  assert.equal(skipCalls, 0);
  const confirmed = controller.confirmSkip();
  assert.equal(confirmed.skipped, true);
  assert.equal(confirmed.confirming, false);
  assert.equal(skipCalls, 1);
  assert.equal(controller.getState().confirmingSkip, false);

  // 重复 confirmSkip 不会二次跳过
  const again = controller.confirmSkip();
  assert.equal(again.skipped, false);
  assert.equal(skipCalls, 1);

  // 内联确认 5 秒无操作自动还原
  timerState = { mode: 'focus', status: 'paused', remainingMs: 1000000, totalMs: 1500000, cycleCount: 0 };
  controller.requestSkip();
  assert.equal(controller.getState().confirmingSkip, true);
  assert.ok(timers.delays().indexOf(5000) !== -1);
  timers.fireAll();
  assert.equal(controller.getState().confirmingSkip, false);
  assert.equal(skipCalls, 1);

  // idle 状态跳过：直接调用 bridge.skip
  timerState = { mode: 'focus', status: 'idle', remainingMs: 1500000, totalMs: 1500000, cycleCount: 0 };
  const direct = controller.requestSkip();
  assert.equal(direct.skipped, true);
  assert.equal(controller.getState().confirmingSkip, false);
  assert.equal(skipCalls, 2);
});

test('standby: 控条自动隐藏规则（paused/completed 常显、确认中常显、焦点在控条时不自动隐藏）', () => {
  const timers = createFakeTimers();
  let timerState = { mode: 'focus', status: 'running', remainingMs: 1000000, totalMs: 1500000, cycleCount: 0 };
  let canAutoHide = true;
  const controller = Standby.createStandbyController({
    bridge: {
      getTimerSnapshot: function () {
        return timerState;
      },
    },
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
    canAutoHide: function () {
      return canAutoHide;
    },
  });
  controller.open();
  // 焦点在控条内（canAutoHide=false）时到点不隐藏并重新排程
  canAutoHide = false;
  timers.fireAll();
  assert.equal(controller.getState().dockVisible, true);
  assert.equal(timers.count(), 1);
  // 焦点离开后正常隐藏
  canAutoHide = true;
  timers.fireAll();
  assert.equal(controller.getState().dockVisible, false);

  // 轻触呼出后，暂停态强制常显且不再排程隐藏
  controller.toggleDock();
  assert.equal(controller.getState().dockVisible, true);
  timerState = { mode: 'focus', status: 'paused', remainingMs: 1000000, totalMs: 1500000, cycleCount: 0 };
  controller.refreshDock();
  assert.equal(controller.getState().dockVisible, true);
  assert.equal(timers.count(), 0);

  // 完成态常显
  timerState = { mode: 'focus', status: 'completed', remainingMs: 0, totalMs: 1500000, cycleCount: 1 };
  controller.refreshDock();
  assert.equal(controller.getState().dockVisible, true);
  assert.equal(timers.count(), 0);

  // 运行态重新开始排程；确认跳过期间强制显示且清除隐藏定时器
  timerState = { mode: 'focus', status: 'running', remainingMs: 1000000, totalMs: 1500000, cycleCount: 0 };
  controller.refreshDock();
  assert.equal(timers.count(), 1);
  controller.requestSkip();
  assert.equal(controller.getState().confirmingSkip, true);
  assert.equal(controller.getState().dockVisible, true);
  assert.equal(
    timers.delays().every(function (delay) {
      return delay === 5000;
    }),
    true
  );

  // 防烧屏索引循环
  const start = controller.getState().driftIndex;
  assert.equal(controller.stepDrift(), (start + 1) % 9);
  for (let i = 0; i < 8; i += 1) controller.stepDrift();
  assert.equal(controller.getState().driftIndex, start);
});

/* -------------------- 8. 静态契约：index / sw / prepare-assets / css -------------------- */

test('standby: index.html 入口、设置分组、摆件层与脚本/样式加载顺序契约', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

  // 新样式位于 pet-play.css 之后
  assert.ok(html.indexOf('href="./standby.css"') > html.indexOf('href="./pet-play.css"'));
  assert.match(html, /<link rel="stylesheet" href="\.\/standby\.css" \/>/);

  // 入口按钮位于 desktop-pet-btn 与 sound-toggle-btn 之间
  const entryIndex = html.indexOf('id="standby-open-btn"');
  assert.ok(entryIndex > 0);
  assert.ok(entryIndex > html.indexOf('id="desktop-pet-btn"'));
  assert.ok(entryIndex < html.indexOf('id="sound-toggle-btn"'));
  const entryMatch = html.match(/<button[^>]*id="standby-open-btn"[\s\S]*?<\/button>/);
  assert.ok(entryMatch, '缺少 #standby-open-btn');
  const entryTag = entryMatch[0].match(/<button[^>]*>/)[0];
  assert.ok(entryTag.includes('type="button"'));
  assert.ok(entryTag.includes('data-testid="standby-open-btn"'));
  assert.ok(/\bhidden\b/.test(entryTag), '入口按钮必须默认 hidden，由能力探测/平台判定揭示');
  assert.ok(entryTag.includes('aria-pressed="false"'));
  assert.ok(entryTag.includes('aria-label="打开桌面摆件模式（防息屏常亮）"'));
  assert.ok(entryMatch[0].includes('width="20"') && entryMatch[0].includes('height="20"'));
  assert.ok(entryMatch[0].includes('focusable="false"'));
  assert.ok(!/<defs\b/i.test(entryMatch[0]), '入口图标不得包含 defs');
  assert.ok(
    !/\bid\s*=/.test(entryMatch[0].replace(/id="standby-open-btn"/, '')),
    '入口图标不得包含额外 id'
  );

  // 设置弹层分组位于 pwa-settings-group 之后且默认 hidden
  const groupIndex = html.indexOf('id="standby-settings-group"');
  assert.ok(groupIndex > html.indexOf('id="pwa-settings-group"'));
  assert.ok(groupIndex > html.indexOf('id="desktop-download-settings-group"'));
  const groupTag = html.match(/<fieldset[^>]*id="standby-settings-group"[^>]*>/)[0];
  assert.ok(/\bhidden\b/.test(groupTag), '摆件设置分组必须默认 hidden');
  assert.ok(html.includes('data-testid="standby-settings-open-btn"'));
  assert.ok(html.includes('data-testid="standby-setting-theme-night"'));
  assert.ok(html.includes('data-testid="standby-setting-theme-cream"'));

  // 摆件层静态骨架
  const overlayTag = html.match(/<div[^>]*id="standby-overlay"[^>]*>/)[0];
  assert.ok(/\bhidden\b/.test(overlayTag), '摆件层必须默认 hidden');
  assert.ok(overlayTag.includes('role="dialog"'));
  assert.ok(overlayTag.includes('aria-modal="true"'));
  [
    'standby-overlay',
    'standby-digits',
    'standby-pet-hit',
    'standby-pet-canvas',
    'standby-pet-speech',
    'standby-dock',
    'standby-tap-hint',
    'standby-wake-row',
    'standby-wake-text',
    'standby-wake-retry',
    'standby-phase-text',
    'standby-progress-fill',
    'standby-announcer',
  ].forEach(function (testId) {
    assert.ok(html.includes('data-testid="' + testId + '"'), '缺少 data-testid：' + testId);
  });

  // 脚本位于 desktop-pet.js 之后，defer 经典脚本，禁止 ES Module
  assert.ok(html.indexOf('src="./src/standby-mode.js"') > html.indexOf('src="./src/desktop-pet.js"'));
  assert.match(html, /<script defer src="\.\/src\/standby-mode\.js"><\/script>/);
  assert.ok(!/<script[^>]*type="module"/.test(html));

  // 全页按钮显式 type
  const allButtons = html.match(/<button\b[^>]*>/g) || [];
  allButtons.forEach(function (tag) {
    assert.ok(/\btype="/.test(tag), '存在未声明 type 的按钮：' + tag);
  });
});

test('standby: sw.js v8 预缓存、prepare-assets 白名单与 app.js bridge.skip 契约', () => {
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.match(sw, /const CACHE_NAME = 'timedemo-shell-v8';/);
  assert.ok(sw.includes("'./standby.css'"));
  assert.ok(sw.includes("'./src/standby-mode.js'"));
  const listMatch = sw.match(/const PRECACHE_URLS = \[([\s\S]*?)\];/);
  const urls = Array.from(listMatch[1].matchAll(/'([^']+)'/g)).map(function (match) {
    return match[1];
  });
  urls.forEach(function (url) {
    assert.ok(url.startsWith('./'));
    const relative = url === './' ? 'index.html' : url.slice(2);
    assert.ok(fs.existsSync(path.join(ROOT, relative)), '预缓存文件不存在：' + url);
  });

  const prepare = fs.readFileSync(path.join(ROOT, 'desktop/scripts/prepare-assets.mjs'), 'utf8');
  const rootFilesMatch = prepare.match(/const ROOT_WEB_FILES = \[([\s\S]*?)\];/);
  assert.ok(rootFilesMatch, '缺少 ROOT_WEB_FILES');
  assert.ok(/'standby\.css'/.test(rootFilesMatch[1]), 'ROOT_WEB_FILES 必须包含 standby.css');
  assert.match(prepare, /const ROOT_WEB_DIRS = \['src', 'icons'\];/);

  const appSrc = fs.readFileSync(path.join(ROOT, 'src/app.js'), 'utf8');
  assert.ok(appSrc.includes('bridge.skip = function'));
  assert.ok(appSrc.includes('Core.skipPhase(state)'));
  assert.ok(appSrc.includes('clearActiveSession()'));
});

test('standby: standby.css 关键布局/主题/reduced-motion 契约且零纯黑', () => {
  const css = fs.readFileSync(path.join(ROOT, 'standby.css'), 'utf8');
  assert.ok(css.includes('#standby-open-btn'));
  assert.ok(css.includes('#standby-open-btn::after'));
  assert.ok(css.includes('inset: -3px'));
  assert.ok(css.includes('@media (max-width: 380px)'));
  assert.ok(css.includes('.shop-hud-label'));
  assert.ok(css.includes('position: fixed'));
  assert.ok(css.includes('inset: 0'));
  assert.ok(css.includes('height: 100dvh'));
  assert.ok(css.includes('env(safe-area-inset-top'));
  assert.ok(css.includes('z-index: 120'));
  assert.ok(css.includes('@media (orientation: landscape) and (min-width: 560px)'));
  assert.ok(css.includes('@media (orientation: landscape) and (min-width: 1024px)'));
  assert.ok(css.includes('@media (prefers-reduced-motion: reduce)'));
  assert.ok(css.includes('aspect-ratio: 96 / 36'));
  assert.ok(css.includes('aspect-ratio: 120 / 36'));
  assert.ok(css.includes('image-rendering: pixelated'));
  assert.ok(css.includes('[data-standby-theme="night"][data-mode="focus"]'));
  assert.ok(css.includes('#1B1614'));
  assert.ok(css.includes('#F4EAE0'));
  assert.ok(css.includes('.sb-dock.is-hidden'));
  assert.ok(css.includes('.sb-retry-link'));

  assert.ok(!/#000000/i.test(css), 'standby.css 严禁纯黑 #000000');
  assert.ok(!/rgba?\(\s*0\s*,\s*0\s*,\s*0\b/i.test(css), 'standby.css 严禁 rgba 纯黑');
});
