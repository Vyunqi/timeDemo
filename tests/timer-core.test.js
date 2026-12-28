'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

const Core = require('../src/timer-core.js');

const MINUTE = 60 * 1000;

function runRound(state, nowMs) {
  const started = Core.startTimer(state, nowMs);
  assert.equal(started.status, 'running');
  const result = Core.tickTimer(started, started.endTimestamp);
  assert.equal(result.justCompleted, true);
  return result;
}

test('导出常量与默认配置符合接口契约', () => {
  assert.deepEqual(Array.from(Core.MODES), ['focus', 'shortBreak', 'longBreak']);
  assert.deepEqual(Array.from(Core.STATUSES), ['idle', 'running', 'paused', 'completed']);
  assert.deepEqual(Core.DEFAULT_DURATIONS, { focus: 25, shortBreak: 5, longBreak: 15 });
  assert.deepEqual(Core.DURATION_LIMITS, { focus: [1, 90], shortBreak: [1, 60], longBreak: [1, 90] });
  assert.equal(Core.CYCLE_TARGET, 4);
  const requiredFunctions = [
    'createInitialState',
    'startTimer',
    'pauseTimer',
    'tickTimer',
    'resetTimer',
    'skipPhase',
    'switchMode',
    'needsModeSwitchConfirm',
    'applySettings',
    'validateDurations',
    'formatTime',
    'formatDocumentTitle',
    'getRecommendedNextMode',
    'getLocalDateKey',
  ];
  requiredFunctions.forEach((name) => {
    assert.equal(typeof Core[name], 'function', `${name} 应为函数`);
  });
});

test('默认初始化：专注 25 分钟、空闲态、今日计数与节拍为 0', () => {
  const state = Core.createInitialState();
  assert.equal(state.mode, 'focus');
  assert.equal(state.status, 'idle');
  assert.equal(state.remainingMs, 25 * MINUTE);
  assert.equal(state.totalMs, 25 * MINUTE);
  assert.equal(state.todayCompletedCount, 0);
  assert.equal(state.cycleCount, 0);
  assert.equal(state.endTimestamp, null);
  assert.equal(state.soundEnabled, true);
  assert.equal(state.notificationsEnabled, false);
  assert.deepEqual(state.durations, { focus: 25, shortBreak: 5, longBreak: 15 });
});

test('createInitialState 支持恢复持久化字段并对非法字段兜底', () => {
  const restored = Core.createInitialState({
    durations: { focus: 40, shortBreak: 8, longBreak: 20 },
    todayCompletedCount: 2,
    cycleCount: 2,
    soundEnabled: false,
    notificationsEnabled: true,
  });
  assert.deepEqual(restored.durations, { focus: 40, shortBreak: 8, longBreak: 20 });
  assert.equal(restored.todayCompletedCount, 2);
  assert.equal(restored.cycleCount, 2);
  assert.equal(restored.soundEnabled, false);
  assert.equal(restored.notificationsEnabled, true);
  assert.equal(restored.remainingMs, 40 * MINUTE);

  const fallback = Core.createInitialState({
    durations: { focus: 0, shortBreak: 5, longBreak: 15 },
    todayCompletedCount: -3,
    cycleCount: 99,
    soundEnabled: 'yes',
    notificationsEnabled: 1,
  });
  assert.deepEqual(fallback.durations, { focus: 25, shortBreak: 5, longBreak: 15 });
  assert.equal(fallback.todayCompletedCount, 0);
  assert.equal(fallback.cycleCount, 4);
  assert.equal(fallback.soundEnabled, true);
  assert.equal(fallback.notificationsEnabled, false);
  assert.equal(fallback.remainingMs, 25 * MINUTE);
});

test('状态主闭环：idle → running → paused → running → reset → idle', () => {
  let state = Core.createInitialState();
  state = Core.startTimer(state, 1000);
  assert.equal(state.status, 'running');
  assert.equal(state.endTimestamp, 1000 + 25 * MINUTE);
  assert.equal(state.remainingMs, 25 * MINUTE);

  state = Core.pauseTimer(state, 1000 + 60 * 1000);
  assert.equal(state.status, 'paused');
  assert.equal(state.remainingMs, 24 * MINUTE);
  assert.equal(state.endTimestamp, null);

  state = Core.startTimer(state, 200000);
  assert.equal(state.status, 'running');
  assert.equal(state.endTimestamp, 200000 + 24 * MINUTE);

  state = Core.resetTimer(state);
  assert.equal(state.status, 'idle');
  assert.equal(state.remainingMs, 25 * MINUTE);
  assert.equal(state.endTimestamp, null);
});

