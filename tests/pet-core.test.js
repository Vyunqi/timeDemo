'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

const Core = require('../src/pet-core.js');
const PetStorage = require('../src/pet-storage.js');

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

const PET_KEY = 'timeDemo.pet.v1';

test('pet-core 导出常量与冻结物种清单符合蓝图契约', () => {
  assert.equal(Core.PET_SCHEMA_VERSION, 1);
  assert.equal(Core.PET_STORAGE_KEY, PET_KEY);
  assert.equal(Core.DEFAULT_SPECIES_ID, 'cat');
  assert.deepEqual(Array.from(Core.SPECIES_IDS), ['cat', 'dog', 'redPanda', 'penguin']);
  assert.deepEqual(Array.from(Core.SPECIES_IDS), Core.getSpeciesIds());
  assert.notEqual(Core.getSpeciesIds(), Core.SPECIES_IDS);
  assert.deepEqual(Array.from(Core.ACCESSORY_IDS), ['collar', 'charm', 'sparkle', 'crown']);
  assert.deepEqual(Array.from(Core.AURA_LEVELS), ['none', 'warm', 'glow', 'radiant']);
  assert.deepEqual(Array.from(Core.REACTION_TYPES), ['pet', 'greet', 'celebrate', 'eat', 'levelUp']);
  assert.deepEqual(Array.from(Core.ACTION_TYPES), [
    'idle',
    'focus',
    'shortBreak',
    'longBreak',
    'greet',
    'pet',
    'celebrate',
    'eat',
    'levelUp',
  ]);
  assert.deepEqual(Array.from(Core.AMBIENT_ACTIONS), ['idle', 'focus', 'shortBreak', 'longBreak']);
  assert.equal(Core.SPECIES.length, 4);
  assert.ok(Object.isFrozen(Core.SPECIES));
  assert.ok(Object.isFrozen(Core.SPECIES_IDS));
  Core.SPECIES.forEach((species) => {
    assert.ok(Object.isFrozen(species));
    assert.ok(Object.isFrozen(species.lines));
    assert.ok(Object.isFrozen(species.colors));
    Object.keys(species.lines).forEach((scene) => {
      assert.ok(Object.isFrozen(species.lines[scene]));
    });
  });
});

test('4 只冻结物种的中文名、专属零食与性格气质精确匹配', () => {
  const expected = [
    ['cat', '小猫', '小鱼干', '软萌乖巧奶油橘猫'],
    ['dog', '小狗', '骨头饼干', '热情元气焦糖柴犬'],
    ['redPanda', '小熊猫', '脆竹笋', '害羞爱举爪暖栗小熊猫'],
    ['penguin', '小企鹅', '小银鱼', '憨态可掬雾蓝小企鹅'],
  ];
  expected.forEach(([id, name, treatName, personality], index) => {
    const species = Core.SPECIES[index];
    assert.equal(species.id, id);
    assert.equal(species.name, name);
    assert.equal(species.treatName, treatName);
    assert.equal(species.personality, personality);
    assert.equal(Core.getSpecies(id), species);
    assert.equal(Core.getTreatName(id), treatName);
    assert.ok(species.colors && species.colors.fur && species.colors.ink);
  });
  assert.equal(Core.getSpecies('Cat'), null);
  assert.equal(Core.getSpecies('snake'), null);
  assert.equal(Core.getSpecies(null), null);
  assert.equal(Core.getSpecies(undefined), null);
  assert.equal(Core.getSpecies({ id: 'cat' }), null);
});

test('normalizeSpeciesId 白名单严格校验与兜底', () => {
  ['cat', 'dog', 'redPanda', 'penguin'].forEach((id) => {
    assert.equal(Core.isValidSpecies(id), true);
    assert.equal(Core.normalizeSpeciesId(id), id);
  });
  ['Cat', 'REDPANDA', ' cat ', 'rabbit', '', null, undefined, 0, 1, {}, [], true].forEach((invalid) => {
    assert.equal(Core.isValidSpecies(invalid), false);
    assert.equal(Core.normalizeSpeciesId(invalid), 'cat');
    assert.equal(Core.normalizeSpeciesId(invalid, 'dog'), 'dog');
  });
  assert.equal(Core.normalizeSpeciesId('penguin', 'not-a-species'), 'penguin');
  assert.equal(Core.normalizeSpeciesId(null, 'penguin'), 'penguin');
  assert.equal(Core.normalizeSpeciesId(null, 'invalid-fallback'), 'cat');
});

