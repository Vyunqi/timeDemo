'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');

const C = require('../shared/contract.js');

function makeSnapshot(overrides) {
  const base = {
    revision: 1,
    atMs: 1767000000000,
    timer: {
      mode: 'focus',
      status: 'running',
      remainingMs: 1500000,
      totalMs: 1500000,
      endTimestamp: 1767000900000,
      soundEnabled: true,
      recommendedNextMode: null,
      primary: { kind: 'pause', label: '暂停', next: null },
      completion: null,
    },
    pet: {
      species: 'cat',
      modifiers: { tier: 1, accessories: ['collar'], actionBoost: 1, aura: 'warm', levelIndex: 1 },
      ambientAction: 'focus',
      ambientLabel: '陪你专注',
    },
    bond: {
      species: 'cat',
      treats: 3,
      treatName: '小鱼干',
      treatId: 'driedFish',
      cooldownRemainingMs: 0,
      affection: 24,
      levelIndex: 1,
      levelName: '伙伴',
      badgeText: 'Lv.2 伙伴',
    },
    ui: {
      modalOpen: false,
      canPrimary: true,
      mainVisible: true,
      mainActivated: true,
      audioOwner: 'main',
      soundEnabled: true,
      reducedMotion: false,
    },
    completion: null,
  };
  const out = JSON.parse(JSON.stringify(base));
  const src = overrides || {};
  ['timer', 'pet', 'bond', 'ui'].forEach((key) => {
    if (src[key]) Object.assign(out[key], src[key]);
  });
  if ('revision' in src) out.revision = src.revision;
  if ('atMs' in src) out.atMs = src.atMs;
  if ('completion' in src) out.completion = src.completion;
  return out;
}

function monitor(overrides) {
  return Object.assign(
    {
      name: '\\\\.\\DISPLAY1',
      left: 0,
      top: 0,
      right: 1920,
      bottom: 1032,
      screenLeft: 0,
      screenTop: 0,
      screenRight: 1920,
      screenBottom: 1080,
      scaleFactor: 1,
      isPrimary: true,
    },
    overrides || {}
  );
}

/* -------------------- 1. 跨窗契约：意图 / revision / token 去重 -------------------- */

test('contract: 意图校验、revision 单调与 token / 音频 id 去重', () => {
  assert.deepEqual(C.validateIntent({ id: 'p1', type: 'primary', payload: null }), {
    id: 'p1',
    type: 'primary',
    payload: null,
  });
  assert.deepEqual(C.validateIntent({ id: 'p2', type: 'setSpecies', payload: { species: 'dog', extra: 1 } }), {
    id: 'p2',
    type: 'setSpecies',
    payload: { species: 'dog' },
  });
  assert.equal(C.validateIntent({ type: 'setSpecies', payload: { species: 'alien' } }), null);
  assert.equal(C.validateIntent({ type: 'hack', payload: {} }), null);
  assert.equal(C.validateIntent(null), null);
  // 缺失 id 时生成非空 id
  const generated = C.validateIntent({ type: 'feed' });
  assert.equal(generated.type, 'feed');
  assert.ok(generated.id.length > 0);

  const revisions = C.createRevisionTracker();
  assert.equal(revisions.accept({ revision: 1 }), true);
  assert.equal(revisions.accept({ revision: 1 }), true);
  assert.equal(revisions.accept({ revision: 3 }), true);
  assert.equal(revisions.accept({ revision: 2 }), false, '旧 revision 必须丢弃');
  assert.equal(revisions.accept({ revision: 3 }), true);
  revisions.reset();
  assert.equal(revisions.accept({ revision: 0 }), true);

  const tokens = C.createTokenDeduper(2);
  assert.equal(tokens.accept('token-a'), true);
  assert.equal(tokens.accept('token-a'), false, '同一完成 token 只允许庆祝一次');
  assert.equal(tokens.accept(''), false);
  assert.equal(tokens.accept(null), false);
  assert.equal(tokens.accept('token-b'), true);
  assert.equal(tokens.accept('token-c'), true);
  assert.equal(tokens.has('token-a'), false, '超上限后淘汰最旧 token');
  assert.equal(tokens.size(), 2);
  assert.equal(tokens.accept('token-c'), false);
});