test('时间戳精准防漂移：后台超时 5 秒后正确归零且仅结算一次', () => {
  let state = Core.createInitialState();
  state = Core.startTimer(state, 1000);
  const completedAt = 1000 + 25 * MINUTE + 5000;
  const result = Core.tickTimer(state, completedAt);
  assert.equal(result.justCompleted, true);
  assert.equal(result.completedMode, 'focus');
  assert.equal(result.recommendedNextMode, 'shortBreak');
  assert.equal(result.state.status, 'completed');
  assert.equal(result.state.remainingMs, 0);
  assert.equal(result.state.endTimestamp, null);
  assert.equal(result.state.todayCompletedCount, 1);
  assert.equal(result.state.cycleCount, 1);

  const second = Core.tickTimer(result.state, completedAt + 1000);
  assert.equal(second.justCompleted, false);
  assert.equal(second.completedMode, null);
  assert.equal(second.recommendedNextMode, null);
  assert.equal(second.state.status, 'completed');
  assert.equal(second.state.todayCompletedCount, 1);
  assert.equal(second.state.cycleCount, 1);
  assert.equal(second.state.remainingMs, 0);
});

test('运行中 tickTimer 仅更新剩余毫秒且不产生负数', () => {
  const running = Core.startTimer(Core.createInitialState(), 1000);
  const mid = Core.tickTimer(running, 11000);
  assert.equal(mid.justCompleted, false);
  assert.equal(mid.state.status, 'running');
  assert.equal(mid.state.remainingMs, 25 * MINUTE - 10000);
  assert.equal(mid.state.endTimestamp, 1000 + 25 * MINUTE);

  // 时钟回拨导致计算值超过总时长时，结果被限制在总时长以内
  const backward = Core.tickTimer(running, 0);
  assert.equal(backward.state.remainingMs, 25 * MINUTE);

  // 非运行态 tick 为无操作
  const idle = Core.createInitialState();
  const idleTick = Core.tickTimer(idle, 123456);
  assert.equal(idleTick.state, idle);
  assert.equal(idleTick.justCompleted, false);
});

test('暂停会锁定剩余毫秒并清空 endTimestamp；到期瞬间暂停按完成结算', () => {
  const running = Core.startTimer(Core.createInitialState(), 1000);
  const paused = Core.pauseTimer(running, 1000 + 90 * 1000);
  assert.equal(paused.status, 'paused');
  assert.equal(paused.remainingMs, 25 * MINUTE - 90 * 1000);
  assert.equal(paused.endTimestamp, null);
  assert.equal(Core.pauseTimer(paused, 5000), paused);

  const expired = Core.pauseTimer(running, running.endTimestamp + 5000);
  assert.equal(expired.status, 'completed');
  assert.equal(expired.remainingMs, 0);
  assert.equal(expired.todayCompletedCount, 1);
  assert.equal(expired.cycleCount, 1);
  assert.equal(expired.recommendedNextMode, 'shortBreak');

  // running 状态下再次 startTimer 为无操作
  assert.equal(Core.startTimer(running, 999999), running);
});

test('跳过专注绝不计入今日完成数与节拍数', () => {
  let state = Core.createInitialState({ todayCompletedCount: 2, cycleCount: 2 });
  state = Core.startTimer(state, 0);
  const skipped = Core.skipPhase(state);
  assert.equal(skipped.mode, 'shortBreak');
  assert.equal(skipped.status, 'idle');
  assert.equal(skipped.remainingMs, 5 * MINUTE);
  assert.equal(skipped.todayCompletedCount, 2);
  assert.equal(skipped.cycleCount, 2);
  assert.equal(skipped.endTimestamp, null);

  const paused = Core.pauseTimer(Core.startTimer(Core.createInitialState(), 0), 1000);
  const skippedPaused = Core.skipPhase(paused);
  assert.equal(skippedPaused.mode, 'shortBreak');
  assert.equal(skippedPaused.status, 'idle');
  assert.equal(skippedPaused.todayCompletedCount, 0);
  assert.equal(skippedPaused.cycleCount, 0);

  let full = Core.createInitialState({ todayCompletedCount: 4, cycleCount: 4 });
  full = Core.startTimer(full, 0);
  const skippedFull = Core.skipPhase(full);
  assert.equal(skippedFull.mode, 'longBreak');
  assert.equal(skippedFull.todayCompletedCount, 4);
  assert.equal(skippedFull.cycleCount, 4);
});