test('每只宠物拥有完整非空台词池，宠物轻抚台词为 1-2 句轮换', () => {
  const requiredScenes = ['greet', 'idle', 'focus', 'paused', 'shortBreak', 'longBreak', 'pet', 'complete'];
  Core.SPECIES.forEach((species) => {
    requiredScenes.forEach((scene) => {
      const lines = Core.getLines(species.id, scene);
      assert.ok(Array.isArray(lines) && lines.length >= 1, `${species.id}.${scene} 应至少 1 句`);
      lines.forEach((line) => {
        assert.equal(typeof line, 'string');
        assert.ok(line.trim().length > 0);
      });
    });
    assert.equal(species.lines.pet.length, 2);
    assert.equal(Core.getLines(species.id, 'unknown-scene').length, 1);
    assert.equal(Core.getLines('unknown-species', 'pet').length, 2);
  });

  assert.equal(Core.pickLine('cat', 'greet', 0), '喵呜~ 今天由我陪你专注呀');
  assert.equal(Core.pickLine('cat', 'pet', 0), '呼噜呼噜~ 摸摸头好舒服呀');
  assert.equal(Core.pickLine('cat', 'pet', 1), '再顺两下毛嘛喵~');
  assert.equal(Core.pickLine('cat', 'pet', 2), '呼噜呼噜~ 摸摸头好舒服呀');
  assert.equal(Core.pickLine('cat', 'pet', -3), '再顺两下毛嘛喵~');
  assert.equal(Core.pickLine('cat', 'pet', NaN), '呼噜呼噜~ 摸摸头好舒服呀');
  assert.equal(Core.pickLine('cat', 'pet', '1'), '呼噜呼噜~ 摸摸头好舒服呀');
  assert.equal(Core.pickLine('dog', 'complete', 0), '好耶！干得漂亮，快奖励自己歇一歇！');
  assert.equal(Core.pickLine('redPanda', 'focus', 0), '托着下巴陪你，这一轮稳稳的');
  assert.equal(Core.pickLine('penguin', 'longBreak', 0), '缩起脖子打个小盹，慢慢恢复精力');
  assert.equal(Core.pickLine('invalid', 'missing', 0), '准备好了吗？点开始我就乖乖坐好~');

  // getLines 返回副本，不暴露内部数组引用
  const copy = Core.getLines('cat', 'pet');
  copy.push('mutated');
  assert.equal(Core.getLines('cat', 'pet').length, 2);
});

test('deriveAmbient 完整映射三态与四状态及环境小标', () => {
  const cases = [
    ['focus', 'idle', 'idle', '准备中', 'idle'],
    ['shortBreak', 'idle', 'idle', '准备中', 'idle'],
    ['longBreak', 'idle', 'idle', '准备中', 'idle'],
    ['focus', 'running', 'focus', '陪你专注', 'focus'],
    ['shortBreak', 'running', 'shortBreak', '一起放松', 'shortBreak'],
    ['longBreak', 'running', 'longBreak', '安静打盹', 'longBreak'],
    ['focus', 'paused', 'idle', '等你回来', 'paused'],
    ['shortBreak', 'paused', 'idle', '等你回来', 'paused'],
    ['focus', 'completed', 'idle', '本轮完成', 'complete'],
    ['shortBreak', 'completed', 'idle', '本轮完成', 'idle'],
    ['longBreak', 'completed', 'idle', '本轮完成', 'idle'],
  ];
  cases.forEach(([mode, status, action, label, scene]) => {
    const ambient = Core.deriveAmbient(mode, status);
    assert.equal(ambient.action, action, `${mode}/${status} action`);
    assert.equal(ambient.label, label, `${mode}/${status} label`);
    assert.equal(ambient.scene, scene, `${mode}/${status} scene`);
    assert.equal(ambient.mode, mode);
    assert.equal(ambient.status, status);
  });

  const fallback = Core.deriveAmbient('bogus', 'weird');
  assert.deepEqual(fallback, {
    mode: 'focus',
    status: 'idle',
    action: 'idle',
    label: '准备中',
    scene: 'idle',
  });
  assert.equal(Core.deriveAmbient(undefined, undefined).label, '准备中');
  assert.equal(Core.deriveAmbient('shortBreak', 'running').label, '一起放松');
});

