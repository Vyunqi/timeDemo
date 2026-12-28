'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

const Core = require('../src/timer-core.js');
const Storage = require('../src/storage.js');

const KEY = 'timeDemo.pomodoro.v1';

class MemoryStorage {
  constructor(initial) {
    this.store = new Map();
    if (initial && typeof initial === 'object') {
      Object.keys(initial).forEach((key) => {
        this.store.set(key, String(initial[key]));
      });
    }
    this.failGet = false;
    this.failSet = false;
    this.getItemCalls = 0;
    this.setItemCalls = 0;
  }

  getItem(key) {
    this.getItemCalls += 1;
    if (this.failGet) {
      throw new Error('getItem blocked');
    }
    return this.store.has(key) ? this.store.get(key) : null;
  }

  setItem(key, value) {
    this.setItemCalls += 1;
    if (this.failSet) {
      throw new Error('setItem blocked');
    }
    this.store.set(key, String(value));
  }

  removeItem(key) {
    this.store.delete(key);
  }

  clear() {
    this.store.clear();
  }
}

const DEFAULT_SNAPSHOT = {
  date: '2026-03-15',
  todayCompletedCount: 0,
  cycleCount: 0,
  soundEnabled: true,
  notificationsEnabled: false,
  durations: { focus: 25, shortBreak: 5, longBreak: 15 },
};

test('存储键固定为 timeDemo.pomodoro.v1 且导出完整 API', () => {
  assert.equal(Storage.STORAGE_KEY, 'timeDemo.pomodoro.v1');
  assert.equal(Storage.STORAGE_KEY, KEY);
  assert.equal(typeof Storage.loadPersistedState, 'function');
  assert.equal(typeof Storage.savePersistedState, 'function');
});

test('无存储数据时返回默认快照', () => {
  const today = new Date(2026, 2, 15, 12, 0, 0);
  const storage = new MemoryStorage();
  const loaded = Storage.loadPersistedState(storage, today);
  assert.deepEqual(loaded, DEFAULT_SNAPSHOT);
});

test('正常保存与读取：时长、静音、今日计数与节拍进度完整还原', () => {
  const storage = new MemoryStorage();
  const day = new Date(2026, 2, 15, 10, 30, 0);
  const snapshot = {
    date: day,
    todayCompletedCount: 3,
    cycleCount: 3,
    soundEnabled: false,
    notificationsEnabled: true,
    durations: { focus: 30, shortBreak: 10, longBreak: 20 },
  };

  assert.equal(Storage.savePersistedState(storage, snapshot), true);
  assert.equal(storage.setItemCalls, 1);
  assert.equal(storage.getItemCalls, 0);

  const raw = storage.getItem(KEY);
  assert.equal(typeof raw, 'string');
  assert.deepEqual(JSON.parse(raw), {
    date: '2026-03-15',
    todayCompletedCount: 3,
    cycleCount: 3,
    soundEnabled: false,
    notificationsEnabled: true,
    durations: { focus: 30, shortBreak: 10, longBreak: 20 },
  });

  const loaded = Storage.loadPersistedState(storage, day);
  assert.deepEqual(loaded, {
    date: '2026-03-15',
    todayCompletedCount: 3,
    cycleCount: 3,
    soundEnabled: false,
    notificationsEnabled: true,
    durations: { focus: 30, shortBreak: 10, longBreak: 20 },
  });
});

test('跨自然日自动归零：昨日计数清零但保留自定义时长与提醒开关', () => {
  const storage = new MemoryStorage();
  const yesterday = new Date(2026, 2, 14, 23, 50, 0);
  const today = new Date(2026, 2, 15, 0, 10, 0);

  assert.equal(Storage.savePersistedState(storage, {
    date: yesterday,
    todayCompletedCount: 5,
    cycleCount: 4,
    soundEnabled: false,
    notificationsEnabled: true,
    durations: { focus: 40, shortBreak: 8, longBreak: 25 },
  }), true);

  const storedBeforeLoad = JSON.parse(storage.getItem(KEY));
  assert.equal(storedBeforeLoad.date, '2026-03-14');
  assert.equal(storedBeforeLoad.todayCompletedCount, 5);
  assert.equal(storedBeforeLoad.cycleCount, 4);

  const loaded = Storage.loadPersistedState(storage, today);
  assert.deepEqual(loaded, {
    date: '2026-03-15',
    todayCompletedCount: 0,
    cycleCount: 0,
    soundEnabled: false,
    notificationsEnabled: true,
    durations: { focus: 40, shortBreak: 8, longBreak: 25 },
  });

  // 同日再次加载时计数从 0 开始且不会恢复昨日数据
  const again = Storage.loadPersistedState(storage, today);
  assert.equal(again.todayCompletedCount, 0);
  assert.equal(again.cycleCount, 0);
});

