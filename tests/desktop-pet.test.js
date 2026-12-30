'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const PetCore = require('../src/pet-core.js');
const PetPixels = require('../src/pet-pixels.js');
const Pwa = require('../src/pwa.js');
const PetView = require('../src/pet-view.js');
const BondView = require('../src/bond-view.js');
const DesktopPet = require('../src/desktop-pet.js');

const ROOT = path.resolve(__dirname, '..');
const NOW = 1766940000000;
const DESKTOP_CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36';
const DESKTOP_EDGE_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36 Edg/159.0.0.0';
const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const ANDROID_UA =
  'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36';
const WECHAT_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36 MicroMessenger/8.0.50';
const QQ_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36 QQ/9.9.15';

function makePwaPlatform(overrides) {
  return Pwa.detectPlatform(
    Object.assign(
      {
        userAgent: DESKTOP_CHROME_UA,
        maxTouchPoints: 0,
        standalone: false,
        protocol: 'https:',
        hostname: 'vyunqi.github.io',
        native: false,
      },
      overrides || {}
    )
  );
}

function withDocumentPiP(overrides) {
  return Object.assign(
    {
      platform: makePwaPlatform(),
      hasDocumentPiP: true,
      hasRequestWindow: true,
    },
    overrides || {}
  );
}

/* -------------------- 1. 纯核心：能力探测矩阵 -------------------- */

test('desktop-pet: 导出常量与无 DOM 安全 API 冒烟', async () => {
  assert.equal(typeof DesktopPet, 'object');
  assert.equal(globalThis.PomodoroDesktopPet, DesktopPet);
  assert.equal(DesktopPet.DEFAULT_PIP_WIDTH, 260);
  assert.equal(DesktopPet.DEFAULT_PIP_HEIGHT, 184);
  assert.equal(DesktopPet.MIN_PIP_WIDTH, 240);
  assert.equal(DesktopPet.MIN_PIP_HEIGHT, 148);
  assert.equal(typeof DesktopPet.resolveDesktopPetSupport, 'function');
  assert.equal(typeof DesktopPet.deriveMiniPetViewModel, 'function');
  assert.equal(typeof DesktopPet.clampPipWindowSize, 'function');
  assert.equal(typeof DesktopPet.formatCountdown, 'function');
  assert.equal(typeof DesktopPet.resolveRemainingMs, 'function');

  // Node 无 DOM：能力探测安全早退，不触碰 document/window
  const nodeSupport = DesktopPet.resolveDesktopPetSupport();
  assert.equal(nodeSupport.supported, false);
  assert.equal(nodeSupport.shouldShow, false);
  assert.equal(nodeSupport.reason, 'no-dom');

  assert.equal(DesktopPet.init(), false);
  assert.equal(DesktopPet.isPipOpen(), false);
  assert.equal(DesktopPet.closePipWindow(), false);
  assert.equal(DesktopPet.getSupport(), null);
  assert.equal(await DesktopPet.openPipWindow(), false);
  assert.equal(await DesktopPet.togglePipWindow(), false);

  // 视图层 Node 无 DOM 只读安全 API
  assert.equal(PetView.performPetTap(), null);
  const petSnap = PetView.getStageSnapshot();
  assert.equal(typeof petSnap, 'object');
  assert.equal(petSnap.species, 'cat');
  assert.equal(petSnap.ambientAction, 'idle');
  assert.equal(petSnap.stage, null);
  const feedResult = BondView.feed({ skipDomFly: true });
  assert.equal(feedResult.ok, false);
  assert.equal(feedResult.reason, 'unavailable');
  assert.equal(typeof BondView.feed, 'function');
});