test('反应类型、优先级与基础时长符合蓝图', () => {
  assert.deepEqual(Core.REACTION_PRIORITY, {
    greet: 2,
    pet: 2,
    celebrate: 4,
    eat: 4,
    levelUp: 5,
  });
  assert.deepEqual(Core.REACTION_DURATIONS, {
    greet: 900,
    pet: 1100,
    celebrate: 2200,
    eat: 1600,
    levelUp: 2800,
  });
  Core.REACTION_TYPES.forEach((type) => {
    assert.equal(Core.isValidReactionType(type), true);
    assert.equal(Core.getReactionPriority(type), Core.REACTION_PRIORITY[type]);
    assert.equal(Core.getReactionDuration(type), Core.REACTION_DURATIONS[type]);
  });
  ['unknown', '', null, undefined, 1, 'Pet'].forEach((invalid) => {
    assert.equal(Core.isValidReactionType(invalid), false);
    assert.equal(Core.getReactionPriority(invalid), 0);
    assert.equal(Core.getReactionDuration(invalid), 0);
  });
  Core.ACTION_TYPES.forEach((action) => {
    assert.equal(Core.isValidActionType(action), true);
  });
  assert.equal(Core.isValidActionType('jump'), false);
  assert.equal(Core.isValidActionType(null), false);

  // duration 覆盖值钳制到 200..6000ms 并取整
  assert.equal(Core.getReactionDuration('pet', 1500), 1500);
  assert.equal(Core.getReactionDuration('pet', 10), 200);
  assert.equal(Core.getReactionDuration('pet', 99999), 6000);
  assert.equal(Core.getReactionDuration('pet', 1234.6), 1235);
  assert.equal(Core.getReactionDuration('pet', '1500'), 1100);
  assert.equal(Core.getReactionDuration('pet', NaN), 1100);
  assert.equal(Core.getReactionDuration('pet', Infinity), 1100);
});

test('normalizeModifiers 默认值、合法输入与边界钳制', () => {
  assert.deepEqual(Core.normalizeModifiers(), {
    tier: 0,
    accessories: [],
    actionBoost: 1,
    aura: 'none',
    levelIndex: null,
  });
  assert.deepEqual(Core.normalizeModifiers(null), {
    tier: 0,
    accessories: [],
    actionBoost: 1,
    aura: 'none',
    levelIndex: null,
  });

  const full = Core.normalizeModifiers({
    tier: 3,
    accessories: ['collar', 'charm', 'sparkle', 'crown'],
    actionBoost: 1.6,
    aura: 'radiant',
    levelIndex: 4,
  });
  assert.deepEqual(full, {
    tier: 3,
    accessories: ['collar', 'charm', 'sparkle', 'crown'],
    actionBoost: 1.6,
    aura: 'radiant',
    levelIndex: 4,
  });

  // 配饰：过滤未知、去重并按固定顺序归一
  assert.deepEqual(
    Core.normalizeModifiers({ accessories: ['crown', 'unknown', 'collar', 'collar', 5, null, 'charm'] }).accessories,
    ['collar', 'charm', 'crown']
  );
  assert.deepEqual(Core.normalizeModifiers({ accessories: 'collar' }).accessories, []);
  assert.deepEqual(Core.normalizeModifiers({ accessories: [] }).accessories, []);

  // tier 钳制与取整
  assert.equal(Core.normalizeModifiers({ tier: 2 }).tier, 2);
  assert.equal(Core.normalizeModifiers({ tier: 2.9 }).tier, 2);
  assert.equal(Core.normalizeModifiers({ tier: 9 }).tier, 3);
  assert.equal(Core.normalizeModifiers({ tier: -2 }).tier, 0);
  assert.equal(Core.normalizeModifiers({ tier: '3' }).tier, 0);
  assert.equal(Core.normalizeModifiers({ tier: NaN }).tier, 0);

  // actionBoost 钳制 0.5..2
  assert.equal(Core.normalizeModifiers({ actionBoost: 1.15 }).actionBoost, 1.15);
  assert.equal(Core.normalizeModifiers({ actionBoost: 0.1 }).actionBoost, 0.5);
  assert.equal(Core.normalizeModifiers({ actionBoost: 9 }).actionBoost, 2);
  assert.equal(Core.normalizeModifiers({ actionBoost: '1.5' }).actionBoost, 1);
  assert.equal(Core.normalizeModifiers({ actionBoost: Infinity }).actionBoost, 1);

  // aura 白名单
  Core.AURA_LEVELS.forEach((aura) => {
    assert.equal(Core.normalizeModifiers({ aura }).aura, aura);
  });
  assert.equal(Core.normalizeModifiers({ aura: 'super' }).aura, 'none');
  assert.equal(Core.normalizeModifiers({ aura: 2 }).aura, 'none');

  // levelIndex 仅接受 0..4 整数
  [0, 1, 2, 3, 4].forEach((levelIndex) => {
    assert.equal(Core.normalizeModifiers({ levelIndex }).levelIndex, levelIndex);
  });
  [-1, 5, 1.5, '2', NaN, null, undefined].forEach((levelIndex) => {
    assert.equal(Core.normalizeModifiers({ levelIndex }).levelIndex, null);
  });

  // 不修改入参
  const input = { tier: 2, accessories: ['collar'], actionBoost: 1.3, aura: 'glow' };
  const snapshot = JSON.stringify(input);
  const normalized = Core.normalizeModifiers(input);
  assert.equal(JSON.stringify(input), snapshot);
  normalized.accessories.push('crown');
  assert.deepEqual(input.accessories, ['collar']);
});