test('损坏 JSON 与非法结构安全回退默认值', () => {
  const today = new Date(2026, 4, 20, 9, 0, 0);
  const invalidPayloads = ['{not valid json', '', '   ', 'null', '[]', '123', '"text"', 'true', '{"date":'];
  invalidPayloads.forEach((payload) => {
    const storage = new MemoryStorage({ [KEY]: payload });
    const loaded = Storage.loadPersistedState(storage, today);
    assert.deepEqual(loaded, {
      date: '2026-05-20',
      todayCompletedCount: 0,
      cycleCount: 0,
      soundEnabled: true,
      notificationsEnabled: false,
      durations: { focus: 25, shortBreak: 5, longBreak: 15 },
    }, `载荷 ${payload} 应回退默认值`);
  });
});

test('getItem 抛异常、setItem 抛异常与 storage 缺失时均不抛错', () => {
  const today = new Date(2026, 4, 20, 9, 0, 0);

  const readBlocked = new MemoryStorage();
  readBlocked.failGet = true;
  const loaded = Storage.loadPersistedState(readBlocked, today);
  assert.deepEqual(loaded, {
    date: '2026-05-20',
    todayCompletedCount: 0,
    cycleCount: 0,
    soundEnabled: true,
    notificationsEnabled: false,
    durations: { focus: 25, shortBreak: 5, longBreak: 15 },
  });

  const writeBlocked = new MemoryStorage();
  writeBlocked.failSet = true;
  assert.equal(Storage.savePersistedState(writeBlocked, {
    date: today,
    todayCompletedCount: 1,
    cycleCount: 1,
    soundEnabled: true,
    notificationsEnabled: false,
    durations: { focus: 25, shortBreak: 5, longBreak: 15 },
  }), false);

  assert.equal(Storage.savePersistedState(null, {}), false);
  assert.equal(Storage.savePersistedState(undefined, {}), false);
  assert.equal(Storage.savePersistedState({}, {}), false);
  assert.equal(Storage.loadPersistedState(null, today).todayCompletedCount, 0);
  assert.equal(Storage.loadPersistedState(undefined, today).date, '2026-05-20');
  assert.equal(Storage.loadPersistedState({}, today).date, '2026-05-20');
});

test('非法字段类型逐项回退默认值且合法字段得以保留', () => {
  const today = new Date(2026, 5, 1, 8, 0, 0);

  const invalidStorage = new MemoryStorage({
    [KEY]: JSON.stringify({
      date: '2026-06-01',
      todayCompletedCount: 'many',
      cycleCount: 9,
      soundEnabled: 'yes',
      notificationsEnabled: 1,
      durations: { focus: 0, shortBreak: 5, longBreak: 15 },
    }),
  });
  const invalid = Storage.loadPersistedState(invalidStorage, today);
  assert.deepEqual(invalid, {
    date: '2026-06-01',
    todayCompletedCount: 0,
    cycleCount: 0,
    soundEnabled: true,
    notificationsEnabled: false,
    durations: { focus: 25, shortBreak: 5, longBreak: 15 },
  });

  const partialStorage = new MemoryStorage({
    [KEY]: JSON.stringify({
      date: '2026-06-01',
      todayCompletedCount: 2,
      cycleCount: 4,
      soundEnabled: false,
      notificationsEnabled: 'invalid',
      durations: { focus: 45, shortBreak: 10, longBreak: 30 },
    }),
  });
  const partial = Storage.loadPersistedState(partialStorage, today);
  assert.deepEqual(partial, {
    date: '2026-06-01',
    todayCompletedCount: 2,
    cycleCount: 4,
    soundEnabled: false,
    notificationsEnabled: false,
    durations: { focus: 45, shortBreak: 10, longBreak: 30 },
  });

  const weirdStorage = new MemoryStorage({
    [KEY]: JSON.stringify({
      date: '2026-06-01',
      todayCompletedCount: 1.5,
      cycleCount: -1,
      soundEnabled: true,
      notificationsEnabled: true,
      durations: { focus: 91, shortBreak: 0, longBreak: 30 },
    }),
  });
  const weird = Storage.loadPersistedState(weirdStorage, today);
  assert.equal(weird.todayCompletedCount, 0);
  assert.equal(weird.cycleCount, 0);
  assert.equal(weird.soundEnabled, true);
  assert.equal(weird.notificationsEnabled, true);
  assert.deepEqual(weird.durations, { focus: 25, shortBreak: 5, longBreak: 15 });

  const stringDurations = new MemoryStorage({
    [KEY]: JSON.stringify({
      date: '2026-06-01',
      todayCompletedCount: 1,
      cycleCount: 1,
      soundEnabled: true,
      notificationsEnabled: false,
      durations: { focus: '25', shortBreak: '5', longBreak: '15' },
    }),
  });
  const fallbackDurations = Storage.loadPersistedState(stringDurations, today);
  assert.equal(fallbackDurations.todayCompletedCount, 1);
  assert.deepEqual(fallbackDurations.durations, { focus: 25, shortBreak: 5, longBreak: 15 });
});

