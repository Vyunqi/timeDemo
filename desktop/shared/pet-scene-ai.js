/* timeDemo 桌宠 · 紧凑宽幅场景 AI 纯函数状态机（UMD，零 DOM，可注入 rng）
 *
 * 职责：
 *   - 驱动桌宠在背景 walkBounds [minX, maxX] 宽跑道内自主散步/停坐/转向；
 *   - 仅在 ambientAction ∈ ['idle','shortBreak'] 下，每 10–18s 随机挑选当前背景一个 prop，
 *     驱动小宠小跑到 standX → 面向 facing → 播放 poses + 物件 propAnimKind 微动画 + 像素表情气泡；
 *   - 提供 summonToProp(...) / requestPropInteraction(...) 支持用户点击物件立即召唤；
 *   - focus / longBreak 严格禁扰（cancel 清空阶段/动画/表情）；
 *   - reducedMotion 下停止自动调度、位移与微动画；
 *   - 0 金币、0 好感、0 音效、0 存储写入，纯本地视觉陪伴。
 *
 * 说明：本模块不修改根目录 src/pet-pixels.js；在桌宠页中由 rAF 驱动并与 Pixels.stepPixelStage
 * 配合（scene AI 接管 idle/shortBreak 的 x/facing/pose，root 负责计时/粒子/反应/配件状态）。
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.PomodoroPetSceneAi = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const SCENE_AI_VERSION = 1;
  const AUTO_COOLDOWN_MIN = 10;
  const AUTO_COOLDOWN_MAX = 18;
  const TRAVEL_TIMEOUT_SEC = 7;
  const ARRIVE_EPSILON = 1.5;
  const AUTO_WALK_SPEED = 30;
  const USER_WALK_SPEED = 46;
  const ALLOWED_MODES = Object.freeze(['idle', 'shortBreak']);

  function isFiniteNumber(value) {
    return typeof value === 'number' && isFinite(value);
  }

  function isModeAllowed(mode) {
    return mode === 'idle' || mode === 'shortBreak';
  }

  function clampNumber(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function randomCooldown(rand) {
    const r = typeof rand === 'function' ? rand() : Math.random();
    const normalized = isFiniteNumber(r) ? clampNumber(r, 0, 0.999999) : 0;
    return AUTO_COOLDOWN_MIN + normalized * (AUTO_COOLDOWN_MAX - AUTO_COOLDOWN_MIN);
  }

  function createSceneAiState(opts) {
    const o = opts && typeof opts === 'object' ? opts : {};
    const cooldown =
      isFiniteNumber(o.cooldownSec) && o.cooldownSec >= 0 ? o.cooldownSec : 12;
    return {
      schemaVersion: SCENE_AI_VERSION,
      phase: 'cooldown', // 'cooldown' | 'travel' | 'interact'
      cooldownLeft: cooldown,
      targetProp: null,
      source: 'auto',
      travelElapsed: 0,
      interactElapsed: 0,
      lastPropId: null,
      strollTimer: isFiniteNumber(o.strollTimer) ? o.strollTimer : 2.2,
      emote: null, // { key, left, total }
      lastLine: '',
    };
  }

  function getEligibleProps(bg, mode) {
    if (!bg || !Array.isArray(bg.props) || !isModeAllowed(mode)) return [];
    return bg.props.filter(function (prop) {
      return (
        prop &&
        Array.isArray(prop.allowedModes) &&
        prop.allowedModes.indexOf(mode) !== -1
      );
    });
  }

  function pickRandomProp(bg, ai, mode, rng) {
    const rand = typeof rng === 'function' ? rng : Math.random;
    const list = getEligibleProps(bg, mode);
    if (!list.length) return null;
    const lastId = ai && ai.lastPropId ? ai.lastPropId : null;
    const filtered =
      list.length > 1 && lastId ? list.filter(function (prop) { return prop.id !== lastId; }) : list;
    let totalWeight = 0;
    for (let i = 0; i < filtered.length; i++) {
      const w = isFiniteNumber(filtered[i].weight) && filtered[i].weight > 0 ? filtered[i].weight : 1;
      totalWeight += w;
    }
    if (totalWeight <= 0) return filtered[0];
    let r = rand();
    if (!isFiniteNumber(r)) r = 0;
    let roll = clampNumber(r, 0, 0.999999) * totalWeight;
    for (let i = 0; i < filtered.length; i++) {
      const w = isFiniteNumber(filtered[i].weight) && filtered[i].weight > 0 ? filtered[i].weight : 1;
      roll -= w;
      if (roll <= 0) return filtered[i];
    }
    return filtered[filtered.length - 1];
  }

  function cancelSceneAi(ai) {
    if (!ai || typeof ai !== 'object') return;
    ai.phase = 'cooldown';
    ai.targetProp = null;
    ai.source = 'auto';
    ai.travelElapsed = 0;
    ai.interactElapsed = 0;
    ai.emote = null;
    ai.lastLine = '';
    if (!isFiniteNumber(ai.cooldownLeft) || ai.cooldownLeft < 0) {
      ai.cooldownLeft = AUTO_COOLDOWN_MIN;
    }
  }

  function resetSceneAi(ai, opts) {
    if (!ai || typeof ai !== 'object') return ai;
    const o = opts && typeof opts === 'object' ? opts : {};
    ai.phase = 'cooldown';
    ai.cooldownLeft = isFiniteNumber(o.cooldownSec) && o.cooldownSec >= 0 ? o.cooldownSec : 12;
    ai.targetProp = null;
    ai.source = 'auto';
    ai.travelElapsed = 0;
    ai.interactElapsed = 0;
    ai.lastPropId = null;
    ai.strollTimer = isFiniteNumber(o.strollTimer) ? o.strollTimer : 2.2;
    ai.emote = null;
    ai.lastLine = '';
    return ai;
  }

  function findPropAt(bg, canvasRect, clientX, clientY, paddingCss) {
    if (!bg || !Array.isArray(bg.props) || !canvasRect || !isFiniteNumber(clientX) || !isFiniteNumber(clientY)) {
      return null;
    }
    const size = bg.canvasSize || { width: 116, height: 36 };
    if (!isFiniteNumber(canvasRect.width) || !isFiniteNumber(canvasRect.height) ||
        canvasRect.width <= 0 || canvasRect.height <= 0) {
      return null;
    }
    const cellW = canvasRect.width / size.width;
    const cellH = canvasRect.height / size.height;
    const logicalX = (clientX - canvasRect.left) / cellW;
    const logicalY = (clientY - canvasRect.top) / cellH;
    const pad = isFiniteNumber(paddingCss) && paddingCss > 0 ? paddingCss / Math.min(cellW, cellH) : 0;
    for (let i = bg.props.length - 1; i >= 0; i--) {
      const prop = bg.props[i];
      if (!prop || prop.clickable === false) continue;
      if (
        logicalX >= prop.x - pad &&
        logicalX <= prop.x + prop.width + pad &&
        logicalY >= prop.y - pad &&
        logicalY <= prop.y + prop.height + pad
      ) {
        return prop;
      }
    }
    return null;
  }

  function requestPropInteraction(bg, ai, propOrId, opts) {
    const o = opts && typeof opts === 'object' ? opts : {};
    if (!bg || !ai || typeof ai !== 'object') return { ok: false, reason: 'bad-arguments' };
    if (!isModeAllowed(o.mode)) return { ok: false, reason: 'mode-blocked' };
    if (o.reducedMotion) return { ok: false, reason: 'reduced-motion' };
    const props = Array.isArray(bg.props) ? bg.props : [];
    const prop = typeof propOrId === 'string'
      ? props.find(function (p) { return p.id === propOrId; })
      : propOrId;
    if (!prop || !Array.isArray(prop.allowedModes) || prop.allowedModes.indexOf(o.mode) === -1) {
      return { ok: false, reason: 'not-found' };
    }
    ai.phase = 'travel';
    ai.targetProp = prop;
    ai.source = o.source === 'user' ? 'user' : o.source === 'auto' ? 'auto' : 'user';
    ai.travelElapsed = 0;
    ai.interactElapsed = 0;
    ai.emote = null;
    ai.lastLine = '';
    if (!isFiniteNumber(ai.cooldownLeft) || ai.cooldownLeft < 0) ai.cooldownLeft = 0;
    return { ok: true, prop: prop };
  }

  /* 兼容两种调用风格：
   *   summonToProp(background, ai, propId, opts)   // 标准
   *   summonToProp(ai, propId, { background, mode, reducedMotion, source }) // 简写
   *   summonToProp({ ai, background, mode, reducedMotion }, propId, opts)   // state 包装
   */
  function summonToProp(a, b, c, d) {
    let bg = null;
    let ai = null;
    let propId = null;
    let opts = {};
    if (a && a.props && b && typeof b === 'object' && typeof b.phase === 'string') {
      bg = a;
      ai = b;
      propId = c;
      opts = d && typeof d === 'object' ? d : {};
    } else if (a && typeof a.phase === 'string') {
      ai = a;
      if (typeof b === 'string') {
        propId = b;
        opts = c && typeof c === 'object' ? c : {};
      } else if (b && typeof b === 'object') {
        propId = b.id || b.propId || null;
        opts = c && typeof c === 'object' ? c : {};
      }
      bg = opts.background || opts.bg || ai.background || null;
      if (opts.mode == null && ai.mode != null) opts.mode = ai.mode;
      if (opts.reducedMotion == null && ai.reducedMotion != null) opts.reducedMotion = ai.reducedMotion;
    } else if (a && a.ai && a.background) {
      ai = a.ai;
      bg = a.background;
      propId = b && typeof b === 'object' ? b.id || b.propId : b;
      opts = c && typeof c === 'object' ? c : {};
      if (opts.mode == null && a.mode != null) opts.mode = a.mode;
      if (opts.reducedMotion == null && a.reducedMotion != null) opts.reducedMotion = a.reducedMotion;
    }
    if (!bg || !ai) return { ok: false, reason: 'bad-arguments' };
    return requestPropInteraction(bg, ai, propId, opts);
  }

  function stepSceneAi(ai, bg, stage, mode, dtSec, opts) {
    const events = [];
    const o = opts && typeof opts === 'object' ? opts : {};
    const rand = typeof o.rng === 'function' ? o.rng : Math.random;
    if (!ai || !stage || typeof stage !== 'object') return events;

    const reduced = o.reducedMotion === true;
    if (reduced || !isModeAllowed(mode) || !bg) {
      if (ai.phase !== 'cooldown' || ai.emote || ai.targetProp) cancelSceneAi(ai);
      return events;
    }
    const dt = isFiniteNumber(dtSec) && dtSec > 0 ? dtSec : 0;
    if (dt <= 0) return events;

    if (ai.emote) {
      ai.emote.left -= dt;
      if (ai.emote.left <= 0) ai.emote = null;
    }

    const wb = bg.walkBounds || { minX: 4, maxX: 88 };

    if (ai.phase === 'travel' && ai.targetProp) {
      const prop = ai.targetProp;
      const standX = clampNumber(prop.standX, wb.minX, wb.maxX);
      ai.travelElapsed += dt;
      const dist = standX - stage.x;
      const speed = ai.source === 'user' ? USER_WALK_SPEED : AUTO_WALK_SPEED;
      if (Math.abs(dist) <= ARRIVE_EPSILON || ai.travelElapsed >= TRAVEL_TIMEOUT_SEC) {
        stage.x = standX;
        stage.facing = prop.facing === -1 ? -1 : 1;
        stage.subState = 'sit';
        ai.phase = 'interact';
        ai.interactElapsed = 0;
        ai.lastPropId = prop.id;
        const dur = isFiniteNumber(prop.durationSec) && prop.durationSec > 0 ? prop.durationSec : 2.5;
        ai.emote = { key: prop.emote || 'note', left: dur, total: dur };
        ai.lastLine = (prop.lines && prop.lines[0]) || '';
        events.push({
          type: 'interactStart',
          prop: prop,
          source: ai.source,
          line: ai.lastLine,
        });
      } else {
        stage.facing = dist > 0 ? 1 : -1;
        const nextX = stage.x + Math.sign(dist) * speed * dt;
        if ((dist > 0 && nextX >= standX) || (dist < 0 && nextX <= standX)) {
          stage.x = standX;
        } else {
          stage.x = clampNumber(nextX, wb.minX, wb.maxX);
        }
        stage.subState = 'walk';
        const time = isFiniteNumber(stage.time) ? stage.time : 0;
        stage.pose = Math.floor(time * 6) % 2 === 0 ? 'walk1' : 'walk2';
      }
      return events;
    }

    if (ai.phase === 'interact' && ai.targetProp) {
      const prop = ai.targetProp;
      const dur = isFiniteNumber(prop.durationSec) && prop.durationSec > 0 ? prop.durationSec : 2.5;
      ai.interactElapsed += dt;
      stage.facing = prop.facing === -1 ? -1 : 1;
      stage.subState = 'sit';
      const poses = Array.isArray(prop.poses) && prop.poses.length ? prop.poses : ['petHappy'];
      const progress = clampNumber(ai.interactElapsed / Math.max(0.5, dur), 0, 1);
      const idx = Math.min(poses.length - 1, Math.floor(progress * poses.length));
      stage.pose = poses[idx];
      if (ai.interactElapsed >= dur) {
        const doneProp = prop;
        ai.phase = 'cooldown';
        ai.targetProp = null;
        ai.source = 'auto';
        ai.travelElapsed = 0;
        ai.interactElapsed = 0;
        ai.cooldownLeft = randomCooldown(rand);
        ai.strollTimer = 2.2;
        stage.subState = 'sit';
        events.push({ type: 'interactEnd', prop: doneProp });
      }
      return events;
    }

    /* cooldown：倒计时 + 自主随机物件选择 + 宽跑道漫步/停坐/转向 */
    ai.phase = 'cooldown';
    ai.cooldownLeft = (isFiniteNumber(ai.cooldownLeft) ? ai.cooldownLeft : 0) - dt;
    const eligible = getEligibleProps(bg, mode);
    if (ai.cooldownLeft <= 0 && eligible.length > 0) {
      const picked = pickRandomProp(bg, ai, mode, rand);
      if (picked) {
        const res = requestPropInteraction(bg, ai, picked, {
          source: 'auto',
          mode: mode,
          reducedMotion: false,
        });
        if (res.ok) {
          events.push({ type: 'autoPick', prop: picked });
          return events;
        }
      }
    }

    if (stage.subState !== 'walk' && stage.subState !== 'sit') {
      stage.subState = 'sit';
    }
    ai.strollTimer = (isFiniteNumber(ai.strollTimer) ? ai.strollTimer : 2.2) - dt;
    if (ai.strollTimer <= 0) {
      const wasWalking = stage.subState === 'walk';
      stage.subState = wasWalking ? 'sit' : 'walk';
      const r = rand();
      const roll = isFiniteNumber(r) ? clampNumber(r, 0, 0.999999) : 0;
      ai.strollTimer = wasWalking
        ? 1.6 + roll * 1.8
        : 2.4 + roll * 2.8;
      if (stage.subState === 'walk' && roll < 0.48) {
        stage.facing = stage.facing === -1 ? 1 : -1;
      }
    }

    const currentX = isFiniteNumber(stage.x) ? stage.x : wb.minX;
    if (stage.subState === 'walk') {
      const walkSpeed = mode === 'shortBreak' ? 20 : 15;
      const facing = stage.facing === -1 ? -1 : 1;
      let nextX = currentX + facing * walkSpeed * dt;
      if (nextX <= wb.minX) {
        nextX = wb.minX;
        stage.facing = 1;
      } else if (nextX >= wb.maxX) {
        nextX = wb.maxX;
        stage.facing = -1;
      } else {
        stage.facing = facing;
      }
      stage.x = nextX;
      const time = isFiniteNumber(stage.time) ? stage.time : 0;
      stage.pose = Math.floor(time * 6) % 2 === 0 ? 'walk1' : 'walk2';
    } else {
      stage.x = clampNumber(currentX, wb.minX, wb.maxX);
      if (stage.facing !== -1) stage.facing = 1;
      const time = isFiniteNumber(stage.time) ? stage.time : 0;
      stage.pose = time % 3.2 > 3.05 ? 'sitBlink' : 'sit';
    }
    return events;
  }

  function getPropAnim(ai) {
    if (!ai || ai.phase !== 'interact' || !ai.targetProp) return null;
    const prop = ai.targetProp;
    const duration = isFiniteNumber(prop.durationSec) && prop.durationSec > 0 ? prop.durationSec : 2.5;
    const elapsed = isFiniteNumber(ai.interactElapsed) ? ai.interactElapsed : 0;
    return {
      propId: prop.id,
      kind: prop.propAnimKind,
      elapsed: elapsed,
      duration: duration,
      progress: clampNumber(elapsed / duration, 0, 1),
    };
  }

  function getEmote(ai) {
    if (!ai || !ai.emote || !(ai.emote.left > 0)) return null;
    return ai.emote;
  }

  return Object.freeze({
    SCENE_AI_VERSION: SCENE_AI_VERSION,
    AUTO_COOLDOWN_MIN: AUTO_COOLDOWN_MIN,
    AUTO_COOLDOWN_MAX: AUTO_COOLDOWN_MAX,
    TRAVEL_TIMEOUT_SEC: TRAVEL_TIMEOUT_SEC,
    ALLOWED_MODES: ALLOWED_MODES,
    createSceneAiState: createSceneAiState,
    resetSceneAi: resetSceneAi,
    isModeAllowed: isModeAllowed,
    getEligibleProps: getEligibleProps,
    pickRandomProp: pickRandomProp,
    findPropAt: findPropAt,
    requestPropInteraction: requestPropInteraction,
    summonToProp: summonToProp,
    stepSceneAi: stepSceneAi,
    cancelSceneAi: cancelSceneAi,
    getPropAnim: getPropAnim,
    getEmote: getEmote,
    randomCooldown: randomCooldown,
  });
});