test('getParticleCount 按 Tier 返回 2/3/4/6 并兜底', () => {
  assert.deepEqual(Array.from(Core.PARTICLE_COUNT_BY_TIER), [2, 3, 4, 6]);
  assert.equal(Core.getParticleCount(0), 2);
  assert.equal(Core.getParticleCount(1), 3);
  assert.equal(Core.getParticleCount(2), 4);
  assert.equal(Core.getParticleCount(3), 6);
  assert.equal(Core.getParticleCount(9), 6);
  assert.equal(Core.getParticleCount(-1), 2);
  assert.equal(Core.getParticleCount('2'), 2);
  assert.equal(Core.getParticleCount(undefined), 2);
});

test('宠物选择默认值与归一化', () => {
  assert.deepEqual(Core.createDefaultSelection(), { schemaVersion: 1, species: 'cat' });
  assert.deepEqual(Core.normalizeSelection({ schemaVersion: 9, species: 'penguin' }), {
    schemaVersion: 1,
    species: 'penguin',
  });
  assert.deepEqual(Core.normalizeSelection({ species: 'redPanda' }), {
    schemaVersion: 1,
    species: 'redPanda',
  });
  assert.deepEqual(Core.normalizeSelection({ species: 'rabbit' }), {
    schemaVersion: 1,
    species: 'cat',
  });
  assert.deepEqual(Core.normalizeSelection(null), { schemaVersion: 1, species: 'cat' });
  assert.deepEqual(Core.normalizeSelection('dog'), { schemaVersion: 1, species: 'cat' });
  assert.deepEqual(Core.normalizeSelection(['dog']), { schemaVersion: 1, species: 'cat' });
});

/* -------------------- pet-storage 单元测试 -------------------- */

test('pet-storage 键固定为 timeDemo.pet.v1 且导出完整 API', () => {
  assert.equal(PetStorage.PET_STORAGE_KEY, PET_KEY);
  assert.equal(PetStorage.STORAGE_KEY, PET_KEY);
  assert.equal(PetStorage.SCHEMA_VERSION, 1);
  assert.equal(PetStorage.DEFAULT_SPECIES, 'cat');
  assert.equal(typeof PetStorage.loadPetSelection, 'function');
  assert.equal(typeof PetStorage.savePetSelection, 'function');
  assert.equal(typeof PetStorage.normalizePetSelection, 'function');
  assert.equal(typeof PetStorage.createDefaultSelection, 'function');
});

test('无存储数据、缺失 storage 与空值时返回默认选择 cat', () => {
  const storage = new MemoryStorage();
  assert.deepEqual(PetStorage.loadPetSelection(storage), { schemaVersion: 1, species: 'cat' });
  assert.equal(storage.getItemCalls, 1);
  assert.deepEqual(PetStorage.loadPetSelection(null), { schemaVersion: 1, species: 'cat' });
  assert.deepEqual(PetStorage.loadPetSelection(undefined), { schemaVersion: 1, species: 'cat' });
  assert.deepEqual(PetStorage.loadPetSelection({}), { schemaVersion: 1, species: 'cat' });
  assert.deepEqual(PetStorage.loadPetSelection({ getItem: () => null }), {
    schemaVersion: 1,
    species: 'cat',
  });
  assert.deepEqual(PetStorage.loadPetSelection({ getItem: () => '   ' }), {
    schemaVersion: 1,
    species: 'cat',
  });
});

test('保存与读取 4 只宠物往返一致，JSON 结构精确符合 Schema', () => {
  const storage = new MemoryStorage();
  ['cat', 'dog', 'redPanda', 'penguin'].forEach((species) => {
    assert.equal(PetStorage.savePetSelection(storage, { species }), true);
    const raw = storage.getItem(PET_KEY);
    assert.deepEqual(JSON.parse(raw), { schemaVersion: 1, species });
    assert.deepEqual(PetStorage.loadPetSelection(storage), { schemaVersion: 1, species });
  });
  assert.equal(storage.getItem(PET_KEY) !== null, true);
  assert.equal(storage.getItem('timeDemo.pomodoro.v1'), null);
});

