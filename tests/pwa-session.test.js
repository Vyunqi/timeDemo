'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { pathToFileURL } = require('node:url');

const Core = require('../src/timer-core.js');
const SessionStorage = require('../src/session-storage.js');
const Audio = require('../src/audio.js');
const Pwa = require('../src/pwa.js');

const ROOT = path.resolve(__dirname, '..');
const SESSION_KEY = 'timeDemo.session.v1';
const PWA_KEY = 'timeDemo.pwa.v1';
const BACKGROUND = '#FDF6F4';
const OUTLINE = '#5A392B';

/* -------------------- 通用测试辅助 -------------------- */

class MemoryStorage {
  constructor() {
    this.map = new Map();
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
}

const NOW = new Date(2026, 11, 29, 10, 0, 0).getTime();
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const TODAY_KEY = Core.getLocalDateKey(new Date(NOW));
const YESTERDAY_KEY = Core.getLocalDateKey(new Date(NOW - 24 * HOUR));

function makeBaseState(overrides) {
  return Core.createInitialState(
    Object.assign(
      {
        durations: { focus: 25, shortBreak: 5, longBreak: 15 },
        todayCompletedCount: 0,
        cycleCount: 0,
        soundEnabled: true,
        notificationsEnabled: false,
      },
      overrides || {}
    )
  );
}

function makeRunningRecord(overrides) {
  return Object.assign(
    {
      schemaVersion: 1,
      sessionId: 's_seed_1',
      mode: 'focus',
      status: 'running',
      totalMs: 25 * MINUTE,
      remainingMs: 20 * MINUTE,
      endTimestamp: NOW - 5 * MINUTE,
      dateKey: TODAY_KEY,
      savedAt: NOW - 30 * MINUTE,
      settledSessionId: null,
    },
    overrides || {}
  );
}

function writeRawRecord(storage, record) {
  storage.setItem(SESSION_KEY, JSON.stringify(record));
}

function readSessionRecord(storage) {
  const raw = storage.getItem(SESSION_KEY);
  return raw ? JSON.parse(raw) : null;
}

/* -------------------- 1. 资产与 Manifest 契约 -------------------- */

test('manifest.webmanifest 合法、相对路径且满足可安装字段', () => {
  const manifestPath = path.join(ROOT, 'manifest.webmanifest');
  const raw = fs.readFileSync(manifestPath, 'utf8');
  const manifest = JSON.parse(raw);
  assert.equal(manifest.name, '番茄闹钟');
  assert.equal(manifest.short_name, '番茄闹钟');
  assert.equal(manifest.lang, 'zh-CN');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.scope, './');
  assert.equal(manifest.id, './');
  assert.match(manifest.theme_color, /^#[0-9A-Fa-f]{6}$/);
  assert.match(manifest.background_color, /^#[0-9A-Fa-f]{6}$/);
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 3);
  const sizes = manifest.icons.map((icon) => icon.sizes);
  assert.ok(sizes.includes('192x192'));
  assert.ok(sizes.includes('512x512'));
  assert.ok(manifest.icons.some((icon) => icon.purpose === 'maskable'));
  manifest.icons.forEach((icon) => {
    assert.ok(icon.src.startsWith('./'), `icon src 必须为相对路径：${icon.src}`);
    assert.equal(icon.type, 'image/png');
    assert.ok(fs.existsSync(path.join(ROOT, icon.src)), `图标不存在：${icon.src}`);
  });
  // 不写死根路径起点，保证 GitHub Pages 子路径 /timeDemo/ 可复用
  assert.ok(!manifest.start_url.startsWith('/'));
  assert.ok(!manifest.scope.startsWith('/'));
});

test('4 张 PNG 图标存在、魔数与 IHDR 宽高精确、无纯黑且四周保留安全留白', () => {
  const specs = [
    { file: 'icons/icon-192.png', size: 192, margin: 24 },
    { file: 'icons/icon-512.png', size: 512, margin: 64 },
    { file: 'icons/icon-maskable-512.png', size: 512, margin: 64 },
    { file: 'icons/apple-touch-icon-180.png', size: 180, margin: 18 },
  ];
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  specs.forEach((spec) => {
    const filePath = path.join(ROOT, spec.file);
    assert.ok(fs.existsSync(filePath), `缺少图标：${spec.file}`);
    const buffer = fs.readFileSync(filePath);
    assert.deepEqual(buffer.subarray(0, 8), signature, `PNG 魔数错误：${spec.file}`);
    assert.equal(buffer.toString('ascii', 12, 16), 'IHDR');
    const width = buffer.readUInt32BE(16);
    const height = buffer.readUInt32BE(20);
    assert.equal(width, spec.size, `${spec.file} 宽度`);
    assert.equal(height, spec.size, `${spec.file} 高度`);
    assert.equal(buffer[24], 8, 'bit depth 必须为 8');
    assert.equal(buffer[25], 2, '必须为不透明 RGB（color type 2）');
    const decoded = decodeRgbPng(buffer);
    assert.equal(decoded.width, spec.size);
    assert.equal(decoded.height, spec.size);
    let minX = spec.size;
    let minY = spec.size;
    let maxX = -1;
    let maxY = -1;
    for (let y = 0; y < spec.size; y += 1) {
      for (let x = 0; x < spec.size; x += 1) {
        const hex = pixelHex(decoded, x, y);
        assert.notEqual(hex, '#000000', `${spec.file} (${x},${y}) 出现纯黑`);
        if (hex !== BACKGROUND) {
          if (x < minX) minX = x;
          if (y < minY) minY = y;
          if (x > maxX) maxX = x;
          if (y > maxY) maxY = y;
        }
      }
    }
    assert.ok(maxX >= minX && maxY >= minY, `${spec.file} 不能是纯底图`);
    assert.ok(minX >= spec.margin, `${spec.file} 左留白不足：${minX} < ${spec.margin}`);
    assert.ok(minY >= spec.margin, `${spec.file} 上留白不足：${minY} < ${spec.margin}`);
    assert.ok(spec.size - 1 - maxX >= spec.margin, `${spec.file} 右留白不足`);
    assert.ok(spec.size - 1 - maxY >= spec.margin, `${spec.file} 下留白不足`);
    // 四角必须为暖奶油不透明底
    assert.equal(pixelHex(decoded, 0, 0), BACKGROUND);
    assert.equal(pixelHex(decoded, spec.size - 1, 0), BACKGROUND);
    assert.equal(pixelHex(decoded, 0, spec.size - 1), BACKGROUND);
    assert.equal(pixelHex(decoded, spec.size - 1, spec.size - 1), BACKGROUND);
  });
});

test('奶油像素图稿：24×24 矩阵、调色板无 #000000、外缘 1px 暖可可描边', async () => {
  const mod = await import(pathToFileURL(path.join(ROOT, 'scripts', 'generate-icons.mjs')).href);
  assert.equal(mod.ART_ROWS.length, 24);
  mod.ART_ROWS.forEach((row) => assert.equal(row.length, 24));
  assert.equal(mod.BACKGROUND, BACKGROUND);
  assert.ok(!Object.values(mod.PALETTE).includes('#000000'));
  assert.equal(mod.PALETTE.k, OUTLINE);
  const stats = mod.validateArt(mod.ART_ROWS);
  assert.ok(stats.opaqueCount >= 120);
  assert.ok(stats.outlineCount >= 40);
  const brokenOutline = mod.ART_ROWS.slice();
  brokenOutline[0] = mod.ART_ROWS[0].slice(0, 7) + 'f' + mod.ART_ROWS[0].slice(8);
  assert.throws(() => mod.validateArt(brokenOutline));
  const unknownColor = mod.ART_ROWS.slice();
  unknownColor[3] = 'x' + mod.ART_ROWS[3].slice(1);
  assert.throws(() => mod.validateArt(unknownColor));

  // 从 512 maskable 图标反向抽样 32×32 逻辑网格，验证描边与调色板红线
  const decoded = decodeRgbPng(fs.readFileSync(path.join(ROOT, 'icons/icon-maskable-512.png')));
  const allowed = new Set([BACKGROUND, ...Object.values(mod.PALETTE)]);
  assert.equal(decoded.width, 512);
  const grid = [];
  for (let gy = 0; gy < 32; gy += 1) {
    const row = [];
    for (let gx = 0; gx < 32; gx += 1) {
      const hex = pixelHex(decoded, gx * 16 + 8, gy * 16 + 8);
      assert.ok(allowed.has(hex), `出现未授权颜色 ${hex}`);
      row.push(hex);
    }
    grid.push(row);
  }
  for (let gy = 0; gy < 32; gy += 1) {
    for (let gx = 0; gx < 32; gx += 1) {
      const hex = grid[gy][gx];
      if (hex === BACKGROUND) continue;
      const neighbors = [
        [gx - 1, gy],
        [gx + 1, gy],
        [gx, gy - 1],
        [gx, gy + 1],
      ];
      const touchesBg = neighbors.some(([nx, ny]) => {
        if (nx < 0 || nx >= 32 || ny < 0 || ny >= 32) return true;
        return grid[ny][nx] === BACKGROUND;
      });
      if (touchesBg) {
        assert.equal(hex, OUTLINE, `外缘像素 (${gx},${gy}) 必须为暖可可描边`);
      }
    }
  }
});

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    crc ^= buffer[i];
    for (let j = 0; j < 8; j += 1) {
      crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function decodeRgbPng(buffer) {
  let offset = 8;
  let ihdr = null;
  const idat = [];
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    const data = buffer.subarray(offset + 8, offset + 8 + length);
    const crc = buffer.readUInt32BE(offset + 8 + length);
    assert.equal(crc, crc32(buffer.subarray(offset + 4, offset + 8 + length)), `CRC 错误：${type}`);
    if (type === 'IHDR') {
      ihdr = {
        width: data.readUInt32BE(0),
        height: data.readUInt32BE(4),
        bitDepth: data[8],
        colorType: data[9],
        compression: data[10],
        filter: data[11],
        interlace: data[12],
      };
      assert.equal(ihdr.compression, 0);
      assert.equal(ihdr.filter, 0);
      assert.equal(ihdr.interlace, 0);
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') {
      break;
    }
    offset += 12 + length;
  }
  assert.ok(ihdr, '缺少 IHDR');
  assert.equal(ihdr.bitDepth, 8);
  assert.equal(ihdr.colorType, 2);
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = ihdr.width * 3;
  assert.equal(raw.length, (stride + 1) * ihdr.height);
  const pixels = Buffer.alloc(stride * ihdr.height);
  for (let y = 0; y < ihdr.height; y += 1) {
    const rowStart = y * (stride + 1);
    assert.equal(raw[rowStart], 0, '仅支持并应输出 filter 0 扫描线');
    raw.copy(pixels, y * stride, rowStart + 1, rowStart + 1 + stride);
  }
  return { width: ihdr.width, height: ihdr.height, pixels: pixels };
}

function pixelHex(decoded, x, y) {
  const offset = (y * decoded.width + x) * 3;
  const bytes = [decoded.pixels[offset], decoded.pixels[offset + 1], decoded.pixels[offset + 2]];
  return '#' + bytes.map((value) => value.toString(16).padStart(2, '0')).join('').toUpperCase();
}

/* -------------------- 2. SW / 页面与本地服务契约 -------------------- */

test('sw.js 全相对路径预缓存、版本化缓存、离线回退与通知点击唤醒', () => {
  const source = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.match(source, /const CACHE_NAME = 'timedemo-shell-v7';/);
  assert.match(source, /notificationclick/);
  assert.match(source, /clients\.claim\(\)/);
  assert.match(source, /timedemo-shell-/);
  assert.match(source, /request\.mode === 'navigate'/);
  const listMatch = source.match(/const PRECACHE_URLS = \[([\s\S]*?)\];/);
  assert.ok(listMatch, '缺少 PRECACHE_URLS');
  const urls = Array.from(listMatch[1].matchAll(/'([^']+)'/g)).map((match) => match[1]);
  urls.forEach((url) => {
    assert.ok(url.startsWith('./'), `预缓存路径必须为相对 ./ 路径：${url}`);
  });
  const required = [
    './index.html',
    './styles.css',
    './pet.css',
    './bond.css',
    './pwa.css',
    './shop.css',
    './desktop-pet.css',
    './pet-play.css',
    './standby.css',
    './manifest.webmanifest',
    './icons/icon-192.png',
    './icons/icon-512.png',
    './icons/icon-maskable-512.png',
    './icons/apple-touch-icon-180.png',
    './src/timer-core.js',
    './src/storage.js',
    './src/audio.js',
    './src/pet-core.js',
    './src/pet-storage.js',
    './src/pet-pixels.js',
    './src/pet-play.js',
    './src/bond-core.js',
    './src/bond-storage.js',
    './src/session-storage.js',
    './src/shop-core.js',
    './src/shop-storage.js',
    './src/app.js',
    './src/pet-view.js',
    './src/bond-view.js',
    './src/shop-view.js',
    './src/pwa.js',
    './src/desktop-pet.js',
    './src/standby-mode.js',
  ];
  required.forEach((url) => assert.ok(urls.includes(url), `预缓存缺少 ${url}`));
  // 预缓存条目必须真实存在（'./' 对应 index.html）
  urls.forEach((url) => {
    const relative = url === './' ? 'index.html' : url.slice(2);
    assert.ok(fs.existsSync(path.join(ROOT, relative)), `预缓存文件不存在：${url}`);
  });
});

test('index.html 与 serve.mjs：iOS 主屏 meta、脚本顺序、动态 manifest 守卫与 MIME', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.match(html, /<meta name="apple-mobile-web-app-capable" content="yes" \/>/);
  assert.match(html, /<meta name="mobile-web-app-capable" content="yes" \/>/);
  assert.match(html, /<meta name="apple-mobile-web-app-status-bar-style" content="default" \/>/);
  assert.match(html, /<meta name="apple-mobile-web-app-title" content="番茄闹钟" \/>/);
  assert.match(html, /<link rel="apple-touch-icon" sizes="180x180" href="\.\/icons\/apple-touch-icon-180\.png" \/>/);
  // 禁止静态 manifest link，避免 file:// 下抓取产生 CORS 报错
  assert.ok(!/rel=["']manifest["']/.test(html), 'manifest 必须由 src/pwa.js 在 http(s) 下动态注入');
  assert.ok(html.indexOf('href="./pwa.css"') > html.indexOf('href="./bond.css"'));
  assert.ok(html.indexOf('href="./shop.css"') > html.indexOf('href="./pwa.css"'));
  assert.ok(html.indexOf('href="./desktop-pet.css"') > html.indexOf('href="./shop.css"'));
  const sessionScript = html.indexOf('src="./src/session-storage.js"');
  const appScript = html.indexOf('src="./src/app.js"');
  const pwaScript = html.indexOf('src="./src/pwa.js"');
  assert.ok(sessionScript > 0 && sessionScript < appScript);
  assert.ok(pwaScript > appScript);
  const scripts = html.match(/<script\b[^>]*src="\.\/src\/[^"]+"[^>]*><\/script>/g) || [];
  assert.equal(scripts.length, 19, '应为既有 11 个脚本 + session-storage + pwa + 商店 3 脚本 + desktop-pet + pet-play + standby-mode');
  scripts.forEach((tag) => {
    assert.ok(tag.includes('defer'), `脚本必须 defer：${tag}`);
    assert.ok(!tag.includes('type="module"'), `严禁 ES Module：${tag}`);
  });
  [
    'pwa-install-bar',
    'pwa-install-action-btn',
    'pwa-install-dismiss-btn',
    'pwa-guide-modal',
    'pwa-guide-close-btn',
    'pwa-settings-group',
    'pwa-settings-action-btn',
  ].forEach((testId) => {
    assert.ok(html.includes(`data-testid="${testId}"`), `缺少 data-testid：${testId}`);
  });
  // 既有契约 testid 不被破坏
  ['app-root', 'primary-action-btn', 'pet-stage', 'bond-panel', 'mode-tabs', 'settings-modal', 'confirm-modal', 'toast'].forEach((testId) => {
    assert.ok(html.includes(`data-testid="${testId}"`), `既有 data-testid 丢失：${testId}`);
  });
  const serveSource = fs.readFileSync(path.join(ROOT, 'scripts/serve.mjs'), 'utf8');
  assert.match(serveSource, /'\.webmanifest': 'application\/manifest\+json; charset=utf-8'/);
});

/* -------------------- 3. 运行态持久化与防重结算 -------------------- */

test('运行中未到期：无缝恢复剩余时间与结束时间戳', () => {
  const storage = new MemoryStorage();
  const base = makeBaseState();
  const started = Core.startTimer(base, NOW - 5 * MINUTE);
  assert.equal(started.endTimestamp, NOW + 20 * MINUTE);
  assert.equal(SessionStorage.saveRunningSession(storage, started, 's_run_1', NOW - 5 * MINUTE), true);

  const result = SessionStorage.restoreOnLaunch(storage, base, NOW);
  assert.equal(result.restored, true);
  assert.equal(result.settled, false);
  assert.equal(result.kind, 'running');
  assert.equal(result.sessionId, 's_run_1');
  assert.equal(result.state.status, 'running');
  assert.equal(result.state.mode, 'focus');
  assert.equal(result.state.endTimestamp, NOW + 20 * MINUTE);
  assert.equal(result.state.remainingMs, 20 * MINUTE);
  assert.equal(result.state.totalMs, 25 * MINUTE);

  const saved = readSessionRecord(storage);
  assert.equal(saved.sessionId, 's_run_1');
  assert.equal(saved.status, 'running');
  assert.equal(saved.remainingMs, 20 * MINUTE);
  assert.equal(saved.savedAt, NOW);
  assert.equal(saved.dateKey, TODAY_KEY);
});

test('运行中后台到期（同自然日 ≤12h）：自动补记 1 番茄并结算完成态', () => {
  const storage = new MemoryStorage();
  const base = makeBaseState({ todayCompletedCount: 2, cycleCount: 3 });
  writeRawRecord(
    storage,
    makeRunningRecord({
      sessionId: 's_exp_1',
      endTimestamp: NOW - 5 * MINUTE,
      savedAt: NOW - 30 * MINUTE,
      remainingMs: 20 * MINUTE,
    })
  );

  const result = SessionStorage.restoreOnLaunch(storage, base, NOW);
  assert.equal(result.restored, true);
  assert.equal(result.settled, true);
  assert.equal(result.kind, 'settled');
  assert.equal(result.sessionId, 's_exp_1');
  assert.equal(result.completedMode, 'focus');
  assert.equal(result.recommendedNextMode, 'longBreak');
  assert.equal(result.state.status, 'completed');
  assert.equal(result.state.todayCompletedCount, 3);
  assert.equal(result.state.cycleCount, 4);
  assert.equal(result.state.remainingMs, 0);
  assert.equal(result.state.endTimestamp, null);

  const saved = readSessionRecord(storage);
  assert.equal(saved.sessionId, null);
  assert.equal(saved.status, 'idle');
  assert.equal(saved.settledSessionId, 's_exp_1');
});

test('防重复发奖：相同 sessionId 二次冷启动与已结算记录均严格幂等', () => {
  const storage = new MemoryStorage();
  const base = makeBaseState();
  writeRawRecord(
    storage,
    makeRunningRecord({
      sessionId: 's_once_1',
      endTimestamp: NOW - 5 * MINUTE,
      savedAt: NOW - 30 * MINUTE,
    })
  );

  const first = SessionStorage.restoreOnLaunch(storage, base, NOW);
  assert.equal(first.settled, true);
  assert.equal(first.state.todayCompletedCount, 1);
  assert.equal(first.state.cycleCount, 1);

  // 第二次冷启动：读取已清空记录，不重复累加
  const baseAfter = makeBaseState({ todayCompletedCount: first.state.todayCompletedCount, cycleCount: first.state.cycleCount });
  const second = SessionStorage.restoreOnLaunch(storage, baseAfter, NOW + 2000);
  assert.equal(second.settled, false);
  assert.equal(second.restored, false);
  assert.equal(second.state.todayCompletedCount, 1);
  assert.equal(second.state.cycleCount, 1);
  assert.equal(second.sessionId, null);

  // 即使同一 sessionId 再次写成运行态，settledSessionId 也会阻止二次结算与二次写入
  writeRawRecord(
    storage,
    makeRunningRecord({
      sessionId: 's_once_1',
      endTimestamp: NOW - 5 * MINUTE,
      savedAt: NOW - 30 * MINUTE,
      settledSessionId: 's_once_1',
    })
  );
  const third = SessionStorage.restoreOnLaunch(storage, baseAfter, NOW + 3000);
  assert.equal(third.settled, false);
  assert.equal(third.kind, 'already-settled');
  assert.equal(third.state.todayCompletedCount, 1);
  assert.equal(third.state.cycleCount, 1);
  const savedAfterThird = readSessionRecord(storage);
  assert.equal(savedAfterThird.settledSessionId, 's_once_1');
  assert.equal(savedAfterThird.sessionId, null);

  const replayStorage = new MemoryStorage();
  writeRawRecord(replayStorage, makeRunningRecord({ sessionId: 's_once_2', endTimestamp: NOW - MINUTE }));
  SessionStorage.restoreOnLaunch(replayStorage, makeBaseState(), NOW);
  const replayState = Core.startTimer(makeBaseState(), NOW);
  assert.equal(SessionStorage.saveRunningSession(replayStorage, replayState, 's_once_2', NOW), false);
});

test('跨自然日或超 12 小时：清理陈旧运行态并安全回 idle，不污染今日统计', () => {
  const storage = new MemoryStorage();
  const base = makeBaseState({ todayCompletedCount: 1, cycleCount: 2 });

  // 跨自然日：昨日启动、昨日到期
  writeRawRecord(
    storage,
    makeRunningRecord({
      sessionId: 's_yesterday',
      dateKey: YESTERDAY_KEY,
      endTimestamp: NOW - 5 * MINUTE,
      savedAt: NOW - 30 * MINUTE,
    })
  );
  const crossDay = SessionStorage.restoreOnLaunch(storage, base, NOW);
  assert.equal(crossDay.settled, false);
  assert.equal(crossDay.restored, false);
  assert.equal(crossDay.kind, 'expired-stale');
  assert.equal(crossDay.state.todayCompletedCount, 1);
  assert.equal(crossDay.state.cycleCount, 2);
  const crossSaved = readSessionRecord(storage);
  assert.equal(crossSaved.sessionId, null);
  assert.equal(crossSaved.settledSessionId, 's_yesterday');

  // 同自然日但距到期超过 12 小时
  writeRawRecord(
    storage,
    makeRunningRecord({
      sessionId: 's_too_old',
      dateKey: TODAY_KEY,
      endTimestamp: NOW - 12 * HOUR - 1000,
      savedAt: NOW - 12 * HOUR - 2 * MINUTE,
    })
  );
  const tooOld = SessionStorage.restoreOnLaunch(storage, base, NOW);
  assert.equal(tooOld.settled, false);
  assert.equal(tooOld.kind, 'expired-stale');
  assert.equal(tooOld.state.todayCompletedCount, 1);
  assert.equal(tooOld.state.cycleCount, 2);
  assert.equal(readSessionRecord(storage).settledSessionId, 's_too_old');
});

test('暂停态：同自然日且 ≤12h 恢复暂停，超时或跨日回退 idle', () => {
  const storage = new MemoryStorage();
  const base = makeBaseState();
  writeRawRecord(
    storage,
    makeRunningRecord({
      sessionId: 's_pause_1',
      status: 'paused',
      mode: 'shortBreak',
      totalMs: 5 * MINUTE,
      remainingMs: 3 * MINUTE,
      endTimestamp: null,
      savedAt: NOW - 2 * MINUTE,
    })
  );
  const restored = SessionStorage.restoreOnLaunch(storage, base, NOW);
  assert.equal(restored.restored, true);
  assert.equal(restored.settled, false);
  assert.equal(restored.kind, 'paused');
  assert.equal(restored.sessionId, 's_pause_1');
  assert.equal(restored.state.status, 'paused');
  assert.equal(restored.state.mode, 'shortBreak');
  assert.equal(restored.state.remainingMs, 3 * MINUTE);
  assert.equal(restored.state.endTimestamp, null);
  const resumed = Core.startTimer(restored.state, NOW);
  assert.equal(resumed.status, 'running');
  assert.equal(resumed.endTimestamp, NOW + 3 * MINUTE);

  // 暂停超 12 小时
  writeRawRecord(
    storage,
    makeRunningRecord({
      sessionId: 's_pause_2',
      status: 'paused',
      remainingMs: 3 * MINUTE,
      endTimestamp: null,
      savedAt: NOW - 12 * HOUR - 1000,
    })
  );
  const stale = SessionStorage.restoreOnLaunch(storage, base, NOW);
  assert.equal(stale.settled, false);
  assert.equal(stale.kind, 'paused-stale');
  assert.equal(stale.state.status, 'idle');
  assert.equal(readSessionRecord(storage).settledSessionId, 's_pause_2');

  // 暂停跨自然日
  writeRawRecord(
    storage,
    makeRunningRecord({
      sessionId: 's_pause_3',
      status: 'paused',
      remainingMs: 3 * MINUTE,
      endTimestamp: null,
      dateKey: YESTERDAY_KEY,
      savedAt: NOW - 2 * MINUTE,
    })
  );
  const crossPaused = SessionStorage.restoreOnLaunch(storage, base, NOW);
  assert.equal(crossPaused.kind, 'paused-stale');
  assert.equal(crossPaused.settled, false);
});

test('坏 JSON、非法结构、storage 抛异常与缺失存储均零崩溃降级', () => {
  const base = makeBaseState({ todayCompletedCount: 4, cycleCount: 2 });
  const storage = new MemoryStorage();
  storage.setItem(SESSION_KEY, '{bad json');
  assert.equal(SessionStorage.loadRecord(storage), null);
  const badJson = SessionStorage.restoreOnLaunch(storage, base, NOW);
  assert.equal(badJson.restored, false);
  assert.equal(badJson.settled, false);
  assert.equal(badJson.state.todayCompletedCount, 4);

  const invalid = new MemoryStorage();
  writeRawRecord(invalid, { schemaVersion: 1, sessionId: 's_bad', status: 'running', mode: 'nope', totalMs: 0, endTimestamp: 1, dateKey: TODAY_KEY, savedAt: NOW });
  const invalidResult = SessionStorage.restoreOnLaunch(invalid, base, NOW);
  assert.equal(invalidResult.restored, false);
  assert.equal(invalidResult.settled, false);
  assert.equal(readSessionRecord(invalid).sessionId, null);

  const blocked = new MemoryStorage();
  blocked.failGet = true;
  assert.equal(SessionStorage.loadRecord(blocked), null);
  assert.equal(SessionStorage.restoreOnLaunch(blocked, base, NOW).restored, false);
  blocked.failSet = true;
  const running = Core.startTimer(base, NOW);
  assert.equal(SessionStorage.saveRunningSession(blocked, running, 's_blocked', NOW), false);
  assert.equal(SessionStorage.clearActiveSession(blocked, 's_blocked', NOW), false);

  assert.equal(SessionStorage.saveRunningSession(null, running, 's_null', NOW), false);
  assert.equal(SessionStorage.saveRunningSession(undefined, running, 's_undef', NOW), false);
  assert.equal(SessionStorage.savePausedSession(null, base, 's_null', NOW), false);
  assert.equal(SessionStorage.restoreOnLaunch(null, base, NOW).restored, false);
  assert.equal(SessionStorage.restoreOnLaunch({}, base, NOW).restored, false);
  assert.equal(SessionStorage.loadRecord(null), null);
  assert.equal(SessionStorage.createSessionId(NOW, 1), 's_' + NOW + '_1');
  assert.notEqual(SessionStorage.createSessionId(NOW, 1), SessionStorage.createSessionId(NOW, 2));
});

/* -------------------- 4. PWA 逻辑、平台识别与安全守卫 -------------------- */

test('SW 注册与 manifest 注入守卫：file:// 与原生壳绝不注册', () => {
  assert.equal(Pwa.canRegisterServiceWorker({ protocol: 'file:', hostname: '', native: false }), false);
  assert.equal(Pwa.canRegisterServiceWorker({ protocol: 'https:', hostname: 'vyunqi.github.io', native: true }), false);
  assert.equal(Pwa.canRegisterServiceWorker({ protocol: 'capacitor:', hostname: 'localhost', native: false }), false);
  assert.equal(Pwa.canRegisterServiceWorker({ protocol: 'http:', hostname: 'example.com', native: false }), false);
  assert.equal(Pwa.canRegisterServiceWorker({ protocol: 'http:', hostname: 'localhost', native: false }), true);
  assert.equal(Pwa.canRegisterServiceWorker({ protocol: 'http:', hostname: '127.0.0.1', native: false }), true);
  assert.equal(Pwa.canRegisterServiceWorker({ protocol: 'https:', hostname: 'example.com', native: false }), true);
  assert.equal(Pwa.canRegisterServiceWorker({}), false);

  assert.equal(Pwa.shouldInjectManifest('file:'), false);
  assert.equal(Pwa.shouldInjectManifest('http:'), true);
  assert.equal(Pwa.shouldInjectManifest('https:'), true);
  assert.equal(Pwa.shouldInjectManifest(''), false);
});

test('平台识别：Android Chrome / iOS Safari / 微信与 QQ 内置 / standalone / file / native', () => {
  const uaAndroidChrome =
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36';
  const uaIosSafari =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';
  const uaWeChat = uaIosSafari + ' MicroMessenger/8.0.49(0x1800312c) NetType/WIFI Language/zh_CN';
  const uaQQ = uaAndroidChrome + ' QQ/8.9.80.12345';
  const uaDesktopChrome =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36';
  const uaIosChrome = uaIosSafari.replace('Version/17.4', 'CriOS/125.0.0.0');

  const android = Pwa.detectPlatform({ userAgent: uaAndroidChrome, protocol: 'https:', hostname: 'example.com' });
  assert.equal(android.scenario, 'android-chrome');
  assert.equal(android.isAndroid, true);
  assert.equal(android.isAndroidChrome, true);
  assert.equal(android.isIos, false);

  const ios = Pwa.detectPlatform({ userAgent: uaIosSafari, protocol: 'https:', hostname: 'example.com' });
  assert.equal(ios.scenario, 'ios-safari');
  assert.equal(ios.isIos, true);
  assert.equal(ios.isIosSafari, true);
  assert.equal(Pwa.isIosSafariUninstalled({ userAgent: uaIosSafari, protocol: 'https:' }), true);

  const wechat = Pwa.detectPlatform({ userAgent: uaWeChat, protocol: 'https:' });
  assert.equal(wechat.scenario, 'in-app');
  assert.equal(wechat.isInApp, true);
  assert.equal(wechat.inAppKind, 'wechat');
  assert.equal(wechat.isIosSafari, false);

  const qq = Pwa.detectPlatform({ userAgent: uaQQ, protocol: 'https:' });
  assert.equal(qq.scenario, 'in-app');
  assert.equal(qq.inAppKind, 'qq');

  const standalone = Pwa.detectPlatform({
    userAgent: uaAndroidChrome,
    protocol: 'https:',
    hostname: 'example.com',
    standalone: true,
  });
  assert.equal(standalone.scenario, 'standalone');
  assert.equal(standalone.isStandalone, true);

  const native = Pwa.detectPlatform({ userAgent: uaAndroidChrome, protocol: 'https:', native: true });
  assert.equal(native.scenario, 'native');
  assert.equal(native.isNative, true);

  const file = Pwa.detectPlatform({ userAgent: uaDesktopChrome, protocol: 'file:' });
  assert.equal(file.scenario, 'file');
  assert.equal(file.isFile, true);

  const desktop = Pwa.detectPlatform({ userAgent: uaDesktopChrome, protocol: 'https:' });
  assert.equal(desktop.scenario, 'desktop');

  const ipadDesktop = Pwa.detectPlatform({
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15',
    protocol: 'https:',
    maxTouchPoints: 5,
  });
  assert.equal(ipadDesktop.isIos, true);
  assert.equal(ipadDesktop.scenario, 'ios-safari');

  const iosChrome = Pwa.detectPlatform({ userAgent: uaIosChrome, protocol: 'https:' });
  assert.equal(iosChrome.isIos, true);
  assert.equal(iosChrome.isIosSafari, false);
});

test('安装轻胶囊显隐规则：空闲/完成态才出现，关闭/已安装/独立窗口均隐藏', () => {
  const android = { scenario: 'android-chrome', isFile: false, isNative: false, isStandalone: false };
  const ios = { scenario: 'ios-safari', isFile: false, isNative: false, isStandalone: false };
  const inApp = { scenario: 'in-app', isFile: false, isNative: false, isStandalone: false };
  const desktop = { scenario: 'desktop', isFile: false, isNative: false, isStandalone: false };
  const standalone = { scenario: 'standalone', isFile: false, isNative: false, isStandalone: true };
  const filePlat = { scenario: 'file', isFile: true, isNative: false, isStandalone: false };
  const native = { scenario: 'native', isFile: false, isNative: true, isStandalone: false };

  assert.equal(
    Pwa.resolveInstallBarMode(android, { status: 'idle', hasDeferredPrompt: true, dismissed: false, installed: false }),
    'prompt'
  );
  assert.equal(
    Pwa.resolveInstallBarMode(android, { status: 'completed', hasDeferredPrompt: true, dismissed: false, installed: false }),
    'prompt'
  );
  assert.equal(
    Pwa.resolveInstallBarMode(android, { status: 'running', hasDeferredPrompt: true, dismissed: false, installed: false }),
    null
  );
  assert.equal(
    Pwa.resolveInstallBarMode(android, { status: 'paused', hasDeferredPrompt: true, dismissed: false, installed: false }),
    null
  );
  assert.equal(
    Pwa.resolveInstallBarMode(android, { status: 'idle', hasDeferredPrompt: true, dismissed: true, installed: false }),
    null
  );
  assert.equal(
    Pwa.resolveInstallBarMode(android, { status: 'idle', hasDeferredPrompt: true, dismissed: false, installed: true }),
    null
  );
  assert.equal(Pwa.resolveInstallBarMode(ios, { status: 'idle', hasDeferredPrompt: false }), 'ios');
  assert.equal(Pwa.resolveInstallBarMode(inApp, { status: 'idle', hasDeferredPrompt: false }), 'in-app');
  assert.equal(Pwa.resolveInstallBarMode(desktop, { status: 'idle', hasDeferredPrompt: false }), null);
  assert.equal(Pwa.resolveInstallBarMode(standalone, { status: 'idle', hasDeferredPrompt: true }), null);
  assert.equal(Pwa.resolveInstallBarMode(filePlat, { status: 'idle', hasDeferredPrompt: true }), null);
  assert.equal(Pwa.resolveInstallBarMode(native, { status: 'idle', hasDeferredPrompt: true }), null);
  assert.equal(Pwa.getGuideVariant(ios), 'ios');
  assert.equal(Pwa.getGuideVariant(inApp), 'in-app');
  assert.equal(Pwa.getGuideVariant(desktop), 'generic');
});

test('theme-color 随三态映射、引导关闭偏好写入 timeDemo.pwa.v1 且坏存储零崩溃', () => {
  assert.deepEqual(Pwa.THEME_COLORS, {
    focus: '#FDF6F4',
    shortBreak: '#F1F9F6',
    longBreak: '#F1F5FB',
  });
  assert.equal(Pwa.resolveThemeColor('focus'), '#FDF6F4');
  assert.equal(Pwa.resolveThemeColor('shortBreak'), '#F1F9F6');
  assert.equal(Pwa.resolveThemeColor('longBreak'), '#F1F5FB');
  assert.equal(Pwa.resolveThemeColor('unknown'), '#FDF6F4');

  const storage = new MemoryStorage();
  assert.deepEqual(Pwa.loadDismissState(storage), { schemaVersion: 1, dismissed: false, dismissedAt: 0 });
  assert.equal(Pwa.saveDismissState(storage, 1735456789012), true);
  const raw = JSON.parse(storage.getItem(PWA_KEY));
  assert.deepEqual(raw, { schemaVersion: 1, dismissed: true, dismissedAt: 1735456789012 });
  assert.deepEqual(Pwa.loadDismissState(storage), {
    schemaVersion: 1,
    dismissed: true,
    dismissedAt: 1735456789012,
  });

  storage.setItem(PWA_KEY, '{broken');
  assert.equal(Pwa.loadDismissState(storage).dismissed, false);
  storage.setItem(PWA_KEY, JSON.stringify({ dismissed: 'yes', dismissedAt: -5 }));
  assert.equal(Pwa.loadDismissState(storage).dismissed, false);

  const blocked = new MemoryStorage();
  blocked.failGet = true;
  blocked.failSet = true;
  assert.equal(Pwa.loadDismissState(blocked).dismissed, false);
  assert.equal(Pwa.saveDismissState(blocked, 1), false);
  assert.equal(Pwa.saveDismissState(null, 1), false);
  assert.equal(Pwa.loadDismissState(null).dismissed, false);
});

test('src/pwa.js 在 Node 无 DOM 环境安全暴露 API 且不触碰 document/window', () => {
  assert.equal(globalThis.PomodoroPwa, Pwa);
  assert.equal(typeof Pwa.detectPlatform, 'function');
  assert.equal(typeof Pwa.canRegisterServiceWorker, 'function');
  assert.equal(typeof Pwa.resolveThemeColor, 'function');
  assert.equal(typeof Pwa.loadDismissState, 'function');
  assert.equal(typeof Pwa.saveDismissState, 'function');
  assert.equal(typeof Pwa.resolveInstallBarMode, 'function');
  assert.equal(typeof Pwa.isIosSafariUninstalled, 'function');
});

/* -------------------- 5. 通知与音频兼容 -------------------- */

test('audio.js 保持 6 键导出，Node 环境安全降级且 file:// 返回 false', async () => {
  assert.deepEqual(Object.keys(Audio), [
    'unlockAudio',
    'playCompletionChime',
    'isNotificationSupported',
    'sendBrowserNotification',
    'playTreatFeedback',
    'playLevelUpCheer',
  ]);
  assert.equal(await Audio.unlockAudio(), false);
  assert.equal(await Audio.playCompletionChime(), false);
  assert.equal(Audio.isNotificationSupported(), false);
  assert.equal(Audio.sendBrowserNotification('标题', '正文'), false);

  try {
    globalThis.window = {
      isSecureContext: true,
      location: { protocol: 'file:' },
      Notification: function FakeNotification() {},
      navigator: {},
    };
    globalThis.window.Notification.permission = 'granted';
    assert.equal(Audio.isNotificationSupported(), false);
    assert.equal(Audio.sendBrowserNotification('本地', '正文'), false);
  } finally {
    delete globalThis.window;
  }
});

/* -------------------- 6. Windows 桌面版下载入口、独立存储与发版 workflow -------------------- */

test('desktop-download: isWindows 平台识别与设置分组/底部轻条纯函数显隐规则', () => {
  const uaWindowsChrome =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36';
  const uaMacSafari =
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15';
  const uaLinuxChrome =
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36';
  const uaAndroidChrome =
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36';
  const uaIosSafari =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';
  const uaWindowsWeChat =
    uaWindowsChrome + ' MicroMessenger/8.0.49(0x1800312c) NetType/WIFI Language/zh_CN';

  assert.equal(Pwa.DESKTOP_DOWNLOAD_STORAGE_KEY, 'timeDemo.desktopDownload.v1');
  assert.equal(Pwa.DESKTOP_RELEASE_URL, 'https://github.com/Vyunqi/timeDemo/releases/latest');
  ['shouldShowDesktopDownloadSettings', 'shouldShowDesktopDownloadBar', 'loadDesktopDownloadDismiss', 'saveDesktopDownloadDismiss'].forEach(
    (name) => assert.equal(typeof Pwa[name], 'function', `缺少导出 ${name}`)
  );

  const win = Pwa.detectPlatform({ userAgent: uaWindowsChrome, protocol: 'https:', hostname: 'vyunqi.github.io' });
  assert.equal(win.isWindows, true);
  assert.equal(win.scenario, 'desktop');
  assert.equal(win.isMobile, false);
  assert.equal(win.isInApp, false);
  assert.equal(win.isNative, false);
  assert.equal(win.isFile, false);
  assert.equal(win.isIos, false);
  assert.equal(win.isAndroid, false);
  assert.equal(win.isStandalone, false);
  assert.equal(win.maxTouchPoints, undefined);

  const mac = Pwa.detectPlatform({ userAgent: uaMacSafari, protocol: 'https:' });
  assert.equal(mac.isWindows, false);
  assert.equal(mac.scenario, 'desktop');
  assert.equal(mac.isMobile, false);

  const linux = Pwa.detectPlatform({ userAgent: uaLinuxChrome, protocol: 'https:' });
  assert.equal(linux.isWindows, false);
  assert.equal(linux.scenario, 'desktop');

  const android = Pwa.detectPlatform({ userAgent: uaAndroidChrome, protocol: 'https:' });
  assert.equal(android.isWindows, false);
  assert.equal(android.isMobile, true);
  assert.equal(android.scenario, 'android-chrome');

  const ios = Pwa.detectPlatform({ userAgent: uaIosSafari, protocol: 'https:' });
  assert.equal(ios.isWindows, false);
  assert.equal(ios.isMobile, true);
  assert.equal(ios.scenario, 'ios-safari');

  const winWeChat = Pwa.detectPlatform({ userAgent: uaWindowsWeChat, protocol: 'https:' });
  assert.equal(winWeChat.isWindows, true);
  assert.equal(winWeChat.isInApp, true);
  assert.equal(winWeChat.scenario, 'in-app');

  const winFile = Pwa.detectPlatform({ userAgent: uaWindowsChrome, protocol: 'file:', hostname: '' });
  assert.equal(winFile.isWindows, true);
  assert.equal(winFile.isFile, true);
  assert.equal(winFile.scenario, 'file');

  const winNative = Pwa.detectPlatform({ userAgent: uaWindowsChrome, protocol: 'https:', native: true });
  assert.equal(winNative.isWindows, true);
  assert.equal(winNative.isNative, true);
  assert.equal(winNative.scenario, 'native');

  // 设置分组：除 Tauri/Capacitor 原生壳外一律常驻可查看（含手机 / macOS / file://）
  assert.equal(Pwa.shouldShowDesktopDownloadSettings(win), true);
  assert.equal(Pwa.shouldShowDesktopDownloadSettings(mac), true);
  assert.equal(Pwa.shouldShowDesktopDownloadSettings(android), true);
  assert.equal(Pwa.shouldShowDesktopDownloadSettings(winWeChat), true);
  assert.equal(Pwa.shouldShowDesktopDownloadSettings(winFile), true);
  assert.equal(Pwa.shouldShowDesktopDownloadSettings(winNative), false);
  assert.equal(Pwa.shouldShowDesktopDownloadSettings({ isNative: true }), false);
  assert.equal(Pwa.shouldShowDesktopDownloadSettings(null), false);
  assert.equal(Pwa.shouldShowDesktopDownloadSettings(undefined), false);

  // 底部轻提示条：五重严格条件（非原生 + Windows 桌面非内置 + 未关闭 + PWA 条不显示 + idle/completed）
  assert.equal(Pwa.shouldShowDesktopDownloadBar(win, { status: 'idle' }), true);
  assert.equal(Pwa.shouldShowDesktopDownloadBar(win, { status: 'completed' }), true);
  assert.equal(Pwa.shouldShowDesktopDownloadBar(win, { status: 'running' }), false);
  assert.equal(Pwa.shouldShowDesktopDownloadBar(win, { status: 'paused' }), false);
  assert.equal(Pwa.shouldShowDesktopDownloadBar(win, {}), false);
  assert.equal(Pwa.shouldShowDesktopDownloadBar(win), false);
  assert.equal(Pwa.shouldShowDesktopDownloadBar(win, { status: 'idle', dismissed: true }), false);
  assert.equal(Pwa.shouldShowDesktopDownloadBar(win, { status: 'idle', pwaBarVisible: true }), false);
  assert.equal(Pwa.shouldShowDesktopDownloadBar(win, { status: 'idle', dismissed: false, pwaBarVisible: false }), true);
  assert.equal(Pwa.shouldShowDesktopDownloadBar(winFile, { status: 'idle' }), true);
  assert.equal(Pwa.shouldShowDesktopDownloadBar(winNative, { status: 'idle' }), false);
  assert.equal(Pwa.shouldShowDesktopDownloadBar(winWeChat, { status: 'idle' }), false);
  assert.equal(Pwa.shouldShowDesktopDownloadBar(mac, { status: 'idle' }), false);
  assert.equal(Pwa.shouldShowDesktopDownloadBar(linux, { status: 'idle' }), false);
  assert.equal(Pwa.shouldShowDesktopDownloadBar(android, { status: 'idle' }), false);
  assert.equal(Pwa.shouldShowDesktopDownloadBar(ios, { status: 'idle' }), false);
  assert.equal(Pwa.shouldShowDesktopDownloadBar(null, { status: 'idle' }), false);
  assert.equal(Pwa.shouldShowDesktopDownloadBar(undefined, { status: 'idle' }), false);
  assert.equal(
    Pwa.shouldShowDesktopDownloadBar(
      { isWindows: true, isMobile: false, isInApp: false, isNative: false },
      { status: 'idle' }
    ),
    true
  );
});

test('desktop-download: 独立 timeDemo.desktopDownload.v1 存取、坏 JSON 与受限存储兜底且不污染 timeDemo.pwa.v1', () => {
  const storage = new MemoryStorage();
  const emptyState = { schemaVersion: 1, dismissed: false, dismissedAt: 0 };
  assert.deepEqual(Pwa.loadDesktopDownloadDismiss(storage), emptyState);
  assert.equal(storage.getItem('timeDemo.desktopDownload.v1'), null);

  assert.equal(Pwa.saveDesktopDownloadDismiss(storage, 1735456789012), true);
  assert.deepEqual(JSON.parse(storage.getItem('timeDemo.desktopDownload.v1')), {
    schemaVersion: 1,
    dismissed: true,
    dismissedAt: 1735456789012,
  });
  // 独立键：不得写入或改动既有 timeDemo.pwa.v1（保护既有 deepEqual 断言）
  assert.equal(storage.getItem(PWA_KEY), null);
  assert.deepEqual(Pwa.loadDesktopDownloadDismiss(storage), {
    schemaVersion: 1,
    dismissed: true,
    dismissedAt: 1735456789012,
  });

  // 两个键互不干扰
  assert.equal(Pwa.saveDismissState(storage, 1735456000000), true);
  const pwaRawAfter = JSON.parse(storage.getItem(PWA_KEY));
  assert.deepEqual(pwaRawAfter, { schemaVersion: 1, dismissed: true, dismissedAt: 1735456000000 });
  assert.equal(Pwa.saveDesktopDownloadDismiss(storage, 1735456999999), true);
  assert.deepEqual(JSON.parse(storage.getItem(PWA_KEY)), pwaRawAfter);
  assert.deepEqual(Pwa.loadDesktopDownloadDismiss(storage), {
    schemaVersion: 1,
    dismissed: true,
    dismissedAt: 1735456999999,
  });

  // 缺省时间戳回落 Date.now()
  const autoStorage = new MemoryStorage();
  assert.equal(Pwa.saveDesktopDownloadDismiss(autoStorage), true);
  const autoRaw = JSON.parse(autoStorage.getItem('timeDemo.desktopDownload.v1'));
  assert.equal(autoRaw.schemaVersion, 1);
  assert.equal(autoRaw.dismissed, true);
  assert.equal(typeof autoRaw.dismissedAt, 'number');
  assert.ok(autoRaw.dismissedAt > 0);

  // 坏 JSON / 非法结构 / 非法字段全部零崩溃降级
  const brokenCases = [
    '{broken',
    '"string"',
    'null',
    '[]',
    JSON.stringify({ dismissed: 'yes', dismissedAt: -5 }),
    JSON.stringify({ dismissed: 1, dismissedAt: 'later' }),
    JSON.stringify({ schemaVersion: 99, dismissed: false, dismissedAt: 123 }),
  ];
  brokenCases.forEach((raw) => {
    storage.setItem('timeDemo.desktopDownload.v1', raw);
    assert.deepEqual(Pwa.loadDesktopDownloadDismiss(storage), emptyState);
  });
  storage.setItem(
    'timeDemo.desktopDownload.v1',
    JSON.stringify({ schemaVersion: 1, dismissed: true, dismissedAt: 'bad' })
  );
  assert.deepEqual(Pwa.loadDesktopDownloadDismiss(storage), {
    schemaVersion: 1,
    dismissed: true,
    dismissedAt: 0,
  });
  storage.setItem(
    'timeDemo.desktopDownload.v1',
    JSON.stringify({ schemaVersion: 1, dismissed: true, dismissedAt: 42.9 })
  );
  assert.deepEqual(Pwa.loadDesktopDownloadDismiss(storage), {
    schemaVersion: 1,
    dismissed: true,
    dismissedAt: 42,
  });

  // 受限 localStorage（读写抛异常）与缺失 storage
  const blocked = new MemoryStorage();
  blocked.failGet = true;
  blocked.failSet = true;
  assert.deepEqual(Pwa.loadDesktopDownloadDismiss(blocked), emptyState);
  assert.equal(Pwa.saveDesktopDownloadDismiss(blocked, 1), false);
  assert.deepEqual(Pwa.loadDesktopDownloadDismiss(null), emptyState);
  assert.equal(Pwa.saveDesktopDownloadDismiss(null, 1), false);
  assert.deepEqual(Pwa.loadDesktopDownloadDismiss({}), emptyState);
  assert.equal(Pwa.saveDesktopDownloadDismiss({}, 1), false);
});

test('desktop-download: index.html/pwa.css/sw.js/README 的 DOM 契约、19 脚本基线与原生壳隐藏结构', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'pwa.css'), 'utf8');
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const readme = fs.readFileSync(path.join(ROOT, 'desktop', 'README.md'), 'utf8');