test('desktop-pet: 桌面 Chrome/Edge 支持 Document PiP 时显示入口（含 file://）', () => {
  const chrome = DesktopPet.resolveDesktopPetSupport(withDocumentPiP());
  assert.equal(chrome.supported, true);
  assert.equal(chrome.shouldShow, true);
  assert.equal(chrome.reason, 'ok');
  assert.equal(chrome.isDesktop, true);
  assert.equal(chrome.isFile, false);
  assert.equal(chrome.hasRequestWindow, true);

  const edge = DesktopPet.resolveDesktopPetSupport(
    withDocumentPiP({ platform: makePwaPlatform({ userAgent: DESKTOP_EDGE_UA }) })
  );
  assert.equal(edge.supported, true);
  assert.equal(edge.reason, 'ok');

  // 扁平入参（无 Pwa）也正确识别
  const flat = DesktopPet.resolveDesktopPetSupport({
    userAgent: DESKTOP_CHROME_UA,
    protocol: 'https:',
    isMobile: false,
    isNative: false,
    isInApp: false,
    hasDocumentPiP: true,
    hasRequestWindow: true,
  });
  assert.equal(flat.supported, true);
  assert.equal(flat.reason, 'ok');

  // 双击 file:// 入口允许（Chrome/Edge 实测支持 Document PiP）
  const file = DesktopPet.resolveDesktopPetSupport(
    withDocumentPiP({
      platform: makePwaPlatform({ protocol: 'file:', hostname: '' }),
    })
  );
  assert.equal(file.supported, true);
  assert.equal(file.reason, 'ok');
  assert.equal(file.isFile, true);

  const fileFlat = DesktopPet.resolveDesktopPetSupport({
    protocol: 'file:',
    userAgent: DESKTOP_CHROME_UA,
    hasDocumentPiP: true,
  });
  assert.equal(fileFlat.supported, true);
  assert.equal(fileFlat.isFile, true);
});