test('contract: derivePetUi 覆盖三态、投喂、模态、提示与工具提示', () => {
  const running = C.derivePetUi(makeSnapshot());
  assert.equal(running.mode, 'focus');
  assert.equal(running.status, 'running');
  assert.equal(running.statusLabel, '专注中');
  assert.equal(running.ambientAction, 'focus');
  assert.equal(running.ambientLabel, '陪你专注');
  assert.equal(running.timeText, '15:00');
  assert.equal(running.primaryLabel, '暂停');
  assert.equal(running.feedLabel, '投喂 · 3');
  assert.equal(running.feedDisabled, false);
  assert.equal(running.treatName, '小鱼干');
  assert.equal(running.canPrimary, true);
  assert.equal(running.audioOwner, 'main');
  assert.equal(running.tooltip, 'timeDemo · 专注中 15:00');
  assert.equal(running.speciesName, '小猫');

  const paused = C.derivePetUi(
    makeSnapshot({
      timer: {
        mode: 'shortBreak',
        status: 'paused',
        remainingMs: 61000,
        endTimestamp: null,
        primary: { kind: 'resume', label: '继续', next: null },
      },
      ui: { modalOpen: true, mainVisible: false },
      bond: { cooldownRemainingMs: 900, treats: 2 },
    })
  );
  assert.equal(paused.statusLabel, '已暂停');
  assert.equal(paused.ambientAction, 'idle');
  assert.equal(paused.primaryLabel, '继续');
  assert.equal(paused.feedDisabled, true);
  assert.equal(paused.feedReason, 'cooldown');
  assert.equal(paused.feeding, true);
  assert.equal(paused.canPrimary, false);
  assert.equal(paused.modalOpen, true);
  assert.equal(paused.tooltip, 'timeDemo · 已暂停 01:01');

  const empty = C.derivePetUi(
    makeSnapshot({
      timer: {
        mode: 'longBreak',
        status: 'idle',
        remainingMs: 900000,
        endTimestamp: null,
        primary: null,
      },
      bond: { treats: 0, cooldownRemainingMs: 0, treatName: '', treatId: '' },
      pet: { species: 'penguin' },
    })
  );
  assert.equal(empty.statusLabel, '准备中');
  assert.equal(empty.primaryKind, 'start');
  assert.equal(empty.primaryLabel, '开始长休');
  assert.equal(empty.feedDisabled, true);
  assert.equal(empty.feedReason, 'empty');
  assert.equal(empty.treatName, '小银鱼');
  assert.equal(empty.treatId, 'silverFish');
  assert.equal(empty.speciesName, '小企鹅');
  assert.equal(empty.tooltip, 'timeDemo 桌面小宠');

  const completed = C.derivePetUi(
    makeSnapshot({
      timer: {
        mode: 'focus',
        status: 'completed',
        remainingMs: 0,
        totalMs: 1500000,
        endTimestamp: null,
        recommendedNextMode: 'shortBreak',
        primary: { kind: 'next', label: '开始短休息', next: 'shortBreak' },
        completion: { title: '番茄专注已完成', desc: '休息 5 分钟', primary: '开始短休息', secondary: '再专注一轮' },
      },
      completion: { lastToken: 'completion:focus:123', mode: 'focus', nextMode: 'shortBreak', settledAtMs: 1767000900000 },
    })
  );
  assert.equal(completed.completed, true);
  assert.equal(completed.status, 'completed');
  assert.equal(completed.primaryLabel, '开始短休息');
  assert.equal(completed.completion.lastToken, 'completion:focus:123');
  assert.equal(completed.completionCopy.title, '番茄专注已完成');
  assert.equal(completed.tooltip, 'timeDemo 桌面小宠');
});

