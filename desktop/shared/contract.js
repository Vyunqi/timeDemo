(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.PomodoroDesktopContract = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* ======================================================================
     常量：双窗布局、交互时序与跨窗契约
     ====================================================================== */

  const WINDOW_WIDTH = 260;
  const WINDOW_HEIGHT = 152;
  const SPRITE_SIZE = 24;
  const CANVAS_LOGICAL = 36;
  const CANVAS_LOGICAL_WIDTH = 116;
  const CANVAS_LOGICAL_HEIGHT = 36;
  const CANVAS_CSS_WIDTH = 232;
  const CANVAS_CSS_HEIGHT = 72;
  const STAGE_OFFSET_X = 0;
  const STAGE_OFFSET_Y = 0;
  const FOOT_ROW = 28;
  const FOOT_BOTTOM_CSS = 76;
  // 宽幅舞台：宠物 sprite 左缘可在 walkBounds [4..88] 内移动（84 逻辑 = 168 CSS = 3.5× 身宽）
  const PET_STAGE_WIDTH = 116;
  const PET_STAGE_MIN_X = 4;
  const PET_STAGE_MAX_X = 88;
  const PET_STAGE_START_X = 46;
  const PET_HIT_MARGIN_CSS = 4;
  const DRAG_THRESHOLD_CSS = 4;
  const SNAP_TASKBAR_CSS = 28;
  const SNAP_EDGE_CSS = 18;
  const HOVER_SHOW_MS = 160;
  const HOVER_HIDE_MS = 1400;
  const COMPLETION_BUBBLE_MS = 8000;
  const SPEECH_MS = 2400;
  const HEARTBEAT_MS = 400;
  const WATCHDOG_MS = 1500;

  const MODES = Object.freeze(['focus', 'shortBreak', 'longBreak']);
  const STATUSES = Object.freeze(['idle', 'running', 'paused', 'completed']);
  const SPECIES_IDS = Object.freeze(['cat', 'dog', 'redPanda', 'penguin']);
  const DISPLAY_MODES = Object.freeze({ CAPSULE: 'capsule', HOVER: 'hover' });
  const AUDIO_OWNERS = Object.freeze({ MAIN: 'main', PET: 'pet', MUTED: 'muted' });
  const INTENT_TYPES = Object.freeze([
    'sync',
    'primary',
    'feed',
    'petTap',
    'setSpecies',
    'focusMain',
  ]);
  const SNAP_EDGES = Object.freeze({
    TASKBAR: 'taskbar',
    LEFT: 'left',
    RIGHT: 'right',
    TOP: 'top',
  });
  const EVENTS = Object.freeze({
    PET_INTENT: 'pet:intent',
    PET_INTENT_RESULT: 'pet:intent-result',
    PET_REQUEST_SYNC: 'pet:request-sync',
    HOST_SNAPSHOT: 'host:snapshot',
    HOST_COMPLETION: 'host:completion',
    HOST_ALARM: 'host:alarm',
    HOST_AUDIO_PLAY: 'host:audio:play',
    HOST_RUNTIME_STATE: 'host:runtime-state',
    PET_PREFS_CHANGED: 'pet:prefs-changed',
    PET_HOVER_CHANGE: 'pet:hover-change',
    PET_WINDOW_VISIBILITY: 'pet:window-visibility',
    PET_DRAG_STATE: 'pet:drag-state',
    PET_DRAG_END: 'pet:drag-end',
    PET_DRAG_GUIDE: 'pet:drag-guide',
  });

  const SPECIES_META = Object.freeze({
    cat: Object.freeze({ name: '小猫', treatName: '小鱼干', treatId: 'driedFish' }),
    dog: Object.freeze({ name: '小狗', treatName: '骨头饼干', treatId: 'boneBiscuit' }),
    redPanda: Object.freeze({ name: '小熊猫', treatName: '脆竹笋', treatId: 'bambooShoot' }),
    penguin: Object.freeze({ name: '小企鹅', treatName: '小银鱼', treatId: 'silverFish' }),
  });

  const MODE_LABELS = Object.freeze({
    focus: '专注',
    shortBreak: '短休息',
    longBreak: '长休息',
  });
  const STATUS_LABELS = Object.freeze({
    idle: '准备中',
    paused: '已暂停',
    completed: '本轮完成',
  });
  const RUNNING_STATUS_LABELS = Object.freeze({
    focus: '专注中',
    shortBreak: '短休息中',
    longBreak: '长休息中',
  });
  const AMBIENT_LABELS = Object.freeze({
    idle: '准备中',
    paused: '等你回来',
    completed: '本轮完成',
    focus: '陪你专注',
    shortBreak: '一起放松',
    longBreak: '安静打盹',
  });
  const IDLE_PRIMARY_LABELS = Object.freeze({
    focus: '开始专注',
    shortBreak: '开始短休',
    longBreak: '开始长休',
  });
  const COMPLETED_PRIMARY_LABELS = Object.freeze({
    focus: '开始专注',
    shortBreak: '开始短休息',
    longBreak: '开始长休息',
  });

  function isFiniteNumber(value) {
    return typeof value === 'number' && isFinite(value);
  }

  function clampNumber(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function isPlainObject(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value);
  }

  function normalizedSpecies(value) {
    return SPECIES_IDS.indexOf(value) !== -1 ? value : 'cat';
  }

  function normalizeDisplayMode(value) {
    return value === DISPLAY_MODES.HOVER ? DISPLAY_MODES.HOVER : DISPLAY_MODES.CAPSULE;
  }

  function resolveRemainingMs(timer, nowMs) {
    if (!timer || typeof timer !== 'object') return 0;
    const now = isFiniteNumber(nowMs) ? nowMs : Date.now();
    const totalMs = isFiniteNumber(timer.totalMs) && timer.totalMs > 0 ? timer.totalMs : 0;
    let remaining;
    if (
      timer.status === 'running' &&
      isFiniteNumber(timer.endTimestamp) &&
      timer.endTimestamp > 0
    ) {
      remaining = timer.endTimestamp - now;
    } else if (isFiniteNumber(timer.remainingMs)) {
      remaining = timer.remainingMs;
    } else {
      remaining = 0;
    }
    if (!isFiniteNumber(remaining) || remaining < 0) remaining = 0;
    if (totalMs > 0 && remaining > totalMs) remaining = totalMs;
    return remaining;
  }

  function formatCountdown(remainingMs) {
    const safeMs = isFiniteNumber(remainingMs) ? Math.max(0, remainingMs) : 0;
    const totalSeconds = Math.ceil(safeMs / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return String(minutes).padStart(2, '0') + ':' + String(seconds).padStart(2, '0');
  }

  function resolveAmbientAction(mode, status) {
    if (status !== 'running') return 'idle';
    if (mode === 'shortBreak') return 'shortBreak';
    if (mode === 'longBreak') return 'longBreak';
    return 'focus';
  }

  function resolveAmbientLabel(mode, status) {
    if (status === 'completed') return AMBIENT_LABELS.completed;
    if (status === 'paused') return AMBIENT_LABELS.paused;
    if (status === 'running') return AMBIENT_LABELS[mode] || AMBIENT_LABELS.focus;
    return AMBIENT_LABELS.idle;
  }

  function resolveStatusLabel(mode, status) {
    if (status === 'running') return RUNNING_STATUS_LABELS[mode] || RUNNING_STATUS_LABELS.focus;
    return STATUS_LABELS[status] || STATUS_LABELS.idle;
  }

  function resolveNextModeForView(timer, mode, status) {
    if (
      status === 'completed' &&
      typeof timer.recommendedNextMode === 'string' &&
      MODES.indexOf(timer.recommendedNextMode) !== -1
    ) {
      return timer.recommendedNextMode;
    }
    if (status !== 'completed') return null;
    if (mode === 'focus') {
      const cycleCount = isFiniteNumber(timer.cycleCount)
        ? Math.max(0, Math.floor(timer.cycleCount))
        : 0;
      return cycleCount >= 4 ? 'longBreak' : 'shortBreak';
    }
    return 'focus';
  }

  function resolvePrimary(timer, mode, status) {
    if (timer && isPlainObject(timer.primary) && typeof timer.primary.label === 'string') {
      return {
        kind: typeof timer.primary.kind === 'string' ? timer.primary.kind : 'start',
        label: timer.primary.label,
        next:
          typeof timer.primary.next === 'string' && MODES.indexOf(timer.primary.next) !== -1
            ? timer.primary.next
            : null,
      };
    }
    if (status === 'running') return { kind: 'pause', label: '暂停', next: null };
    if (status === 'paused') return { kind: 'resume', label: '继续', next: null };
    if (status === 'completed') {
      const next = resolveNextModeForView(timer || {}, mode, status) || 'focus';
      return {
        kind: 'next',
        label: COMPLETED_PRIMARY_LABELS[next] || '开始专注',
        next,
      };
    }
    return { kind: 'start', label: IDLE_PRIMARY_LABELS[mode] || '开始专注', next: null };
  }

  function resolveAudioOwner(input) {
    const src = isPlainObject(input) ? input : {};
    if (src.soundEnabled === false) return AUDIO_OWNERS.MUTED;
    if (src.forcePet === true) return AUDIO_OWNERS.PET;
    if (src.mainVisible === false || src.mainActivated === false) return AUDIO_OWNERS.PET;
    return AUDIO_OWNERS.MAIN;
  }

  function shouldForwardAudioToPet(input) {
    return resolveAudioOwner(input) === AUDIO_OWNERS.PET;
  }

  /**
   * 统一从主窗快照推导桌宠展示模型（纯函数，无 DOM）。
   * snapshot: { revision, atMs, timer, pet, bond, ui, completion }
   */
  function derivePetUi(snapshot) {
    const src = isPlainObject(snapshot) ? snapshot : {};
    const timer = isPlainObject(src.timer) ? src.timer : {};
    const pet = isPlainObject(src.pet) ? src.pet : {};
    const bond = isPlainObject(src.bond) ? src.bond : {};
    const ui = isPlainObject(src.ui) ? src.ui : {};
    const nowMs = isFiniteNumber(src.atMs) ? src.atMs : Date.now();

    const mode = MODES.indexOf(timer.mode) !== -1 ? timer.mode : 'focus';
    const status = STATUSES.indexOf(timer.status) !== -1 ? timer.status : 'idle';
    const species = normalizedSpecies(pet.species || bond.species);
    const speciesMeta = SPECIES_META[species];
    const remainingMs = resolveRemainingMs(timer, nowMs);
    const timeText = formatCountdown(remainingMs);
    const primary = resolvePrimary(timer, mode, status);
    const statusLabel = resolveStatusLabel(mode, status);
    const ambientAction = resolveAmbientAction(mode, status);
    const ambientLabel = resolveAmbientLabel(mode, status);

    const rawTreats = isFiniteNumber(bond.treats) ? Math.floor(bond.treats) : 0;
    const treats = clampNumber(rawTreats, 0, 9);
    const cooldownRemainingMs =
      isFiniteNumber(bond.cooldownRemainingMs) && bond.cooldownRemainingMs > 0
        ? Math.floor(bond.cooldownRemainingMs)
        : 0;
    const feeding = cooldownRemainingMs > 0;
    const feedReason = feeding ? 'cooldown' : treats <= 0 ? 'empty' : null;
    const feedDisabled = feedReason !== null;
    const treatName =
      typeof bond.treatName === 'string' && bond.treatName.trim()
        ? bond.treatName.trim()
        : speciesMeta.treatName;
    const treatId =
      typeof bond.treatId === 'string' && bond.treatId.trim()
        ? bond.treatId.trim()
        : speciesMeta.treatId;
    const speciesName =
      typeof bond.speciesName === 'string' && bond.speciesName.trim()
        ? bond.speciesName.trim()
        : speciesMeta.name;

    const soundEnabled = ui.soundEnabled !== false && timer.soundEnabled !== false;
    const modalOpen = ui.modalOpen === true;
    const mainVisible = ui.mainVisible !== false;
    const mainActivated = ui.mainActivated !== false;
    const audioOwner =
      ui.audioOwner === AUDIO_OWNERS.MAIN || ui.audioOwner === AUDIO_OWNERS.PET
        ? ui.audioOwner
        : resolveAudioOwner({
            mainVisible: mainVisible,
            mainActivated: mainActivated,
            soundEnabled: soundEnabled,
          });

    let tooltip = 'timeDemo 桌面小宠';
    if (status === 'running') {
      tooltip = 'timeDemo · ' + statusLabel + ' ' + timeText;
    } else if (status === 'paused') {
      tooltip = 'timeDemo · 已暂停 ' + timeText;
    }

    const completion = isPlainObject(src.completion)
      ? {
          lastToken: typeof src.completion.lastToken === 'string' ? src.completion.lastToken : '',
          mode: MODES.indexOf(src.completion.mode) !== -1 ? src.completion.mode : mode,
          nextMode:
            MODES.indexOf(src.completion.nextMode) !== -1
              ? src.completion.nextMode
              : resolveNextModeForView(timer, mode, status) || 'focus',
          settledAtMs: isFiniteNumber(src.completion.settledAtMs) ? src.completion.settledAtMs : 0,
        }
      : null;

    const rawCompletion =
      isPlainObject(timer.completion) && typeof timer.completion === 'object'
        ? {
            title: typeof timer.completion.title === 'string' ? timer.completion.title : '',
            desc: typeof timer.completion.desc === 'string' ? timer.completion.desc : '',
            primary:
              typeof timer.completion.primary === 'string' ? timer.completion.primary : '',
            secondary:
              typeof timer.completion.secondary === 'string' ? timer.completion.secondary : '',
          }
        : null;

    return {
      revision: isFiniteNumber(src.revision) ? src.revision : 0,
      atMs: nowMs,
      mode: mode,
      modeLabel: MODE_LABELS[mode],
      status: status,
      statusLabel: statusLabel,
      ambientAction: ambientAction,
      ambientLabel: ambientLabel,
      remainingMs: remainingMs,
      totalMs: isFiniteNumber(timer.totalMs) ? Math.max(0, timer.totalMs) : 0,
      endTimestamp: isFiniteNumber(timer.endTimestamp) ? timer.endTimestamp : null,
      timeText: timeText,
      primaryKind: primary.kind,
      primaryLabel: primary.label,
      primaryNextMode: primary.next,
      canPrimary: !modalOpen,
      modalOpen: modalOpen,
      species: species,
      speciesName: speciesName,
      levelIndex: isFiniteNumber(bond.levelIndex)
        ? clampNumber(Math.floor(bond.levelIndex), 0, 4)
        : 0,
      levelName: typeof bond.levelName === 'string' ? bond.levelName : '',
      badgeText: typeof bond.badgeText === 'string' ? bond.badgeText : '',
      affection: isFiniteNumber(bond.affection) ? Math.max(0, Math.floor(bond.affection)) : 0,
      treats: treats,
      treatName: treatName,
      treatId: treatId,
      feedLabel: '投喂 · ' + treats,
      feedDisabled: feedDisabled,
      feedReason: feedReason,
      feeding: feeding,
      cooldownRemainingMs: cooldownRemainingMs,
      soundEnabled: soundEnabled,
      mainVisible: mainVisible,
      mainActivated: mainActivated,
      audioOwner: audioOwner,
      reducedMotion: ui.reducedMotion === true,
      completed: status === 'completed',
      completion: completion,
      completionCopy: rawCompletion,
      tooltip: tooltip,
      modifiers: isPlainObject(pet.modifiers)
        ? {
            tier: isFiniteNumber(pet.modifiers.tier) ? pet.modifiers.tier : 0,
            accessories: Array.isArray(pet.modifiers.accessories)
              ? pet.modifiers.accessories.slice()
              : [],
            actionBoost: isFiniteNumber(pet.modifiers.actionBoost) ? pet.modifiers.actionBoost : 1,
            aura: typeof pet.modifiers.aura === 'string' ? pet.modifiers.aura : 'none',
            levelIndex: isFiniteNumber(pet.modifiers.levelIndex)
              ? clampNumber(Math.floor(pet.modifiers.levelIndex), 0, 4)
              : 0,
          }
        : { tier: 0, accessories: [], actionBoost: 1, aura: 'none', levelIndex: 0 },
    };
  }

  /* ======================================================================
     跨窗 revision / token / 音频事件去重
     ====================================================================== */

  function createRevisionTracker() {
    let lastRev = -1;
    return {
      accept: function (snapshot) {
        const rev = snapshot && isFiniteNumber(snapshot.revision) ? snapshot.revision : -1;
        if (rev < lastRev) return false;
        if (rev < 0 && lastRev >= 0) return false;
        lastRev = Math.max(lastRev, rev);
        return true;
      },
      peek: function () {
        return lastRev;
      },
      reset: function () {
        lastRev = -1;
      },
    };
  }

  function createTokenDeduper(limit) {
    const max = isFiniteNumber(limit) && limit > 0 ? Math.floor(limit) : 64;
    const order = [];
    const seen = Object.create(null);
    return {
      accept: function (token) {
        if (typeof token !== 'string' || !token.trim()) return false;
        if (seen[token] === true) return false;
        seen[token] = true;
        order.push(token);
        while (order.length > max) {
          const removed = order.shift();
          delete seen[removed];
        }
        return true;
      },
      has: function (token) {
        return seen[token] === true;
      },
      size: function () {
        return order.length;
      },
      reset: function () {
        order.length = 0;
        Object.keys(seen).forEach(function (key) {
          delete seen[key];
        });
      },
    };
  }

  /* ======================================================================
     拖拽阈值 / 命中区 / 磁吸与钳制（与 Rust 侧保持同构）
     ====================================================================== */

  function pointerDistance(dx, dy) {
    const x = isFiniteNumber(dx) ? dx : 0;
    const y = isFiniteNumber(dy) ? dy : 0;
    return Math.sqrt(x * x + y * y);
  }

  function isDragDistance(dx, dy, thresholdCss) {
    const threshold = isFiniteNumber(thresholdCss) ? thresholdCss : DRAG_THRESHOLD_CSS;
    return pointerDistance(dx, dy) > threshold;
  }

  function classifyPointerEnd(input) {
    const src = isPlainObject(input) ? input : {};
    if (src.dragging === true) return 'drag';
    const distance = pointerDistance(src.dx, src.dy);
    const threshold = isFiniteNumber(src.thresholdCss)
      ? src.thresholdCss
      : DRAG_THRESHOLD_CSS;
    if (distance > threshold) {
      return src.locked === true ? 'cancel' : 'drag';
    }
    return 'tap';
  }

  function isRectValid(rect) {
    return (
      isPlainObject(rect) &&
      isFiniteNumber(rect.x) &&
      isFiniteNumber(rect.y) &&
      isFiniteNumber(rect.w) &&
      isFiniteNumber(rect.h) &&
      rect.w > 0 &&
      rect.h > 0
    );
  }

  function expandRect(rect, pad) {
    if (!isRectValid(rect)) return null;
    const p = isFiniteNumber(pad) ? Math.max(0, pad) : 0;
    return {
      x: rect.x - p,
      y: rect.y - p,
      w: rect.w + p * 2,
      h: rect.h + p * 2,
    };
  }

  function pointInRect(rect, x, y) {
    if (!isRectValid(rect) || !isFiniteNumber(x) || !isFiniteNumber(y)) return false;
    return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
  }

  function hitTestRegions(regions, x, y, expand) {
    const pad = isFiniteNumber(expand) ? Math.max(0, expand) : 0;
    const list = Array.isArray(regions) ? regions : [];
    for (let i = 0; i < list.length; i += 1) {
      const rect = pad > 0 ? expandRect(list[i], pad) : list[i];
      if (pointInRect(rect, x, y)) return true;
    }
    return false;
  }

  function round2(value) {
    return Math.round(value * 100) / 100;
  }

  function computeHitRegions(input) {
    const src = isPlainObject(input) ? input : {};
    const regions = [];
    if (src.showBackground === true && Array.isArray(src.backgroundRects)) {
      src.backgroundRects.forEach(function (rect, index) {
        if (!isRectValid(rect)) return;
        regions.push({
          id:
            typeof rect.id === 'string' && rect.id
              ? rect.id
              : 'background:' + String(index),
          x: round2(rect.x),
          y: round2(rect.y),
          w: round2(rect.w),
          h: round2(rect.h),
        });
      });
    }
    const petRect = isRectValid(src.petRect) ? src.petRect : null;
    if (petRect) {
      const expanded = expandRect(petRect, PET_HIT_MARGIN_CSS);
      regions.push({
        id: 'pet',
        x: round2(expanded.x),
        y: round2(expanded.y),
        w: round2(expanded.w),
        h: round2(expanded.h),
      });
    }
    if (src.showCapsule === true && isRectValid(src.capsuleRect)) {
      regions.push({
        id: 'capsule',
        x: round2(src.capsuleRect.x),
        y: round2(src.capsuleRect.y),
        w: round2(src.capsuleRect.w),
        h: round2(src.capsuleRect.h),
      });
    }
    if (src.showControls === true && Array.isArray(src.controlsRects)) {
      src.controlsRects.forEach(function (rect) {
        if (!isRectValid(rect)) return;
        regions.push({
          id: typeof rect.id === 'string' ? rect.id : 'control',
          x: round2(rect.x),
          y: round2(rect.y),
          w: round2(rect.w),
          h: round2(rect.h),
        });
      });
    }
    if (src.showBubbleAction === true && isRectValid(src.bubbleRect)) {
      regions.push({
        id: 'bubble',
        x: round2(src.bubbleRect.x),
        y: round2(src.bubbleRect.y),
        w: round2(src.bubbleRect.w),
        h: round2(src.bubbleRect.h),
      });
    }
    if (src.showSpeech === true && isRectValid(src.speechRect)) {
      regions.push({
        id: 'speech',
        x: round2(src.speechRect.x),
        y: round2(src.speechRect.y),
        w: round2(src.speechRect.w),
        h: round2(src.speechRect.h),
      });
    }
    return regions;
  }

  function normalizeMonitor(monitor) {
    if (!isPlainObject(monitor)) return null;
    const left = isFiniteNumber(monitor.left) ? monitor.left : monitor.x;
    const top = isFiniteNumber(monitor.top) ? monitor.top : monitor.y;
    const right = isFiniteNumber(monitor.right)
      ? monitor.right
      : isFiniteNumber(monitor.left) && isFiniteNumber(monitor.width)
        ? monitor.left + monitor.width
        : isFiniteNumber(monitor.x) && isFiniteNumber(monitor.width)
          ? monitor.x + monitor.width
          : null;
    const bottom = isFiniteNumber(monitor.bottom)
      ? monitor.bottom
      : isFiniteNumber(monitor.top) && isFiniteNumber(monitor.height)
        ? monitor.top + monitor.height
        : isFiniteNumber(monitor.y) && isFiniteNumber(monitor.height)
          ? monitor.y + monitor.height
          : null;
    if (!isFiniteNumber(left) || !isFiniteNumber(top) || !isFiniteNumber(right) || !isFiniteNumber(bottom)) {
      return null;
    }
    if (right <= left || bottom <= top) return null;
    return {
      name: typeof monitor.name === 'string' ? monitor.name : '',
      x: left,
      y: top,
      width: right - left,
      height: bottom - top,
      workLeft: left,
      workTop: top,
      workRight: right,
      workBottom: bottom,
      screenLeft: isFiniteNumber(monitor.screenLeft) ? monitor.screenLeft : left,
      screenTop: isFiniteNumber(monitor.screenTop) ? monitor.screenTop : top,
      screenRight: isFiniteNumber(monitor.screenRight) ? monitor.screenRight : right,
      screenBottom: isFiniteNumber(monitor.screenBottom) ? monitor.screenBottom : bottom,
      scaleFactor: isFiniteNumber(monitor.scaleFactor) && monitor.scaleFactor > 0 ? monitor.scaleFactor : 1,
      isPrimary: monitor.isPrimary === true,
    };
  }

  function normalizeMonitors(monitors) {
    const list = Array.isArray(monitors) ? monitors : [];
    const out = [];
    for (let i = 0; i < list.length; i += 1) {
      const normalized = normalizeMonitor(list[i]);
      if (normalized) out.push(normalized);
    }
    return out;
  }

  function pointInMonitorWorkArea(monitor, x, y) {
    return (
      x >= monitor.workLeft && x <= monitor.workRight && y >= monitor.workTop && y <= monitor.workBottom
    );
  }

  function findMonitorForPoint(monitors, x, y) {
    const list = normalizeMonitors(monitors);
    if (!list.length) return null;
    for (let i = 0; i < list.length; i += 1) {
      if (pointInMonitorWorkArea(list[i], x, y)) return list[i];
    }
    // 取工作区中心距离最近的显示器，避免窗口伸到显示器间的空隙时误选
    let best = list[0];
    let bestDist = Infinity;
    for (let i = 0; i < list.length; i += 1) {
      const m = list[i];
      const cx = clampNumber(x, m.workLeft, m.workRight);
      const cy = clampNumber(y, m.workTop, m.workBottom);
      const d = (x - cx) * (x - cx) + (y - cy) * (y - cy);
      if (d < bestDist) {
        bestDist = d;
        best = m;
      }
    }
    return best;
  }

  function primaryMonitorOf(monitors) {
    const list = normalizeMonitors(monitors);
    if (!list.length) return null;
    for (let i = 0; i < list.length; i += 1) {
      if (list[i].isPrimary) return list[i];
    }
    return list[0];
  }

  function defaultWindowPosition(input) {
    const src = isPlainObject(input) ? input : {};
    const monitor = primaryMonitorOf(src.monitors) || findMonitorForPoint(src.monitors, 0, 0);
    const windowWidth = isFiniteNumber(src.windowWidth) ? src.windowWidth : WINDOW_WIDTH;
    const footBottomCss = isFiniteNumber(src.footBottomCss) ? src.footBottomCss : FOOT_BOTTOM_CSS;
    if (!monitor) {
      return {
        x: 0,
        y: 0,
        dockedEdge: SNAP_EDGES.TASKBAR,
        monitorName: '',
        scaleFactor: 1,
        fallback: true,
      };
    }
    const scale = monitor.scaleFactor || 1;
    const margin = Math.round(24 * scale);
    let x = monitor.workRight - windowWidth - margin;
    let y = monitor.workBottom - Math.round(footBottomCss * scale);
    x = clampNumber(x, monitor.workLeft, Math.max(monitor.workLeft, monitor.workRight - windowWidth));
    const windowHeight = isFiniteNumber(src.windowHeight) ? src.windowHeight : WINDOW_HEIGHT;
    const screenMaxY = monitor.screenBottom - Math.round(windowHeight * scale);
    if (y > screenMaxY) y = screenMaxY;
    y = clampNumber(
      y,
      monitor.screenTop,
      Math.max(monitor.screenTop, screenMaxY)
    );
    return {
      x: Math.round(x),
      y: Math.round(y),
      dockedEdge: SNAP_EDGES.TASKBAR,
      monitorName: monitor.name,
      scaleFactor: scale,
      fallback: false,
    };
  }

  function snapWindowPosition(input) {
    const src = isPlainObject(input) ? input : {};
    const monitors = normalizeMonitors(src.monitors);
    const windowWidth = isFiniteNumber(src.windowWidth) ? src.windowWidth : WINDOW_WIDTH;
    const windowHeight = isFiniteNumber(src.windowHeight) ? src.windowHeight : WINDOW_HEIGHT;
    const footBottomCss = isFiniteNumber(src.footBottomCss) ? src.footBottomCss : FOOT_BOTTOM_CSS;
    const x0 = isFiniteNumber(src.x) ? Math.round(src.x) : 0;
    const y0 = isFiniteNumber(src.y) ? Math.round(src.y) : 0;
    const taskbarThresholdCss = isFiniteNumber(src.thresholdCss)
      ? src.thresholdCss
      : SNAP_TASKBAR_CSS;
    const edgeThresholdCss = isFiniteNumber(src.edgeThresholdCss)
      ? src.edgeThresholdCss
      : SNAP_EDGE_CSS;
    if (!monitors.length) {
      return {
        x: x0,
        y: y0,
        dockedEdge: null,
        monitorName: '',
        scaleFactor: 1,
        snapped: false,
      };
    }
    const fallbackMonitor = primaryMonitorOf(monitors) || monitors[0];
    const explicitScale = isFiniteNumber(src.scaleFactor) && src.scaleFactor > 0 ? src.scaleFactor : 0;
    const probeScale = explicitScale || fallbackMonitor.scaleFactor || 1;
    const footProbeX = x0 + windowWidth / 2;
    const footProbeY = y0 + Math.round(footBottomCss * probeScale);
    const monitor =
      findMonitorForPoint(monitors, footProbeX, footProbeY) ||
      findMonitorForPoint(monitors, x0 + windowWidth / 2, y0 + windowHeight / 2) ||
      fallbackMonitor;
    const scale = explicitScale || monitor.scaleFactor || 1;
    const taskbarPx = taskbarThresholdCss * scale;
    const edgePx = edgeThresholdCss * scale;
    let x = x0;
    let y = y0;
    let dockedEdge = null;
    let snapped = false;

    const footBottom = y0 + Math.round(footBottomCss * scale);
    const taskbarDelta = monitor.workBottom - footBottom;
    if (Math.abs(taskbarDelta) <= taskbarPx) {
      const footTargetY = monitor.workBottom - Math.round(footBottomCss * scale);
      const screenMaxY = monitor.screenBottom - Math.round(windowHeight * scale);
      let targetY = Math.min(footTargetY, screenMaxY);
      if (targetY < monitor.screenTop) targetY = monitor.screenTop;
      if (targetY !== y) snapped = true;
      y = targetY;
      dockedEdge = SNAP_EDGES.TASKBAR;
    }

    const leftDelta = Math.abs(x0 - monitor.workLeft);
    if (leftDelta <= edgePx) {
      if (x !== monitor.workLeft) snapped = true;
      x = monitor.workLeft;
      if (!dockedEdge) dockedEdge = SNAP_EDGES.LEFT;
    } else {
      const rightDelta = Math.abs(monitor.workRight - (x0 + windowWidth));
      if (rightDelta <= edgePx) {
        const targetX = monitor.workRight - windowWidth;
        if (x !== targetX) snapped = true;
        x = targetX;
        if (!dockedEdge) dockedEdge = SNAP_EDGES.RIGHT;
      }
    }

    if (y < monitor.workTop) {
      y = monitor.workTop;
      snapped = true;
      if (!dockedEdge) dockedEdge = SNAP_EDGES.TOP;
    }

    return {
      x: Math.round(x),
      y: Math.round(y),
      dockedEdge: dockedEdge,
      monitorName: monitor.name,
      scaleFactor: scale,
      snapped: snapped,
    };
  }

  function intersectionArea(a, b) {
    const left = Math.max(a.x, b.x);
    const top = Math.max(a.y, b.y);
    const right = Math.min(a.x + a.w, b.x + b.w);
    const bottom = Math.min(a.y + a.h, b.y + b.h);
    if (right <= left || bottom <= top) return 0;
    return (right - left) * (bottom - top);
  }

  function clampWindowPosition(input) {
    const src = isPlainObject(input) ? input : {};
    const monitors = normalizeMonitors(src.monitors);
    const windowWidth = isFiniteNumber(src.windowWidth) ? src.windowWidth : WINDOW_WIDTH;
    const footBottomCss = isFiniteNumber(src.footBottomCss) ? src.footBottomCss : FOOT_BOTTOM_CSS;
    const x0 = isFiniteNumber(src.x) ? Math.round(src.x) : 0;
    const y0 = isFiniteNumber(src.y) ? Math.round(src.y) : 0;
    const fallback = defaultWindowPosition({
      monitors: monitors,
      windowWidth: windowWidth,
      windowHeight: src.windowHeight,
      footBottomCss: footBottomCss,
    });
    if (!monitors.length) {
      return {
        x: x0,
        y: y0,
        dockedEdge: null,
        monitorName: '',
        scaleFactor: 1,
        fallback: true,
        clamped: false,
      };
    }
    const explicitScale = isFiniteNumber(src.scaleFactor) && src.scaleFactor > 0 ? src.scaleFactor : 0;
    const probeScale = explicitScale || (primaryMonitorOf(monitors) || monitors[0]).scaleFactor || 1;
    const bodyH = Math.max(1, Math.round(footBottomCss * probeScale));
    const windowHeight = isFiniteNumber(src.windowHeight) ? src.windowHeight : WINDOW_HEIGHT;
    const bodyCx = x0 + windowWidth / 2;
    const bodyCy = y0 + bodyH / 2;
    const winCx = x0 + windowWidth / 2;
    const winCy = y0 + windowHeight / 2;
    let probeMonitor = null;
    for (let i = 0; i < monitors.length; i += 1) {
      if (pointInMonitorWorkArea(monitors[i], bodyCx, bodyCy)) {
        probeMonitor = monitors[i];
        break;
      }
    }
    if (!probeMonitor) {
      for (let i = 0; i < monitors.length; i += 1) {
        if (pointInMonitorWorkArea(monitors[i], winCx, winCy)) {
          probeMonitor = monitors[i];
          break;
        }
      }
    }
    if (!probeMonitor) {
      return {
        x: fallback.x,
        y: fallback.y,
        dockedEdge: fallback.dockedEdge,
        monitorName: fallback.monitorName,
        scaleFactor: fallback.scaleFactor,
        fallback: true,
        clamped: true,
      };
    }
    const scale = explicitScale || probeMonitor.scaleFactor || 1;
    const bodyH2 = Math.max(1, Math.round(footBottomCss * scale));
    const bodyRect = { x: x0, y: y0, w: windowWidth, h: bodyH2 };
    const workRect = {
      x: probeMonitor.workLeft,
      y: probeMonitor.workTop,
      w: probeMonitor.workRight - probeMonitor.workLeft,
      h: probeMonitor.workBottom - probeMonitor.workTop,
    };
    const visibleRatio =
      bodyRect.w * bodyRect.h > 0 ? intersectionArea(bodyRect, workRect) / (bodyRect.w * bodyRect.h) : 0;
    if (visibleRatio >= 0.8) {
      return {
        x: x0,
        y: y0,
        dockedEdge: null,
        monitorName: probeMonitor.name,
        scaleFactor: scale,
        fallback: false,
        clamped: false,
      };
    }
    const minX = probeMonitor.workLeft;
    const maxX = Math.max(minX, probeMonitor.workRight - windowWidth);
    const minY = probeMonitor.workTop;
    const screenMaxY = probeMonitor.screenBottom - Math.round(windowHeight * scale);
    const maxY = Math.max(minY, Math.min(probeMonitor.workBottom - bodyH2, screenMaxY));
    return {
      x: Math.round(clampNumber(x0, minX, maxX)),
      y: Math.round(clampNumber(y0, minY, maxY)),
      dockedEdge: null,
      monitorName: probeMonitor.name,
      scaleFactor: scale,
      fallback: false,
      clamped: true,
    };
  }

  /* ======================================================================
     意图校验与展示辅助
     ====================================================================== */

  function validateIntent(intent) {
    if (!isPlainObject(intent)) return null;
    const type = typeof intent.type === 'string' ? intent.type : '';
    if (INTENT_TYPES.indexOf(type) === -1) return null;
    const id =
      typeof intent.id === 'string' && intent.id.trim()
        ? intent.id.trim().slice(0, 96)
        : 'intent_' + Date.now().toString(36);
    let payload = isPlainObject(intent.payload) ? intent.payload : null;
    if (type === 'setSpecies') {
      const species = payload && payload.species;
      if (SPECIES_IDS.indexOf(species) === -1) return null;
      payload = { species: species };
    }
    return { id: id, type: type, payload: payload };
  }

  function shouldShowCapsule(displayMode, controlsVisible) {
    const mode = normalizeDisplayMode(displayMode);
    if (mode === DISPLAY_MODES.CAPSULE) return true;
    return controlsVisible === true;
  }

  function computeDragGuideEdge(input) {
    const src = isPlainObject(input) ? input : {};
    const snapped = snapWindowPosition(src);
    return snapped.dockedEdge;
  }

  function formatSpeciesMenuLabel(speciesId) {
    const id = normalizedSpecies(speciesId);
    const meta = SPECIES_META[id];
    return meta.name + '（' + meta.treatName + '）';
  }

  function formatFeedMenuLabel(bond, speciesId) {
    const src = isPlainObject(bond) ? bond : {};
    const meta = SPECIES_META[normalizedSpecies(speciesId)];
    const treats = isFiniteNumber(src.treats) ? clampNumber(Math.floor(src.treats), 0, 9) : 0;
    const treatName =
      typeof src.treatName === 'string' && src.treatName.trim()
        ? src.treatName.trim()
        : meta.treatName;
    return '投喂' + treatName + ' · ' + treats;
  }

  return Object.freeze({
    WINDOW_WIDTH: WINDOW_WIDTH,
    WINDOW_HEIGHT: WINDOW_HEIGHT,
    SPRITE_SIZE: SPRITE_SIZE,
    CANVAS_LOGICAL: CANVAS_LOGICAL,
    CANVAS_LOGICAL_WIDTH: CANVAS_LOGICAL_WIDTH,
    CANVAS_LOGICAL_HEIGHT: CANVAS_LOGICAL_HEIGHT,
    CANVAS_CSS_WIDTH: CANVAS_CSS_WIDTH,
    CANVAS_CSS_HEIGHT: CANVAS_CSS_HEIGHT,
    STAGE_OFFSET_X: STAGE_OFFSET_X,
    STAGE_OFFSET_Y: STAGE_OFFSET_Y,
    FOOT_ROW: FOOT_ROW,
    FOOT_BOTTOM_CSS: FOOT_BOTTOM_CSS,
    PET_STAGE_WIDTH: PET_STAGE_WIDTH,
    PET_STAGE_MIN_X: PET_STAGE_MIN_X,
    PET_STAGE_MAX_X: PET_STAGE_MAX_X,
    PET_STAGE_START_X: PET_STAGE_START_X,
    PET_HIT_MARGIN_CSS: PET_HIT_MARGIN_CSS,
    DRAG_THRESHOLD_CSS: DRAG_THRESHOLD_CSS,
    SNAP_TASKBAR_CSS: SNAP_TASKBAR_CSS,
    SNAP_EDGE_CSS: SNAP_EDGE_CSS,
    HOVER_SHOW_MS: HOVER_SHOW_MS,
    HOVER_HIDE_MS: HOVER_HIDE_MS,
    COMPLETION_BUBBLE_MS: COMPLETION_BUBBLE_MS,
    SPEECH_MS: SPEECH_MS,
    HEARTBEAT_MS: HEARTBEAT_MS,
    WATCHDOG_MS: WATCHDOG_MS,
    MODES: MODES,
    STATUSES: STATUSES,
    SPECIES_IDS: SPECIES_IDS,
    SPECIES_META: SPECIES_META,
    DISPLAY_MODES: DISPLAY_MODES,
    AUDIO_OWNERS: AUDIO_OWNERS,
    INTENT_TYPES: INTENT_TYPES,
    SNAP_EDGES: SNAP_EDGES,
    EVENTS: EVENTS,
    MODE_LABELS: MODE_LABELS,
    STATUS_LABELS: STATUS_LABELS,
    RUNNING_STATUS_LABELS: RUNNING_STATUS_LABELS,
    AMBIENT_LABELS: AMBIENT_LABELS,
    IDLE_PRIMARY_LABELS: IDLE_PRIMARY_LABELS,
    COMPLETED_PRIMARY_LABELS: COMPLETED_PRIMARY_LABELS,
    isFiniteNumber: isFiniteNumber,
    clampNumber: clampNumber,
    isPlainObject: isPlainObject,
    normalizedSpecies: normalizedSpecies,
    normalizeDisplayMode: normalizeDisplayMode,
    resolveRemainingMs: resolveRemainingMs,
    formatCountdown: formatCountdown,
    resolveAmbientAction: resolveAmbientAction,
    resolveAmbientLabel: resolveAmbientLabel,
    resolveStatusLabel: resolveStatusLabel,
    resolveNextModeForView: resolveNextModeForView,
    resolvePrimary: resolvePrimary,
    resolveAudioOwner: resolveAudioOwner,
    shouldForwardAudioToPet: shouldForwardAudioToPet,
    derivePetUi: derivePetUi,
    createRevisionTracker: createRevisionTracker,
    createTokenDeduper: createTokenDeduper,
    pointerDistance: pointerDistance,
    isDragDistance: isDragDistance,
    classifyPointerEnd: classifyPointerEnd,
    isRectValid: isRectValid,
    expandRect: expandRect,
    pointInRect: pointInRect,
    hitTestRegions: hitTestRegions,
    computeHitRegions: computeHitRegions,
    normalizeMonitors: normalizeMonitors,
    findMonitorForPoint: findMonitorForPoint,
    primaryMonitorOf: primaryMonitorOf,
    defaultWindowPosition: defaultWindowPosition,
    snapWindowPosition: snapWindowPosition,
    clampWindowPosition: clampWindowPosition,
    validateIntent: validateIntent,
    shouldShowCapsule: shouldShowCapsule,
    computeDragGuideEdge: computeDragGuideEdge,
    formatSpeciesMenuLabel: formatSpeciesMenuLabel,
    formatFeedMenuLabel: formatFeedMenuLabel,
  });
});