  [
    'desktop-download-settings-group',
    'desktop-download-settings-link',
    'desktop-download-bar',
    'desktop-download-bar-link',
    'desktop-download-bar-dismiss',
  ].forEach((testId) => {
    assert.ok(html.includes(`data-testid="${testId}"`), `缺少 data-testid：${testId}`);
  });

  // 挂载顺序：陪伴宠物 → Windows 桌面版 → 桌面与离线；底部条位于 PWA 条之后、快捷键提示之前
  assert.ok(html.indexOf('id="pet-settings-group"') < html.indexOf('id="desktop-download-settings-group"'));
  assert.ok(html.indexOf('id="desktop-download-settings-group"') < html.indexOf('id="pwa-settings-group"'));
  assert.ok(html.indexOf('id="pwa-install-bar"') < html.indexOf('id="desktop-download-bar"'));
  assert.ok(html.indexOf('id="desktop-download-bar"') < html.indexOf('<p class="shortcuts">'));

  const settingsTag = html.match(/<fieldset[^>]*id="desktop-download-settings-group"[^>]*>/);
  assert.ok(settingsTag, '缺少桌面版设置分组 fieldset');
  assert.ok(/\bhidden\b/.test(settingsTag[0]), '桌面版设置分组必须默认 hidden');
  const barTag = html.match(/<div[^>]*id="desktop-download-bar"[^>]*>/);
  assert.ok(barTag, '缺少桌面版底部轻提示条');
  assert.ok(/\bhidden\b/.test(barTag[0]), '桌面版底部轻提示条必须默认 hidden');
  assert.ok(barTag[0].includes('pwa-install-bar') && barTag[0].includes('desktop-download-bar'));