/* -------------------- 2. 音频单源 / 形态 A·B -------------------- */

test('contract: 音频单源路由与静音策略', () => {
  assert.equal(
    C.resolveAudioOwner({ mainVisible: true, mainActivated: true, soundEnabled: true }),
    'main'
  );
  assert.equal(
    C.resolveAudioOwner({ mainVisible: false, mainActivated: true, soundEnabled: true }),
    'pet',
    '主窗隐藏在托盘 -> 桌宠兜底'
  );
  assert.equal(
    C.resolveAudioOwner({ mainVisible: true, mainActivated: false, soundEnabled: true }),
    'pet',
    '主窗从未被用户激活（无 AudioContext）-> 桌宠兜底'
  );
  assert.equal(
    C.resolveAudioOwner({ mainVisible: true, mainActivated: true, forcePet: true, soundEnabled: true }),
    'pet',
    '桌宠直接点击触发的交互强制由桌宠发声（有手势可解锁）'
  );
  assert.equal(
    C.resolveAudioOwner({ mainVisible: true, mainActivated: true, soundEnabled: false }),
    'muted'
  );
  assert.equal(C.shouldForwardAudioToPet({ mainVisible: false, mainActivated: true }), true);
  assert.equal(C.shouldForwardAudioToPet({ mainVisible: true, mainActivated: true }), false);
  assert.equal(C.shouldForwardAudioToPet({ mainVisible: true, mainActivated: true, forcePet: true }), true);
});

test('contract: 形态 A 常显胶囊 / 形态 B 悬停显切换逻辑', () => {
  assert.equal(C.normalizeDisplayMode('capsule'), 'capsule');
  assert.equal(C.normalizeDisplayMode('hover'), 'hover');
  assert.equal(C.normalizeDisplayMode('bad'), 'capsule');
  assert.equal(C.shouldShowCapsule('capsule', false), true);
  assert.equal(C.shouldShowCapsule('hover', false), false);
  assert.equal(C.shouldShowCapsule('hover', true), true);
  assert.equal(C.shouldShowCapsule('capsule', true), true);
  assert.equal(C.formatSpeciesMenuLabel('dog'), '小狗（骨头饼干）');
  assert.equal(C.formatSpeciesMenuLabel('alien'), '小猫（小鱼干）');
  assert.equal(C.formatFeedMenuLabel({ treats: 3, treatName: '小鱼干' }, 'cat'), '投喂小鱼干 · 3');
  assert.equal(C.formatFeedMenuLabel({ treats: 0, treatName: '' }, 'penguin'), '投喂小银鱼 · 0');
});

/* -------------------- 3. 4px 拖拽阈值与命中区 -------------------- */

test('contract: 4px 拖拽阈值边界与轻点/拖拽/锁定取消分类', () => {
  assert.equal(C.DRAG_THRESHOLD_CSS, 4);
  assert.equal(C.isDragDistance(4, 0), false);
  assert.equal(C.isDragDistance(0, 4), false);
  assert.equal(C.isDragDistance(3, 2), false);
  assert.equal(C.isDragDistance(4.01, 0), true);
  assert.equal(C.isDragDistance(3, 3), true);
  assert.equal(C.classifyPointerEnd({ dx: 2, dy: 2, locked: false }), 'tap');
  assert.equal(C.classifyPointerEnd({ dx: 4, dy: 0, locked: false }), 'tap');
  assert.equal(C.classifyPointerEnd({ dx: 5, dy: 0, locked: false }), 'drag');
  assert.equal(C.classifyPointerEnd({ dx: 5, dy: 0, locked: true }), 'cancel');
  assert.equal(C.classifyPointerEnd({ dx: 2, dy: 1, locked: true }), 'tap');
  assert.equal(C.classifyPointerEnd({ dragging: true, dx: 1, dy: 1 }), 'drag');
  assert.equal(C.pointerDistance(3, 4), 5);
});