test('savePetSelection 接受字符串物种、非法物种归一化与空值写入默认值', () => {
  const storage = new MemoryStorage();
  assert.equal(PetStorage.savePetSelection(storage, 'dog'), true);
  assert.deepEqual(JSON.parse(storage.getItem(PET_KEY)), { schemaVersion: 1, species: 'dog' });

  assert.equal(PetStorage.savePetSelection(storage, { species: 'rabbit' }), true);
  assert.deepEqual(JSON.parse(storage.getItem(PET_KEY)), { schemaVersion: 1, species: 'cat' });

  assert.equal(PetStorage.savePetSelection(storage, null), true);
  assert.deepEqual(JSON.parse(storage.getItem(PET_KEY)), { schemaVersion: 1, species: 'cat' });

  assert.equal(PetStorage.savePetSelection(storage, undefined), true);
  assert.deepEqual(JSON.parse(storage.getItem(PET_KEY)), { schemaVersion: 1, species: 'cat' });
});

test('损坏 JSON、非法结构与 schemaVersion 异常时安全回退 cat', () => {
  const invalidPayloads = [
    '{not valid json',
    '',
    '   ',
    'null',
    '[]',
    '123',
    '"text"',
    'true',
    '{"date":',
    '{"species":123}',
    '{"species":"rabbit"}',
    '{"species":null}',
    '{"species":["dog"]}',
  ];
  invalidPayloads.forEach((payload) => {
    const storage = new MemoryStorage({ [PET_KEY]: payload });
    assert.deepEqual(
      PetStorage.loadPetSelection(storage),
      { schemaVersion: 1, species: 'cat' },
      `载荷 ${payload} 应回退 cat`
    );
  });

  const validWithOldVersion = new MemoryStorage({
    [PET_KEY]: JSON.stringify({ schemaVersion: 99, species: 'redPanda' }),
  });
  assert.deepEqual(PetStorage.loadPetSelection(validWithOldVersion), {
    schemaVersion: 1,
    species: 'redPanda',
  });

  const zeroVersionWithValidSpecies = new MemoryStorage({
    [PET_KEY]: JSON.stringify({ schemaVersion: 0, species: 'dog' }),
  });
  assert.deepEqual(PetStorage.loadPetSelection(zeroVersionWithValidSpecies), {
    schemaVersion: 1,
    species: 'dog',
  });
});

test('getItem/setItem 抛异常与 storage 缺失时不抛错且不破坏已有数据', () => {
  const readBlocked = new MemoryStorage();
  readBlocked.failGet = true;
  assert.deepEqual(PetStorage.loadPetSelection(readBlocked), { schemaVersion: 1, species: 'cat' });

  const writeBlocked = new MemoryStorage();
  writeBlocked.failSet = true;
  assert.equal(PetStorage.savePetSelection(writeBlocked, { species: 'dog' }), false);
  assert.equal(PetStorage.savePetSelection(null, { species: 'dog' }), false);
  assert.equal(PetStorage.savePetSelection(undefined, { species: 'dog' }), false);
  assert.equal(PetStorage.savePetSelection({}, { species: 'dog' }), false);

  const storage = new MemoryStorage();
  assert.equal(PetStorage.savePetSelection(storage, { species: 'penguin' }), true);
  storage.failSet = true;
  assert.equal(PetStorage.savePetSelection(storage, { species: 'cat' }), false);
  assert.deepEqual(PetStorage.loadPetSelection(storage), { schemaVersion: 1, species: 'penguin' });
});

test('宠物存储独立于番茄钟快照，不受跨日逻辑影响', () => {
  const pomodoroKey = 'timeDemo.pomodoro.v1';
  const pomodoroPayload = JSON.stringify({
    date: '2026-03-14',
    todayCompletedCount: 3,
    cycleCount: 2,
    soundEnabled: false,
    notificationsEnabled: true,
    durations: { focus: 25, shortBreak: 5, longBreak: 15 },
  });
  const storage = new MemoryStorage({ [pomodoroKey]: pomodoroPayload });
  assert.equal(PetStorage.savePetSelection(storage, { species: 'redPanda' }), true);
  assert.equal(storage.getItem(pomodoroKey), pomodoroPayload);
  assert.deepEqual(PetStorage.loadPetSelection(storage), { schemaVersion: 1, species: 'redPanda' });
  // 多次读取结果稳定，不存在按日期归零行为
  assert.deepEqual(PetStorage.loadPetSelection(storage), { schemaVersion: 1, species: 'redPanda' });
});