test('跳过短休息与长休息均回到专注，长休息跳过会归零节拍', () => {
  let short = Core.switchMode(Core.createInitialState({ cycleCount: 3 }), 'shortBreak');
  short = Core.startTimer(short, 0);
  const skippedShort = Core.skipPhase(short);
  assert.equal(skippedShort.mode, 'focus');
  assert.equal(skippedShort.status, 'idle');
  assert.equal(skippedShort.remainingMs, 25 * MINUTE);
  assert.equal(skippedShort.cycleCount, 3);

  let long = Core.switchMode(Core.createInitialState({ cycleCount: 4, todayCompletedCount: 4 }), 'longBreak');
  long = Core.startTimer(long, 0);
  assert.equal(long.mode, 'longBreak');
  const skippedLong = Core.skipPhase(long);
  assert.equal(skippedLong.mode, 'focus');
  assert.equal(skippedLong.status, 'idle');
  assert.equal(skippedLong.cycleCount, 0);
  assert.equal(skippedLong.todayCompletedCount, 4);

  let idleLong = Core.switchMode(Core.createInitialState({ cycleCount: 4 }), 'longBreak');
  const skippedIdleLong = Core.skipPhase(idleLong);
  assert.equal(skippedIdleLong.mode, 'focus');
  assert.equal(skippedIdleLong.cycleCount, 0);
});

test('4 番茄长休循环：前 3 个推荐短休息，第 4 个推荐长休息，长休完成归零', () => {
  let state = Core.createInitialState();
  let now = 0;

  for (let completedCount = 1; completedCount <= 4; completedCount += 1) {
    state = Core.switchMode(state, 'focus');
    const focusResult = runRound(state, now);
    state = focusResult.state;
    now += 25 * MINUTE + 1000;

    assert.equal(state.status, 'completed');
    assert.equal(state.completedMode, 'focus');
    assert.equal(state.todayCompletedCount, completedCount);
    assert.equal(state.cycleCount, completedCount);
    assert.equal(
      focusResult.recommendedNextMode,
      completedCount === 4 ? 'longBreak' : 'shortBreak'
    );

    if (completedCount < 4) {
      state = Core.switchMode(state, 'shortBreak');
      assert.equal(state.mode, 'shortBreak');
      assert.equal(state.remainingMs, 5 * MINUTE);
      const breakResult = runRound(state, now);
      state = breakResult.state;
      now += 5 * MINUTE + 1000;
      assert.equal(state.status, 'completed');
      assert.equal(state.completedMode, 'shortBreak');
      assert.equal(state.todayCompletedCount, completedCount);
      assert.equal(state.cycleCount, completedCount);
      assert.equal(breakResult.recommendedNextMode, 'focus');
    }
  }

  state = Core.switchMode(state, state.recommendedNextMode);
  assert.equal(state.mode, 'longBreak');
  assert.equal(state.remainingMs, 15 * MINUTE);
  const longBreakResult = runRound(state, now);
  assert.equal(longBreakResult.completedMode, 'longBreak');
  assert.equal(longBreakResult.recommendedNextMode, 'focus');
  assert.equal(longBreakResult.state.status, 'completed');
  assert.equal(longBreakResult.state.cycleCount, 0);
  assert.equal(longBreakResult.state.todayCompletedCount, 4);
});

test('getRecommendedNextMode 映射规则', () => {
  assert.equal(Core.getRecommendedNextMode('focus', 0), 'shortBreak');
  assert.equal(Core.getRecommendedNextMode('focus', 1), 'shortBreak');
  assert.equal(Core.getRecommendedNextMode('focus', 3), 'shortBreak');
  assert.equal(Core.getRecommendedNextMode('focus', 4), 'longBreak');
  assert.equal(Core.getRecommendedNextMode('shortBreak', 2), 'focus');
  assert.equal(Core.getRecommendedNextMode('longBreak', 4), 'focus');
});

