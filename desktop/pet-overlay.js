/* timeDemo 无边框透明桌面桌宠（Tauri v2 WebView2 前端）
 * 仅加载根 src/pet-core.js、src/pet-pixels.js、src/audio.js（Web 源码复用，不加载 app.js/视图/存储）。
 * 只做渲染与意图上报；计时、发奖、localStorage 与主音效均由主窗单源权威处理。
 */
(function () {
  'use strict';

  const C = window.PomodoroDesktopContract;
  const Dpi = window.PomodoroDesktopDpi;
  const Pixels = window.PomodoroPetPixels;
  const PetCore = window.PomodoroPetCore;
  const AudioFx = window.PomodoroAudio;
  const BG = window.PomodoroPetBackgrounds || null;
  const SceneAi = window.PomodoroPetSceneAi || null;
  const Weather = Pixels && Pixels.WeatherEngine ? Pixels.WeatherEngine : null;

  if (!C || !Dpi || !Pixels) {
    try {
      console.error('[pet-overlay] 缺少共享契约/DPI/像素模块');
    } catch (error) {
      /* 忽略 */
    }
    return;
  }

  const WINDOW_WIDTH = C.WINDOW_WIDTH;
  const WINDOW_HEIGHT = C.WINDOW_HEIGHT;
  const FOOT_BOTTOM_CSS = C.FOOT_BOTTOM_CSS;
  const CANVAS_WIDTH = C.CANVAS_LOGICAL_WIDTH || 116;
  const CANVAS_HEIGHT = C.CANVAS_LOGICAL_HEIGHT || 36;
  const STAGE_OFFSET_X = typeof C.STAGE_OFFSET_X === 'number' ? C.STAGE_OFFSET_X : 0;
  const STAGE_OFFSET_Y = typeof C.STAGE_OFFSET_Y === 'number' ? C.STAGE_OFFSET_Y : 0;
  const FOOT_ROW = typeof C.FOOT_ROW === 'number' ? C.FOOT_ROW : 28;
  const SPRITE_SIZE = C.SPRITE_SIZE;
  const GROUND_Y = typeof Pixels.PET_GROUND_Y === 'number' ? Pixels.PET_GROUND_Y : 7;
  const TARGET_CSS_SPRITE = 48;
  const FRAME_CACHE_MAX =
    (Pixels && Pixels.FRAME_CACHE_LIMIT) || 512;
  const BACKGROUND_CACHE_MAX = 12;
  const DYNAMIC_BG_INTERVAL_MS = 72; // 12–15fps 单离屏节流重绘（动态昼夜+天气背景）
  const DEFAULT_BACKGROUND_ID =
    BG && BG.DEFAULT_BACKGROUND_ID ? BG.DEFAULT_BACKGROUND_ID : 'creamDesk';

  const HEART_GRID = ['.x.x.', 'xxxxx', '.xxx.', '..x..'];
  const BIG_HEART_GRID = ['.xx.xx.', 'xxxxxxx', 'xxxxxxx', '.xxxxx.', '..xxx..', '...x...'];
  const ZZZ_GRID = ['xxx', '.x.', 'xxx'];
  const NOTE_GRID = ['..xx.', '..x.x', '..x..', 'xxx..', 'xxx..'];
  const EMOTE_GRIDS = Object.freeze({
    heart: Object.freeze({ color: '#E85D66', grid: ['.x.x.', 'xxxxx', '.xxx.', '..x..'] }),
    star: Object.freeze({ color: '#F5BA3B', grid: ['..x..', '.xxx.', 'xxxxx', '.xxx.', '..x..'] }),
    note: Object.freeze({ color: '#D96B59', grid: ['..xx.', '..x.x', '..x..', 'xxx..', 'xxx..'] }),
    exclaim: Object.freeze({ color: '#D94E3B', grid: ['..x..', '..x..', '..x..', '.....', '..x..'] }),
    heartSmall: Object.freeze({ color: '#E85D66', grid: ['.x.x.', 'xxxxx', '.xxx.', '..x..'] }),
    question: Object.freeze({ color: '#D98C4A', grid: ['..xx.', '.x..x', '...x.', '..x..', '.....', '..x..'] }),
    gift: Object.freeze({ color: '#D96B59', grid: ['x.x.x', 'xxxxx', '.xxx.', '.xxx.', 'x.x.x'] }),
    blush: Object.freeze({ color: '#F29A94', grid: ['.....', '.xx..', '.....', '.xx..', '.....'] }),
  });

  /* ---------- DOM ---------- */
  const body = document.body;
  const petRoot = document.getElementById('pet-root');
  const canvas = document.getElementById('pet-canvas');
  const speechEl = document.getElementById('speech-bubble');
  const completionEl = document.getElementById('completion-bubble');
  const completionTitleEl = document.getElementById('completion-title');
  const completionDescEl = document.getElementById('completion-desc');
  const completionActionBtn = document.getElementById('completion-action');
  const capsuleEl = document.getElementById('capsule');
  const capsuleTimeEl = document.getElementById('capsule-time');
  const capsuleStatusEl = document.getElementById('capsule-status');
  const controlsEl = document.getElementById('controls');
  const controlPrimaryBtn = document.getElementById('control-primary');
  const controlFeedBtn = document.getElementById('control-feed');
  const controlMainBtn = document.getElementById('control-main');
  const dropGuideEl = document.getElementById('drop-guide');
  const ctx = canvas && typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;

  /* ---------- Tauri 绑定 ---------- */
  let tauri = null;
  let invoke = null;
  let listen = null;
  let emitTo = null;

  /* ---------- 运行态 ---------- */
  let initialized = false;
  let snapshot = null;
  let ui = null;
  let prefs = {
    displayMode: C.DISPLAY_MODES.CAPSULE,
    backgroundId: DEFAULT_BACKGROUND_ID,
    alwaysOnTop: true,
    positionLocked: false,
    visible: false,
  };
  let activeBackgroundId = DEFAULT_BACKGROUND_ID;
  const revisionTracker = C.createRevisionTracker();
  const completionTokens = C.createTokenDeduper(64);
  const audioIds = C.createTokenDeduper(96);
  let lastCompletionToken = '';
  let completionActive = false;
  let completionTimer = null;
  let speechTimer = null;
  let showControlsTimer = null;
  let hideControlsTimer = null;
  let hovered = false;
  let controlsVisible = false;
  let isDragging = false;
  let wasDragging = false;
  let dragCandidate = null;
  let dragGuideEdge = null;
  let pointerTracking = false;

  let stage = null;
  let sceneAi = null;
  let frameCache = new Map();
  const backgroundCache = new Map();
  let dynamicBackdropCanvas = null;
  let dynamicBackdropCtx = null;
  let dynamicBackdropWidth = 0;
  let dynamicBackdropHeight = 0;
  let dynamicBackdropAt = 0;
  let unlockedBackgroundIds = [];
  let backgroundWeatherMode = 'auto';
  let weatherState = null;
  let canvasMetrics = null;
  let pixelScale = 2;
  let reducedMotion = false;
  let rafId = null;
  let lastTs = null;
  let reducedTimer = null;
  let lastRegionCheckAt = 0;
  let lastRegionCheckJson = '';
  let lastRoamDiagX = null;
  let lastHitJson = '';
  let lastHitSentAt = 0;
  let lastLiveTimeAt = 0;
  let lastLiveTimeText = '';
  let lastSpeakMode = null;
  let pendingIntents = new Map();
  let intentSeq = 0;
  let syncTimer = null;
  let heartbeatTimer = null;
  let motionQuery = null;
  let dpiWatchCleanup = null;

  /* ======================================================================
     基础工具
     ====================================================================== */

  function safeCall(fn, fallback) {
    try {
      return fn();
    } catch (error) {
      return fallback;
    }
  }

  function nowMs() {
    return Date.now();
  }

  function pickLine(species, scene, index) {
    try {
      if (PetCore && typeof PetCore.pickLine === 'function') {
        const line = PetCore.pickLine(species, scene, typeof index === 'number' ? index : 0);
        if (typeof line === 'string' && line.trim()) return line.trim();
      }
    } catch (error) {
      /* 忽略 */
    }
    return '';
  }

  function emitToMain(eventName, payload) {
    if (!emitTo) return Promise.resolve();
    try {
      return Promise.resolve(emitTo('main', eventName, payload)).catch(function () {
        return undefined;
      });
    } catch (error) {
      return Promise.resolve();
    }
  }

  function invokeSafe(command, args) {
    if (!invoke) return Promise.resolve(null);
    try {
      return Promise.resolve(invoke(command, args || {})).catch(function () {
        return null;
      });
    } catch (error) {
      return Promise.resolve(null);
    }
  }

  /* ======================================================================
     像素绘制（直接复用 pet-pixels.js 冻结资产，透明画布 32×32 逻辑网格）
     ====================================================================== */

  function drawPixelGrid(g, grid, x, y, palette) {
    if (!grid || !palette) return;
    for (let row = 0; row < grid.length; row += 1) {
      const line = grid[row];
      for (let col = 0; col < line.length; col += 1) {
        const ch = line[col];
        if (ch === '.' || !palette[ch]) continue;
        g.fillStyle = palette[ch];
        g.fillRect(x + col, y + row, 1, 1);
      }
    }
  }

  function drawGlyph(g, grid, x, y, color) {
    g.fillStyle = color;
    for (let row = 0; row < grid.length; row += 1) {
      const line = grid[row];
      for (let col = 0; col < line.length; col += 1) {
        if (line[col] !== '.') g.fillRect(x + col, y + row, 1, 1);
      }
    }
  }

  function drawSparkle(g, x, y, pal) {
    g.fillStyle = (pal && pal.g) || '#F6C453';
    g.fillRect(x + 1, y, 1, 1);
    g.fillRect(x, y + 1, 1, 1);
    g.fillRect(x + 2, y + 1, 1, 1);
    g.fillRect(x + 1, y + 2, 1, 1);
    g.fillStyle = (pal && pal.r) || '#FFF3B8';
    g.fillRect(x + 1, y + 1, 1, 1);
  }

  function getFrameCanvas(species, pose, flip) {
    const key = species + '|' + pose + '|' + (flip ? '1' : '0');
    const cached = frameCache.get(key);
    if (cached) return cached;
    if (frameCache.size >= FRAME_CACHE_MAX) frameCache.clear();
    const off = document.createElement('canvas');
    off.width = SPRITE_SIZE;
    off.height = SPRITE_SIZE;
    const g = off.getContext('2d');
    if (!g) return null;
    let frame = null;
    try {
      frame =
        typeof Pixels.getPoseFrame === 'function'
          ? Pixels.getPoseFrame(species, pose)
          : (Pixels.FRAMES[species] && Pixels.FRAMES[species][pose]) || Pixels.FRAMES.cat.stand;
    } catch (error) {
      frame = Pixels.FRAMES.cat.stand;
    }
    const pal = Pixels.PALETTES[species] || Pixels.PALETTES.cat;
    if (frame && pal) {
      for (let y = 0; y < SPRITE_SIZE; y += 1) {
        const row = frame[y];
        if (!row) continue;
        for (let x = 0; x < SPRITE_SIZE; x += 1) {
          const ch = row[x];
          if (ch === '.') continue;
          const color = pal[ch];
          if (!color) continue;
          g.fillStyle = color;
          g.fillRect(flip ? SPRITE_SIZE - 1 - x : x, y, 1, 1);
        }
      }
    }
    frameCache.set(key, off);
    return off;
  }

  function drawShadow(g) {
    const jumping = stage.y < GROUND_Y - 1 || isDragging;
    const width = jumping ? 10 : 14;
    const x = Math.round(stage.x) + (jumping ? 7 : 5);
    const night = activeBackgroundId === 'starryBalcony';
    g.fillStyle = isDragging
      ? night
        ? 'rgba(26, 20, 34, 0.22)'
        : 'rgba(90, 57, 43, 0.13)'
      : night
        ? 'rgba(26, 20, 34, 0.34)'
        : 'rgba(90, 57, 43, 0.20)';
    g.fillRect(x, 29, width, 2);
  }

  function drawAura(g) {
    const mods = stage.modifiers || {};
    const aura = mods.aura || 'none';
    if (aura === 'none') return;
    const ox = Math.round(stage.x);
    const oy = Math.round(stage.y);
    const pulse = Math.floor(stage.time * 2.5) % 2;
    if (reducedMotion) {
      g.fillStyle = aura === 'radiant' ? 'rgba(246, 196, 83, 0.28)' : 'rgba(246, 196, 83, 0.20)';
      g.fillRect(ox + 3, oy + 19, 18, 3);
      return;
    }
    if (aura === 'warm') {
      g.fillStyle = 'rgba(246, 196, 83, 0.18)';
      g.fillRect(ox + 3, oy + 19, 18, 3);
    } else if (aura === 'glow') {
      g.fillStyle = 'rgba(246, 196, 83, 0.22)';
      g.fillRect(ox + 2 - pulse, oy + 18, 20 + pulse * 2, 4);
    } else if (aura === 'radiant') {
      g.fillStyle = 'rgba(246, 196, 83, 0.28)';
      g.fillRect(ox + 1 - pulse, oy + 17, 22 + pulse * 2, 5);
      g.fillStyle = 'rgba(255, 243, 184, 0.45)';
      g.fillRect(ox + 5, oy + 19, 14, 2);
    }
  }

  function drawPetAndAccessories(g) {
    const species = Pixels.PALETTES[stage.species] ? stage.species : 'cat';
    let pose = stage.pose;
    const hasFrame =
      typeof Pixels.hasPoseFrame === 'function'
        ? Pixels.hasPoseFrame(species, pose)
        : (Pixels.FRAMES[species] && Pixels.FRAMES[species][pose]) ||
          (Pixels.EXTRA_FRAMES && Pixels.EXTRA_FRAMES[species] && Pixels.EXTRA_FRAMES[species][pose]);
    if (!hasFrame) pose = 'stand';
    const ox = Math.round(stage.x);
    const oy = Math.round(stage.y);
    const pal = Pixels.PALETTES[species];
    const mods = stage.modifiers || {};

    drawShadow(g);
    drawAura(g);

    const frame = getFrameCanvas(species, pose, stage.facing < 0);
    if (frame) g.drawImage(frame, ox, oy, SPRITE_SIZE, SPRITE_SIZE);

    let anchor = null;
    try {
      anchor =
        typeof Pixels.getPoseAnchor === 'function'
          ? Pixels.getPoseAnchor(species, pose)
          : Pixels.ANCHORS[species] && Pixels.ANCHORS[species][pose];
    } catch (error) {
      anchor = null;
    }
    if (!anchor) return;
    const accessories = Array.isArray(mods.accessories) ? mods.accessories : [];
    const hasAccessory = function (id) {
      return accessories.indexOf(id) !== -1;
    };
    const sleeping = anchor.isSleep === true;
    const aura = mods.aura || 'none';

    if (hasAccessory('collar') && !sleeping) {
      const y = oy + anchor.neckY;
      g.fillStyle = pal.k;
      g.fillRect(ox + 7, y, 1, 1);
      g.fillRect(ox + 16, y, 1, 1);
      g.fillStyle = pal.c;
      g.fillRect(ox + 8, y, 8, 1);
    }
    if (hasAccessory('charm') && !sleeping) {
      const y = oy + anchor.charmY;
      g.fillStyle = pal.k;
      g.fillRect(ox + 10, y, 1, 2);
      g.fillRect(ox + 13, y, 1, 2);
      g.fillStyle = pal.g;
      g.fillRect(ox + 11, y, 2, 2);
      g.fillStyle = pal.r;
      g.fillRect(ox + 11, y, 1, 1);
    }
    if (hasAccessory('sparkle')) {
      const tw = reducedMotion ? 0 : Math.floor(stage.time * 3) % 2;
      drawSparkle(g, ox + 1, oy + 4 + tw, pal);
      drawSparkle(g, ox + 22, oy + 3 - tw, pal);
      if (aura === 'glow' || aura === 'radiant') {
        const crownTop = Math.max(0, oy + anchor.headY - 5 + tw);
        drawSparkle(g, ox + 11, crownTop, { g: '#F7B6C2', r: '#FFE3EA' });
      }
    }
    if (hasAccessory('crown')) {
      drawPixelGrid(g, Pixels.CROWN_GRID, ox + anchor.crownX, Math.max(0, oy + anchor.crownY), pal);
    }
  }

  function drawTreatLayer(g) {
    const rx = stage.reaction;
    if (!rx || rx.type !== 'eat' || !rx.treat || rx.treat.bites <= 0) return;
    if (rx.treat.waitDomFly && rx.treat.waitDomFly > 0) return;
    let treat = null;
    try {
      treat =
        typeof Pixels.getTreat === 'function'
          ? Pixels.getTreat(rx.treat.id)
          : Pixels.TREATS[rx.treat.id] || (Pixels.EXTRA_TREATS && Pixels.EXTRA_TREATS[rx.treat.id]);
    } catch (error) {
      treat = null;
    }
    if (!treat) return;
    drawPixelGrid(
      g,
      treat.grid,
      Math.round(rx.treat.x),
      Math.round(rx.treat.y),
      treat.palette
    );
  }

  function drawParticleLayer(g) {
    const particles = stage.particles;
    if (!particles || particles.length === 0) return;
    for (let i = 0; i < particles.length; i += 1) {
      const p = particles[i];
      const alpha = Math.max(0, Math.min(1, p.life / 0.35));
      if (alpha <= 0) continue;
      g.globalAlpha = alpha;
      const px = Math.round(p.x);
      const py = Math.round(p.y);
      if (p.kind === 'heart') {
        drawGlyph(g, HEART_GRID, px - 2, py - 2, p.color || '#E86161');
      } else if (p.kind === 'bigHeart') {
        drawGlyph(g, BIG_HEART_GRID, px - 3, py - 3, p.color || '#E86161');
      } else if (p.kind === 'zzz') {
        drawGlyph(g, ZZZ_GRID, px, py, p.color || '#8F7A6E');
      } else if (p.kind === 'note') {
        drawGlyph(g, NOTE_GRID, px - 2, py - 2, p.color || '#D96B59');
      } else if (p.kind === 'star') {
        drawSparkle(g, px - 1, py - 1, { g: '#F6C453', r: '#FFF3B8' });
      } else {
        g.fillStyle = p.color || '#F6C453';
        g.fillRect(px, py, 2, 2);
      }
    }
    g.globalAlpha = 1;
  }

  function drawSceneEmote(g) {
    if (!sceneAi || !SceneAi) return;
    const emote = SceneAi.getEmote(sceneAi);
    if (!emote) return;
    const def = EMOTE_GRIDS[emote.key] || EMOTE_GRIDS.note;
    const bx = Math.max(2, Math.min(CANVAS_WIDTH - 12, Math.round(stage.x) + 12 - 5));
    const by = Math.max(1, Math.round(stage.y) - 2);
    g.fillStyle = '#5A392B';
    g.fillRect(bx + 1, by, 8, 9);
    g.fillRect(bx, by + 1, 10, 7);
    g.fillStyle = '#FFFDF8';
    g.fillRect(bx + 1, by + 1, 8, 7);
    g.fillStyle = def.color;
    for (let y = 0; y < def.grid.length; y += 1) {
      const row = def.grid[y];
      for (let x = 0; x < row.length; x += 1) {
        if (row[x] !== '.') g.fillRect(bx + 2 + x, by + 2 + y, 1, 1);
      }
    }
  }

  function getBackgroundDrawState() {
    const propAnim =
      SceneAi && sceneAi && typeof SceneAi.getPropAnim === 'function'
        ? SceneAi.getPropAnim(sceneAi)
        : null;
    const currentWeather = ensureWeatherState();
    return {
      mode: stage.mode || 'focus',
      status: ui ? ui.status : 'idle',
      reducedMotion: reducedMotion,
      time: typeof stage.time === 'number' && isFinite(stage.time) ? stage.time : 0,
      species: stage.species || 'cat',
      levelIndex: stage.modifiers && typeof stage.modifiers.levelIndex === 'number'
        ? stage.modifiers.levelIndex
        : 0,
      logicalWidth: CANVAS_WIDTH,
      logicalHeight: CANVAS_HEIGHT,
      footRow: FOOT_ROW,
      propAnim: propAnim,
      minutesOfDay: localMinutesOfDay(),
      weatherWeights: currentWeather
        ? currentWeather.weights
        : { clear: 1, cloudy: 0, rain: 0, snow: 0 },
      particleTime: currentWeather ? currentWeather.particleTime : 0,
    };
  }

  function localMinutesOfDay() {
    const now = new Date();
    return now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
  }

  function isBackgroundAllowed(id) {
    if (!BG || typeof BG.getBackground !== 'function') return true;
    const bg = BG.getBackground(id);
    if (!bg) return false;
    if (bg.defaultUnlocked === true) return true;
    return unlockedBackgroundIds.indexOf(bg.id) !== -1;
  }

  function effectiveBackgroundId(rawId) {
    const id =
      BG && typeof BG.normalizeBackgroundId === 'function'
        ? BG.normalizeBackgroundId(rawId)
        : rawId || DEFAULT_BACKGROUND_ID;
    return isBackgroundAllowed(id) ? id : DEFAULT_BACKGROUND_ID;
  }

  function ensureWeatherState() {
    if (!Weather) return null;
    if (!weatherState) {
      const initial = backgroundWeatherMode === 'auto' ? 'clear' : backgroundWeatherMode;
      weatherState = Weather.createWeatherState(initial, {
        durationSec: 8,
        autoEnabled: backgroundWeatherMode === 'auto',
        autoIntervalSec: 720,
      });
    }
    return weatherState;
  }

  function snapWeatherToTarget() {
    if (!weatherState || !Weather) return;
    weatherState = Object.assign({}, weatherState, {
      weights: Object.assign({}, weatherState.toWeights),
      fromWeights: Object.assign({}, weatherState.toWeights),
      elapsedSec: weatherState.durationSec,
      transitioning: false,
      particleTime: 0,
    });
  }

  function applyWeatherMode(mode) {
    if (!Weather) return;
    const modes = Weather.WEATHER_TYPES
      ? ['auto'].concat(Weather.WEATHER_TYPES)
      : ['auto', 'clear', 'cloudy', 'rain', 'snow'];
    const safe = modes.indexOf(mode) !== -1 ? mode : 'auto';
    backgroundWeatherMode = safe;
    const current = ensureWeatherState();
    if (!current) return;
    if (safe === 'auto') {
      if (!current.autoEnabled) {
        weatherState = Object.assign({}, current, { autoEnabled: true, autoCountdownSec: 12 });
      }
      return;
    }
    if (current.target === safe && !current.autoEnabled) return;
    const next = Weather.setTargetWeather(current, safe, 8);
    weatherState = Object.assign({}, next, { autoEnabled: false });
    if (reducedMotion) snapWeatherToTarget();
  }

  function stepWeather(dtMs) {
    if (!Weather || !weatherState) return;
    const dt = typeof dtMs === 'number' && isFinite(dtMs) && dtMs > 0 ? dtMs / 1000 : 0;
    if (dt <= 0) return;
    weatherState = Weather.stepWeatherState(weatherState, dt, { reducedMotion: reducedMotion });
  }

  function clearBackgroundCache() {
    backgroundCache.clear();
    dynamicBackdropCanvas = null;
    dynamicBackdropCtx = null;
    dynamicBackdropWidth = 0;
    dynamicBackdropHeight = 0;
    dynamicBackdropAt = 0;
  }

  /* 动态背景旁路：12 格 backgroundCache 会因 4fps time-bucket 反复重建；
   * 改为 1 张复用离屏 Canvas（70–83ms ≈ 12–15fps 重绘），保持 hitRects/Region 完全静态。 */
  function drawDynamicBackdrop(g, drawState) {
    if (!BG) return false;
    const bg = BG.getBackground(activeBackgroundId);
    if (!bg || bg.kind === 'none') return false;
    const targetW = CANVAS_WIDTH * pixelScale;
    const targetH = CANVAS_HEIGHT * pixelScale;
    const now =
      typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : Date.now();
    const needsInit =
      !dynamicBackdropCanvas || dynamicBackdropWidth !== targetW || dynamicBackdropHeight !== targetH;
    const due = drawState.reducedMotion || needsInit || now - dynamicBackdropAt >= DYNAMIC_BG_INTERVAL_MS;
    if (!needsInit && !due && dynamicBackdropCanvas) {
      g.drawImage(dynamicBackdropCanvas, 0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
      return true;
    }
    try {
      if (needsInit) {
        dynamicBackdropCanvas = document.createElement('canvas');
        dynamicBackdropCanvas.width = targetW;
        dynamicBackdropCanvas.height = targetH;
        dynamicBackdropCtx = dynamicBackdropCanvas.getContext('2d');
        dynamicBackdropWidth = targetW;
        dynamicBackdropHeight = targetH;
      }
      if (!dynamicBackdropCtx) return false;
      const og = dynamicBackdropCtx;
      og.setTransform(1, 0, 0, 1, 0, 0);
      og.clearRect(0, 0, targetW, targetH);
      og.imageSmoothingEnabled = false;
      og.setTransform(pixelScale, 0, 0, pixelScale, 0, 0);
      BG.drawBackgroundLayer(og, activeBackgroundId, 'backdrop', drawState);
      dynamicBackdropAt = now;
    } catch (error) {
      return false;
    }
    g.drawImage(dynamicBackdropCanvas, 0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    return true;
  }

  function drawCachedBackdrop(g, drawState) {
    if (!BG || activeBackgroundId === 'none') return false;
    const bg = BG.getBackground(activeBackgroundId);
    if (!bg || bg.kind === 'none') return false;
    const bucket = drawState.reducedMotion ? 'static' : String(Math.floor(drawState.time * 4));
    const propBucket =
      drawState.propAnim && !drawState.reducedMotion
        ? drawState.propAnim.propId + ':' + String(Math.floor(drawState.propAnim.elapsed * 4))
        : 'none';
    const key =
      activeBackgroundId +
      '|' +
      drawState.mode +
      '|' +
      String(pixelScale) +
      '|' +
      bucket +
      '|' +
      propBucket;
    let off = backgroundCache.get(key);
    if (!off) {
      try {
        off = document.createElement('canvas');
        off.width = CANVAS_WIDTH * pixelScale;
        off.height = CANVAS_HEIGHT * pixelScale;
        const og = off.getContext('2d');
        if (!og) return false;
        og.imageSmoothingEnabled = false;
        og.setTransform(pixelScale, 0, 0, pixelScale, 0, 0);
        BG.drawBackgroundLayer(og, activeBackgroundId, 'backdrop', drawState);
      } catch (error) {
        return false;
      }
      if (backgroundCache.size >= BACKGROUND_CACHE_MAX) backgroundCache.clear();
      backgroundCache.set(key, off);
    }
    g.drawImage(off, 0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    return true;
  }

  function applyPlayOverlay() {
    if (!stage || !snapshot || !snapshot.pet || typeof snapshot.pet !== 'object') return;
    const play = snapshot.pet.play;
    if (!play || typeof play !== 'object') return;
    if (typeof play.overlayPose !== 'string' || !play.overlayPose) return;
    const species = Pixels.PALETTES[stage.species] ? stage.species : 'cat';
    let supported = false;
    try {
      supported =
        typeof Pixels.hasPoseFrame === 'function'
          ? Pixels.hasPoseFrame(species, play.overlayPose)
          : !!(
              (Pixels.FRAMES[species] && Pixels.FRAMES[species][play.overlayPose]) ||
              (Pixels.EXTRA_FRAMES && Pixels.EXTRA_FRAMES[species] && Pixels.EXTRA_FRAMES[species][play.overlayPose])
            );
    } catch (error) {
      supported = false;
    }
    if (!supported) return;
    stage.pose = play.overlayPose;
    if (typeof play.overlayY === 'number' && isFinite(play.overlayY)) {
      stage.y = Math.max(0, Math.min(GROUND_Y, play.overlayY));
    }
    if (typeof play.facing === 'number') stage.facing = play.facing < 0 ? -1 : 1;
  }

  function render() {
    if (!ctx || !stage) return;
    const dpr = getDevicePixelRatio();
    if (!canvasMetrics || Math.abs(canvasMetrics.dpr - dpr) > 0.001) {
      applyCanvasMetrics(dpr);
    }
    applyPlayOverlay();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(pixelScale, 0, 0, pixelScale, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = 1;
    const drawState = getBackgroundDrawState();
    // 1) 后景层（静态/低频离屏缓存，位于阴影/宠物/配饰/零食之后方）
    const activeBg =
      BG && activeBackgroundId !== 'none' && typeof BG.getBackground === 'function'
        ? BG.getBackground(activeBackgroundId)
        : null;
    const isDynamicBg = !!(activeBg && activeBg.dynamic === true);
    const drewBackdrop = isDynamicBg
      ? drawDynamicBackdrop(ctx, drawState)
      : drawCachedBackdrop(ctx, drawState);
    if (!drewBackdrop && BG && activeBackgroundId !== 'none') {
      // 缓存失败时退化为直接绘制，保证背景仍可见
      try {
        BG.drawBackgroundLayer(ctx, activeBackgroundId, 'backdrop', drawState);
      } catch (error) {
        /* 忽略单帧背景异常 */
      }
    }
    // 2) 阴影/宠物/配饰/零食（统一偏移 STAGE_OFFSET_X/Y；stage 坐标不变）
    ctx.save();
    ctx.translate(STAGE_OFFSET_X, STAGE_OFFSET_Y);
    drawPetAndAccessories(ctx);
    drawTreatLayer(ctx);
    ctx.restore();
    // 3) 前景层（桌沿/窗台边/露台角柱/青石苔藓）
    if (BG && activeBackgroundId !== 'none') {
      try {
        BG.drawBackgroundLayer(ctx, activeBackgroundId, 'foreground', drawState);
      } catch (error) {
        /* 忽略单帧前景异常 */
      }
    }
    // 4) 睡眠 Zzz / 粒子（位于小景前景之上）
    ctx.save();
    ctx.translate(STAGE_OFFSET_X, STAGE_OFFSET_Y);
    drawParticleLayer(ctx);
    drawSceneEmote(ctx);
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  /* ======================================================================
     混合 DPI 整数倍渲染
     ====================================================================== */

  function getDevicePixelRatio() {
    const raw = typeof window.devicePixelRatio === 'number' ? window.devicePixelRatio : 1;
    if (!isFinite(raw) || raw <= 0) return 1;
    return Math.min(4, Math.max(1, raw));
  }

  function applyCanvasMetrics(dpr) {
    if (!canvas || !Dpi) return;
    const ratio = typeof dpr === 'number' ? dpr : getDevicePixelRatio();
    const placement = Dpi.computePetCanvasPlacement({
      dpr: ratio,
      windowWidth: WINDOW_WIDTH,
      windowHeight: WINDOW_HEIGHT,
      footBottomCss: FOOT_BOTTOM_CSS,
      targetCssSprite: TARGET_CSS_SPRITE,
      spriteSize: SPRITE_SIZE,
      logicalWidth: CANVAS_WIDTH,
      logicalHeight: CANVAS_HEIGHT,
      footRow: FOOT_ROW,
    });
    const metrics = placement.metrics;
    const changed =
      !canvasMetrics ||
      Math.abs(canvasMetrics.dpr - metrics.dpr) > 0.0001 ||
      canvas.width !== metrics.backingWidth ||
      canvas.height !== metrics.backingHeight;
    canvasMetrics = metrics;
    pixelScale = metrics.pixelScale;
    if (changed) {
      canvas.width = metrics.backingWidth;
      canvas.height = metrics.backingHeight;
      canvas.style.width = metrics.cssWidth + 'px';
      canvas.style.height = metrics.cssHeight + 'px';
      canvas.style.left = placement.left + 'px';
      canvas.style.top = placement.top + 'px';
      if (ctx) ctx.imageSmoothingEnabled = false;
      frameCache.clear();
      clearBackgroundCache();
      invokeSafe('shell_report_event', {
        name:
          'canvas-css:' +
          String(Math.round(metrics.cssWidth)) +
          'x' +
          String(Math.round(metrics.cssHeight)) +
          ':S' +
          String(metrics.pixelScale),
      });
      sendHitRegions(true);
      render();
    }
  }

  function setupDpiWatchers() {
    if (typeof window.matchMedia === 'function') {
      const watch = function () {
        try {
          const dpr = getDevicePixelRatio();
          const mq = window.matchMedia('(resolution: ' + dpr + 'dppx)');
          const handler = function () {
            applyCanvasMetrics();
            watch();
          };
          if (typeof mq.addEventListener === 'function') {
            mq.addEventListener('change', handler, { once: true });
          } else if (typeof mq.addListener === 'function') {
            mq.addListener(handler);
          }
        } catch (error) {
          /* 忽略 */
        }
      };
      watch();
    }
    safeCall(function () {
      const winApi = tauri && tauri.window;
      if (winApi && typeof winApi.getCurrentWindow === 'function') {
        const current = winApi.getCurrentWindow();
        if (current && typeof current.onScaleChanged === 'function') {
          Promise.resolve(
            current.onScaleChanged(function () {
              applyCanvasMetrics();
              sendHitRegions(true);
              render();
            })
          ).catch(function () {});
        }
      }
    }, null);
    window.addEventListener('resize', function () {
      applyCanvasMetrics();
      sendHitRegions(true);
      render();
    });
  }

  /* ======================================================================
     偏好与形态 A / B
     ====================================================================== */

  function normalizePrefs(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const rawBackground = src.backgroundId;
    const backgroundId =
      BG && typeof BG.normalizeBackgroundId === 'function'
        ? BG.normalizeBackgroundId(rawBackground)
        : typeof rawBackground === 'string' && rawBackground
          ? rawBackground
          : DEFAULT_BACKGROUND_ID;
    return {
      displayMode: C.normalizeDisplayMode(src.displayMode),
      backgroundId: backgroundId,
      alwaysOnTop: src.alwaysOnTop !== false,
      positionLocked: src.positionLocked === true,
      visible: src.visible === true,
    };
  }

  function applyBackgroundStageBounds(bgId) {
    if (!stage || !BG) return;
    const bg = BG.getBackground(bgId);
    if (!bg) return;
    const size = bg.canvasSize || { width: CANVAS_WIDTH, height: CANVAS_HEIGHT };
    const wb = bg.walkBounds || {
      minX: C.PET_STAGE_MIN_X,
      maxX: C.PET_STAGE_MAX_X,
      footRow: FOOT_ROW,
    };
    stage.stageWidth = size.width;
    stage.minX = wb.minX;
    stage.maxX = wb.maxX;
    if (!isFinite(stage.x)) stage.x = C.PET_STAGE_START_X;
    stage.x = Math.max(stage.minX, Math.min(stage.maxX, stage.x));
    if (!stage.subState || (stage.subState !== 'walk' && stage.subState !== 'sit')) {
      stage.subState = 'walk';
    }
  }

  function resetSceneAiForBackground() {
    if (!sceneAi || !SceneAi) return;
    SceneAi.cancelSceneAi(sceneAi);
    sceneAi.cooldownLeft = 10 + Math.random() * 8;
    sceneAi.lastPropId = null;
    sceneAi.strollTimer = 2.2;
    sceneAi.emote = null;
    if (stage) stage.subState = 'walk';
  }

  function applyPrefs(raw) {
    const previousBackgroundId = activeBackgroundId;
    prefs = normalizePrefs(Object.assign({}, prefs, raw && typeof raw === 'object' ? raw : {}));
    activeBackgroundId = effectiveBackgroundId(prefs.backgroundId);
    if (activeBackgroundId !== previousBackgroundId) {
      clearBackgroundCache();
      applyBackgroundStageBounds(activeBackgroundId);
      resetSceneAiForBackground();
      lastRegionCheckJson = '';
      lastHitJson = '';
    } else {
      applyBackgroundStageBounds(activeBackgroundId);
    }
    body.dataset.shape = prefs.displayMode === C.DISPLAY_MODES.HOVER ? 'hover' : 'capsule';
    body.dataset.locked = prefs.positionLocked ? 'true' : 'false';
    body.dataset.background = activeBackgroundId;
    updateVisibility();
    updateTexts();
    sendHitRegions(true);
    render();
    if (initialized && activeBackgroundId !== previousBackgroundId) {
      const bg = BG && typeof BG.getBackground === 'function' ? BG.getBackground(activeBackgroundId) : null;
      if (bg && bg.kind === 'scene') {
        showSpeech('已切换背景：' + bg.name + '~', 2000);
      } else if (bg && bg.kind === 'none') {
        showSpeech('切回纯净无背景啦，轻盈通透~', 2000);
      }
    } else if (
      initialized &&
      prefs.backgroundId !== activeBackgroundId &&
      BG &&
      typeof BG.getBackground === 'function'
    ) {
      const requested = BG.getBackground(prefs.backgroundId);
      if (requested && requested.defaultUnlocked !== true) {
        showSpeech('「' + requested.name + '」尚未解锁，先回到奶油迷你书桌~', 2400);
      }
    }
  }

  function shouldShowCapsule() {
    return C.shouldShowCapsule(prefs.displayMode, controlsVisible);
  }

  /* ======================================================================
     快照、展示模型与完成态
     ====================================================================== */

  function updateBodyAttrs(u) {
    body.dataset.mode = u.mode;
    body.dataset.status = u.status;
    body.dataset.reducedMotion = reducedMotion ? 'true' : 'false';
  }

  function applyStageFromUi(u) {
    if (!stage) return;
    const prevAmbient = stage.ambientAction;
    stage.mode = u.mode;
    stage.ambientAction = u.ambientAction;
    stage.species = Pixels.PALETTES[u.species] ? u.species : 'cat';
    const mods = u.modifiers || {};
    stage.modifiers = {
      tier: mods.tier || 0,
      accessories: Array.isArray(mods.accessories) ? mods.accessories.slice() : [],
      aura: mods.aura || 'none',
      actionBoost: mods.actionBoost || 1,
      levelIndex: typeof mods.levelIndex === 'number' ? mods.levelIndex : 0,
    };
    stage.reducedMotion = reducedMotion;
    if (sceneAi && SceneAi) {
      if (u.ambientAction === 'focus' || u.ambientAction === 'longBreak') {
        SceneAi.cancelSceneAi(sceneAi);
        if (u.ambientAction === 'focus') {
          const studyX = Math.round(stage.stageWidth * 0.36);
          stage.x = Math.max(stage.minX, Math.min(stage.maxX, studyX));
          stage.subState = 'sit';
        }
      } else if (prevAmbient !== u.ambientAction) {
        SceneAi.cancelSceneAi(sceneAi);
        sceneAi.cooldownLeft = 10 + Math.random() * 8;
        sceneAi.strollTimer = 2.2;
        stage.subState = 'walk';
      }
    }
  }

  function updateLiveTime(force) {
    if (!snapshot || !snapshot.timer || !ui) return;
    const now = nowMs();
    if (!force && now - lastLiveTimeAt < 100) return;
    lastLiveTimeAt = now;
    const text = C.formatCountdown(C.resolveRemainingMs(snapshot.timer, now));
    if (text !== lastLiveTimeText) {
      lastLiveTimeText = text;
      if (capsuleTimeEl) capsuleTimeEl.textContent = text;
      if (capsuleEl) capsuleEl.setAttribute('aria-label', '计时胶囊：' + text + '，点击回到番茄钟主窗');
    }
  }

  function updateTexts() {
    if (!ui) return;
    updateLiveTime(true);
    if (capsuleStatusEl) capsuleStatusEl.textContent = ui.statusLabel;
    if (controlPrimaryBtn) {
      if (controlPrimaryBtn.textContent !== ui.primaryLabel) controlPrimaryBtn.textContent = ui.primaryLabel;
      controlPrimaryBtn.setAttribute('aria-label', ui.primaryLabel + '（' + ui.modeLabel + '）');
      controlPrimaryBtn.title = ui.modalOpen ? '主窗有弹窗未关闭，点击将回到主窗' : ui.primaryLabel;
    }
    if (controlFeedBtn) {
      if (controlFeedBtn.textContent !== ui.feedLabel) controlFeedBtn.textContent = ui.feedLabel;
      controlFeedBtn.disabled = ui.feedDisabled;
      const feedAria = ui.feeding
        ? '正在品尝' + ui.treatName + '，稍等片刻'
        : ui.treats <= 0
          ? '暂无' + ui.treatName + '，完成专注可获得零食'
          : '投喂' + ui.treatName + '，当前库存 ' + ui.treats;
      controlFeedBtn.setAttribute('aria-label', feedAria);
      controlFeedBtn.title = ui.feeding
        ? '还在香香嚼呢~'
        : ui.treats <= 0
          ? '零食袋空啦，完成专注可获得' + ui.treatName
          : '喂' + ui.treatName + '（库存 ' + ui.treats + '）';
    }
  }

  function updateVisibility() {
    if (!ui) return;
    const showCapsule = shouldShowCapsule();
    if (capsuleEl) {
      capsuleEl.hidden = !showCapsule;
      capsuleEl.classList.toggle('is-visible', showCapsule);
    }
    if (controlsEl) controlsEl.hidden = !controlsVisible;
    if (completionEl) completionEl.hidden = !completionActive;
    if (speechEl && completionActive) {
      speechEl.classList.add('is-empty');
    }
    updateBodyAttrs(ui);
  }

  function updateCompletionBubbleCopy() {
    if (!ui) return;
    const copy = ui.completionCopy || {};
    const title =
      (typeof copy.title === 'string' && copy.title.trim()) ||
      (ui.status === 'completed' ? '本轮专注完成！' : '完成啦！');
    const desc =
      (typeof copy.desc === 'string' && copy.desc.trim()) ||
      (ui.status === 'completed' ? '辛苦啦，休息一下吧~' : '');
    const action =
      (typeof copy.primary === 'string' && copy.primary.trim()) ||
      ui.primaryLabel ||
      '下一阶段';
    if (completionTitleEl) completionTitleEl.textContent = title;
    if (completionDescEl) {
      completionDescEl.textContent = desc;
      completionDescEl.hidden = !desc;
    }
    if (completionActionBtn) {
      completionActionBtn.textContent = action;
      completionActionBtn.setAttribute('aria-label', action);
    }
  }

  function clearCompletionTimer() {
    if (completionTimer !== null) {
      window.clearTimeout(completionTimer);
      completionTimer = null;
    }
  }

  function hideCompletionBubble() {
    clearCompletionTimer();
    completionActive = false;
    if (completionEl) completionEl.hidden = true;
    updateVisibility();
    sendHitRegions(true);
  }

  function triggerLocalReaction(type, payload) {
    if (!stage) return false;
    try {
      if (sceneAi && SceneAi) {
        SceneAi.cancelSceneAi(sceneAi);
        sceneAi.cooldownLeft = 10 + Math.random() * 8;
        sceneAi.strollTimer = 2.2;
      }
      const options = payload && typeof payload === 'object' ? payload : {};
      Pixels.triggerPixelReaction(stage, type, options, Math.random);
      if (reducedMotion) {
        try {
          Pixels.stepPixelStage(stage, 16);
        } catch (error) {
          /* 忽略 */
        }
        render();
      }
      return true;
    } catch (error) {
      return false;
    }
  }

  function handleCompletionVisual(info) {
    const data = info && typeof info === 'object' ? info : {};
    const token = typeof data.token === 'string' ? data.token : '';
    if (!token) return;
    if (!completionTokens.accept(token)) return;
    lastCompletionToken = token;
    completionActive = true;
    if (completionEl) completionEl.hidden = false;
    if (speechEl) speechEl.classList.add('is-empty');
    updateCompletionBubbleCopy();
    if (!data.restored && !data.initial) {
      const levelIndex = C.isFiniteNumber(data.levelIndex) ? data.levelIndex : ui ? ui.levelIndex : 0;
      const reactionType = levelIndex >= 4 ? 'parade' : 'celebrate';
      triggerLocalReaction(reactionType, { durationMs: reactionType === 'parade' ? 2600 : 2200 });
    }
    clearCompletionTimer();
    completionTimer = window.setTimeout(function () {
      completionTimer = null;
      if (ui && ui.completed) hideCompletionBubble();
    }, C.COMPLETION_BUBBLE_MS);
    updateVisibility();
    updateCompletionBubbleCopy();
    sendHitRegions(true);
    render();
  }

  function handleSnapshot(raw) {
    if (!C.isPlainObject(raw)) return;
    if (!revisionTracker.accept(raw)) return;
    const prev = ui;
    snapshot = raw;
    ui = C.derivePetUi(raw);
    const isInitial = prev === null;
    applyStageFromUi(ui);
    updateBodyAttrs(ui);

    const bgInfo = raw.backgrounds && typeof raw.backgrounds === 'object' ? raw.backgrounds : null;
    if (bgInfo) {
      let accessChanged = false;
      if (Array.isArray(bgInfo.unlockedIds)) {
        const nextIds = bgInfo.unlockedIds.filter(function (id) {
          return typeof id === 'string' && id;
        });
        if (nextIds.join(',') !== unlockedBackgroundIds.join(',')) {
          unlockedBackgroundIds = nextIds;
          accessChanged = true;
        }
      }
      const nextWeatherMode = typeof bgInfo.weatherMode === 'string' ? bgInfo.weatherMode : 'auto';
      if (nextWeatherMode !== backgroundWeatherMode) {
        applyWeatherMode(nextWeatherMode);
      }
      if (accessChanged) {
        applyPrefs(prefs);
      }
    }

    const completionToken =
      ui.completion && typeof ui.completion.lastToken === 'string' ? ui.completion.lastToken : '';
    if (ui.completed) {
      if (completionToken && completionToken !== lastCompletionToken) {
        const restored = completionToken.indexOf('restored:') === 0;
        handleCompletionVisual({
          token: completionToken,
          mode: ui.completion ? ui.completion.mode : ui.mode,
          nextMode: ui.completion ? ui.completion.nextMode : ui.primaryNextMode,
          levelIndex: ui.levelIndex,
          restored: restored,
          initial: isInitial,
        });
      } else if (isInitial && !completionActive) {
        const token = completionToken || 'initial-completed:' + ui.mode;
        handleCompletionVisual({
          token: token,
          mode: ui.mode,
          nextMode: ui.primaryNextMode || 'focus',
          levelIndex: ui.levelIndex,
          restored: true,
          initial: true,
        });
      }
      if (completionActive) updateCompletionBubbleCopy();
    } else if (completionActive) {
      hideCompletionBubble();
    }

    if (prev && prev.species !== ui.species) {
      triggerLocalReaction('greet', { durationMs: 900 });
      const line = pickLine(ui.species, 'greet', 0);
      if (line) showSpeech(line, C.SPEECH_MS);
    }
    if (prev && ui.levelIndex > prev.levelIndex) {
      triggerLocalReaction(ui.levelIndex >= 4 ? 'parade' : 'celebrate', { durationMs: 1800 });
      const levelLabel = 'Lv.' + String(ui.levelIndex + 1) + (ui.levelName ? ' · ' + ui.levelName : '');
      showSpeech('好感升级到 ' + levelLabel + '！', 2800);
    }

    updateVisibility();
    updateTexts();
    sendHitRegions(false);
    render();
    maybeApplyReducedMotion();
  }

  function showSpeech(text, durationMs) {
    if (!speechEl) return;
    const base = typeof text === 'string' ? text.trim() : '';
    if (!base) return;
    if (completionActive) return;
    let content = base;
    if (prefs.displayMode === C.DISPLAY_MODES.HOVER && ui) {
      content = base + ' · ' + C.formatCountdown(C.resolveRemainingMs(snapshot && snapshot.timer, nowMs()));
    }
    speechEl.textContent = content;
    speechEl.classList.remove('is-empty');
    sendHitRegions(true);
    if (speechTimer !== null) {
      window.clearTimeout(speechTimer);
      speechTimer = null;
    }
    const ms = C.isFiniteNumber(durationMs) && durationMs > 0 ? Math.min(6000, Math.max(900, durationMs)) : C.SPEECH_MS;
    speechTimer = window.setTimeout(function () {
      speechTimer = null;
      if (speechEl) {
        speechEl.classList.add('is-empty');
        sendHitRegions(true);
      }
    }, ms);
  }

  /* ======================================================================
     命中区与悬停微控
     ====================================================================== */

  function rectFromElement(el) {
    if (!el || el.hidden) return null;
    const r = el.getBoundingClientRect();
    if (!r || r.width <= 0 || r.height <= 0) return null;
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  }

  function computePetSpriteRect() {
    if (!canvas || !stage) return null;
    const r = canvas.getBoundingClientRect();
    if (!r || r.width <= 0 || r.height <= 0) return null;
    const cellW = r.width / CANVAS_WIDTH;
    const cellH = r.height / CANVAS_HEIGHT;
    const ox = Math.round(stage.x) + STAGE_OFFSET_X;
    const oy = Math.round(stage.y) + STAGE_OFFSET_Y;
    const spriteTop = r.top + oy * cellH;
    const spriteBottom = spriteTop + SPRITE_SIZE * cellH;
    return {
      x: r.left + ox * cellW,
      // 仅覆盖宠物精灵本体（外扩 4px 由 computeHitRegions 处理），
      // 保证竹林顶部中央缺口与场景外围透明角仍可真实点击穿透。
      y: spriteTop,
      w: SPRITE_SIZE * cellW,
      h: spriteBottom - spriteTop,
    };
  }

  function getBackgroundRegions() {
    if (!BG || !canvas || activeBackgroundId === 'none') return [];
    const bg = BG.getBackground(activeBackgroundId);
    if (!bg || bg.kind === 'none') return [];
    const r = canvas.getBoundingClientRect();
    if (!r || r.width <= 0 || r.height <= 0) return [];
    return BG.getBackgroundHitRects(activeBackgroundId, {
      left: r.left,
      top: r.top,
      width: r.width,
      height: r.height,
    });
  }

  function computeCurrentRegions() {
    const petRect = computePetSpriteRect();
    const backgroundRects = getBackgroundRegions();
    const showCapsule = capsuleEl && !capsuleEl.hidden;
    const showControls = controlsEl && !controlsEl.hidden;
    const controlsRects = [];
    if (showControls) {
      const buttons = [
        { el: controlPrimaryBtn, id: 'controls:primary' },
        { el: controlFeedBtn, id: 'controls:feed' },
        { el: controlMainBtn, id: 'controls:main' },
      ];
      buttons.forEach(function (entry) {
        const r = rectFromElement(entry.el);
        if (r) controlsRects.push({ id: entry.id, x: r.x, y: r.y, w: r.w, h: r.h });
      });
    }
    const showBubbleAction = completionActive && completionEl && !completionEl.hidden;
    const bubbleRect = showBubbleAction ? rectFromElement(completionEl) : null;
    const showSpeech = !!(speechEl && !speechEl.classList.contains('is-empty'));
    const speechRect = showSpeech ? rectFromElement(speechEl) : null;
    return C.computeHitRegions({
      backgroundRects: backgroundRects,
      showBackground: backgroundRects.length > 0,
      petRect: petRect,
      capsuleRect: showCapsule ? rectFromElement(capsuleEl) : null,
      controlsRects: controlsRects,
      bubbleRect: bubbleRect,
      speechRect: speechRect,
      showCapsule: showCapsule,
      showControls: showControls && controlsRects.length > 0,
      showBubbleAction: showBubbleAction && !!bubbleRect,
      showSpeech: showSpeech && !!speechRect,
    });
  }

  function sendHitRegions(force) {
    if (!invoke || !stage) return;
    const now = nowMs();
    if (!force && now - lastHitSentAt < 80) return;
    const regions = computeCurrentRegions();
    const json = JSON.stringify(regions);
    if (!force && json === lastHitJson && now - lastHitSentAt < C.HEARTBEAT_MS) return;
    lastHitJson = json;
    lastHitSentAt = now;
    invokeSafe('pet_update_hit_regions', {
      regions: regions,
      dragging: isDragging,
      menuOpen: false,
      footBottomCss: C.FOOT_BOTTOM_CSS,
      reducedMotion: reducedMotion,
    });
  }

  function maybeUpdateRegionsInLoop() {
    const now = performance.now();
    if (now - lastRegionCheckAt < 120) return;
    lastRegionCheckAt = now;
    const json = JSON.stringify(computeCurrentRegions());
    if (json !== lastRegionCheckJson) {
      lastRegionCheckJson = json;
      sendHitRegions(true);
    }
    if (stage && !stage.reaction) {
      const roundedX = Math.round(stage.x);
      if (lastRoamDiagX === null) {
        lastRoamDiagX = roundedX;
      } else if (Math.abs(roundedX - lastRoamDiagX) >= 12) {
        lastRoamDiagX = roundedX;
        invokeSafe('shell_report_event', { name: 'roam-x:' + String(roundedX) });
      }
    }
  }

  function clearShowControlsTimer() {
    if (showControlsTimer !== null) {
      window.clearTimeout(showControlsTimer);
      showControlsTimer = null;
    }
  }

  function clearHideControlsTimer() {
    if (hideControlsTimer !== null) {
      window.clearTimeout(hideControlsTimer);
      hideControlsTimer = null;
    }
  }

  function showControlsNow() {
    if (controlsVisible) return;
    controlsVisible = true;
    updateVisibility();
    updateTexts();
    sendHitRegions(true);
  }

  function hideControlsNow() {
    if (!controlsVisible) return;
    controlsVisible = false;
    updateVisibility();
    sendHitRegions(true);
  }

  function handleHoverChange(inside) {
    const nextHovered = inside === true;
    hovered = nextHovered;
    if (hovered) {
      clearHideControlsTimer();
      if (!controlsVisible) {
        clearShowControlsTimer();
        showControlsTimer = window.setTimeout(function () {
          showControlsTimer = null;
          if (hovered || isDragging) showControlsNow();
        }, C.HOVER_SHOW_MS);
      }
    } else {
      clearShowControlsTimer();
      if (controlsVisible) {
        clearHideControlsTimer();
        hideControlsTimer = window.setTimeout(function () {
          hideControlsTimer = null;
          if (!hovered && !isDragging && !(dragCandidate && dragCandidate.active)) {
            hideControlsNow();
          }
        }, C.HOVER_HIDE_MS);
      }
    }
  }

  /* ======================================================================
     意图与本地交互
     ====================================================================== */

  function dispatchIntent(type, payload) {
    const id = 'pet_' + Date.now().toString(36) + '_' + String(++intentSeq);
    return new Promise(function (resolve) {
      const timer = window.setTimeout(function () {
        if (pendingIntents.has(id)) {
          pendingIntents.delete(id);
          resolve({ id: id, ok: false, reason: 'timeout', result: null });
        }
      }, 5000);
      pendingIntents.set(id, { resolve: resolve, timer: timer });
      emitToMain(C.EVENTS.PET_INTENT, { id: id, type: type, payload: payload || null });
    });
  }

  function resolveIntentResult(payload) {
    if (!payload || typeof payload !== 'object') return;
    const entry = pendingIntents.get(payload.id);
    if (!entry) return;
    pendingIntents.delete(payload.id);
    window.clearTimeout(entry.timer);
    entry.resolve(payload);
  }

  function unlockPetAudio() {
    if (!AudioFx || typeof AudioFx.unlockAudio !== 'function') return;
    try {
      const result = AudioFx.unlockAudio();
      if (result && typeof result.catch === 'function') result.catch(function () {});
    } catch (error) {
      /* 忽略 */
    }
  }

  function focusMainWindow() {
    unlockPetAudio();
    invokeSafe('shell_focus_main');
  }

  function handleTap() {
    unlockPetAudio();
    invokeSafe('shell_report_event', { name: 'tap' });
    dispatchIntent('petTap').then(function (res) {
      if (res && res.ok && res.result) {
        const reactionType = res.result.reactionType === 'signature' ? 'signature' : 'pet';
        const combo = res.result.combo || 1;
        triggerLocalReaction(reactionType, {
          combo: combo,
          durationMs: reactionType === 'signature' ? 1600 : 1100,
        });
        let line = typeof res.result.line === 'string' && res.result.line.trim() ? res.result.line.trim() : '';
        if (!line) line = pickLine(ui ? ui.species : 'cat', 'pet', 0);
        if (line) {
          if (prefs.displayMode === C.DISPLAY_MODES.HOVER && ui) {
            line += ' · ' + C.formatCountdown(C.resolveRemainingMs(snapshot && snapshot.timer, nowMs()));
          }
          showSpeech(line, C.SPEECH_MS);
        }
      } else {
        triggerLocalReaction('pet', { combo: 1, durationMs: 1100 });
        const fallback = pickLine(ui ? ui.species : 'cat', 'pet', 0);
        if (fallback) showSpeech(fallback, C.SPEECH_MS);
      }
      render();
    });
  }

  function handleFeed() {
    unlockPetAudio();
    if (ui && ui.feedDisabled) {
      if (completionActive) return;
      showSpeech(
        ui.feedReason === 'empty'
          ? '零食袋空啦，完成专注就能获得零食~'
          : '还在香香嚼呢，稍等一下~',
        2100
      );
      return;
    }
    dispatchIntent('feed').then(function (res) {
      const result = res && res.result ? res.result : null;
      if (res && res.ok && result && result.ok) {
        const treatId =
          result.treatId || (ui && ui.treatId) || 'driedFish';
        triggerLocalReaction('eat', {
          treatId: treatId,
          durationMs: 1680,
          domFly: false,
          handoffMs: 0,
        });
        const line =
          typeof result.line === 'string' && result.line.trim()
            ? result.line.trim()
            : '咔嚓咔嚓~ 真好吃！';
        showSpeech(line, C.SPEECH_MS);
      } else {
        const reason = (result && result.reason) || (res && res.reason) || 'rejected';
        showSpeech(
          reason === 'empty'
            ? '零食袋空啦，完成专注就能获得零食~'
            : '还在香香嚼呢，稍等一下~',
          2100
        );
      }
      render();
    });
  }

  function handlePrimary() {
    unlockPetAudio();
    dispatchIntent('primary').then(function (res) {
      if (res && !res.ok && res.reason === 'modal-open') {
        showSpeech('主窗还有弹窗没关，先帮你唤回主窗~', 2200);
        invokeSafe('shell_focus_main');
      }
    });
  }

  function handleCompletionAction() {
    unlockPetAudio();
    hideCompletionBubble();
    dispatchIntent('primary').then(function (res) {
      if (res && !res.ok && res.reason === 'modal-open') {
        showSpeech('主窗还有弹窗没关，先帮你唤回主窗~', 2200);
        invokeSafe('shell_focus_main');
      }
    });
  }

  /* ======================================================================
     4px 阈值直接拖拽（JS 判定 + Rust 全局光标移动窗口/磁吸）
     ====================================================================== */

  function resolvePointerSource(clientX, clientY) {
    const regions = computeCurrentRegions();
    for (let i = 0; i < regions.length; i += 1) {
      if (regions[i].id === 'pet' && C.pointInRect(regions[i], clientX, clientY)) {
        return { source: 'pet', prop: null };
      }
    }
    if (BG && canvas && SceneAi) {
      const bg = BG.getBackground(activeBackgroundId);
      const r = canvas.getBoundingClientRect();
      if (bg && r && r.width > 0 && r.height > 0) {
        const prop = SceneAi.findPropAt(
          bg,
          { left: r.left, top: r.top, width: r.width, height: r.height },
          clientX,
          clientY,
          0
        );
        if (prop) return { source: 'prop', prop: prop };
      }
    }
    for (let i = 0; i < regions.length; i += 1) {
      if (
        typeof regions[i].id === 'string' &&
        regions[i].id.indexOf('background') === 0 &&
        C.pointInRect(regions[i], clientX, clientY)
      ) {
        return { source: 'background', prop: null };
      }
    }
    return null;
  }

  function triggerPropInteraction(propId, source) {
    if (!sceneAi || !SceneAi || !stage || !BG) return false;
    const bg = BG.getBackground(activeBackgroundId);
    if (!bg) return false;
    const mode = stage.ambientAction;
    const res = SceneAi.requestPropInteraction(bg, sceneAi, propId, {
      source: source === 'auto' ? 'auto' : 'user',
      mode: mode,
      reducedMotion: reducedMotion,
    });
    if (!res || !res.ok) {
      if (source !== 'auto') {
        invokeSafe('shell_report_event', { name: 'prop-blocked:' + String(propId) });
      }
      return false;
    }
    if (source !== 'auto') {
      invokeSafe('shell_report_event', { name: 'prop-click:' + String(propId) });
    }
    return true;
  }

  function clearDragCandidate() {
    dragCandidate = null;
    pointerTracking = false;
  }

  function beginDrag() {
    if (!dragCandidate || dragCandidate.dragging) return;
    if (prefs.positionLocked) {
      dragCandidate.cancelled = true;
      return;
    }
    dragCandidate.dragging = true;
    isDragging = true;
    wasDragging = true;
    body.dataset.dragging = 'true';
    clearHideControlsTimer();
    clearShowControlsTimer();
    invokeSafe('pet_set_dragging', { dragging: true });
    sendHitRegions(true);
    render();
  }

  function endDragPointer() {
    if (!dragCandidate) return;
    const wasActiveDrag = dragCandidate.dragging === true;
    const source = dragCandidate.source || 'pet';
    const prop = dragCandidate.prop || null;
    const dx = dragCandidate.lastX - dragCandidate.startX;
    const dy = dragCandidate.lastY - dragCandidate.startY;
    const locked = prefs.positionLocked === true;
    clearDragCandidate();
    if (wasActiveDrag) {
      invokeSafe('pet_set_dragging', { dragging: false });
      return;
    }
    const decision = C.classifyPointerEnd({ dx: dx, dy: dy, locked: locked, dragging: false });
    if (decision === 'tap' && source === 'pet') {
      handleTap();
    } else if (decision === 'tap' && source === 'prop' && prop) {
      triggerPropInteraction(prop.id, 'user');
    }
  }

  function onPointerDown(event) {
    if (!event || event.button !== 0) return;
    if (
      event.target &&
      event.target.closest &&
      event.target.closest('button, #speech-bubble, #completion-bubble, #capsule, #controls')
    ) {
      return;
    }
    const hit = resolvePointerSource(event.clientX, event.clientY);
    if (!hit) return;
    if (hit.source === 'pet') unlockPetAudio();
    dragCandidate = {
      active: true,
      source: hit.source,
      prop: hit.prop || null,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      lastX: event.clientX,
      lastY: event.clientY,
      dragging: false,
      cancelled: false,
    };
    pointerTracking = true;
  }

  function onPointerMove(event) {
    if (!dragCandidate || !dragCandidate.active) return;
    dragCandidate.lastX = event.clientX;
    dragCandidate.lastY = event.clientY;
    if (dragCandidate.dragging || dragCandidate.cancelled) return;
    const dx = event.clientX - dragCandidate.startX;
    const dy = event.clientY - dragCandidate.startY;
    if (C.isDragDistance(dx, dy, C.DRAG_THRESHOLD_CSS)) {
      if (prefs.positionLocked) {
        dragCandidate.cancelled = true;
      } else {
        beginDrag();
      }
    }
  }

  function onPointerUp(event) {
    if (!dragCandidate || !dragCandidate.active) return;
    if (event) {
      dragCandidate.lastX = event.clientX;
      dragCandidate.lastY = event.clientY;
    }
    endDragPointer();
  }

  function onPointerCancel() {
    if (!dragCandidate || !dragCandidate.active) return;
    const wasActiveDrag = dragCandidate.dragging === true;
    clearDragCandidate();
    if (wasActiveDrag) {
      invokeSafe('pet_set_dragging', { dragging: false });
    }
  }

  function setDragGuide(edge) {
    dragGuideEdge = edge || null;
    if (!dropGuideEl) return;
    if (!dragGuideEdge) {
      dropGuideEl.hidden = true;
      return;
    }
    dropGuideEl.dataset.edge = dragGuideEdge;
    dropGuideEl.hidden = false;
  }

  function handleDragEnd(payload) {
    const data = payload && typeof payload === 'object' ? payload : {};
    const didDrag = wasDragging === true || isDragging === true;
    isDragging = false;
    wasDragging = false;
    dragCandidate = null;
    pointerTracking = false;
    body.dataset.dragging = 'false';
    setDragGuide(null);
    if (data.prefs && typeof data.prefs === 'object') {
      applyPrefs(data.prefs);
    }
    if (didDrag) {
      triggerLocalReaction('greet', { durationMs: 900 });
    }
    sendHitRegions(true);
    render();
  }

  /* ======================================================================
     音频播放（仅播放主窗路由来的 host:audio:play，绝不自行重复播）
     ====================================================================== */

  function handleAudioPlay(payload) {
    if (!payload || typeof payload.id !== 'string') return;
    if (!audioIds.accept(payload.id)) return;
    if (ui && ui.soundEnabled === false) return;
    const method = typeof payload.method === 'string' ? payload.method : '';
    if (!AudioFx || typeof AudioFx[method] !== 'function') return;
    try {
      if (typeof AudioFx.unlockAudio === 'function') AudioFx.unlockAudio();
    } catch (error) {
      /* 忽略 */
    }
    try {
      if (payload.options && typeof payload.options === 'object') {
        AudioFx[method](payload.options);
      } else {
        AudioFx[method]();
      }
      invokeSafe('shell_report_event', { name: 'audio-played:' + method });
    } catch (error) {
      /* 忽略 */
    }
  }

  /* ======================================================================
     渲染循环与 reduced-motion
     ====================================================================== */

  function processSceneEvents(events) {
    if (!events || !events.length) return;
    for (let i = 0; i < events.length; i += 1) {
      const ev = events[i];
      if (!ev || typeof ev !== 'object') continue;
      if (ev.type === 'autoPick' && ev.prop) {
        invokeSafe('shell_report_event', { name: 'scene-ai:pick:' + ev.prop.id });
      } else if (ev.type === 'interactStart' && ev.prop) {
        const source = ev.source === 'auto' ? 'auto' : 'user';
        invokeSafe('shell_report_event', {
          name: 'scene-ai:interactStart:' + ev.prop.id + ':' + source,
        });
        if (source === 'user' && ev.line && !reducedMotion) {
          showSpeech(ev.line, 2600);
        }
      } else if (ev.type === 'interactEnd' && ev.prop) {
        invokeSafe('shell_report_event', { name: 'scene-ai:interactEnd:' + ev.prop.id });
      }
    }
  }

  function stepStage(dtMs) {
    if (!stage) return;
    let remaining = Math.max(0, Math.min(200, C.isFiniteNumber(dtMs) ? dtMs : 16));
    if (remaining <= 0) remaining = 16;
    while (remaining > 0.001) {
      const slice = Math.min(50, remaining);
      const ambient = stage.ambientAction;
      const aiControlled =
        !!sceneAi &&
        !!SceneAi &&
        !reducedMotion &&
        !stage.reaction &&
        (ambient === 'idle' || ambient === 'shortBreak');
      if (aiControlled && BG) {
        const bg = BG.getBackground(activeBackgroundId);
        const events = SceneAi.stepSceneAi(sceneAi, bg, stage, ambient, slice / 1000, {
          reducedMotion: false,
          rng: Math.random,
        });
        processSceneEvents(events);
        const keep = {
          x: stage.x,
          facing: stage.facing,
          pose: stage.pose,
          subState: stage.subState,
          targetX: stage.targetX,
          microPose: stage.microPose,
          microLeft: stage.microLeft,
        };
        try {
          Pixels.stepPixelStage(stage, slice, Math.random);
        } catch (error) {
          /* 忽略单帧异常 */
        }
        stage.x = keep.x;
        stage.facing = keep.facing;
        stage.pose = keep.pose;
        stage.subState = keep.subState;
        stage.targetX = keep.targetX;
        stage.microPose = keep.microPose;
        stage.microLeft = keep.microLeft;
      } else {
        if (sceneAi && SceneAi && (ambient === 'focus' || ambient === 'longBreak' || reducedMotion)) {
          if (sceneAi.phase !== 'cooldown' || sceneAi.emote || sceneAi.targetProp) {
            SceneAi.cancelSceneAi(sceneAi);
          }
        }
        try {
          Pixels.stepPixelStage(stage, slice, Math.random);
        } catch (error) {
          /* 忽略单帧异常 */
        }
      }
      remaining -= slice;
    }
  }

  function stopRafLoop() {
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    lastTs = null;
  }

  function stopReducedTimer() {
    if (reducedTimer !== null) {
      window.clearInterval(reducedTimer);
      reducedTimer = null;
    }
  }

  function loopFrame(ts) {
    rafId = null;
    if (reducedMotion) return;
    if (lastTs === null) lastTs = ts;
    let dt = ts - lastTs;
    lastTs = ts;
    if (!isFinite(dt) || dt < 0) dt = 16;
    stepStage(dt);
    stepWeather(dt);
    updateLiveTime(false);
    render();
    maybeUpdateRegionsInLoop();
    try {
      rafId = window.requestAnimationFrame(loopFrame);
    } catch (error) {
      rafId = null;
    }
  }

  function startRafLoop() {
    if (reducedMotion) return;
    if (rafId !== null) return;
    lastTs = null;
    try {
      rafId = window.requestAnimationFrame(loopFrame);
    } catch (error) {
      rafId = null;
    }
  }

  function reducedTick() {
    if (!reducedMotion) return;
    stepStage(1000);
    updateLiveTime(true);
    render();
    maybeUpdateRegionsInLoop();
  }

  function startReducedTimer() {
    if (!reducedMotion || reducedTimer !== null) return;
    reducedTick();
    try {
      reducedTimer = window.setInterval(reducedTick, 1000);
    } catch (error) {
      reducedTimer = null;
    }
  }

  function maybeApplyReducedMotion() {
    let mqReduced = false;
    try {
      mqReduced = !!(motionQuery && motionQuery.matches);
    } catch (error) {
      mqReduced = false;
    }
    const next = mqReduced || !!(ui && ui.reducedMotion === true);
    if (next === reducedMotion && (rafId !== null || reducedTimer !== null)) {
      if (stage) stage.reducedMotion = reducedMotion;
      return;
    }
    reducedMotion = next;
    if (stage) stage.reducedMotion = reducedMotion;
    if (reducedMotion) snapWeatherToTarget();
    if (sceneAi && SceneAi) {
      SceneAi.cancelSceneAi(sceneAi);
      sceneAi.strollTimer = 2.2;
      if (!reducedMotion) sceneAi.cooldownLeft = 10 + Math.random() * 8;
    }
    body.dataset.reducedMotion = reducedMotion ? 'true' : 'false';
    stopRafLoop();
    stopReducedTimer();
    if (reducedMotion) {
      startReducedTimer();
    } else {
      startRafLoop();
    }
    render();
  }

  function setupMotionQuery() {
    if (typeof window.matchMedia !== 'function') return;
    try {
      motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
      const handler = function () {
        maybeApplyReducedMotion();
      };
      if (typeof motionQuery.addEventListener === 'function') {
        motionQuery.addEventListener('change', handler);
      } else if (typeof motionQuery.addListener === 'function') {
        motionQuery.addListener(handler);
      }
    } catch (error) {
      motionQuery = null;
    }
  }

  /* ======================================================================
     事件绑定与启动
     ====================================================================== */

  function bindEvents() {
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('pointermove', onPointerMove, true);
    window.addEventListener('pointerup', onPointerUp, true);
    window.addEventListener('pointercancel', onPointerCancel, true);
    window.addEventListener('dragstart', function (event) {
      event.preventDefault();
    });

    window.addEventListener(
      'contextmenu',
      function (event) {
        event.preventDefault();
        const regions = computeCurrentRegions();
        if (C.hitTestRegions(regions, event.clientX, event.clientY, 0)) {
          unlockPetAudio();
          invokeSafe('shell_report_event', { name: 'contextmenu' });
          invokeSafe('pet_show_context_menu');
        }
      },
      true
    );

    safeCall(function () {
      capsuleEl.addEventListener('click', function (event) {
        event.preventDefault();
        focusMainWindow();
      });
      capsuleEl.addEventListener('keydown', function (event) {
        if (event.key === ' ' || event.key === 'Spacebar' || event.key === 'Enter' || event.code === 'Space') {
          event.preventDefault();
          event.stopPropagation();
          if (!event.repeat) focusMainWindow();
        }
      });
      controlPrimaryBtn.addEventListener('click', function (event) {
        event.preventDefault();
        handlePrimary();
      });
      controlFeedBtn.addEventListener('click', function (event) {
        event.preventDefault();
        handleFeed();
      });
      controlMainBtn.addEventListener('click', function (event) {
        event.preventDefault();
        focusMainWindow();
      });
      completionActionBtn.addEventListener('click', function (event) {
        event.preventDefault();
        handleCompletionAction();
      });
      speechEl.addEventListener('click', function (event) {
        event.preventDefault();
        handleTap();
      });
    }, null);
  }

  function attachTauriListeners() {
    if (!listen) return;
    const onEvent = function (name, handler) {
      try {
        Promise.resolve(
          listen(name, function (event) {
            try {
              handler(event && event.payload, event);
            } catch (error) {
              /* 忽略 */
            }
          })
        ).catch(function () {});
      } catch (error) {
        /* 忽略 */
      }
    };
    onEvent(C.EVENTS.HOST_SNAPSHOT, handleSnapshot);
    onEvent(C.EVENTS.HOST_COMPLETION, function (payload) {
      const data = payload && typeof payload === 'object' ? payload : {};
      if (typeof data.token !== 'string' || !data.token) return;
      handleCompletionVisual({
        token: data.token,
        mode: data.mode,
        nextMode: data.nextMode,
        levelIndex: C.isFiniteNumber(data.levelIndex) ? data.levelIndex : ui ? ui.levelIndex : 0,
        restored: false,
        initial: false,
      });
      updateCompletionBubbleCopy();
    });
    onEvent(C.EVENTS.HOST_AUDIO_PLAY, handleAudioPlay);
    onEvent(C.EVENTS.PET_PREFS_CHANGED, function (payload) {
      const prefsPayload = payload && payload.prefs ? payload.prefs : payload;
      applyPrefs(prefsPayload);
    });
    onEvent(C.EVENTS.PET_HOVER_CHANGE, function (payload) {
      handleHoverChange(payload && payload.inside === true);
    });
    onEvent(C.EVENTS.PET_WINDOW_VISIBILITY, function (payload) {
      if (payload && payload.visible === true) {
        applyCanvasMetrics();
        requestSyncNow();
        sendHitRegions(true);
        if (!reducedMotion) {
          stopRafLoop();
          startRafLoop();
        } else {
          reducedTick();
        }
        render();
      }
    });
    onEvent(C.EVENTS.PET_DRAG_STATE, function (payload) {
      if (payload && typeof payload === 'object' && typeof payload.dragging === 'boolean') {
        if (!payload.dragging && isDragging) {
          /* 等待 pet:drag-end / 动画完成事件 */
        }
      }
    });
    onEvent(C.EVENTS.PET_DRAG_GUIDE, function (payload) {
      const edge = payload && typeof payload.edge === 'string' ? payload.edge : null;
      setDragGuide(edge);
    });
    onEvent(C.EVENTS.PET_DRAG_END, handleDragEnd);
    onEvent(C.EVENTS.PET_INTENT_RESULT, resolveIntentResult);
  }

  function requestSyncNow() {
    emitToMain(C.EVENTS.PET_REQUEST_SYNC, { atMs: Date.now() });
  }

  function startLoopsAndTimers() {
    syncTimer = window.setInterval(function () {
      if (!snapshot || !snapshot.timer) {
        requestSyncNow();
        return;
      }
      if (snapshot.timer.status === 'running') {
        requestSyncNow();
      } else {
        requestSyncNow();
      }
    }, 250);
    // 非运行态没必要 4Hz 强同步：降为每秒一次，避免无意义 IPC（运行态仍 4Hz）
    // 通过动态逻辑实现：上面 250ms 定时器只在运行态发送
    window.clearInterval(syncTimer);
    let lastNonRunningSync = 0;
    syncTimer = window.setInterval(function () {
      const now = nowMs();
      const running = snapshot && snapshot.timer && snapshot.timer.status === 'running';
      if (running || now - lastNonRunningSync >= 1000) {
        lastNonRunningSync = now;
        requestSyncNow();
      }
    }, 250);
    heartbeatTimer = window.setInterval(function () {
      sendHitRegions(true);
    }, C.HEARTBEAT_MS);
  }

  function loadPrefs() {
    invokeSafe('pet_load_prefs').then(function (result) {
      if (result && typeof result === 'object') {
        applyPrefs(result);
      } else {
        applyPrefs(prefs);
      }
    });
  }

  function init(api) {
    if (initialized) return;
    initialized = true;
    tauri = api;
    invoke = api.core && typeof api.core.invoke === 'function' ? api.core.invoke : null;
    listen = api.event && typeof api.event.listen === 'function' ? api.event.listen : null;
    emitTo = api.event && typeof api.event.emitTo === 'function' ? api.event.emitTo : null;
    invokeSafe('shell_report_ready', { role: 'pet' });

    stage = Pixels.createPixelStageState({
      stageWidth: C.PET_STAGE_WIDTH,
      species: 'cat',
      mode: 'focus',
      ambientAction: 'idle',
      reducedMotion: false,
    });
    stage.stageWidth = C.PET_STAGE_WIDTH;
    stage.minX = C.PET_STAGE_MIN_X;
    stage.maxX = C.PET_STAGE_MAX_X;
    stage.x = C.PET_STAGE_START_X;
    stage.y = GROUND_Y;
    stage.subState = 'walk';
    if (SceneAi) {
      sceneAi = SceneAi.createSceneAiState({ cooldownSec: 10 + Math.random() * 8 });
    }
    applyBackgroundStageBounds(DEFAULT_BACKGROUND_ID);

    setupMotionQuery();
    bindEvents();
    attachTauriListeners();
    applyCanvasMetrics();
    setupDpiWatchers();
    loadPrefs();
    applyPrefs(prefs);
    requestSyncNow();
    startLoopsAndTimers();
    maybeApplyReducedMotion();
    startRafLoop();
    render();
  }

  function start() {
    const wait = function (attempts) {
      const api = window.__TAURI__;
      if (api && api.core && typeof api.core.invoke === 'function' && api.event && typeof api.event.listen === 'function') {
        init(api);
        return;
      }
      if (attempts > 500) {
        try {
          console.error('[pet-overlay] Tauri 全局 API 未就绪');
        } catch (error) {
          /* 忽略 */
        }
        return;
      }
      window.setTimeout(function () {
        wait(attempts + 1);
      }, 20);
    };
    wait(0);
  }

  if (document.readyState === 'loading') {
    document.addEventListener(
      'DOMContentLoaded',
      function () {
        start();
      },
      { once: true }
    );
  } else {
    start();
  }
})();