test('desktop-pet: 缺少 Document PiP、移动端、内置浏览器与原生壳一律隐藏', () => {
  // 桌面浏览器但无 Document PiP（如 Safari / 旧版 Firefox）
  const noPip = DesktopPet.resolveDesktopPetSupport(
    withDocumentPiP({
      platform: makePwaPlatform({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) Safari/605.1.15' }),
      hasDocumentPiP: false,
      hasRequestWindow: false,
    })
  );
  assert.equal(noPip.supported, false);
  assert.equal(noPip.shouldShow, false);
  assert.equal(noPip.reason, 'no-document-pip');

  // 有 documentPictureInPicture 但没有 requestWindow：视作不可用
  const noRequest = DesktopPet.resolveDesktopPetSupport({
    userAgent: DESKTOP_CHROME_UA,
    isMobile: false,
    isNative: false,
    isInApp: false,
    hasDocumentPiP: true,
    hasRequestWindow: false,
  });
  assert.equal(noRequest.supported, false);
  assert.equal(noRequest.reason, 'no-document-pip');

  // 移动端（即使 UA 伪造出 API 能力也不显示）
  const ios = DesktopPet.resolveDesktopPetSupport(
    withDocumentPiP({
      platform: makePwaPlatform({ userAgent: IPHONE_UA, maxTouchPoints: 5 }),
    })
  );
  assert.equal(ios.supported, false);
  assert.equal(ios.isMobile, true);
  assert.equal(ios.reason, 'mobile');

  const android = DesktopPet.resolveDesktopPetSupport({
    userAgent: ANDROID_UA,
    hasDocumentPiP: true,
  });
  assert.equal(android.supported, false);
  assert.equal(android.isMobile, true);
  assert.equal(android.reason, 'mobile');

  // 微信 / QQ 内置浏览器
  const wechat = DesktopPet.resolveDesktopPetSupport({
    userAgent: WECHAT_UA,
    protocol: 'https:',
    hasDocumentPiP: true,
  });
  assert.equal(wechat.supported, false);
  assert.equal(wechat.isInApp, true);
  assert.equal(wechat.reason, 'in-app');

  const qq = DesktopPet.resolveDesktopPetSupport({
    userAgent: QQ_UA,
    protocol: 'https:',
    hasDocumentPiP: true,
  });
  assert.equal(qq.supported, false);
  assert.equal(qq.isInApp, true);
  assert.equal(qq.reason, 'in-app');

  // 原生桌面壳（走路线 B 的 PomodoroNativeBridge/Capacitor）
  const native = DesktopPet.resolveDesktopPetSupport(
    withDocumentPiP({
      platform: makePwaPlatform({ native: true }),
    })
  );
  assert.equal(native.supported, false);
  assert.equal(native.isNative, true);
  assert.equal(native.reason, 'native');

  const nativeFlat = DesktopPet.resolveDesktopPetSupport({
    isNative: true,
    hasDocumentPiP: true,
    userAgent: DESKTOP_CHROME_UA,
  });
  assert.equal(nativeFlat.supported, false);
  assert.equal(nativeFlat.reason, 'native');

  // hasDom: false 明确无 DOM
  assert.equal(DesktopPet.resolveDesktopPetSupport({ hasDom: false }).reason, 'no-dom');

  // 非安全上下文（仅作为纯能力边界；真实浏览器中 Document PiP 通常已隐藏）
  const insecure = DesktopPet.resolveDesktopPetSupport({
    userAgent: DESKTOP_CHROME_UA,
    isSecureContext: false,
    hasDocumentPiP: true,
  });
  assert.equal(insecure.supported, false);
  assert.equal(insecure.reason, 'insecure-context');
});

/* -------------------- 2. 纯核心：倒计时与尺寸钳制 -------------------- */

test('desktop-pet: 倒计时格式化与剩余时间计算边界', () => {
  assert.equal(DesktopPet.formatCountdown(0), '00:00');
  assert.equal(DesktopPet.formatCountdown(-500), '00:00');
  assert.equal(DesktopPet.formatCountdown(1), '00:01');
  assert.equal(DesktopPet.formatCountdown(999), '00:01');
  assert.equal(DesktopPet.formatCountdown(1000), '00:01');
  assert.equal(DesktopPet.formatCountdown(1001), '00:02');
  assert.equal(DesktopPet.formatCountdown(59999), '01:00');
  assert.equal(DesktopPet.formatCountdown(60000), '01:00');
  assert.equal(DesktopPet.formatCountdown(25 * 60 * 1000), '25:00');
  assert.equal(DesktopPet.formatCountdown(90 * 60 * 1000), '90:00');
  assert.equal(DesktopPet.formatCountdown(undefined), '00:00');
  assert.equal(DesktopPet.formatCountdown(null), '00:00');
  assert.equal(DesktopPet.formatCountdown(NaN), '00:00');
  assert.equal(DesktopPet.formatCountdown(Infinity), '00:00');

  // 运行中：严格按 endTimestamp - now 计算
  assert.equal(
    DesktopPet.resolveRemainingMs(
      { status: 'running', endTimestamp: NOW + 90000, remainingMs: 1500000, totalMs: 1500000 },
      NOW
    ),
    90000
  );
  // 运行中到期：不出现负数
  assert.equal(
    DesktopPet.resolveRemainingMs(
      { status: 'running', endTimestamp: NOW - 10, remainingMs: 1500000, totalMs: 1500000 },
      NOW
    ),
    0
  );
  // 异常时间戳超过总时长时钳制到 totalMs（与 Core.tickTimer 一致）
  assert.equal(
    DesktopPet.resolveRemainingMs(
      { status: 'running', endTimestamp: NOW + 9999999, remainingMs: 60000, totalMs: 60000 },
      NOW
    ),
    60000
  );
  // 暂停/空闲：忽略 endTimestamp，使用 remainingMs
  assert.equal(
    DesktopPet.resolveRemainingMs(
      { status: 'paused', endTimestamp: NOW + 50000, remainingMs: 42000, totalMs: 1500000 },
      NOW
    ),
    42000
  );
  assert.equal(
    DesktopPet.resolveRemainingMs({ status: 'idle', remainingMs: 1500000, totalMs: 1500000 }, NOW),
    1500000
  );
  // 坏数据安全归零
  assert.equal(DesktopPet.resolveRemainingMs(null, NOW), 0);
  assert.equal(DesktopPet.resolveRemainingMs({ status: 'running', remainingMs: NaN }, NOW), 0);
  assert.equal(DesktopPet.resolveRemainingMs({ status: 'running', endTimestamp: NaN, remainingMs: 5000 }, NOW), 5000);
});

test('desktop-pet: 尺寸钳制满足默认 260×184、最小 240×148 与屏幕 80% 上限', () => {
  assert.deepEqual(DesktopPet.clampPipWindowSize(), { width: 260, height: 184 });
  assert.deepEqual(DesktopPet.clampPipWindowSize({ width: 260, height: 184 }), { width: 260, height: 184 });
  assert.deepEqual(DesktopPet.clampPipWindowSize({ width: 100, height: 20 }), {
    width: 240,
    height: 148,
  });
  assert.deepEqual(DesktopPet.clampPipWindowSize({ width: 1200, height: 900 }), {
    width: 640,
    height: 560,
  });
  assert.deepEqual(
    DesktopPet.clampPipWindowSize({ width: 280, height: 200, screenWidth: 800, screenHeight: 600 }),
    { width: 280, height: 200 }
  );
  assert.deepEqual(
    DesktopPet.clampPipWindowSize({ width: 300, height: 180, screenWidth: 320, screenHeight: 220 }),
    { width: 256, height: 176 }
  );
  assert.deepEqual(
    DesktopPet.clampPipWindowSize({ width: NaN, height: 'bad', screenWidth: -1 }),
    { width: 260, height: 184 }
  );
  assert.deepEqual(DesktopPet.clampPipWindowSize({ width: 260.6, height: 184.4 }), {
    width: 261,
    height: 184,
  });
});

/* -------------------- 3. 纯核心：视图模型与三态文案 -------------------- */

test('desktop-pet: 视图模型覆盖三态文案、开始/暂停/完成态推荐下一阶段', () => {
  const focusRunning = DesktopPet.deriveMiniPetViewModel({
    timer: {
      mode: 'focus',
      status: 'running',
      remainingMs: 1500000,
      totalMs: 1500000,
      endTimestamp: NOW + 90000,
      cycleCount: 0,
    },
    pet: { species: 'cat' },
    bond: { treats: 3, treatName: '小鱼干', treatId: 'driedFish', cooldownRemainingMs: 0 },
    nowMs: NOW,
  });
  assert.equal(focusRunning.mode, 'focus');
  assert.equal(focusRunning.status, 'running');
  assert.equal(focusRunning.modeLabel, '专注');
  assert.equal(focusRunning.statusLabel, '专注中');
  assert.equal(focusRunning.ambientLabel, '陪你专注');
  assert.equal(focusRunning.timeText, '01:30');
  assert.equal(focusRunning.remainingMs, 90000);
  assert.equal(focusRunning.primaryKind, 'pause');
  assert.equal(focusRunning.primaryLabel, '暂停');
  assert.equal(focusRunning.feedLabel, '投喂 · 3');
  assert.equal(focusRunning.feedDisabled, false);
  assert.equal(focusRunning.feedReason, null);
  assert.equal(focusRunning.species, 'cat');
  assert.equal(focusRunning.speciesName, '小猫');
  assert.equal(focusRunning.treatName, '小鱼干');
  assert.equal(focusRunning.treatId, 'driedFish');

  const shortRunning = DesktopPet.deriveMiniPetViewModel({
    timer: { mode: 'shortBreak', status: 'running', remainingMs: 300000, totalMs: 300000, endTimestamp: NOW + 300000 },
    nowMs: NOW,
  });
  assert.equal(shortRunning.modeLabel, '短休息');
  assert.equal(shortRunning.statusLabel, '短休息中');
  assert.equal(shortRunning.ambientLabel, '一起放松');
  assert.equal(shortRunning.ambientAction, 'shortBreak');
  assert.equal(shortRunning.timeText, '05:00');

  const longRunning = DesktopPet.deriveMiniPetViewModel({
    timer: { mode: 'longBreak', status: 'running', remainingMs: 900000, totalMs: 900000, endTimestamp: NOW + 900000 },
    nowMs: NOW,
  });
  assert.equal(longRunning.modeLabel, '长休息');
  assert.equal(longRunning.statusLabel, '长休息中');
  assert.equal(longRunning.ambientLabel, '安静打盹');
  assert.equal(longRunning.ambientAction, 'longBreak');
  assert.equal(longRunning.timeText, '15:00');

  const paused = DesktopPet.deriveMiniPetViewModel({
    timer: { mode: 'focus', status: 'paused', remainingMs: 60000, totalMs: 1500000, endTimestamp: null },
    nowMs: NOW,
  });
  assert.equal(paused.statusLabel, '已暂停');
  assert.equal(paused.ambientLabel, '等你回来');
  assert.equal(paused.primaryKind, 'resume');
  assert.equal(paused.primaryLabel, '继续');
  assert.equal(paused.timeText, '01:00');

  const idle = DesktopPet.deriveMiniPetViewModel({
    timer: { mode: 'focus', status: 'idle', remainingMs: 1500000, totalMs: 1500000, endTimestamp: null },
    nowMs: NOW,
  });
  assert.equal(idle.statusLabel, '准备中');
  assert.equal(idle.ambientLabel, '准备中');
  assert.equal(idle.primaryKind, 'start');
  assert.equal(idle.primaryLabel, '开始专注');
  assert.equal(idle.timeText, '25:00');

  const idleShort = DesktopPet.deriveMiniPetViewModel({
    timer: { mode: 'shortBreak', status: 'idle', remainingMs: 300000, totalMs: 300000 },
    nowMs: NOW,
  });
  assert.equal(idleShort.primaryLabel, '开始短休');

  const completedShort = DesktopPet.deriveMiniPetViewModel({
    timer: {
      mode: 'focus',
      status: 'completed',
      remainingMs: 0,
      totalMs: 1500000,
      recommendedNextMode: 'shortBreak',
      cycleCount: 1,
    },
    nowMs: NOW,
  });
  assert.equal(completedShort.statusLabel, '本轮完成');
  assert.equal(completedShort.ambientLabel, '本轮完成');
  assert.equal(completedShort.timeText, '00:00');
  assert.equal(completedShort.primaryKind, 'next');
  assert.equal(completedShort.primaryLabel, '开始短休息');
  assert.equal(completedShort.primaryNextMode, 'shortBreak');

  const completedLong = DesktopPet.deriveMiniPetViewModel({
    timer: {
      mode: 'focus',
      status: 'completed',
      remainingMs: 0,
      totalMs: 1500000,
      recommendedNextMode: 'longBreak',
      cycleCount: 4,
    },
    nowMs: NOW,
  });
  assert.equal(completedLong.primaryLabel, '开始长休息');
  assert.equal(completedLong.primaryNextMode, 'longBreak');

  // 缺失 recommendedNextMode 时按 4 番茄循环兜底
  const completedFallback = DesktopPet.deriveMiniPetViewModel({
    timer: { mode: 'focus', status: 'completed', remainingMs: 0, cycleCount: 4 },
    nowMs: NOW,
  });
  assert.equal(completedFallback.primaryLabel, '开始长休息');
  assert.equal(completedFallback.primaryNextMode, 'longBreak');
  const completedFallbackShort = DesktopPet.deriveMiniPetViewModel({
    timer: { mode: 'focus', status: 'completed', remainingMs: 0, cycleCount: 1 },
    nowMs: NOW,
  });
  assert.equal(completedFallbackShort.primaryLabel, '开始短休息');

  const completedAfterBreak = DesktopPet.deriveMiniPetViewModel({
    timer: { mode: 'shortBreak', status: 'completed', remainingMs: 0, recommendedNextMode: 'focus' },
    nowMs: NOW,
  });
  assert.equal(completedAfterBreak.primaryLabel, '开始专注');
  assert.equal(completedAfterBreak.primaryNextMode, 'focus');
});

test('desktop-pet: 视图模型处理投喂库存/冷却、配饰归一化、reducedMotion 与坏数据兜底', () => {
  const cooldown = DesktopPet.deriveMiniPetViewModel({
    timer: { mode: 'focus', status: 'running', remainingMs: 1000, endTimestamp: NOW + 1000 },
    pet: { species: 'dog', modifiers: { tier: 9, accessories: ['crown', 'collar', 'unknown'], aura: 'radiant', actionBoost: 99, levelIndex: 3 } },
    bond: { treats: 2, cooldownRemainingMs: 850, affection: 60, levelIndex: 3, levelName: '挚友', badgeText: 'Lv.4 挚友' },
    nowMs: NOW,
    reducedMotion: true,
  });
  assert.equal(cooldown.species, 'dog');
  assert.equal(cooldown.speciesName, '小狗');
  assert.equal(cooldown.treatName, '骨头饼干');
  assert.equal(cooldown.treatId, 'boneBiscuit');
  assert.equal(cooldown.feedLabel, '投喂 · 2');
  assert.equal(cooldown.feedDisabled, true);
  assert.equal(cooldown.feedReason, 'cooldown');
  assert.equal(cooldown.feeding, true);
  assert.equal(cooldown.cooldownRemainingMs, 850);
  assert.equal(cooldown.reducedMotion, true);
  assert.equal(cooldown.modifiers.tier, 3);
  assert.deepEqual(cooldown.modifiers.accessories, ['collar', 'crown']);
  assert.equal(cooldown.modifiers.aura, 'radiant');
  assert.equal(cooldown.modifiers.actionBoost, 2);
  assert.equal(cooldown.modifiers.levelIndex, 3);
  assert.equal(cooldown.affection, 60);
  assert.equal(cooldown.levelName, '挚友');
  assert.equal(cooldown.badgeText, 'Lv.4 挚友');

  const empty = DesktopPet.deriveMiniPetViewModel({
    timer: { mode: 'focus', status: 'paused', remainingMs: 0 },
    bond: { treats: 0, cooldownRemainingMs: 0 },
    nowMs: NOW,
  });
  assert.equal(empty.feedDisabled, true);
  assert.equal(empty.feedReason, 'empty');
  assert.equal(empty.feedLabel, '投喂 · 0');
  assert.equal(empty.feeding, false);

  const penguinDefault = DesktopPet.deriveMiniPetViewModel({
    timer: { mode: 'longBreak', status: 'idle', remainingMs: 0 },
    pet: { species: 'penguin' },
    bond: { treats: 1, cooldownRemainingMs: 0 },
    nowMs: NOW,
  });
  assert.equal(penguinDefault.species, 'penguin');
  assert.equal(penguinDefault.treatName, '小银鱼');
  assert.equal(penguinDefault.treatId, 'silverFish');
  assert.equal(penguinDefault.feedDisabled, false);

  // 不修改入参
  const input = {
    timer: { mode: 'focus', status: 'running', remainingMs: 1000, totalMs: 5000, endTimestamp: NOW + 1000 },
    pet: { species: 'redPanda', modifiers: { accessories: ['collar'], levelIndex: 1 } },
    bond: { treats: 3, cooldownRemainingMs: 0 },
    nowMs: NOW,
  };
  const before = JSON.stringify(input);
  const vm = DesktopPet.deriveMiniPetViewModel(input);
  assert.equal(JSON.stringify(input), before);
  assert.equal(vm.species, 'redPanda');
  vm.modifiers.accessories.push('crown');
  assert.deepEqual(input.pet.modifiers.accessories, ['collar']);

  // 空/坏数据不抛错
  const emptyVm = DesktopPet.deriveMiniPetViewModel();
  assert.equal(emptyVm.mode, 'focus');
  assert.equal(emptyVm.status, 'idle');
  assert.equal(emptyVm.statusLabel, '准备中');
  assert.equal(emptyVm.timeText, '00:00');
  assert.equal(emptyVm.feedDisabled, true);
  assert.equal(emptyVm.feedReason, 'empty');
  assert.equal(emptyVm.species, 'cat');
  assert.equal(emptyVm.primaryKind, 'start');
  assert.equal(emptyVm.primaryLabel, '开始专注');
  assert.equal(emptyVm.reducedMotion, false);

  const weirdVm = DesktopPet.deriveMiniPetViewModel({
    timer: { mode: 'weird', status: 'weird', remainingMs: NaN, totalMs: -5, endTimestamp: 'x' },
    pet: { species: 'alien', modifiers: 'bad' },
    bond: { treats: NaN, cooldownRemainingMs: -10 },
    nowMs: NaN,
  });
  assert.equal(weirdVm.mode, 'focus');
  assert.equal(weirdVm.status, 'idle');
  assert.equal(weirdVm.species, 'cat');
  assert.equal(weirdVm.timeText, '00:00');
  assert.equal(weirdVm.treats, 0);
  assert.equal(weirdVm.cooldownRemainingMs, 0);
});

/* -------------------- 4. 结构契约：入口按钮、样式、SW、桥注册 -------------------- */

test('desktop-pet: index.html 入口按钮静态隐藏、无 defs/id、脚本与 CSS 顺序正确', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const btnMatch = html.match(/<button[^>]*id="desktop-pet-btn"[\s\S]*?<\/button>/);
  assert.ok(btnMatch, '缺少 #desktop-pet-btn');
  const btnTag = btnMatch[0].match(/<button[^>]*>/)[0];
  assert.ok(btnTag.includes('data-testid="desktop-pet-btn"'));
  assert.ok(/\bhidden\b/.test(btnTag), '入口按钮必须默认 hidden，由能力探测解锁');
  assert.ok(btnTag.includes('aria-pressed="false"'));
  assert.ok(btnMatch[0].includes('width="20"') && btnMatch[0].includes('height="20"'));
  assert.ok(btnMatch[0].includes('focusable="false"'));
  assert.ok(!/<defs\b/i.test(btnMatch[0]), '入口图标不得包含 defs');
  assert.ok(!/\bid\s*=/.test(btnMatch[0].replace(/id="desktop-pet-btn"/, '')), '入口图标不得包含 id');
  // 位于静音按钮左侧
  assert.ok(html.indexOf('id="desktop-pet-btn"') < html.indexOf('id="sound-toggle-btn"'));

  const cssIndex = html.indexOf('href="./desktop-pet.css"');
  assert.ok(cssIndex > html.indexOf('href="./pwa.css"'), 'desktop-pet.css 必须在 pwa.css 之后');
  const scriptIndex = html.indexOf('src="./src/desktop-pet.js"');
  assert.ok(scriptIndex > html.indexOf('src="./src/pwa.js"'), 'desktop-pet.js 必须在 pwa.js 之后');
  assert.match(html, /<script defer src="\.\/src\/desktop-pet\.js"><\/script>/);
  assert.match(html, /<link rel="stylesheet" href="\.\/desktop-pet\.css" \/>/);

  const css = fs.readFileSync(path.join(ROOT, 'desktop-pet.css'), 'utf8');
  assert.ok(css.includes('#desktop-pet-btn'));
  assert.ok(css.includes('.is-active'));
  assert.ok(css.includes('prefers-reduced-motion: reduce'));
  assert.ok(css.includes('@media (max-width: 639px)'));

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.match(sw, /const CACHE_NAME = 'timedemo-shell-v8';/);
  assert.ok(sw.includes("'./desktop-pet.css'"));
  assert.ok(sw.includes("'./src/desktop-pet.js'"));
});