test('切换模式二次确认判定仅在运行/暂停态切向不同模式时为真', () => {
  const idle = Core.createInitialState();
  assert.equal(Core.needsModeSwitchConfirm(idle, 'shortBreak'), false);
  assert.equal(Core.needsModeSwitchConfirm(idle, 'focus'), false);

  const running = Core.startTimer(idle, 0);
  assert.equal(Core.needsModeSwitchConfirm(running, 'shortBreak'), true);
  assert.equal(Core.needsModeSwitchConfirm(running, 'longBreak'), true);
  assert.equal(Core.needsModeSwitchConfirm(running, 'focus'), false);
  assert.equal(Core.needsModeSwitchConfirm(running, 'bogus'), false);

  const paused = Core.pauseTimer(running, 1000);
  assert.equal(Core.needsModeSwitchConfirm(paused, 'longBreak'), true);
  assert.equal(Core.needsModeSwitchConfirm(paused, 'focus'), false);

  const completed = Core.tickTimer(running, running.endTimestamp).state;
  assert.equal(Core.needsModeSwitchConfirm(completed, 'shortBreak'), false);
  assert.equal(Core.needsModeSwitchConfirm(completed, 'focus'), false);
});

test('validateDurations 校验边界值与各类非法输入', () => {
  assert.deepEqual(Core.validateDurations({ focus: 1, shortBreak: 1, longBreak: 1 }), { valid: true, errors: {} });
  assert.deepEqual(Core.validateDurations({ focus: 90, shortBreak: 60, longBreak: 90 }), { valid: true, errors: {} });
  assert.deepEqual(Core.validateDurations({ focus: 25, shortBreak: 5, longBreak: 15 }), { valid: true, errors: {} });

  const invalidCases = [
    { value: 0, mode: 'focus' },
    { value: -5, mode: 'shortBreak' },
    { value: 25.5, mode: 'focus' },
    { value: '', mode: 'focus' },
    { value: NaN, mode: 'focus' },
    { value: Infinity, mode: 'focus' },
    { value: 91, mode: 'focus' },
    { value: 61, mode: 'shortBreak' },
    { value: 91, mode: 'longBreak' },
    { value: '25', mode: 'focus' },
    { value: null, mode: 'focus' },
    { value: undefined, mode: 'focus' },
  ];
  invalidCases.forEach(({ value, mode }) => {
    const input = { focus: 25, shortBreak: 5, longBreak: 15 };
    input[mode] = value;
    const result = Core.validateDurations(input);
    assert.equal(result.valid, false, `${mode}=${String(value)} 应校验失败`);
    assert.deepEqual(Object.keys(result.errors), [mode]);
    const limits = Core.DURATION_LIMITS[mode];
    assert.equal(result.errors[mode], `请输入 ${limits[0]}–${limits[1]} 之间的整数`);
  });

  const multi = Core.validateDurations({ focus: 0, shortBreak: 100, longBreak: 15 });
  assert.equal(multi.valid, false);
  assert.deepEqual(Object.keys(multi.errors).sort(), ['focus', 'shortBreak']);

  const missing = Core.validateDurations({ focus: 25 });
  assert.equal(missing.valid, false);
  assert.equal(missing.errors.focus, undefined);
  assert.ok(missing.errors.shortBreak);
  assert.ok(missing.errors.longBreak);

  assert.equal(Core.validateDurations(null).valid, false);
  assert.equal(Core.validateDurations(undefined).valid, false);
  assert.equal(Core.validateDurations('bad').valid, false);
});