test('contract: 命中矩形计算、4px 外扩滞回与隐藏区排除', () => {
  const regions = C.computeHitRegions({
    petRect: { x: 50, y: 60, w: 80, h: 84 },
    capsuleRect: { x: 58, y: 154, w: 80, h: 24 },
    controlsRects: [
      { id: 'controls:primary', x: 20, y: 184, w: 60, h: 24 },
      { id: 'controls:feed', x: 84, y: 184, w: 56, h: 24 },
      { id: 'controls:main', x: 144, y: 184, w: 36, h: 24 },
    ],
    bubbleRect: { x: 8, y: 4, w: 180, h: 44 },
    showCapsule: true,
    showControls: true,
    showBubbleAction: true,
  });
  assert.equal(regions.length, 6);
  const pet = regions.find((r) => r.id === 'pet');
  assert.deepEqual(pet, { id: 'pet', x: 46, y: 56, w: 88, h: 92 });
  assert.equal(C.hitTestRegions(regions, 50, 60), true);
  assert.equal(C.hitTestRegions(regions, 45, 60), false);
  assert.equal(C.hitTestRegions(regions, 45, 60, 4), true, '已交互态外扩 4px 滞回');
  assert.equal(C.hitTestRegions(regions, 30, 190), true);
  assert.equal(C.hitTestRegions(regions, 10, 10), true);

  const minimal = C.computeHitRegions({
    petRect: { x: 50, y: 60, w: 80, h: 84 },
    capsuleRect: { x: 58, y: 154, w: 80, h: 24 },
    controlsRects: [{ id: 'controls:main', x: 80, y: 184, w: 36, h: 24 }],
    bubbleRect: { x: 8, y: 4, w: 180, h: 44 },
    showCapsule: false,
    showControls: false,
    showBubbleAction: false,
  });
  assert.equal(minimal.length, 1);
  assert.equal(minimal[0].id, 'pet');
  assert.equal(C.hitTestRegions(minimal, 100, 170), false, '形态 B 收起胶囊后该区域必须穿透');
});

test('contract: 116×36 宽幅场景常量与背景阶梯命中矩形合并', () => {
  assert.equal(C.WINDOW_WIDTH, 260);
  assert.equal(C.WINDOW_HEIGHT, 152);
  assert.equal(C.CANVAS_LOGICAL_WIDTH, 116);
  assert.equal(C.CANVAS_LOGICAL_HEIGHT, 36);
  assert.equal(C.CANVAS_CSS_WIDTH, 232);
  assert.equal(C.CANVAS_CSS_HEIGHT, 72);
  assert.equal(C.STAGE_OFFSET_X, 0);
  assert.equal(C.STAGE_OFFSET_Y, 0);
  assert.equal(C.FOOT_ROW, 28);
  assert.equal(C.FOOT_BOTTOM_CSS, 76);
  assert.equal(C.PET_STAGE_WIDTH, 116);
  assert.equal(C.PET_STAGE_MIN_X, 4);
  assert.equal(C.PET_STAGE_MAX_X, 88);
  assert.equal(C.PET_STAGE_START_X, 46);
  const regions = C.computeHitRegions({
    backgroundRects: [
      { id: 'background:0', x: 10, y: 16, w: 60, h: 20 },
      { id: 'background:1', x: 2, y: 36, w: 120, h: 30 },
    ],
    showBackground: true,
    petRect: { x: 50, y: 60, w: 80, h: 84 },
    capsuleRect: { x: 48, y: 154, w: 100, h: 24 },
    showCapsule: true,
  });
  assert.deepEqual(regions.map((r) => r.id), [
    'background:0',
    'background:1',
    'pet',
    'capsule',
  ]);
  assert.equal(C.hitTestRegions(regions, 10, 16, 0), true);
  assert.equal(C.hitTestRegions(regions, 9, 16, 0), false, '背景外角必须可穿透');
  // showBackground=false 时，即使携带 backgroundRects 也不得拦截点击（纯净无背景）
  const plain = C.computeHitRegions({
    backgroundRects: [{ id: 'background:0', x: 10, y: 16, w: 60, h: 20 }],
    showBackground: false,
    petRect: { x: 50, y: 60, w: 80, h: 84 },
  });
  assert.deepEqual(plain.map((r) => r.id), ['pet']);
});