test('desktop-pet: 主页面模块按契约注册 PomodoroDesktopBridge 且不改变计时核心', () => {
  const appSrc = fs.readFileSync(path.join(ROOT, 'src/app.js'), 'utf8');
  const petSrc = fs.readFileSync(path.join(ROOT, 'src/pet-view.js'), 'utf8');
  const bondSrc = fs.readFileSync(path.join(ROOT, 'src/bond-view.js'), 'utf8');
  const desktopSrc = fs.readFileSync(path.join(ROOT, 'src/desktop-pet.js'), 'utf8');

  ['getTimerSnapshot', 'tickNow', 'primaryAction', 'focusMainWindow'].forEach((name) => {
    assert.ok(appSrc.includes('bridge.' + name + ' ='), 'app.js 应注册 ' + name);
  });
  ['getPetSnapshot', 'getStageSnapshot', 'performPetTap'].forEach((name) => {
    assert.ok(petSrc.includes('bridge.' + name + ' ='), 'pet-view.js 应注册 ' + name);
  });
  ['getBondSnapshot', 'feedTreat', 'bridge.feed = feed'].forEach((name) => {
    assert.ok(bondSrc.includes(name), 'bond-view.js 应注册 ' + name);
  });
  assert.ok(petSrc.includes('function performPetTap()'));
  assert.ok(petSrc.includes('function getStageSnapshot()'));
  assert.ok(bondSrc.includes('function feed(options)'));
  assert.ok(bondSrc.includes('skipDomFly'));
  assert.ok(appSrc.includes('PomodoroDesktopBridge'));

  // PiP 内联样式与关键能力标记
  assert.ok(desktopSrc.includes('PIP_STYLE_TEXT'));
  assert.ok(desktopSrc.includes('image-rendering:crisp-edges'));
  assert.ok(desktopSrc.includes('image-rendering:pixelated'));
  assert.ok(desktopSrc.includes('prefers-reduced-motion:reduce'));
  assert.ok(desktopSrc.includes('requestWindow'));
  assert.ok(desktopSrc.includes('disallowReturnToOpener'));
  assert.ok(desktopSrc.includes('pagehide'));
  assert.ok(desktopSrc.includes('setInterval(runPipReducedTick, 1000)'));
  assert.ok(desktopSrc.includes('now - pipLastTickAt >= 250'));
});

test('desktop-pet: 复用既有像素核心尺寸与三态主题，不依赖外部资源', () => {
  assert.equal(PetPixels.STAGE_LOGICAL_HEIGHT, 36);
  assert.equal(PetPixels.SPRITE_SIZE, 24);
  assert.equal(PetCore.SPECIES_IDS.length, 4);
  const desktopSrc = fs.readFileSync(path.join(ROOT, 'src/desktop-pet.js'), 'utf8');
  assert.ok(desktopSrc.includes("getPetPixels()"));
  assert.ok(desktopSrc.includes('DESK_THEMES'));
  assert.ok(desktopSrc.includes('createPixelStageState'));
  assert.ok(desktopSrc.includes('triggerPixelReaction'));
  assert.ok(desktopSrc.includes('stepPixelStage'));
  assert.ok(!/https?:\/\//.test(desktopSrc.replace(/https?:\/\/vyunqi\.github\.io/g, '')), '不得引入外链资源');
});