test('applySettings：空闲态立即生效，运行/暂停/完成态延后生效', () => {
  const idle = Core.createInitialState();
  const idleResult = Core.applySettings(idle, {
    durations: { focus: 30, shortBreak: 10, longBreak: 20 },
    soundEnabled: false,
    notificationsEnabled: true,
  });
  assert.equal(idleResult.appliedImmediately, true);
  assert.equal(idleResult.state.status, 'idle');
  assert.equal(idleResult.state.remainingMs, 30 * MINUTE);
  assert.equal(idleResult.state.totalMs, 30 * MINUTE);
  assert.deepEqual(idleResult.state.durations, { focus: 30, shortBreak: 10, longBreak: 20 });
  assert.equal(idleResult.state.soundEnabled, false);
  assert.equal(idleResult.state.notificationsEnabled, true);

  const running = Core.startTimer(Core.createInitialState(), 1000);
  const remainingBefore = running.remainingMs;
  const endBefore = running.endTimestamp;
  const runningResult = Core.applySettings(running, {
    durations: { focus: 40, shortBreak: 6, longBreak: 18 },
  });
  assert.equal(runningResult.appliedImmediately, false);
  assert.equal(runningResult.state.status, 'running');
  assert.equal(runningResult.state.remainingMs, remainingBefore);
  assert.equal(runningResult.state.endTimestamp, endBefore);
  assert.equal(runningResult.state.durations.focus, 40);
  const resetAfter = Core.resetTimer(runningResult.state);
  assert.equal(resetAfter.status, 'idle');
  assert.equal(resetAfter.remainingMs, 40 * MINUTE);
  assert.equal(resetAfter.totalMs, 40 * MINUTE);

  const paused = Core.pauseTimer(Core.startTimer(Core.createInitialState(), 1000), 1000 + 5 * MINUTE);
  const pausedRemaining = paused.remainingMs;
  const pausedResult = Core.applySettings(paused, {
    durations: { focus: 45, shortBreak: 15, longBreak: 30 },
  });
  assert.equal(pausedResult.appliedImmediately, false);
  assert.equal(pausedResult.state.remainingMs, pausedRemaining);
  assert.equal(pausedResult.state.status, 'paused');
  assert.equal(Core.resetTimer(pausedResult.state).remainingMs, 45 * MINUTE);

  const breakIdle = Core.switchMode(Core.createInitialState(), 'shortBreak');
  const breakResult = Core.applySettings(breakIdle, {
    durations: { focus: 25, shortBreak: 8, longBreak: 15 },
  });
  assert.equal(breakResult.appliedImmediately, true);
  assert.equal(breakResult.state.remainingMs, 8 * MINUTE);

  const completed = Core.tickTimer(Core.startTimer(Core.createInitialState(), 0), 25 * MINUTE).state;
  const completedResult = Core.applySettings(completed, {
    durations: { focus: 30, shortBreak: 5, longBreak: 15 },
  });
  assert.equal(completedResult.appliedImmediately, false);
  assert.equal(completedResult.state.remainingMs, 0);
  assert.equal(completedResult.state.durations.focus, 30);
});

test('applySettings 对非法时长拒绝应用并返回字段错误', () => {
  const idle = Core.createInitialState();
  const result = Core.applySettings(idle, {
    durations: { focus: 0, shortBreak: 5, longBreak: 15 },
  });
  assert.equal(result.valid, false);
  assert.equal(result.appliedImmediately, false);
  assert.equal(result.state, idle);
  assert.equal(result.errors.focus, '请输入 1–90 之间的整数');
  assert.equal(result.errors.shortBreak, undefined);

  // 仅更新部分时长字段时与当前配置合并
  const partial = Core.applySettings(idle, { durations: { shortBreak: 12 } });
  assert.equal(partial.valid, true);
  assert.equal(partial.appliedImmediately, true);
  assert.deepEqual(partial.state.durations, { focus: 25, shortBreak: 12, longBreak: 15 });
});

test('resetTimer 恢复当前模式总时长并清除完成横幅状态', () => {
  const completed = Core.tickTimer(Core.startTimer(Core.createInitialState(), 0), 25 * MINUTE).state;
  assert.equal(completed.status, 'completed');
  assert.equal(completed.completedMode, 'focus');
  assert.equal(completed.recommendedNextMode, 'shortBreak');

  const reset = Core.resetTimer(completed);
  assert.equal(reset.status, 'idle');
  assert.equal(reset.mode, 'focus');
  assert.equal(reset.remainingMs, 25 * MINUTE);
  assert.equal(reset.endTimestamp, null);
  assert.equal(reset.completedMode, null);
  assert.equal(reset.recommendedNextMode, null);
  assert.equal(reset.todayCompletedCount, 1);
  assert.equal(reset.cycleCount, 1);
});

test('switchMode 切换模式并重置为空闲态，非法模式保持原状态', () => {
  let state = Core.startTimer(Core.createInitialState(), 0);
  state = Core.pauseTimer(state, 5000);
  const switched = Core.switchMode(state, 'longBreak');
  assert.equal(switched.mode, 'longBreak');
  assert.equal(switched.status, 'idle');
  assert.equal(switched.remainingMs, 15 * MINUTE);
  assert.equal(switched.totalMs, 15 * MINUTE);
  assert.equal(switched.endTimestamp, null);
  assert.equal(Core.switchMode(switched, 'bogus'), switched);
});