/* -------------------- 4. 任务栏磁吸、多屏回退与 80% 钳制 -------------------- */

test('contract: 任务栏磁吸阈值 28px、屏幕底边保护与左右边缘 18px', () => {
  const monitors = [monitor()];
  const snapped = C.snapWindowPosition({
    x: 700,
    y: 930,
    windowWidth: 260,
    windowHeight: 152,
    footBottomCss: 76,
    monitors: monitors,
  });
  assert.equal(snapped.snapped, true);
  assert.equal(snapped.dockedEdge, 'taskbar');
  assert.equal(snapped.y, 928, '1080p 屏幕下窗口底边不得越出 1080，取 min(1032-76=956, 1080-152=928)');

  const notSnapped = C.snapWindowPosition({
    x: 700,
    y: 925,
    windowWidth: 260,
    windowHeight: 152,
    footBottomCss: 76,
    monitors: monitors,
  });
  assert.equal(notSnapped.snapped, false);
  assert.equal(notSnapped.y, 925);

  const left = C.snapWindowPosition({
    x: 12,
    y: 400,
    windowWidth: 260,
    windowHeight: 152,
    footBottomCss: 76,
    monitors: monitors,
  });
  assert.equal(left.x, 0);
  assert.equal(left.dockedEdge, 'left');

  const right = C.snapWindowPosition({
    x: 1920 - 260 - 10,
    y: 400,
    windowWidth: 260,
    windowHeight: 152,
    footBottomCss: 76,
    monitors: monitors,
  });
  assert.equal(right.x, 1920 - 260);
  assert.equal(right.dockedEdge, 'right');
});

test('contract: 默认位置、80% 可见钳制、副屏拔出回退主屏', () => {
  const primary = monitor();
  const secondary = monitor({
    name: '\\\\.\\DISPLAY2',
    left: -2560,
    top: -121,
    right: -2560 + 2560,
    bottom: -121 + 1440 - 48,
    screenLeft: -2560,
    screenTop: -121,
    screenRight: -2560 + 2560,
    screenBottom: -121 + 1440,
    scaleFactor: 1.75,
    isPrimary: false,
  });

  const def = C.defaultWindowPosition({
    monitors: [primary],
    windowWidth: 260,
    windowHeight: 152,
    footBottomCss: 76,
  });
  assert.equal(def.x, 1636);
  assert.equal(def.y, 928);
  assert.equal(def.dockedEdge, 'taskbar');

  const keep = C.clampWindowPosition({
    x: 1680,
    y: 400,
    windowWidth: 260,
    windowHeight: 152,
    footBottomCss: 76,
    monitors: [primary],
  });
  assert.equal(keep.x, 1680);
  assert.equal(keep.clamped, false);
  assert.equal(keep.fallback, false);

  const clamped = C.clampWindowPosition({
    x: 1750,
    y: 400,
    windowWidth: 260,
    windowHeight: 152,
    footBottomCss: 76,
    monitors: [primary],
  });
  assert.equal(clamped.x, 1920 - 260);
  assert.equal(clamped.clamped, true);
  assert.equal(clamped.fallback, false);

  // 副屏坐标但副屏已拔掉：回退主屏右下角任务栏上方安全位
  const fallback = C.clampWindowPosition({
    x: -3000,
    y: 100,
    windowWidth: 260,
    windowHeight: 152,
    footBottomCss: 76,
    scaleFactor: 1.75,
    monitors: [primary],
  });
  assert.equal(fallback.fallback, true);
  assert.equal(fallback.monitorName, '\\\\.\\DISPLAY1');
  assert.equal(fallback.x, def.x);
  assert.equal(fallback.y, def.y);

  const onSecondary = C.clampWindowPosition({
    x: -1000,
    y: 100,
    windowWidth: 260,
    windowHeight: 152,
    footBottomCss: 76,
    scaleFactor: 1.75,
    monitors: [primary, secondary],
  });
  assert.equal(onSecondary.fallback, false);
  assert.equal(onSecondary.monitorName, '\\\\.\\DISPLAY2');
  assert.equal(onSecondary.scaleFactor, 1.75);
});