test('缺少日期或日期非法时视为跨日归零计数，并保留时长与开关设置', () => {
  const today = new Date(2026, 6, 10, 12, 0, 0);
  const payload = {
    todayCompletedCount: 4,
    cycleCount: 3,
    soundEnabled: false,
    notificationsEnabled: true,
    durations: { focus: 30, shortBreak: 7, longBreak: 20 },
  };
  const storage = new MemoryStorage({ [KEY]: JSON.stringify(payload) });
  const loaded = Storage.loadPersistedState(storage, today);
  assert.deepEqual(loaded, {
    date: '2026-07-10',
    todayCompletedCount: 0,
    cycleCount: 0,
    soundEnabled: false,
    notificationsEnabled: true,
    durations: { focus: 30, shortBreak: 7, longBreak: 20 },
  });

  const badDateStorage = new MemoryStorage({
    [KEY]: JSON.stringify(Object.assign({}, payload, { date: 20260710, todayCompletedCount: 2, cycleCount: 2 })),
  });
  const badDateLoaded = Storage.loadPersistedState(badDateStorage, today);
  assert.equal(badDateLoaded.date, '2026-07-10');
  assert.equal(badDateLoaded.todayCompletedCount, 0);
  assert.equal(badDateLoaded.cycleCount, 0);
  assert.equal(badDateLoaded.soundEnabled, false);
  assert.deepEqual(badDateLoaded.durations, { focus: 30, shortBreak: 7, longBreak: 20 });
});

test('保存缺少日期时使用当前本地日期，并清理非法字段', () => {
  const storage = new MemoryStorage();
  const saved = Storage.savePersistedState(storage, {
    todayCompletedCount: 2,
    cycleCount: 10,
    soundEnabled: false,
    notificationsEnabled: true,
    durations: { focus: 35, shortBreak: 6, longBreak: 18 },
  });
  assert.equal(saved, true);
  const parsed = JSON.parse(storage.getItem(KEY));
  assert.equal(parsed.date, Core.getLocalDateKey(new Date()));
  assert.equal(parsed.todayCompletedCount, 2);
  assert.equal(parsed.cycleCount, 4);
  assert.equal(parsed.soundEnabled, false);
  assert.equal(parsed.notificationsEnabled, true);
  assert.deepEqual(parsed.durations, { focus: 35, shortBreak: 6, longBreak: 18 });

  const emptySave = new MemoryStorage();
  assert.equal(Storage.savePersistedState(emptySave, null), true);
  const defaults = JSON.parse(emptySave.getItem(KEY));
  assert.equal(defaults.date, Core.getLocalDateKey(new Date()));
  assert.equal(defaults.todayCompletedCount, 0);
  assert.equal(defaults.cycleCount, 0);
  assert.equal(defaults.soundEnabled, true);
  assert.equal(defaults.notificationsEnabled, false);
  assert.deepEqual(defaults.durations, { focus: 25, shortBreak: 5, longBreak: 15 });

  // 支持传入 YYYY-MM-DD 字符串日期
  const stringDateSave = new MemoryStorage();
  assert.equal(Storage.savePersistedState(stringDateSave, {
    date: '2026-08-09',
    todayCompletedCount: 1,
    cycleCount: 1,
    soundEnabled: true,
    notificationsEnabled: false,
    durations: { focus: 25, shortBreak: 5, longBreak: 15 },
  }), true);
  const parsedStringDate = JSON.parse(stringDateSave.getItem(KEY));
  assert.equal(parsedStringDate.date, '2026-08-09');
  assert.equal(parsedStringDate.todayCompletedCount, 1);
});

test('非法保存数据不覆盖已有有效数据', () => {
  const storage = new MemoryStorage();
  const day = new Date(2026, 7, 8, 12, 0, 0);
  assert.equal(Storage.savePersistedState(storage, {
    date: day,
    todayCompletedCount: 1,
    cycleCount: 1,
    soundEnabled: false,
    notificationsEnabled: false,
    durations: { focus: 25, shortBreak: 5, longBreak: 15 },
  }), true);

  storage.failSet = true;
  assert.equal(Storage.savePersistedState(storage, {
    date: day,
    todayCompletedCount: 4,
    cycleCount: 4,
  }), false);

  const loaded = Storage.loadPersistedState(storage, day);
  assert.equal(loaded.todayCompletedCount, 1);
  assert.equal(loaded.cycleCount, 1);
  assert.equal(loaded.soundEnabled, false);
});