  const releaseUrl = 'https://github.com/Vyunqi/timeDemo/releases/latest';
  const settingsBlock = html.slice(
    html.indexOf('id="desktop-download-settings-group"'),
    html.indexOf('</fieldset>', html.indexOf('id="desktop-download-settings-group"'))
  );
  const barBlock = html.slice(
    html.indexOf('id="desktop-download-bar"'),
    html.indexOf('<p class="shortcuts">')
  );
  assert.ok(settingsBlock.includes('class="group-title">Windows 桌面版</legend>'));
  assert.ok(settingsBlock.includes('Windows 无边框桌宠'));
  assert.ok(settingsBlock.includes('前往下载最新版'));
  assert.ok(settingsBlock.includes('更多信息 → 仍要运行'));
  assert.ok(settingsBlock.includes(`href="${releaseUrl}"`));
  assert.ok(settingsBlock.includes('target="_blank"'));
  assert.ok(settingsBlock.includes('rel="noopener noreferrer"'));
  assert.ok(settingsBlock.includes('aria-label="前往 GitHub Releases 下载最新版 Windows 无边框桌宠（将在新标签页打开）"'));
  assert.ok(settingsBlock.includes('<a') && !settingsBlock.includes('<button'), '设置分组 CTA 必须是链接，不得引入未指定 type 的按钮');