test('formatTime 向上取整并格式化 MM:SS', () => {
  assert.equal(Core.formatTime(0), '00:00');
  assert.equal(Core.formatTime(1), '00:01');
  assert.equal(Core.formatTime(999), '00:01');
  assert.equal(Core.formatTime(1000), '00:01');
  assert.equal(Core.formatTime(1001), '00:02');
  assert.equal(Core.formatTime(59000), '00:59');
  assert.equal(Core.formatTime(60000), '01:00');
  assert.equal(Core.formatTime(90000), '01:30');
  assert.equal(Core.formatTime(1499000), '24:59');
  assert.equal(Core.formatTime(1500000), '25:00');
  assert.equal(Core.formatTime(5400000), '90:00');
  assert.equal(Core.formatTime(-500), '00:00');
  assert.equal(Core.formatTime(NaN), '00:00');
});

test('formatDocumentTitle 各状态标题格式精确匹配文案表', () => {
  const base = Core.createInitialState();
  assert.equal(Core.formatDocumentTitle(Object.assign({}, base, { status: 'idle' })), '番茄闹钟');
  assert.equal(
    Core.formatDocumentTitle(Object.assign({}, base, { status: 'running', mode: 'focus', remainingMs: 24 * MINUTE + 38000 })),
    '24:38 专注中 · 番茄闹钟'
  );
  assert.equal(
    Core.formatDocumentTitle(Object.assign({}, base, { status: 'running', mode: 'shortBreak', remainingMs: 4 * MINUTE + 52000 })),
    '04:52 短休息 · 番茄闹钟'
  );
  assert.equal(
    Core.formatDocumentTitle(Object.assign({}, base, { status: 'running', mode: 'longBreak', remainingMs: 14 * MINUTE + 10000 })),
    '14:10 长休息 · 番茄闹钟'
  );
  assert.equal(
    Core.formatDocumentTitle(Object.assign({}, base, { status: 'paused', mode: 'focus', remainingMs: 18 * MINUTE + 5000 })),
    '已暂停 18:05 · 番茄闹钟'
  );
  assert.equal(
    Core.formatDocumentTitle(Object.assign({}, base, { status: 'completed', mode: 'focus', remainingMs: 0 })),
    '时间到！专注完成 · 番茄闹钟'
  );
  assert.equal(
    Core.formatDocumentTitle(Object.assign({}, base, { status: 'completed', mode: 'shortBreak', remainingMs: 0 })),
    '时间到！短休息完成 · 番茄闹钟'
  );
  assert.equal(
    Core.formatDocumentTitle(Object.assign({}, base, { status: 'completed', mode: 'longBreak', remainingMs: 0 })),
    '时间到！长休息完成 · 番茄闹钟'
  );
  assert.equal(Core.formatDocumentTitle(null), '番茄闹钟');
});

test('getLocalDateKey 使用本地年月日而非 UTC 偏移', () => {
  const earlyMorning = new Date(2026, 0, 1, 0, 30, 0);
  const localKey = `${earlyMorning.getFullYear()}-${String(earlyMorning.getMonth() + 1).padStart(2, '0')}-${String(earlyMorning.getDate()).padStart(2, '0')}`;
  assert.equal(localKey, '2026-01-01');
  assert.equal(Core.getLocalDateKey(earlyMorning), '2026-01-01');

  const lateNight = new Date(2026, 11, 31, 23, 59, 59);
  assert.equal(Core.getLocalDateKey(lateNight), '2026-12-31');

  const utcKey = earlyMorning.toISOString().slice(0, 10);
  if (utcKey !== '2026-01-01') {
    assert.notEqual(Core.getLocalDateKey(earlyMorning), utcKey);
  }

  assert.equal(Core.getLocalDateKey(earlyMorning.getTime()), '2026-01-01');
  assert.match(Core.getLocalDateKey(new Date()), /^\d{4}-\d{2}-\d{2}$/);
  assert.match(Core.getLocalDateKey(), /^\d{4}-\d{2}-\d{2}$/);
  assert.match(Core.getLocalDateKey(new Date(NaN)), /^\d{4}-\d{2}-\d{2}$/);
});