/* -------------------- 5. 静态契约：桌宠页不加载主窗业务/存储脚本 -------------------- */

test('contract: 桌宠页脚本加载边界（不加载 app.js/视图/存储）', () => {
  const root = path.resolve(__dirname, '..');
  const html = fs.readFileSync(path.join(root, 'pet-overlay.html'), 'utf8');
  assert.ok(html.includes('../src/pet-core.js'));
  assert.ok(html.includes('../src/pet-pixels.js'));
  assert.ok(html.includes('../src/audio.js'));
  assert.ok(html.includes('./shared/contract.js'));
  assert.ok(html.includes('./shared/dpi-canvas.js'));
  assert.ok(html.includes('./shared/pet-backgrounds.js'));
  assert.ok(html.includes('./shared/pet-scene-ai.js'));
  const dpiIndex = html.indexOf('./shared/dpi-canvas.js');
  const bgIndex = html.indexOf('./shared/pet-backgrounds.js');
  const aiIndex = html.indexOf('./shared/pet-scene-ai.js');
  const overlayIndex = html.indexOf('./pet-overlay.js');
  assert.ok(
    dpiIndex < bgIndex && bgIndex < aiIndex && aiIndex < overlayIndex,
    'pet-backgrounds.js 与 pet-scene-ai.js 必须按序位于 dpi-canvas.js 之后、pet-overlay.js 之前'
  );
  assert.ok(!/app\.js|pet-view\.js|bond-view\.js|shop-view\.js|storage\.js/.test(html));
  const hostAdapter = fs.readFileSync(path.join(root, 'shared/host-adapter.js'), 'utf8');
  assert.ok(hostAdapter.includes('HOST_AUDIO_PLAY'));
  assert.ok(hostAdapter.includes('arm_completion_alarm'));
  assert.ok(hostAdapter.includes('shell_report_ready'));
  assert.ok(hostAdapter.includes('backgrounds'));
  assert.ok(hostAdapter.includes('PomodoroPetBackgrounds'));
  assert.ok(hostAdapter.includes("platform: 'desktop-tauri'"));
  const overlay = fs.readFileSync(path.join(root, 'pet-overlay.js'), 'utf8');
  assert.ok(overlay.includes('HOST_COMPLETION'));
  assert.ok(overlay.includes('pet_update_hit_regions'));
  assert.ok(overlay.includes('shell_focus_main'));
  assert.ok(overlay.includes('hasPoseFrame'), '桌宠页必须使用 PR #8 Pixels.hasPoseFrame 兼容 V2 48 帧');
  assert.ok(overlay.includes('FRAME_CACHE_LIMIT'), '桌宠页帧缓存上限必须读取 PR #8 FRAME_CACHE_LIMIT');
  assert.ok(overlay.includes('backgroundRects'), '桌宠页命中区必须合并背景阶梯 hitRects');
  assert.ok(overlay.includes('resolvePointerSource'), '桌宠页手势来源必须支持 pet | prop | background');
  assert.ok(overlay.includes('SceneAi'), '桌宠页必须接入 pet-scene-ai.js');
  assert.ok(overlay.includes('triggerPropInteraction'), '桌宠页必须支持点击物件召唤互动');
  assert.ok(overlay.includes('findPropAt'), '桌宠页必须用 SceneAi.findPropAt 做物件热区命中');
  assert.ok(
    !/(window|globalThis)\.(localStorage|sessionStorage)|(localStorage|sessionStorage)\.(getItem|setItem|removeItem)/.test(
      overlay
    ),
    '桌宠页不得读写根 localStorage/sessionStorage'
  );
});