  assert.ok(barBlock.includes('<svg') && !/<defs\b/i.test(barBlock), '底部条图标不得包含 defs');
  assert.ok(barBlock.includes('把无边框像素桌宠放到 Windows 桌面任务栏'));
  assert.ok(barBlock.includes('下载桌面版'));
  assert.ok(barBlock.includes(`href="${releaseUrl}"`));
  assert.ok(barBlock.includes('target="_blank"'));
  assert.ok(barBlock.includes('rel="noopener noreferrer"'));
  assert.ok(barBlock.includes('aria-label="不再提示下载桌面版"'));
  assert.ok(barBlock.includes('type="button"'));
  const barButtons = barBlock.match(/<button\b[^>]*>/g) || [];
  barButtons.forEach((tag) => assert.ok(/\btype="button"/.test(tag), `按钮必须显式 type="button"：${tag}`));

  // 全页按钮都必须显式声明 type（避免误触 settings-form 提交）
  const allButtons = html.match(/<button\b[^>]*>/g) || [];
  assert.ok(allButtons.length > 0);
  allButtons.forEach((tag) => assert.ok(/\btype="/.test(tag), `存在未声明 type 的按钮：${tag}`));

  // 19 个 defer 经典脚本基线保持不变
  const scripts = html.match(/<script\b[^>]*src="\.\/src\/[^"]+"[^>]*><\/script>/g) || [];
  assert.equal(scripts.length, 19, '新增桌面版下载入口不得改变 19 脚本基线');
  scripts.forEach((tag) => {
    assert.ok(tag.includes('defer'));
    assert.ok(!tag.includes('type="module"'));
  });

  // 样式：追加在 pwa.css，复用三态变量、矮屏/窄屏隐藏、44px 热区与 reduced-motion 降级
  assert.ok(css.includes('.desktop-download-group[hidden]'));
  assert.ok(css.includes('.desktop-download-bar[hidden]'));
  assert.ok(css.includes('@media (max-width: 639px), (max-height: 760px)'));
  assert.ok(css.includes('.desktop-download-bar'));
  assert.ok(css.includes('display: none !important'));
  assert.ok(css.includes('height: 44px'));
  assert.ok(css.includes('prefers-reduced-motion: reduce'));
  assert.ok(css.includes('var(--accent-soft)'));
  assert.ok(css.includes('var(--border-subtle)'));
  assert.ok(css.includes('var(--text-secondary)'));
  const newCss = css.slice(css.indexOf('/* ---------- 8. 设置面板「Windows 桌面版」分组与底部轻提示条 ---------- */'));
  assert.ok(newCss.includes('@media (hover: hover)'));
  assert.ok(newCss.includes('@media (pointer: coarse), (max-width: 639px)'));
  assert.ok(!/#[0-9a-fA-F]{6}(?![0-9a-fA-F])/.test(newCss.replace('#FFFFFF', '')), '新增样式不得引入新色板（仅允许既有 hover 白字）');

  // 缓存版本与桌面壳文档同步
  assert.match(sw, /const CACHE_NAME = 'timedemo-shell-v7';/);
  assert.ok(readme.includes('.github/workflows/release-desktop.yml'));
  assert.ok(readme.includes('timeDemo-<tag>-windows-x64-portable.exe'));
  assert.ok(readme.includes('timeDemo-<tag>-windows-x64-setup.exe'));
  assert.ok(readme.includes('SHA256SUMS.txt'));
  assert.ok(readme.includes('git push origin v0.1.0'));
  assert.ok(!readme.includes('**零修改**'), '旧「根目录 Web 文件零修改」表述应已更新');
});

test('release workflow: .github/workflows/release-desktop.yml 静态结构与关键契约', () => {
  const workflowPath = path.join(ROOT, '.github', 'workflows', 'release-desktop.yml');
  assert.ok(fs.existsSync(workflowPath), '缺少 .github/workflows/release-desktop.yml');
  // 统一行尾：Windows checkout（core.autocrlf=true）会得到 CRLF，静态正则需同时兼容 LF/CRLF。
  const text = fs.readFileSync(workflowPath, 'utf8').replace(/\r\n/g, '\n');
  const lines = text.split('\n');

  // 基本 YAML 安全性：无 tab 字符，无缺失缩进；不支持空文件
  assert.ok(text.length > 1000);
  lines.forEach((line, index) => {
    assert.ok(!line.includes('\t'), `第 ${index + 1} 行包含 tab 字符`);
  });
  ['name: Release Windows Desktop Pet', 'on:', 'permissions:', 'concurrency:', 'jobs:'].forEach((key) => {
    assert.ok(lines.some((line) => line === key), `缺少顶层配置行：${key}`);
  });

  // 触发器：push v* tag + workflow_dispatch（tag 输入 + draft 默认 true）
  assert.match(text, /^on:\s*$/m);
  assert.match(text, /push:\s*\n\s+tags:\s*\n\s+- 'v\*'/);
  assert.match(text, /workflow_dispatch:/);
  assert.match(text, /inputs:\s*\n\s+tag:/);
  assert.match(text, /default: 'v0\.1\.0'/);
  assert.match(text, /draft:\s*\n(?:\s+.*\n)*?\s+default: true\s*\n\s+type: boolean/);
  assert.match(text, /type: string/);

  // 权限与并发
  assert.match(text, /^permissions:\s*\n\s+contents: write\s*$/m);
  assert.match(text, /concurrency:\s*\n\s+group: release-desktop-\$\{\{ github\.ref \}\}/);
  assert.match(text, /cancel-in-progress: false/);

  // Runner 与工具链（使用真实存在的稳定 action 版本，绝不写不存在的 @v7）
  assert.match(text, /runs-on: windows-latest/);
  assert.ok(text.includes('uses: actions/checkout@v4'));
  assert.ok(text.includes('uses: actions/setup-node@v4'));
  assert.ok(text.includes('uses: actions/upload-artifact@v4'));
  assert.ok(text.includes('uses: Swatinem/rust-cache@v2'));
  assert.ok(text.includes('uses: dtolnay/rust-toolchain@stable'));
  assert.ok(text.includes('node-version: 24'));
  assert.ok(text.includes('workspaces: desktop/src-tauri -> target'));
  assert.ok(!/@v7\b/.test(text), '不得使用不存在的 @v7 action 版本');

  // 质量门禁顺序：npm test → desktop 测试 → prepare-assets → cargo test --locked
  const iNpm = text.indexOf('run: npm test');
  const iDesktop = text.indexOf('run: node --test desktop/tests/*.test.js');
  const iPrepare = text.indexOf('run: node desktop/scripts/prepare-assets.mjs');
  const iCargoTest = text.indexOf('run: cargo test --manifest-path desktop/src-tauri/Cargo.toml --locked');
  assert.ok(iNpm > 0 && iDesktop > iNpm && iPrepare > iDesktop && iCargoTest > iPrepare, '质量门禁步骤顺序不符合要求');

  // Tauri v2 CLI 版本与 tauri crate 2.x 匹配；npx 临时安装不改 package.json；构建命令与工作目录正确
  const cargoToml = fs.readFileSync(path.join(ROOT, 'desktop', 'src-tauri', 'Cargo.toml'), 'utf8');
  assert.match(cargoToml, /^tauri = \{ version = "=2\.\d+\.\d+"/m);
  const tauriMajor = cargoToml.match(/^tauri = \{ version = "=(\d+)\./m)[1];
  const cliMatch = text.match(/@tauri-apps\/cli@(\d+)\.(\d+)\.(\d+)/);
  assert.ok(cliMatch, '缺少明确版本的 @tauri-apps/cli');
  assert.equal(cliMatch[1], tauriMajor, 'Tauri CLI 主版本必须与 Cargo.toml 中 tauri 主版本一致');
  assert.ok(text.includes('npx --yes @tauri-apps/cli@2.12.0 build --bundles nsis --no-sign --ci'));
  assert.match(text, /working-directory: desktop\/src-tauri/);
  assert.ok(text.indexOf('npx --yes @tauri-apps/cli@2.12.0') > iCargoTest, '构建必须发生在质量门禁之后');

  // 版本守护：tauri.conf.json 与 Cargo.toml 一致、tag 必须为 v<version>
  assert.ok(text.includes('desktop/src-tauri/tauri.conf.json'));
  assert.ok(text.includes('desktop/src-tauri/Cargo.toml'));
  assert.ok(text.includes('Version mismatch'));
  assert.ok(text.includes('Tag mismatch'));
  assert.ok(text.includes('$expectedTag = "v$tauriVer"'));
  assert.ok(text.includes('$isDraft = \'false\''), 'tag 推送时 draft 必须为 false（直接正式发布）');
  assert.ok(text.includes('$env:DRAFT_INPUT -eq \'true\''), 'workflow_dispatch 需保留 draft 开关');

  // 资产整理：命名、存在性校验、SHA256SUMS 与中文 RELEASE_NOTES
  assert.ok(text.includes('timeDemo-$tag-windows-x64-portable.exe'));
  assert.ok(text.includes('timeDemo-$tag-windows-x64-setup.exe'));
  assert.ok(text.includes('desktop/src-tauri/target/release/timedemo-desktop.exe'));
  assert.ok(text.includes('desktop/src-tauri/target/release/bundle/nsis/timeDemo_${ver}_x64-setup.exe'));
  assert.ok(text.includes('Missing portable binary'));
  assert.ok(text.includes('Missing NSIS setup binary'));
  assert.ok(text.includes('SHA256SUMS.txt'));
  assert.ok(text.includes('Get-FileHash') && text.includes('ToLowerInvariant'));
  assert.ok(text.includes('RELEASE_NOTES.md'));
  assert.ok(text.includes('--draft'));
  assert.ok(text.includes('--clobber'));
  assert.ok(text.includes('gh release create') || text.includes("'release', 'create'"));
  assert.ok(text.includes('gh release upload'));
  assert.ok(text.includes('gh release edit'));
  assert.ok(text.includes('GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}'));

  // Release Notes 文案：必须使用真实 4 物种，严禁旧笔误
  assert.ok(text.includes('奶油橘猫、焦糖柴犬、暖栗小熊猫、雾蓝小企鹅'), '缺少正确的 4 物种文案');
  assert.ok(text.includes('SmartScreen'));
  assert.ok(text.includes('WebView2'));
  assert.ok(text.includes('零联网上报'));
  assert.ok(!/小白兔/.test(text), 'Release Notes 不得残留「小白兔」笔误');
  assert.ok(!/柯基/.test(text), 'Release Notes 不得残留「柯基」笔误');
  assert.ok(!/橘猫、柯基/.test(text), 'Release Notes 不得残留旧物种列表');

  // 发布产物归档包含 4 个文件
  assert.ok(text.includes('path: release-assets/*'));
  assert.ok(text.includes('retention-days: 30'));

  // 零依赖红线：package.json 不得新增 dependencies / devDependencies
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(Object.prototype.hasOwnProperty.call(pkg, 'dependencies'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(pkg, 'devDependencies'), false);
});

test('AudioContext interrupted 状态恢复：unlockAudio 与 playCompletionChime 均尝试 resume', async () => {
  const fakeCtx = {
    state: 'interrupted',
    currentTime: 0,
    destination: {},
    resumeCalls: 0,
    resume() {
      this.resumeCalls += 1;
      this.state = 'running';
      return Promise.resolve();
    },
    createOscillator() {
      return {
        type: 'sine',
        frequency: { setValueAtTime() {}, linearRampToValueAtTime() {} },
        connect() {},
        start() {},
        stop() {},
      };
    },
    createGain() {
      return {
        gain: {
          setValueAtTime() {},
          linearRampToValueAtTime() {},
          exponentialRampToValueAtTime() {},
        },
        connect() {},
      };
    },
  };
  try {
    globalThis.window = {
      AudioContext: function FakeAudioContext() {
        return fakeCtx;
      },
      isSecureContext: true,
      location: { protocol: 'http:' },
      navigator: {},
    };
    assert.equal(await Audio.unlockAudio(), true);
    assert.equal(fakeCtx.resumeCalls, 1);
    fakeCtx.state = 'interrupted';
    assert.equal(await Audio.playCompletionChime(), true);
    assert.equal(fakeCtx.resumeCalls, 2);
    // 已在 running 时不应重复 resume
    assert.equal(await Audio.playCompletionChime(), true);
    assert.equal(fakeCtx.resumeCalls, 2);
  } finally {
    delete globalThis.window;
  }
});

test('sendBrowserNotification：存在激活 SW 优先 showNotification（带图标与震动），无 SW 回退 Notification', async () => {
  const legacyCalls = [];
  const showCalls = [];
  function FakeNotification(title, options) {
    legacyCalls.push({ title, options });
  }
  FakeNotification.permission = 'granted';

  // 1) 激活 SW：优先 showNotification
  const activeReg = {
    active: { state: 'activated' },
    showNotification(title, options) {
      showCalls.push({ title, options });
      return Promise.resolve();
    },
  };
  try {
    globalThis.window = {
      isSecureContext: true,
      location: { protocol: 'https:' },
      Notification: FakeNotification,
      navigator: {
        serviceWorker: {
          getRegistration() {
            return Promise.resolve(activeReg);
          },
        },
      },
    };
    const swResult = Audio.sendBrowserNotification('番茄专注已完成', '休息 5 分钟');
    assert.equal(typeof swResult.then, 'function');
    assert.equal(await swResult, true);
    assert.equal(showCalls.length, 1);
    assert.equal(legacyCalls.length, 0);
    assert.equal(showCalls[0].title, '番茄专注已完成');
    assert.equal(showCalls[0].options.body, '休息 5 分钟');
    assert.equal(showCalls[0].options.tag, 'timeDemo.pomodoro');
    assert.equal(showCalls[0].options.icon, './icons/icon-192.png');
    assert.equal(showCalls[0].options.badge, './icons/icon-192.png');
    assert.deepEqual(showCalls[0].options.vibrate, [160, 80, 160]);
    assert.equal(showCalls[0].options.renotify, true);

    // 2) 无激活 SW（getRegistration 解析为空）：平滑回退 new Notification
    globalThis.window.navigator.serviceWorker.getRegistration = function () {
      return Promise.resolve(undefined);
    };
    const fallbackResult = Audio.sendBrowserNotification('回退标题', '回退正文');
    assert.equal(typeof fallbackResult.then, 'function');
    assert.equal(await fallbackResult, true);
    assert.equal(legacyCalls.length, 1);
    assert.equal(legacyCalls[0].title, '回退标题');
    assert.equal(legacyCalls[0].options.body, '回退正文');
    assert.equal(legacyCalls[0].options.tag, 'timeDemo.pomodoro');

    // 3) 完全没有 serviceWorker 能力：同步回退 new Notification
    delete globalThis.window.navigator.serviceWorker;
    const syncResult = Audio.sendBrowserNotification('同步回退', '正文');
    assert.equal(syncResult, true);
    assert.equal(legacyCalls.length, 2);
    assert.equal(legacyCalls[1].title, '同步回退');

    // 4) 权限未授予：不调用任何通知
    FakeNotification.permission = 'denied';
    assert.equal(Audio.sendBrowserNotification('拒绝', '正文'), false);
    assert.equal(legacyCalls.length, 2);
    assert.equal(showCalls.length, 1);

    // 5) SW 通知抛错时回退页面级通知且不产生未捕获异常
    FakeNotification.permission = 'granted';
    globalThis.window.navigator.serviceWorker = {
      getRegistration() {
        return Promise.resolve({
          active: { state: 'activated' },
          showNotification() {
            return Promise.reject(new Error('not allowed'));
          },
        });
      },
    };
    assert.equal(await Audio.sendBrowserNotification('回退兜底', '正文'), true);
    assert.equal(legacyCalls.length, 3);
    assert.equal(legacyCalls[2].title, '回退兜底');
  } finally {
    delete globalThis.window;
  }
});
