(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.PomodoroBondView = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const Core = (function () {
    if (typeof globalThis !== 'undefined' && globalThis.PomodoroBondCore) {
      return globalThis.PomodoroBondCore;
    }
    if (typeof require === 'function') {
      try {
        return require('./bond-core.js');
      } catch (error) {
        return null;
      }
    }
    return null;
  })();

  const Storage = (function () {
    if (typeof globalThis !== 'undefined' && globalThis.PomodoroBondStorage) {
      return globalThis.PomodoroBondStorage;
    }
    if (typeof require === 'function') {
      try {
        return require('./bond-storage.js');
      } catch (error) {
        return null;
      }
    }
    return null;
  })();

  const PetView = (function () {
    if (typeof globalThis !== 'undefined' && globalThis.PomodoroPetView) {
      return globalThis.PomodoroPetView;
    }
    if (typeof require === 'function') {
      try {
        return require('./pet-view.js');
      } catch (error) {
        return null;
      }
    }
    return null;
  })();

  const AudioFx = (function () {
    if (typeof globalThis !== 'undefined' && globalThis.PomodoroAudio) {
      return globalThis.PomodoroAudio;
    }
    if (typeof require === 'function') {
      try {
        return require('./audio.js');
      } catch (error) {
        return null;
      }
    }
    return null;
  })();

  const Pixels = (function () {
    if (typeof globalThis !== 'undefined' && globalThis.PomodoroPetPixels) {
      return globalThis.PomodoroPetPixels;
    }
    if (typeof require === 'function') {
      try {
        return require('./pet-pixels.js');
      } catch (error) {
        return null;
      }
    }
    return null;
  })();

  const FEED_LEVELUP_DELAY_MS = 1680;
  const FOCUS_CHEER_DELAY_MS = 450;
  const FOCUS_LEVELUP_DELAY_MS = 900;
  const FLOAT_TIP_DURATION_MS = 1650;
  const BADGE_BOUNCE_MS = 950;
  const FOCUS_SAY_DURATION_MS = 3400;
  const LEVELUP_SAY_DURATION_MS = 3600;
  const PET_SAY_DURATION_MS = 2800;
  const FEED_REACTION_DURATION_MS = 1680;
  const SPECIAL_EAT_DURATION_MS = 1600;
  const SPECIAL_SAY_DURATION_MS = 3400;
  const FEED_FLY_DURATION_MS = 280;
  const FEED_HANDOFF_MS = 280;
  const CEREMONY_AUTO_HIDE_MS = 4200;
  const NUMBER_ROLL_DURATION_MS = 320;
  const PROGRESS_SHIMMER_MS = 720;
  const MAX_FX_HEART_NODES = 12;

  function buildViewSnapshot(state, speciesId, fallbackSpecies, nowMs) {
    if (!Core) {
      return null;
    }
    const safe = Core.normalizeState(state);
    const candidate = Core.isValidPetId(speciesId)
      ? speciesId
      : Core.isValidPetId(fallbackSpecies)
        ? fallbackSpecies
        : Core.DEFAULT_PET_ID;
    const bucket = Core.getPetBucket(safe, candidate);
    const level = Core.getLevelForAffection(bucket.affection);
    const progress = Core.getProgress(bucket.affection);
    const modifiers = Core.getModifiers(level.index);
    return {
      species: candidate,
      activePetId: safe.activePetId,
      affection: bucket.affection,
      affectionText: progress.text,
      progress: progress,
      treats: safe.treats,
      treatName: Core.getTreatName(candidate),
      treatId: Core.getTreatId(candidate),
      fedCount: bucket.fedCount,
      focusCompletedCount: bucket.focusCompletedCount,
      level: level,
      levelIndex: level.index,
      levelName: level.name,
      badgeText: Core.getLevelBadgeText(level.index),
      modifiers: modifiers,
      unlockedBehaviors: Core.getUnlockedBehaviors(level.index),
      levelPerks: Core.getLevelPerks(level.index, candidate),
      cooldownRemainingMs: Core.getCooldownRemaining(safe, nowMs),
    };
  }

  /* ======================================================================
     无 DOM 环境（Node 冒烟 / 单测）：提供纯核心语义的只读安全实现
     ====================================================================== */

  if (!Core || typeof document === 'undefined') {
    let nodeState = Core ? Core.createDefaultState() : null;
    const nodeSpecies = Core ? Core.DEFAULT_PET_ID : 'cat';
    return {
      onFocusCompleted: function (payload) {
        if (!Core || !nodeState) {
          return { ok: false, reason: 'unavailable', state: nodeState };
        }
        const event = payload && typeof payload === 'object' ? payload : {};
        const result = Core.applyFocusCompletion(nodeState, {
          mode: event.mode,
          token: event.token,
          atMs: event.atMs,
        });
        if (result.ok) {
          nodeState = result.state;
        }
        return result;
      },
      feedSpecialTreat: function () {
        return { ok: false, reason: 'unavailable', state: Core ? nodeState : null };
      },
      getView: function (speciesId) {
        if (!Core || !nodeState) {
          return null;
        }
        return buildViewSnapshot(nodeState, speciesId, nodeSpecies, 0);
      },
      feed: function (options) {
        return {
          ok: false,
          reason: 'unavailable',
          levelUp: false,
          leveledUp: false,
          treatId: null,
          treatName: '',
          line: null,
          result: null,
        };
      },
    };
  }

  /* ======================================================================
     物种专属零食迷你 SVG（14×14，无 defs/id，纯内联）
     ====================================================================== */

  function buildTreatIconMarkup(speciesId) {
    const open =
      '<svg class="bond-treat-svg" viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">';
    const close = '</svg>';
    if (speciesId === 'dog') {
      return (
        open +
        '<rect x="6.6" y="9.2" width="10.8" height="5.6" rx="2.8" fill="#E8C693" stroke="#9C7444" stroke-width="1.4"/>' +
        '<circle cx="6.2" cy="9.8" r="2.6" fill="#E8C693" stroke="#9C7444" stroke-width="1.3"/>' +
        '<circle cx="6.2" cy="14.2" r="2.6" fill="#E8C693" stroke="#9C7444" stroke-width="1.3"/>' +
        '<circle cx="17.8" cy="9.8" r="2.6" fill="#E8C693" stroke="#9C7444" stroke-width="1.3"/>' +
        '<circle cx="17.8" cy="14.2" r="2.6" fill="#E8C693" stroke="#9C7444" stroke-width="1.3"/>' +
        '<rect x="7.6" y="10.1" width="8.8" height="3.8" rx="1.9" fill="#E8C693"/>' +
        '<circle cx="10" cy="11.4" r="0.8" fill="#B98C5A"/>' +
        '<circle cx="12.6" cy="12.4" r="0.8" fill="#B98C5A"/>' +
        '<circle cx="15" cy="11.2" r="0.8" fill="#B98C5A"/>' +
        close
      );
    }
    if (speciesId === 'redPanda') {
      return (
        open +
        '<path d="M8 19.5 C8 13 10 8.4 13 4.5 C16 8.4 18 13 18 19.5 Z" fill="#85B36E" stroke="#5E854C" stroke-width="1.5" stroke-linejoin="round"/>' +
        '<path d="M13 5.6 C11.7 9.4 11.3 14 11.7 19.5 M13 5.6 C14.3 9.4 14.7 14 14.3 19.5" stroke="#C7DE9F" stroke-width="1.2" stroke-linecap="round"/>' +
        '<path d="M8 19.5 h10 v1.9 a1.2 1.2 0 0 1 -1.2 1.2 h-7.6 a1.2 1.2 0 0 1 -1.2 -1.2 Z" fill="#B08962" stroke="#7E5F42" stroke-width="1.3"/>' +
        close
      );
    }
    if (speciesId === 'penguin') {
      return (
        open +
        '<path d="M5 12 C8 7.7 14.4 7.7 18 12 C14.4 16.3 8 16.3 5 12 Z" fill="#9EC2D9" stroke="#5D7F99" stroke-width="1.5" stroke-linejoin="round"/>' +
        '<path d="M5 12 L2 8.7 L3.2 12 L2 15.3 Z" fill="#9EC2D9" stroke="#5D7F99" stroke-width="1.3" stroke-linejoin="round"/>' +
        '<path d="M6.8 13.4 C10 14.7 13.6 14.7 16.6 12.8 C13.9 16.1 9.4 15.9 6.8 13.4 Z" fill="#E8F4FF"/>' +
        '<circle cx="15" cy="10.8" r="1" fill="#2F4658"/>' +
        close
      );
    }
    return (
      open +
      '<path d="M4.5 12 C7.4 7.6 14.2 7.6 18 12 C14.2 16.4 7.4 16.4 4.5 12 Z" fill="#D8B48A" stroke="#8E6A47" stroke-width="1.5" stroke-linejoin="round"/>' +
      '<path d="M4.5 12 L1.7 8.7 L2.9 12 L1.7 15.3 Z" fill="#D8B48A" stroke="#8E6A47" stroke-width="1.3" stroke-linejoin="round"/>' +
      '<path d="M8.2 10.2l1.5 1.8-1.5 1.8M11.8 9.9l1.5 2.1-1.5 2.1" stroke="#FFF3E0" stroke-width="1.2" stroke-linecap="round"/>' +
      '<circle cx="15.4" cy="10.4" r="1" fill="#5A412E"/>' +
      close
    );
  }

  /* ======================================================================
     运行态与 DOM 引用
     ====================================================================== */

  let initialized = false;
  let storage = null;
  let panelEl = null;
  let badgeEl = null;
  let progressEl = null;
  let progressFillEl = null;
  let affectionTextEl = null;
  let treatCountEl = null;
  let treatIconEl = null;
  let treatNumEl = null;
  let treatFullEl = null;
  let feedBtn = null;
  let floatTipEl = null;
  let srStatusEl = null;
  let zoneEl = null;
  let canvasEl = null;
  let fxLayerEl = null;
  let ceremonyEl = null;
  let ceremonyAvatarEl = null;
  let ceremonyTitleEl = null;
  let ceremonyUnlocksEl = null;
  let ceremonyCloseEl = null;

  let bondState = Core.createDefaultState();
  let currentSpecies = Core.DEFAULT_PET_ID;

  let cooldownTimer = null;
  let levelUpTimer = null;
  let focusCheerTimer = null;
  let focusLevelUpTimer = null;
  let floatTipTimer = null;
  let badgeTimer = null;
  let feedComboState = { count: 0, lastAt: 0 };
  let pendingFeedHeartCount = 0;
  let pendingHeartTimer = null;
  let activeFxHeartNodes = 0;
  let shakeTimer = null;
  let treatPopTimer = null;
  let pendingSpecialFeed = null;
  let pendingSpecialFeedTimer = null;
  let specialFxTagEl = null;
  let specialFxTagTimer = null;
  let progressTimers = [];
  let progressAnimSeq = 0;
  let progressAnimLock = false;
  let progressLockTimer = null;
  let numberAnimSeq = 0;
  let numberAnimating = false;
  let numberClassTimer = null;
  let ceremonyOpen = false;
  let ceremonyHovered = false;
  let ceremonyFocused = false;
  let ceremonyRemainingMs = 0;
  let ceremonyStartedAt = 0;
  let ceremonyTimer = null;

  function resolveStorage() {
    try {
      return window.localStorage;
    } catch (error) {
      return null;
    }
  }

  function isSoundOnFromToggle() {
    const btn = document.getElementById('sound-toggle-btn');
    if (!btn) {
      return true;
    }
    return !btn.classList.contains('is-muted');
  }

  function isActivationKey(event) {
    if (!event) return false;
    if (event.ctrlKey || event.metaKey || event.altKey) return false;
    const key = event.key;
    return key === ' ' || key === 'Spacebar' || key === 'Enter' || event.code === 'Space';
  }

  function isReducedMotionNow() {
    try {
      return (
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
      );
    } catch (error) {
      return false;
    }
  }

  function buildTreatPixelSvg(treatId, widthPx) {
    const fallbackId = Pixels && Pixels.TREAT_BY_SPECIES ? Pixels.TREAT_BY_SPECIES[currentSpecies] : 'driedFish';
    const treat =
      Pixels && Pixels.TREATS
        ? (Pixels.getTreat && Pixels.getTreat(treatId)) ||
          Pixels.TREATS[treatId] ||
          Pixels.TREATS[fallbackId] ||
          Pixels.TREATS.driedFish
        : null;
    if (!treat) return '';
    const width = widthPx || 28;
    const height = Math.round(width * 0.8);
    const rects = [];
    for (let y = 0; y < treat.grid.length; y++) {
      const row = treat.grid[y];
      for (let x = 0; x < row.length; x++) {
        const ch = row[x];
        if (ch === '.' || !treat.palette[ch]) continue;
        rects.push(
          '<rect x="' + x + '" y="' + y + '" width="1" height="1" fill="' + treat.palette[ch] + '"/>'
        );
      }
    }
    return (
      '<svg width="' +
      width +
      '" height="' +
      height +
      '" viewBox="0 0 10 8" shape-rendering="crispEdges" aria-hidden="true" focusable="false" style="display:block;image-rendering:pixelated;">' +
      rects.join('') +
      '</svg>'
    );
  }

  function ensureFeedbackLayers() {
    if (typeof document === 'undefined' || !panelEl) return;
    zoneEl =
      document.getElementById('pet-companion-zone') ||
      (panelEl.parentElement && panelEl.parentElement.classList.contains('pet-companion-zone')
        ? panelEl.parentElement
        : null);
    canvasEl = document.getElementById('pet-pixel-canvas');
    if (!zoneEl) return;

    fxLayerEl = document.getElementById('pet-fx-layer');
    if (!fxLayerEl) {
      fxLayerEl = document.createElement('div');
      fxLayerEl.className = 'pet-fx-layer';
      fxLayerEl.id = 'pet-fx-layer';
      fxLayerEl.setAttribute('data-testid', 'pet-fx-layer');
      fxLayerEl.setAttribute('aria-hidden', 'true');
      zoneEl.insertBefore(fxLayerEl, zoneEl.firstChild);
    }

    ceremonyEl = document.getElementById('levelup-ceremony');
    if (!ceremonyEl) {
      ceremonyEl = document.createElement('div');
      ceremonyEl.className = 'levelup-ceremony';
      ceremonyEl.id = 'levelup-ceremony';
      ceremonyEl.setAttribute('data-testid', 'levelup-ceremony');
      ceremonyEl.setAttribute('role', 'status');
      ceremonyEl.setAttribute('aria-live', 'polite');
      ceremonyEl.innerHTML =
        '<div class="ceremony-card">' +
        '<div class="ceremony-avatar" id="ceremony-avatar" aria-hidden="true"></div>' +
        '<div class="ceremony-body">' +
        '<div class="ceremony-title" id="ceremony-title"></div>' +
        '<div class="ceremony-unlocks" id="ceremony-unlocks" data-testid="ceremony-unlocks"></div>' +
        '</div>' +
        '<button type="button" class="ceremony-close" id="ceremony-close" data-testid="ceremony-close" aria-label="关闭升级提示">×</button>' +
        '</div>';
      if (panelEl.parentElement === zoneEl) {
        panelEl.parentElement.insertBefore(ceremonyEl, panelEl);
      } else {
        zoneEl.insertBefore(ceremonyEl, panelEl);
      }
    }
    ceremonyAvatarEl = document.getElementById('ceremony-avatar');
    ceremonyTitleEl = document.getElementById('ceremony-title');
    ceremonyUnlocksEl = document.getElementById('ceremony-unlocks');
    ceremonyCloseEl = document.getElementById('ceremony-close');
    if (ceremonyEl && !ceremonyEl.classList.contains('is-open')) {
      ceremonyEl.setAttribute('aria-hidden', 'true');
      if (ceremonyCloseEl) ceremonyCloseEl.tabIndex = -1;
    }

    if (ceremonyCloseEl) {
      ceremonyCloseEl.addEventListener('click', function () {
        closeCeremony();
      });
      ceremonyCloseEl.addEventListener('keydown', handleCeremonyCloseKeyDown);
    }
    if (ceremonyEl) {
      ceremonyEl.addEventListener('mouseenter', function () {
        ceremonyHovered = true;
        pauseCeremonyTimer();
      });
      ceremonyEl.addEventListener('mouseleave', function () {
        ceremonyHovered = false;
        resumeCeremonyTimer();
      });
      ceremonyEl.addEventListener('focusin', function () {
        ceremonyFocused = true;
        pauseCeremonyTimer();
      });
      ceremonyEl.addEventListener('focusout', function (event) {
        const next = event && event.relatedTarget;
        if (next && ceremonyEl.contains(next)) return;
        ceremonyFocused = false;
        resumeCeremonyTimer();
      });
    }
  }

  function handleCeremonyCloseKeyDown(event) {
    if (!event) return;
    const key = event.key;
    if (key === ' ' || key === 'Spacebar' || key === 'Enter' || event.code === 'Space') {
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) closeCeremony();
      return;
    }
    if (key === 'Escape' || key === 'Esc') {
      event.preventDefault();
      event.stopPropagation();
      closeCeremony();
    }
  }

  function handleCeremonyDocumentKeyDown(event) {
    if (!ceremonyOpen || !ceremonyEl) return;
    if (event.key === 'Escape' || event.key === 'Esc') {
      event.preventDefault();
      event.stopPropagation();
      closeCeremony();
    }
  }

  function scheduleCeremonyTimer() {
    if (ceremonyTimer) {
      window.clearTimeout(ceremonyTimer);
      ceremonyTimer = null;
    }
    if (!ceremonyOpen) return;
    ceremonyStartedAt = Date.now();
    ceremonyTimer = window.setTimeout(function () {
      ceremonyTimer = null;
      if (ceremonyOpen) closeCeremony();
    }, Math.max(0, ceremonyRemainingMs));
  }

  function pauseCeremonyTimer() {
    if (!ceremonyOpen || ceremonyEl === null) return;
    if (ceremonyTimer !== null) {
      window.clearTimeout(ceremonyTimer);
      ceremonyTimer = null;
    }
    const elapsed = Math.max(0, Date.now() - ceremonyStartedAt);
    ceremonyRemainingMs = Math.max(0, ceremonyRemainingMs - elapsed);
  }

  function resumeCeremonyTimer() {
    if (!ceremonyOpen || ceremonyTimer !== null) return;
    if (ceremonyHovered || ceremonyFocused) return;
    if (ceremonyRemainingMs <= 0) {
      closeCeremony();
      return;
    }
    scheduleCeremonyTimer();
  }

  function closeCeremony() {
    ceremonyOpen = false;
    ceremonyRemainingMs = 0;
    if (ceremonyTimer) {
      window.clearTimeout(ceremonyTimer);
      ceremonyTimer = null;
    }
    if (ceremonyEl) {
      ceremonyEl.classList.remove('is-open');
      ceremonyEl.setAttribute('aria-hidden', 'true');
    }
    if (ceremonyCloseEl) {
      ceremonyCloseEl.tabIndex = -1;
      if (typeof document !== 'undefined' && document.activeElement === ceremonyCloseEl) {
        ceremonyCloseEl.blur();
      }
    }
  }

  function openLevelUpCeremony(prevIndex, newIndex, speciesId) {
    if (!ceremonyEl || !Core) return null;
    const summary = Core.getLevelUnlockSummary(prevIndex, newIndex, speciesId || currentSpecies);
    if (!summary || !summary.unlocked) return summary;
    const species = Core.isValidPetId(speciesId) ? speciesId : currentSpecies;
    if (ceremonyAvatarEl) {
      ceremonyAvatarEl.innerHTML =
        Pixels && typeof Pixels.buildMiniPixelSvg === 'function'
          ? Pixels.buildMiniPixelSvg(species, 'pet-mini-svg')
          : '';
    }
    if (ceremonyTitleEl) {
      ceremonyTitleEl.textContent = summary.title;
    }
    if (ceremonyUnlocksEl) {
      ceremonyUnlocksEl.innerHTML = '';
      summary.tags.forEach(function (tag, index) {
        const span = document.createElement('span');
        span.className = 'unlock-tag' + (index === 0 ? ' is-accent' : '');
        span.textContent = tag;
        ceremonyUnlocksEl.appendChild(span);
      });
      /* V2 独立亲密解锁层：不改 bond-core.LEVEL_PERKS，仪式后追加展示 */
      const playCore =
        typeof globalThis !== 'undefined' ? globalThis.PomodoroPetPlay : null;
      if (playCore && typeof playCore.getIntimacyUnlocks === 'function') {
        try {
          const intimacy = playCore.getIntimacyUnlocks(summary.newIndex);
          (intimacy.tags || []).forEach(function (tag) {
            const span = document.createElement('span');
            span.className = 'unlock-tag is-intimacy';
            span.textContent = tag;
            ceremonyUnlocksEl.appendChild(span);
          });
        } catch (error) {
          /* V2 解锁标签追加失败不影响既有仪式 */
        }
      }
    }
    ceremonyHovered = false;
    ceremonyFocused = false;
    ceremonyOpen = true;
    ceremonyRemainingMs = CEREMONY_AUTO_HIDE_MS;
    ceremonyEl.classList.add('is-open');
    ceremonyEl.setAttribute('aria-hidden', 'false');
    if (ceremonyCloseEl) ceremonyCloseEl.tabIndex = 0;
    ceremonyEl.dataset.levelIndex = String(summary.newIndex);
    ceremonyEl.dataset.level = String(summary.newIndex);
    scheduleCeremonyTimer();
    return summary;
  }

  /* ======================================================================
     跨区飞零食 / DOM 像素爱心弧线 / 数字滚动 / 进度条仪式动画
     ====================================================================== */

  function launchFlyingTreat(landX, stageInfo, options) {
    const opt = options && typeof options === 'object' ? options : {};
    const customSourceRect =
      opt.sourceRect && typeof opt.sourceRect === 'object'
        ? {
            left: opt.sourceRect.left,
            top: opt.sourceRect.top,
            width: opt.sourceRect.width,
            height: opt.sourceRect.height,
          }
        : null;
    if (isReducedMotionNow() || !fxLayerEl || !canvasEl || !zoneEl) return;
    if (!customSourceRect && !feedBtn) return;
    if (typeof landX !== 'number' || !isFinite(landX)) return;
    const logicalWidth =
      stageInfo && typeof stageInfo.logicalWidth === 'number' && stageInfo.logicalWidth > 0
        ? stageInfo.logicalWidth
        : 120;
    const stageOffset =
      stageInfo && typeof stageInfo.stageOffset === 'number' ? stageInfo.stageOffset : 0;
    const deskTopY = Pixels && Pixels.DESK_TOP_Y ? Pixels.DESK_TOP_Y : 28;
    const logicalHeight = Pixels && Pixels.STAGE_LOGICAL_HEIGHT ? Pixels.STAGE_LOGICAL_HEIGHT : 36;
    const zRect = zoneEl.getBoundingClientRect();
    const bRect = customSourceRect || feedBtn.getBoundingClientRect();
    const cRect = canvasEl.getBoundingClientRect();
    const sx = bRect.left + bRect.width * 0.5 - zRect.left - 14;
    const sy = bRect.top + bRect.height * 0.4 - zRect.top - 10;
    const ratioX = (landX + stageOffset + 5) / logicalWidth;
    const ex = cRect.left - zRect.left + cRect.width * ratioX - 14;
    const ey = cRect.top - zRect.top + cRect.height * ((deskTopY - 5) / logicalHeight) - 10;
    const cx = (sx + ex) * 0.5 + 16;
    const cy = Math.min(sy, ey) - 54;
    const treatId =
      typeof opt.treatId === 'string' && Pixels && typeof Pixels.getTreat === 'function' && Pixels.getTreat(opt.treatId)
        ? opt.treatId
        : Core.getTreatId(currentSpecies);
    const widthPx = typeof opt.widthPx === 'number' && opt.widthPx > 0 ? opt.widthPx : 28;

    const el = document.createElement('div');
    el.className = 'pet-fly-treat';
    el.style.cssText =
      'position:absolute;left:0;top:0;will-change:transform,opacity;pointer-events:none;';
    el.innerHTML = buildTreatPixelSvg(treatId, widthPx);
    fxLayerEl.appendChild(el);

    const start = performance.now();
    const dur = FEED_FLY_DURATION_MS;
    function frame(now) {
      const t = Math.min(1, (now - start) / dur);
      const inv = 1 - t;
      const x = inv * inv * sx + 2 * inv * t * cx + t * t * ex;
      const y = inv * inv * sy + 2 * inv * t * cy + t * t * ey;
      const rot = -18 + t * 38;
      const scale = 1.05 - Math.abs(t - 0.5) * 0.18;
      el.style.transform =
        'translate(' +
        x.toFixed(1) +
        'px, ' +
        y.toFixed(1) +
        'px) rotate(' +
        rot.toFixed(1) +
        'deg) scale(' +
        scale.toFixed(2) +
        ')';
      if (t < 1) {
        window.requestAnimationFrame(frame);
      } else {
        el.remove();
      }
    }
    window.requestAnimationFrame(frame);
  }

  function getPetStageInfo() {
    if (PetView && typeof PetView.getStageInfo === 'function') {
      try {
        return PetView.getStageInfo();
      } catch (error) {
        return null;
      }
    }
    return null;
  }

  function launchPixelHeartsToHud(count, palette) {
    if (isReducedMotionNow() || !fxLayerEl || !zoneEl || !canvasEl || !progressEl) return;
    const requested = Math.max(1, Math.min(5, Math.floor(count || 3)));
    const allowed = Math.max(0, Math.min(requested, MAX_FX_HEART_NODES - activeFxHeartNodes));
    if (allowed <= 0) return;
    const zRect = zoneEl.getBoundingClientRect();
    const cRect = canvasEl.getBoundingClientRect();
    const pRect = progressEl.getBoundingClientRect();
    const info = getPetStageInfo();
    let petLogicalX;
    let logicalWidth = 120;
    let stageOffset = 0;
    if (info && typeof info.stageX === 'number' && info.logicalWidth > 0) {
      petLogicalX = info.stageX + (info.stageOffset || 0) + 12;
      logicalWidth = info.logicalWidth;
      stageOffset = info.stageOffset || 0;
    } else {
      petLogicalX = logicalWidth * 0.45;
    }
    const petRatio = Math.max(0, Math.min(1, (petLogicalX + 0) / logicalWidth));
    void stageOffset;
    const sx = cRect.left - zRect.left + cRect.width * petRatio;
    const sy = cRect.top - zRect.top + cRect.height * 0.38;
    const ex = pRect.left - zRect.left + pRect.width * 0.55;
    const ey = pRect.top - zRect.top + pRect.height * 0.5;
    function makeHeartSvg(fillColor, highlightColor) {
      return (
        '<svg width="14" height="12" viewBox="0 0 7 6" shape-rendering="crispEdges" aria-hidden="true" focusable="false">' +
        '<rect x="1" y="0" width="2" height="1" fill="#5A392B"/>' +
        '<rect x="4" y="0" width="2" height="1" fill="#5A392B"/>' +
        '<rect x="0" y="1" width="1" height="2" fill="#5A392B"/>' +
        '<rect x="6" y="1" width="1" height="2" fill="#5A392B"/>' +
        '<rect x="1" y="1" width="5" height="2" fill="' +
        fillColor +
        '"/>' +
        '<rect x="1" y="1" width="1" height="1" fill="' +
        highlightColor +
        '"/>' +
        '<rect x="1" y="3" width="5" height="1" fill="' +
        fillColor +
        '"/>' +
        '<rect x="2" y="4" width="3" height="1" fill="' +
        fillColor +
        '"/>' +
        '<rect x="3" y="5" width="1" height="1" fill="#5A392B"/>' +
        '</svg>'
      );
    }

    for (let i = 0; i < allowed; i++) {
      const colorSpec = Array.isArray(palette) && palette.length ? palette[i % palette.length] : null;
      let fillColor = '#E86161';
      let highlightColor = '#FFAEAE';
      if (typeof colorSpec === 'string') {
        fillColor = colorSpec;
      } else if (colorSpec && typeof colorSpec === 'object') {
        if (typeof colorSpec.fill === 'string') fillColor = colorSpec.fill;
        if (typeof colorSpec.highlight === 'string') highlightColor = colorSpec.highlight;
      }
      const el = document.createElement('div');
      el.className = 'pet-fly-heart';
      el.style.cssText =
        'position:absolute;left:0;top:0;will-change:transform,opacity;pointer-events:none;';
      el.innerHTML = makeHeartSvg(fillColor, highlightColor);
      fxLayerEl.appendChild(el);
      activeFxHeartNodes += 1;
      const delay = i * 75;
      const jx = (i - (allowed - 1) / 2) * 18;
      const dur = 640 + i * 40;
      const start = performance.now() + delay;
      let removed = false;
      function tick(now) {
        if (now < start) {
          el.style.opacity = '0';
          window.requestAnimationFrame(tick);
          return;
        }
        const t = Math.min(1, (now - start) / dur);
        const ease = 1 - Math.pow(1 - t, 2.2);
        const inv = 1 - ease;
        const cx = sx + jx * 1.4;
        const cy = Math.min(sy, ey) - 24 - i * 6;
        const x = inv * inv * (sx + jx * 0.4) + 2 * inv * ease * cx + ease * ease * (ex + jx * 0.25);
        const y = inv * inv * sy + 2 * inv * ease * cy + ease * ease * ey;
        el.style.opacity = t > 0.8 ? String(Math.max(0, (1 - t) * 5)) : '1';
        el.style.transform =
          'translate(' +
          x.toFixed(1) +
          'px, ' +
          y.toFixed(1) +
          'px) scale(' +
          (0.9 + Math.sin(t * Math.PI) * 0.35).toFixed(2) +
          ')';
        if (t < 1) {
          window.requestAnimationFrame(tick);
        } else if (!removed) {
          removed = true;
          el.remove();
          activeFxHeartNodes = Math.max(0, activeFxHeartNodes - 1);
        }
      }
      window.requestAnimationFrame(tick);
    }
    const pulseTimer = window.setTimeout(function () {
      pulseProgressGain();
    }, 480);
    progressTimers.push(pulseTimer);
  }

  function clearFxFlightNodes() {
    if (fxLayerEl) {
      while (fxLayerEl.firstChild) fxLayerEl.removeChild(fxLayerEl.firstChild);
    }
    activeFxHeartNodes = 0;
    pendingFeedHeartCount = 0;
    if (pendingHeartTimer) {
      window.clearTimeout(pendingHeartTimer);
      pendingHeartTimer = null;
    }
  }

  function cancelProgressAnimation() {
    progressAnimSeq += 1;
    progressTimers.forEach(function (timer) {
      window.clearTimeout(timer);
    });
    progressTimers = [];
    if (progressLockTimer) {
      window.clearTimeout(progressLockTimer);
      progressLockTimer = null;
    }
    progressAnimLock = false;
    if (progressEl) {
      progressEl.classList.remove('is-gaining', 'is-level-burst');
    }
    if (progressFillEl) {
      progressFillEl.style.transition = '';
    }
  }

  function setProgressWidth(percent) {
    if (!progressFillEl) return;
    progressFillEl.style.width = Math.max(0, Math.min(100, percent)) + '%';
  }

  function pulseProgressGain() {
    if (!progressEl || isReducedMotionNow()) return;
    if (progressEl.classList.contains('is-level-burst')) return;
    progressEl.classList.remove('is-gaining');
    void progressEl.offsetWidth;
    progressEl.classList.add('is-gaining');
    const timer = window.setTimeout(function () {
      if (progressEl) progressEl.classList.remove('is-gaining');
    }, PROGRESS_SHIMMER_MS);
    progressTimers.push(timer);
  }

  function animateProgressGain(beforeAff, afterAff, leveledUp) {
    if (!progressEl || !progressFillEl) return;
    const nextProg = Core.getProgress(afterAff);
    cancelProgressAnimation();
    progressEl.classList.toggle('is-max', nextProg.isMax);
    progressEl.setAttribute('aria-valuemin', '0');
    progressEl.setAttribute('aria-valuemax', String(nextProg.max));
    progressEl.setAttribute('aria-valuenow', String(nextProg.current));
    progressEl.setAttribute(
      'aria-valuetext',
      nextProg.isMax
        ? '好感度已满 ' + nextProg.text
        : '当前好感 ' + nextProg.current + '，下一等级 ' + nextProg.max
    );

    if (isReducedMotionNow()) {
      progressFillEl.style.transition = '';
      setProgressWidth(nextProg.percent);
      return;
    }
    if (!leveledUp) {
      progressFillEl.style.transition = '';
      setProgressWidth(nextProg.percent);
      pulseProgressGain();
      return;
    }

    /* 跨级两段仪式：260ms 冲满 100% → 320ms 金色停顿 → 360ms 重置进新档 */
    const seq = ++progressAnimSeq;
    progressAnimLock = true;
    progressEl.classList.remove('is-gaining');
    progressEl.classList.add('is-level-burst');
    progressFillEl.style.transition = 'width 260ms cubic-bezier(0.16, 1, 0.3, 1)';
    setProgressWidth(100);
    const holdTimer = window.setTimeout(function () {
      if (seq !== progressAnimSeq) return;
      if (nextProg.isMax) {
        progressEl.classList.remove('is-level-burst');
        progressAnimLock = false;
        return;
      }
      progressFillEl.style.transition = 'none';
      setProgressWidth(0);
      void progressFillEl.offsetWidth;
      progressFillEl.style.transition = 'width 360ms cubic-bezier(0.16, 1, 0.3, 1)';
      setProgressWidth(nextProg.percent);
      const doneTimer = window.setTimeout(function () {
        if (seq !== progressAnimSeq) return;
        progressEl.classList.remove('is-level-burst');
        progressAnimLock = false;
      }, 400);
      progressTimers.push(doneTimer);
    }, 580);
    progressTimers.push(holdTimer);
  }

  function updateAffectionTextForRoll(fromVal, toVal, cur) {
    if (!affectionTextEl) return;
    const beforeProg = Core.getProgress(fromVal);
    const afterProg = Core.getProgress(toVal);
    if (toVal >= Core.MAX_AFFECTION || afterProg.isMax) {
      affectionTextEl.textContent = afterProg.isMax ? cur >= afterProg.max ? afterProg.text : cur + '/' + beforeProg.max : afterProg.text;
      return;
    }
    if (afterProg.levelIndex > beforeProg.levelIndex) {
      if (cur <= beforeProg.max) {
        affectionTextEl.textContent = cur + '/' + beforeProg.max;
      } else {
        affectionTextEl.textContent = cur + '/' + afterProg.max;
      }
      return;
    }
    affectionTextEl.textContent = cur + '/' + afterProg.max;
  }

  function animateAffectionNumber(fromVal, toVal, leveledUp) {
    if (!affectionTextEl) return;
    const finalProg = Core.getProgress(toVal);
    numberAnimSeq += 1;
    const seq = numberAnimSeq;
    numberAnimating = false;
    if (numberClassTimer) {
      window.clearTimeout(numberClassTimer);
      numberClassTimer = null;
    }
    affectionTextEl.classList.remove('is-ticking');
    if (isReducedMotionNow() || fromVal === toVal) {
      affectionTextEl.textContent = finalProg.text;
      return;
    }
    numberAnimating = true;
    affectionTextEl.classList.add('is-ticking');
    const start = performance.now();
    function step(now) {
      if (seq !== numberAnimSeq) return;
      const t = Math.min(1, (now - start) / NUMBER_ROLL_DURATION_MS);
      const cur = Math.round(fromVal + (toVal - fromVal) * t);
      if (leveledUp) {
        updateAffectionTextForRoll(fromVal, toVal, cur);
      } else if (t >= 1 || finalProg.isMax) {
        affectionTextEl.textContent = finalProg.text;
      } else {
        affectionTextEl.textContent = Math.min(cur, finalProg.max) + '/' + finalProg.max;
      }
      if (t < 1) {
        window.requestAnimationFrame(step);
      } else {
        affectionTextEl.textContent = finalProg.text;
        numberAnimating = false;
        numberClassTimer = window.setTimeout(function () {
          numberClassTimer = null;
          if (affectionTextEl) affectionTextEl.classList.remove('is-ticking');
        }, 180);
      }
    }
    window.requestAnimationFrame(step);
  }

  function popTreatCount() {
    if (!treatCountEl) return;
    treatCountEl.classList.remove('is-pop');
    void treatCountEl.offsetWidth;
    treatCountEl.classList.add('is-pop');
    if (treatPopTimer) {
      window.clearTimeout(treatPopTimer);
    }
    treatPopTimer = window.setTimeout(function () {
      treatPopTimer = null;
      if (treatCountEl) treatCountEl.classList.remove('is-pop');
    }, 380);
  }

  /* ======================================================================
     面板渲染
     ====================================================================== */

  function buildPanelMarkup() {
    panelEl.innerHTML =
      '<div class="bond-row">' +
      '<span class="bond-level-badge" id="bond-level-badge" data-testid="bond-level-badge"></span>' +
      '<div class="bond-progress-group">' +
      '<div class="bond-progress" id="bond-progress" data-testid="bond-progress" role="progressbar" aria-label="好感度进度" aria-valuemin="0" aria-valuemax="12" aria-valuenow="0">' +
      '<span class="bond-progress-fill" id="bond-progress-fill"></span>' +
      '</div>' +
      '<span class="bond-affection-text" id="bond-affection-text" data-testid="bond-affection-text"></span>' +
      '</div>' +
      '<span class="bond-treat-count" id="treat-count" data-testid="treat-count">' +
      '<span class="bond-treat-icon" id="bond-treat-icon" aria-hidden="true"></span>' +
      '<span class="bond-treat-num" id="bond-treat-num"></span>' +
      '<span class="bond-treat-full" id="bond-treat-full" hidden>满</span>' +
      '</span>' +
      '<button type="button" class="bond-feed-btn" id="feed-btn" data-testid="feed-btn"></button>' +
      '</div>' +
      '<div class="bond-float-tip" id="bond-float-tip" data-testid="bond-float-tip" aria-hidden="true"></div>' +
      '<div class="bond-sr-status sr-only" id="bond-sr-status" aria-live="polite" aria-atomic="true"></div>';

    badgeEl = document.getElementById('bond-level-badge');
    progressEl = document.getElementById('bond-progress');
    progressFillEl = document.getElementById('bond-progress-fill');
    affectionTextEl = document.getElementById('bond-affection-text');
    treatCountEl = document.getElementById('treat-count');
    treatIconEl = document.getElementById('bond-treat-icon');
    treatNumEl = document.getElementById('bond-treat-num');
    treatFullEl = document.getElementById('bond-treat-full');
    feedBtn = document.getElementById('feed-btn');
    floatTipEl = document.getElementById('bond-float-tip');
    srStatusEl = document.getElementById('bond-sr-status');
  }

  function scheduleCooldownReRender(remaining) {
    if (cooldownTimer) {
      window.clearTimeout(cooldownTimer);
      cooldownTimer = null;
    }
    if (remaining > 0) {
      cooldownTimer = window.setTimeout(function () {
        cooldownTimer = null;
        if (initialized) {
          renderPanel();
        }
      }, Math.ceil(remaining) + 12);
    }
  }

  function renderPanel(options) {
    if (!initialized || !panelEl) return;
    const opts = options && typeof options === 'object' ? options : {};
    const skipProgress = opts.skipProgress === true;
    const bucket = Core.getPetBucket(bondState, currentSpecies);
    const affection = bucket.affection;
    const level = Core.getLevelForAffection(affection);
    const progress = Core.getProgress(affection);
    const treatName = Core.getTreatName(currentSpecies);
    const treats = bondState.treats;
    const remaining = Core.getCooldownRemaining(bondState, Date.now());
    const cooling = remaining > 0;

    if (badgeEl) {
      badgeEl.textContent = Core.getLevelBadgeText(level.index);
      badgeEl.dataset.level = String(level.index);
      badgeEl.setAttribute('aria-label', '好感等级 ' + Core.getLevelBadgeText(level.index));
    }

    if (progressEl) {
      progressEl.setAttribute('aria-valuemin', '0');
      progressEl.setAttribute('aria-valuemax', String(progress.max));
      progressEl.setAttribute('aria-valuenow', String(progress.current));
      progressEl.setAttribute(
        'aria-valuetext',
        progress.isMax
          ? '好感度已满 ' + progress.text
          : '当前好感 ' + progress.current + '，下一等级 ' + progress.max
      );
      if (!skipProgress && !progressAnimLock) {
        progressEl.classList.toggle('is-max', progress.isMax);
      }
    }
    if (progressFillEl && !skipProgress && !progressAnimLock) {
      progressFillEl.style.width = progress.percent + '%';
    }
    if (affectionTextEl && !skipProgress && !numberAnimating) {
      affectionTextEl.textContent = progress.text;
    }

    if (treatIconEl && treatIconEl.dataset.species !== currentSpecies) {
      treatIconEl.innerHTML = buildTreatIconMarkup(currentSpecies);
      treatIconEl.dataset.species = currentSpecies;
    }
    if (treatNumEl) {
      treatNumEl.textContent = '×' + treats;
    }
    if (treatFullEl) {
      treatFullEl.hidden = treats < Core.TREAT_CAP;
    }
    if (treatCountEl) {
      const full = treats >= Core.TREAT_CAP;
      treatCountEl.classList.toggle('is-full', full);
      treatCountEl.title = full
        ? '零食袋已满（' + treats + '/' + Core.TREAT_CAP + '）'
        : treatName + ' ' + treats + '/' + Core.TREAT_CAP;
      treatCountEl.setAttribute(
        'aria-label',
        full
          ? '零食库存 ' + treats + '/' + Core.TREAT_CAP + '，已满：' + treatName
          : '零食库存 ' + treats + '/' + Core.TREAT_CAP + '：' + treatName
      );
    }

    if (feedBtn) {
      if (treats <= 0) {
        feedBtn.disabled = true;
        feedBtn.classList.remove('is-cooling');
        feedBtn.classList.add('is-empty');
        feedBtn.textContent = '暂无零食';
        feedBtn.setAttribute('aria-label', '暂无零食，自然完成专注可获得' + treatName);
        feedBtn.removeAttribute('aria-disabled');
      } else if (cooling) {
        feedBtn.disabled = false;
        feedBtn.classList.add('is-cooling');
        feedBtn.classList.remove('is-empty');
        feedBtn.textContent = '品尝中…';
        feedBtn.setAttribute('aria-label', '正在品尝' + treatName + '，稍等片刻');
        feedBtn.setAttribute('aria-disabled', 'true');
      } else {
        feedBtn.disabled = false;
        feedBtn.classList.remove('is-cooling', 'is-empty');
        feedBtn.textContent = '喂' + treatName;
        feedBtn.setAttribute('aria-label', '喂' + treatName + '，增加好感度');
        feedBtn.removeAttribute('aria-disabled');
      }
    }

    scheduleCooldownReRender(remaining);
  }

  function showFloatTip(text, isCombo, isSpecial) {
    if (!floatTipEl) return;
    floatTipEl.textContent = text;
    floatTipEl.classList.remove('is-visible', 'is-combo', 'is-special');
    void floatTipEl.offsetWidth;
    if (isCombo) {
      floatTipEl.classList.add('is-combo');
    }
    if (isSpecial) {
      floatTipEl.classList.add('is-special');
    }
    floatTipEl.classList.add('is-visible');
    if (floatTipTimer) {
      window.clearTimeout(floatTipTimer);
    }
    floatTipTimer = window.setTimeout(function () {
      floatTipTimer = null;
      if (floatTipEl) {
        floatTipEl.classList.remove('is-visible');
      }
    }, FLOAT_TIP_DURATION_MS);
  }

  function announce(text) {
    if (!srStatusEl) return;
    srStatusEl.textContent = text;
  }

  function bounceBadge() {
    if (!badgeEl) return;
    badgeEl.classList.remove('is-level-up');
    void badgeEl.offsetWidth;
    badgeEl.classList.add('is-level-up');
    if (badgeTimer) {
      window.clearTimeout(badgeTimer);
    }
    badgeTimer = window.setTimeout(function () {
      badgeTimer = null;
      if (badgeEl) {
        badgeEl.classList.remove('is-level-up');
      }
    }, BADGE_BOUNCE_MS);
  }

  function dispatchBondChanged(lastEvent) {
    const bucket = Core.getPetBucket(bondState, currentSpecies);
    const level = Core.getLevelForAffection(bucket.affection);
    const detail = {
      species: currentSpecies,
      affection: bucket.affection,
      treats: bondState.treats,
      treatName: Core.getTreatName(currentSpecies),
      level: level,
      levelIndex: level.index,
      levelName: level.name,
      badgeText: Core.getLevelBadgeText(level.index),
      modifiers: Core.getModifiers(level.index),
      lastEvent: lastEvent || null,
      unlockedBehaviors: Core.getUnlockedBehaviors(level.index),
      levelPerks: Core.getLevelPerks(level.index, currentSpecies),
      focusCompletedCount: Core.getPetBucket(bondState, currentSpecies).focusCompletedCount,
      at: Date.now(),
    };
    try {
      document.dispatchEvent(new CustomEvent('bond:changed', { detail: detail }));
    } catch (error) {
      /* 事件派发失败不影响好感主流程 */
    }
    return detail;
  }

  function applyModifiersForCurrentPet() {
    if (!PetView || typeof PetView.setModifiers !== 'function') {
      return null;
    }
    const bucket = Core.getPetBucket(bondState, currentSpecies);
    const level = Core.getLevelForAffection(bucket.affection);
    const modifiers = Core.getModifiers(level.index);
    try {
      PetView.setModifiers(modifiers);
    } catch (error) {
      /* 宠物视图未就绪时静默忽略 */
    }
    return modifiers;
  }

  function cancelPendingTimers() {
    if (levelUpTimer) {
      window.clearTimeout(levelUpTimer);
      levelUpTimer = null;
    }
    if (focusCheerTimer) {
      window.clearTimeout(focusCheerTimer);
      focusCheerTimer = null;
    }
    if (focusLevelUpTimer) {
      window.clearTimeout(focusLevelUpTimer);
      focusLevelUpTimer = null;
    }
    if (pendingSpecialFeedTimer) {
      window.clearTimeout(pendingSpecialFeedTimer);
      pendingSpecialFeedTimer = null;
    }
  }

  function persistState() {
    if (Storage && typeof Storage.saveBondState === 'function') {
      Storage.saveBondState(storage, bondState);
    }
  }

  function playSoundSafely(methodName, options) {
    try {
      if (AudioFx && typeof AudioFx[methodName] === 'function') {
        if (typeof options === 'undefined') {
          AudioFx[methodName]();
        } else {
          AudioFx[methodName](options);
        }
      }
    } catch (error) {
      /* 音效失败不影响交互 */
    }
  }

  function unlockAndPlay(methodName, options) {
    try {
      if (AudioFx && typeof AudioFx.unlockAudio === 'function') {
        AudioFx.unlockAudio();
      }
    } catch (error) {
      /* 自动播放策略导致失败时静默 */
    }
    playSoundSafely(methodName, options);
  }

  /* ======================================================================
     投喂两段式编排
     ====================================================================== */

  function scheduleFeedLevelUp(prevLevel, newLevel, treatName, result, delayMs) {
    if (levelUpTimer) {
      window.clearTimeout(levelUpTimer);
      levelUpTimer = null;
    }
    const speciesAtFeed = currentSpecies;
    const delay =
      typeof delayMs === 'number' && isFinite(delayMs) && delayMs >= 0
        ? Math.floor(delayMs)
        : FEED_LEVELUP_DELAY_MS;
    levelUpTimer = window.setTimeout(function () {
      levelUpTimer = null;
      if (!initialized || currentSpecies !== speciesAtFeed) return;

      const newModifiers = Core.getModifiers(newLevel.index);
      try {
        if (PetView && typeof PetView.setModifiers === 'function') {
          PetView.setModifiers(newModifiers);
        }
      } catch (error) {
        /* 忽略 */
      }

      const levelUpPayload = {
        species: currentSpecies,
        treatName: treatName,
        speech: false,
        gained: result.gainedAffection,
        affection: result.affectionAfter,
        levelIndex: newLevel.index,
        levelName: newLevel.name,
        tier: newModifiers.tier,
        actionBoost: newModifiers.actionBoost,
        aura: newModifiers.aura,
        leveledUp: true,
      };
      try {
        if (PetView && typeof PetView.triggerReaction === 'function') {
          PetView.triggerReaction(newLevel.index >= 4 ? 'parade' : 'levelUp', levelUpPayload);
        }
      } catch (error) {
        /* 忽略 */
      }

      const levelUpLine = Core.getLevelUpLine(newLevel.index);
      if (levelUpLine) {
        try {
          if (PetView && typeof PetView.say === 'function') {
            PetView.say(levelUpLine, {
              priority: 'high',
              durationMs: LEVELUP_SAY_DURATION_MS,
            });
          }
        } catch (error) {
          /* 忽略 */
        }
      }

      if (isSoundOnFromToggle()) {
        playSoundSafely('playLevelUpCheer', { levelIndex: newLevel.index });
      }

      const summary = openLevelUpCeremony(prevLevel.index, newLevel.index, speciesAtFeed);
      bounceBadge();
      announce(
        '好感升级到 ' +
          Core.getLevelBadgeText(newLevel.index) +
          '！' +
          (summary && summary.tags && summary.tags.length
            ? '解锁：' + summary.tags.join('、')
            : '')
      );
      dispatchBondChanged({
        type: 'levelUp',
        species: speciesAtFeed,
        prevLevelIndex: prevLevel.index,
        levelIndex: newLevel.index,
        levelName: newLevel.name,
        treatName: treatName,
        leveledUp: true,
      });
    }, delay);
  }

  function attemptFeed(options) {
    if (!initialized) {
      if (!ensureInitialized()) return null;
    }
    const opts = options && typeof options === 'object' ? options : {};
    const skipDomFly = opts.skipDomFly === true;
    const now = Date.now();
    const result = Core.applyFeed(bondState, { atMs: now });
    if (!result.ok) {
      if (result.reason === 'cooldown') {
        if (feedBtn) {
          feedBtn.classList.remove('is-shake');
          void feedBtn.offsetWidth;
          feedBtn.classList.add('is-shake');
          if (shakeTimer) window.clearTimeout(shakeTimer);
          shakeTimer = window.setTimeout(function () {
            shakeTimer = null;
            if (feedBtn) feedBtn.classList.remove('is-shake');
          }, 260);
        }
        if (isSoundOnFromToggle()) {
          playSoundSafely('playTreatFeedback', { variant: 'cooldown' });
        }
        showFloatTip('还在香香嚼呢~', false);
      }
      return result;
    }

    const prevLevel = result.levelBefore;
    const newLevel = result.levelAfter;
    const treatName = result.treatName;
    const soundOn = isSoundOnFromToggle();

    bondState = result.state;
    persistState();

    feedComboState = Core.advanceFeedCombo(feedComboState, now);
    const feedCombo = feedComboState.count;

    if (soundOn) {
      unlockAndPlay('playTreatFeedback', {
        combo: feedCombo,
        levelIndex: newLevel.index,
        species: currentSpecies,
      });
    }

    renderPanel({ skipProgress: true });
    animateAffectionNumber(result.affectionBefore, result.affectionAfter, result.leveledUp);
    animateProgressGain(result.affectionBefore, result.affectionAfter, result.leveledUp);

    const tipText =
      feedCombo >= 2
        ? '🔥 连喂 ×' + feedCombo + ' · +' + result.gainedAffection + ' 好感 · 好开心！'
        : '✨ +' + result.gainedAffection + ' 好感';
    showFloatTip(tipText, feedCombo >= 2);
    popTreatCount();

    const feedLine = Core.getFeedLine(currentSpecies, newLevel.index);
    const eatPayload = {
      species: currentSpecies,
      treatName: treatName,
      treatId: Core.getTreatId(currentSpecies),
      speech: feedLine,
      gained: result.gainedAffection,
      gainedTreats: -1,
      treats: result.treatsAfter,
      affection: result.affectionAfter,
      levelIndex: prevLevel.index,
      levelName: prevLevel.name,
      tier: prevLevel.modifiers.tier,
      actionBoost: prevLevel.modifiers.actionBoost,
      aura: prevLevel.modifiers.aura,
      leveledUp: result.leveledUp,
      domFly: !skipDomFly,
      handoffMs: skipDomFly ? 0 : FEED_HANDOFF_MS,
      durationMs: FEED_REACTION_DURATION_MS,
    };

    try {
      if (PetView && typeof PetView.setModifiers === 'function') {
        PetView.setModifiers(Core.getModifiers(prevLevel.index));
      }
    } catch (error) {
      /* 忽略 */
    }
    const stageInfo = getPetStageInfo();
    const landX = stageInfo && typeof stageInfo.landX === 'number' ? stageInfo.landX : null;
    try {
      if (PetView && typeof PetView.triggerReaction === 'function') {
        PetView.triggerReaction('eat', eatPayload);
      }
    } catch (error) {
      /* 忽略 */
    }
    if (!skipDomFly && landX !== null) {
      launchFlyingTreat(landX, stageInfo);
    }
    pendingFeedHeartCount = result.leveledUp ? 5 : 3;
    if (pendingHeartTimer) {
      window.clearTimeout(pendingHeartTimer);
    }
    pendingHeartTimer = window.setTimeout(function () {
      pendingHeartTimer = null;
      pendingFeedHeartCount = 0;
    }, 2600);

    announce(
      '已喂' +
        treatName +
        '，好感度 +' +
        result.gainedAffection +
        '，当前好感 ' +
        result.affectionAfter +
        '，等级 ' +
        Core.getLevelBadgeText(newLevel.index)
    );
    dispatchBondChanged({
      type: 'feed',
      species: currentSpecies,
      gainedAffection: result.gainedAffection,
      gainedTreats: -1,
      treatsBefore: result.treatsBefore,
      treatsAfter: result.treatsAfter,
      feedCombo: feedCombo,
      leveledUp: result.leveledUp,
      levelIndex: newLevel.index,
      levelName: newLevel.name,
    });

    if (result.leveledUp) {
      scheduleFeedLevelUp(prevLevel, newLevel, treatName, result);
    }

    return result;
  }

  function feed(options) {
    const opts = options && typeof options === 'object' ? options : {};
    const fallbackTreatId = Core ? Core.getTreatId(currentSpecies) : null;
    const fallbackTreatName = Core ? Core.getTreatName(currentSpecies) : '';
    try {
      const result = attemptFeed(opts);
      if (!result) {
        return {
          ok: false,
          reason: 'unavailable',
          levelUp: false,
          leveledUp: false,
          treatId: fallbackTreatId,
          treatName: fallbackTreatName,
          line: null,
          result: null,
        };
      }
      if (!result.ok) {
        return {
          ok: false,
          reason: result.reason || 'rejected',
          levelUp: false,
          leveledUp: false,
          treatId: fallbackTreatId,
          treatName: fallbackTreatName,
          line: null,
          result: result,
        };
      }
      const levelAfterIndex =
        result.levelAfter && typeof result.levelAfter.index === 'number'
          ? result.levelAfter.index
          : 0;
      const line =
        Core && typeof Core.getFeedLine === 'function'
          ? Core.getFeedLine(currentSpecies, levelAfterIndex)
          : null;
      return {
        ok: true,
        reason: 'ok',
        levelUp: result.leveledUp === true,
        leveledUp: result.leveledUp === true,
        levelIndex: levelAfterIndex,
        treatId: fallbackTreatId,
        treatName: result.treatName || fallbackTreatName,
        gainedAffection: result.gainedAffection,
        treatsAfter: result.treatsAfter,
        affectionAfter: result.affectionAfter,
        line: line,
        result: result,
      };
    } catch (error) {
      return {
        ok: false,
        reason: 'error',
        levelUp: false,
        leveledUp: false,
        treatId: fallbackTreatId,
        treatName: fallbackTreatName,
        line: null,
        result: null,
      };
    }
  }

  /* ======================================================================
     特殊零食投喂编排（商店专属库存由 shop-view 管理，本模块负责好感/吃播/特效）
     ====================================================================== */

  function getSpecialTreatMeta(treatId) {
    if (!Pixels || typeof treatId !== 'string' || !treatId) return null;
    if (
      Pixels.EXTRA_TREATS &&
      Object.prototype.hasOwnProperty.call(Pixels.EXTRA_TREATS, treatId)
    ) {
      return Pixels.EXTRA_TREATS[treatId];
    }
    return null;
  }

  function getSpecialSpeech(treatId, species) {
    const treat = getSpecialTreatMeta(treatId);
    if (!treat) return '';
    if (Array.isArray(treat.surpriseLines) && treat.surpriseLines.length > 0) {
      const index = Math.floor(Math.random() * treat.surpriseLines.length);
      return treat.surpriseLines[Math.max(0, Math.min(treat.surpriseLines.length - 1, index))];
    }
    if (treat.speeches && typeof treat.speeches[species] === 'string') {
      return treat.speeches[species];
    }
    if (treat.speeches && typeof treat.speeches.cat === 'string') {
      return treat.speeches.cat;
    }
    return treat.name || treatId;
  }

  function ensureSpecialFxTag() {
    if (specialFxTagEl) return specialFxTagEl;
    if (typeof document === 'undefined') return null;
    const host =
      document.getElementById('pet-avatar-btn') ||
      zoneEl ||
      panelEl;
    if (!host) return null;
    const span = document.createElement('span');
    span.className = 'shop-fx-tag';
    span.id = 'pet-fx-tag';
    span.setAttribute('data-testid', 'pet-fx-tag');
    span.setAttribute('aria-hidden', 'true');
    host.appendChild(span);
    specialFxTagEl = span;
    return span;
  }

  function showSpecialFxTag(text) {
    const el = ensureSpecialFxTag();
    if (!el) return;
    el.textContent = text;
    el.classList.add('is-visible');
    if (specialFxTagTimer) {
      window.clearTimeout(specialFxTagTimer);
      specialFxTagTimer = null;
    }
    specialFxTagTimer = window.setTimeout(function () {
      specialFxTagTimer = null;
      if (specialFxTagEl) {
        specialFxTagEl.classList.remove('is-visible');
      }
    }, 2200);
  }

  function triggerSpecialReaction(type, payload, speciesAtFeed, result) {
    try {
      if (!PetView || typeof PetView.triggerReaction !== 'function') return false;
      const prevLevel = result && result.levelBefore ? result.levelBefore : null;
      const mods = prevLevel && prevLevel.modifiers ? prevLevel.modifiers : null;
      const fullPayload = Object.assign(
        {
          species: speciesAtFeed,
          speech: false,
          levelIndex: prevLevel ? prevLevel.index : 0,
          tier: mods ? mods.tier : 0,
          actionBoost: mods ? mods.actionBoost : 1,
          aura: mods ? mods.aura : 'none',
        },
        payload || {}
      );
      return PetView.triggerReaction(type, fullPayload);
    } catch (error) {
      return false;
    }
  }

  function clearPendingSpecialFeed() {
    if (pendingSpecialFeedTimer) {
      window.clearTimeout(pendingSpecialFeedTimer);
      pendingSpecialFeedTimer = null;
    }
    pendingSpecialFeed = null;
  }

  function settleSpecialFeed() {
    const pending = pendingSpecialFeed;
    if (!pending) return;
    pendingSpecialFeed = null;
    if (pendingSpecialFeedTimer) {
      window.clearTimeout(pendingSpecialFeedTimer);
      pendingSpecialFeedTimer = null;
    }
    if (!initialized) return;

    const result = pending.result;
    const treat = pending.treat;
    const treatName = pending.treatName || treat.name || pending.treatId;
    const species = pending.species || currentSpecies;
    const reduced = isReducedMotionNow();
    const soundOn = pending.soundOn !== false && isSoundOnFromToggle();
    const effect = treat.effect || '';

    renderPanel({ skipProgress: true });
    animateAffectionNumber(result.affectionBefore, result.affectionAfter, result.leveledUp);
    animateProgressGain(result.affectionBefore, result.affectionAfter, result.leveledUp);
    showFloatTip('⭐ ' + treatName + ' · +' + result.gainedAffection + ' 好感', false, true);
    announce(
      '已喂' +
        treatName +
        '，好感度 +' +
        result.gainedAffection +
        '，当前好感 ' +
        result.affectionAfter +
        '，等级 ' +
        Core.getLevelBadgeText(result.levelAfter.index)
    );

    let heartCount = 4;
    let heartPalette = null;
    if (effect === 'doubleHeart') {
      heartCount = 4;
      if (soundOn) {
        playSoundSafely('playTreatFeedback', {
          variant: 'feed',
          combo: 1,
          levelIndex: result.levelAfter.index,
          species: species,
        });
      }
      if (!reduced) {
        showSpecialFxTag('💗 ' + treatName + ' · 双倍爱心爆发！');
        triggerSpecialReaction(
          'pet',
          { force: true, fx: 'doubleHeart', speech: false, durationMs: 1200 },
          species,
          result
        );
      }
    } else if (effect === 'signature') {
      heartCount = 4;
      if (soundOn) {
        playSoundSafely('playTreatFeedback', {
          variant: 'signature',
          combo: 1,
          levelIndex: result.levelAfter.index,
          species: species,
        });
      }
      if (!reduced) {
        const sigMeta =
          Pixels && Pixels.SPECIES_SIGNATURE_META ? Pixels.SPECIES_SIGNATURE_META[species] : null;
        showSpecialFxTag(
          '⭐ 蜂蜜星光 · 触发「' + (sigMeta && sigMeta.name ? sigMeta.name : '招牌动作') + '」！'
        );
        triggerSpecialReaction(
          'signature',
          {
            force: true,
            allowSignaturePreview: true,
            allowReactionPreview: true,
            fx: 'signature',
            speech: false,
            durationMs: 1750,
          },
          species,
          result
        );
      }
    } else if (effect === 'rainbowRain') {
      heartCount = 5;
      heartPalette = ['#E85A64', '#F6C453', '#6CB374', '#6CA6DC', '#D87BB8', '#F49BB8'];
      if (soundOn) {
        playSoundSafely('playTreatFeedback', {
          variant: 'specialMagic',
          combo: 1,
          levelIndex: result.levelAfter.index,
          species: species,
        });
      }
      if (!reduced) {
        showSpecialFxTag('🌈 彩虹马卡龙 · 满屏彩虹星心雨！');
        triggerSpecialReaction(
          'heartPose',
          {
            force: true,
            allowReactionPreview: true,
            fx: 'rainbowRain',
            speech: false,
            durationMs: 1600,
          },
          species,
          result
        );
      }
    } else if (effect === 'goldenFeast') {
      heartCount = 5;
      if (soundOn) {
        playSoundSafely('playTreatFeedback', {
          variant: 'specialFeast',
          combo: 1,
          levelIndex: result.levelAfter.index,
          species: species,
        });
      }
      if (!reduced) {
        showSpecialFxTag('🍱 黄金豪华便当 · 金色星屑大欢呼！');
        const levelIdx = result.levelBefore ? result.levelBefore.index : 0;
        triggerSpecialReaction(
          levelIdx >= 4 ? 'parade' : 'celebrate',
          {
            force: true,
            allowReactionPreview: true,
            fx: 'goldenFeast',
            speech: false,
            durationMs: 2200,
          },
          species,
          result
        );
      }
    }

    if (result.leveledUp) {
      scheduleFeedLevelUp(
        result.levelBefore,
        result.levelAfter,
        treatName,
        result,
        reduced ? 10 : 900
      );
    }
    launchPixelHeartsToHud(heartCount, heartPalette);
    dispatchBondChanged({
      type: 'specialFeed',
      species: species,
      specialTreatId: pending.treatId,
      treatName: treatName,
      effect: effect,
      gainedAffection: result.gainedAffection,
      gainedTreats: 0,
      affectionBefore: result.affectionBefore,
      affectionAfter: result.affectionAfter,
      leveledUp: result.leveledUp,
      levelIndex: result.levelAfter.index,
      levelName: result.levelAfter.name,
    });
  }

  function feedSpecialTreat(payload) {
    if (!initialized) {
      if (!ensureInitialized()) {
        return { ok: false, reason: 'not-ready', state: bondState };
      }
    }
    const event = payload && typeof payload === 'object' ? payload : {};
    const treatId = typeof event.treatId === 'string' ? event.treatId : '';
    const treat = getSpecialTreatMeta(treatId);
    if (!treat) {
      return { ok: false, reason: 'invalid-treat', state: bondState };
    }
    const pixelId =
      typeof event.pixelId === 'string' && event.pixelId ? event.pixelId : treat.id || treatId;
    const affectionGain =
      typeof event.affectionGain === 'number' && isFinite(event.affectionGain)
        ? event.affectionGain
        : treat.affectionGain;
    const treatName =
      typeof event.treatName === 'string' && event.treatName.trim()
        ? event.treatName
        : treat.name || treatId;
    const now = Date.now();
    const result = Core.applySpecialFeed(bondState, {
      treatId: treatId,
      treatName: treatName,
      affectionGain: affectionGain,
      atMs: now,
    });
    if (!result.ok) {
      return result;
    }
    if (pendingSpecialFeed) {
      settleSpecialFeed();
    }

    const speciesAtFeed = currentSpecies;
    const speech =
      typeof event.speech === 'string' && event.speech.trim()
        ? event.speech
        : getSpecialSpeech(treatId, speciesAtFeed);
    const soundOn = event.soundEnabled === false ? false : isSoundOnFromToggle();
    const reduced = isReducedMotionNow();

    bondState = result.state;
    persistState();

    try {
      if (PetView && typeof PetView.setModifiers === 'function') {
        PetView.setModifiers(Core.getModifiers(result.levelBefore.index));
      }
    } catch (error) {
      /* 忽略 */
    }

    if (soundOn) {
      unlockAndPlay('playTreatFeedback', {
        combo: 1,
        levelIndex: result.levelBefore.index,
        species: speciesAtFeed,
      });
    }

    let sourceRect = null;
    if (event.sourceRect && typeof event.sourceRect === 'object') {
      const left = Number(event.sourceRect.left);
      const top = Number(event.sourceRect.top);
      const width = Number(event.sourceRect.width);
      const height = Number(event.sourceRect.height);
      if (isFinite(left) && isFinite(top) && isFinite(width) && isFinite(height) && width > 0) {
        sourceRect = { left: left, top: top, width: width, height: height };
      }
    }

    pendingSpecialFeed = {
      result: result,
      treat: treat,
      treatId: treatId,
      pixelId: pixelId,
      treatName: treatName,
      species: speciesAtFeed,
      soundOn: soundOn,
      startedAt: now,
    };

    const domFly = !reduced && !!sourceRect;
    let reactionStarted = false;
    try {
      if (PetView && typeof PetView.triggerReaction === 'function') {
        reactionStarted = PetView.triggerReaction('eat', {
          species: speciesAtFeed,
          treatName: treatName,
          treatId: pixelId,
          speech: false,
          gained: result.gainedAffection,
          gainedTreats: 0,
          treats: bondState.treats,
          affection: result.affectionAfter,
          levelIndex: result.levelBefore.index,
          levelName: result.levelBefore.name,
          tier: result.levelBefore.modifiers ? result.levelBefore.modifiers.tier : 0,
          actionBoost: result.levelBefore.modifiers ? result.levelBefore.modifiers.actionBoost : 1,
          aura: result.levelBefore.modifiers ? result.levelBefore.modifiers.aura : 'none',
          leveledUp: result.leveledUp,
          domFly: domFly,
          handoffMs: FEED_HANDOFF_MS,
          durationMs: SPECIAL_EAT_DURATION_MS,
        });
      }
    } catch (error) {
      reactionStarted = false;
    }
    if (speech) {
      try {
        if (PetView && typeof PetView.say === 'function') {
          PetView.say(speech, { priority: 'high', durationMs: SPECIAL_SAY_DURATION_MS });
        }
      } catch (error) {
        /* 忽略 */
      }
    }

    if (domFly && reactionStarted) {
      const stageInfo = getPetStageInfo();
      const landX = stageInfo && typeof stageInfo.landX === 'number' ? stageInfo.landX : null;
      if (landX !== null) {
        launchFlyingTreat(landX, stageInfo, {
          treatId: pixelId,
          sourceRect: sourceRect,
          widthPx: 30,
        });
      }
    }

    if (reduced) {
      settleSpecialFeed();
    } else {
      pendingSpecialFeedTimer = window.setTimeout(function () {
        pendingSpecialFeedTimer = null;
        if (pendingSpecialFeed && pendingSpecialFeed.startedAt === now) {
          settleSpecialFeed();
        }
      }, SPECIAL_EAT_DURATION_MS + 420);
    }

    return result;
  }

  /* ======================================================================
     唯一发奖入口：专注自然完成（含到期瞬间暂停旁路）
     ====================================================================== */

  function onFocusCompleted(payload) {
    if (!initialized) {
      if (!ensureInitialized()) {
        return { ok: false, reason: 'not-ready', state: bondState };
      }
    }
    const event = payload && typeof payload === 'object' ? payload : {};
    const result = Core.applyFocusCompletion(bondState, {
      mode: event.mode,
      token: event.token,
      atMs: event.atMs,
    });
    if (!result.ok) {
      return result;
    }

    const newLevel = result.levelAfter;
    const treatName = result.treatName;
    const treatGained = result.gainedTreats > 0;
    const soundEnabled =
      typeof event.soundEnabled === 'boolean' ? event.soundEnabled : isSoundOnFromToggle();
    const soundOn = soundEnabled && isSoundOnFromToggle();

    if (focusCheerTimer) {
      window.clearTimeout(focusCheerTimer);
      focusCheerTimer = null;
    }
    if (focusLevelUpTimer) {
      window.clearTimeout(focusLevelUpTimer);
      focusLevelUpTimer = null;
    }

    bondState = result.state;
    persistState();
    renderPanel({ skipProgress: true });
    animateAffectionNumber(result.affectionBefore, result.affectionAfter, result.leveledUp);
    animateProgressGain(result.affectionBefore, result.affectionAfter, result.leveledUp);
    popTreatCount();

    const tipText = treatGained
      ? '🎁 +' +
        result.gainedTreats +
        ' ' +
        treatName +
        ' · +' +
        result.gainedAffection +
        ' 好感'
      : '✨ +' + result.gainedAffection + ' 好感 · 零食已满';
    showFloatTip(tipText);
    launchPixelHeartsToHud(result.leveledUp ? 5 : 4);

    const newModifiers = Core.getModifiers(newLevel.index);
    try {
      if (PetView && typeof PetView.setModifiers === 'function') {
        PetView.setModifiers(newModifiers);
      }
    } catch (error) {
      /* 忽略 */
    }

    const focusLine = Core.getFocusRewardLine(newLevel.index, treatName, treatGained);
    const celebratePayload = {
      species: currentSpecies,
      treatName: treatName,
      speech: false,
      gained: result.gainedAffection,
      gainedTreats: result.gainedTreats,
      treatsCapped: result.treatsCapped,
      affection: result.affectionAfter,
      levelIndex: newLevel.index,
      levelName: newLevel.name,
      tier: newModifiers.tier,
      actionBoost: newModifiers.actionBoost,
      aura: newModifiers.aura,
      leveledUp: result.leveledUp,
    };
    try {
      if (PetView && typeof PetView.triggerReaction === 'function') {
        PetView.triggerReaction(newLevel.index >= 4 ? 'parade' : 'celebrate', celebratePayload);
      }
    } catch (error) {
      /* 忽略 */
    }
    if (focusLine) {
      // 使用 high 优先级，避免随后 MutationObserver 触发的默认完成台词覆盖分层奖励文案
      try {
        if (PetView && typeof PetView.say === 'function') {
          PetView.say(focusLine, {
            priority: 'high',
            durationMs: FOCUS_SAY_DURATION_MS,
          });
        }
      } catch (error) {
        /* 忽略 */
      }
    }

    announce(
      (treatGained ? '专注完成，获得 1 份' + treatName + '，' : '专注完成，零食袋已满，') +
        '好感度 +' +
        result.gainedAffection +
        '，当前好感 ' +
        result.affectionAfter +
        '，等级 ' +
        Core.getLevelBadgeText(newLevel.index)
    );
    dispatchBondChanged({
      type: 'focusComplete',
      species: currentSpecies,
      gainedTreats: result.gainedTreats,
      gainedAffection: result.gainedAffection,
      treatsCapped: result.treatsCapped,
      leveledUp: result.leveledUp,
      levelIndex: newLevel.index,
      levelName: newLevel.name,
    });

    if (result.leveledUp) {
      const speciesAtFocus = currentSpecies;
      const levelIndexAfter = newLevel.index;
      const levelUpLine = Core.getLevelUpLine(levelIndexAfter);
      const levelUpPayload = {
        species: speciesAtFocus,
        treatName: Core.getTreatName(speciesAtFocus),
        speech: false,
        gained: result.gainedAffection,
        affection: result.affectionAfter,
        levelIndex: levelIndexAfter,
        levelName: Core.getLevelByIndex(levelIndexAfter).name,
        tier: newModifiers.tier,
        actionBoost: newModifiers.actionBoost,
        aura: newModifiers.aura,
        leveledUp: true,
      };

      // 450ms 后错开 app.js 三音完成风铃播放升级欢呼琶音
      focusCheerTimer = window.setTimeout(function () {
        focusCheerTimer = null;
        if (!initialized || currentSpecies !== speciesAtFocus) return;
        if (soundOn && isSoundOnFromToggle()) {
          playSoundSafely('playLevelUpCheer', { levelIndex: levelIndexAfter });
        }
      }, FOCUS_CHEER_DELAY_MS);

      // 900ms 后衔接 levelUp 满屏礼花与高优先级升级气泡
      focusLevelUpTimer = window.setTimeout(function () {
        focusLevelUpTimer = null;
        if (!initialized || currentSpecies !== speciesAtFocus) return;
        try {
          if (PetView && typeof PetView.setModifiers === 'function') {
            PetView.setModifiers(newModifiers);
          }
        } catch (error) {
          /* 忽略 */
        }
        try {
          if (PetView && typeof PetView.triggerReaction === 'function') {
            PetView.triggerReaction(levelIndexAfter >= 4 ? 'parade' : 'levelUp', levelUpPayload);
          }
        } catch (error) {
          /* 忽略 */
        }
        if (levelUpLine) {
          try {
            if (PetView && typeof PetView.say === 'function') {
              PetView.say(levelUpLine, {
                priority: 'high',
                durationMs: LEVELUP_SAY_DURATION_MS,
              });
            }
          } catch (error) {
            /* 忽略 */
          }
        }
        const summary = openLevelUpCeremony(
          result.levelIndexBefore,
          levelIndexAfter,
          speciesAtFocus
        );
        bounceBadge();
        announce(
          '好感升级到 ' +
            Core.getLevelBadgeText(levelIndexAfter) +
            '！' +
            (summary && summary.tags && summary.tags.length
              ? '解锁：' + summary.tags.join('、')
              : '')
        );
        dispatchBondChanged({
          type: 'levelUp',
          species: speciesAtFocus,
          levelIndex: levelIndexAfter,
          levelName: Core.getLevelByIndex(levelIndexAfter).name,
          treatName: Core.getTreatName(speciesAtFocus),
          leveledUp: true,
        });
      }, FOCUS_LEVELUP_DELAY_MS);
    }

    return result;
  }

  /* ======================================================================
     事件联动：pet:species-change / pet:click
     ====================================================================== */

  function handleSpeciesChange(event) {
    if (!initialized) return;
    const detail = event && event.detail && typeof event.detail === 'object' ? event.detail : {};
    const fallback =
      PetView && typeof PetView.getSpecies === 'function' ? PetView.getSpecies() : Core.DEFAULT_PET_ID;
    const species = Core.isValidPetId(detail.species) ? detail.species : Core.normalizePetId(fallback);
    const prevSpecies = Core.isValidPetId(detail.prevSpecies) ? detail.prevSpecies : null;

    cancelPendingTimers();
    pendingSpecialFeed = null;
    closeCeremony();
    cancelProgressAnimation();
    numberAnimSeq += 1;
    numberAnimating = false;
    if (affectionTextEl) affectionTextEl.classList.remove('is-ticking');
    clearFxFlightNodes();
    feedComboState = { count: 0, lastAt: 0 };
    currentSpecies = species;

    const sync = Core.setActivePet(bondState, species);
    if (sync.ok) {
      bondState = sync.state;
      persistState();
    }

    renderPanel();
    applyModifiersForCurrentPet();
    dispatchBondChanged({
      type: 'speciesChange',
      species: species,
      prevSpecies: prevSpecies,
      treatName: Core.getTreatName(species),
    });
  }

  function handlePetClick(event) {
    if (!initialized) return;
    const detail = event && event.detail && typeof event.detail === 'object' ? event.detail : {};
    const species = Core.isValidPetId(detail.species)
      ? detail.species
      : currentSpecies;
    const bucket = Core.getPetBucket(bondState, species);
    const level = Core.getLevelForAffection(bucket.affection);
    if (level.index < 1) {
      return;
    }
    const line = Core.getHighBondPetLine(level.index);
    if (!line) {
      return;
    }
    try {
      event.preventDefault();
    } catch (error) {
      /* 忽略 */
    }
    try {
      if (PetView && typeof PetView.say === 'function') {
        PetView.say(line, { priority: 'normal', durationMs: PET_SAY_DURATION_MS });
      }
    } catch (error) {
      /* 忽略 */
    }
  }

  function handleFeedKeyDown(event) {
    if (!isActivationKey(event)) return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) {
      attemptFeed();
    }
  }

  function handleEatComplete(event) {
    if (!initialized) return;
    if (pendingSpecialFeed) {
      const detail = event && event.detail && typeof event.detail === 'object' ? event.detail : {};
      if (
        !detail.treatId ||
        detail.treatId === pendingSpecialFeed.pixelId ||
        detail.treatId === pendingSpecialFeed.treatId
      ) {
        settleSpecialFeed();
        return;
      }
    }
    if (pendingFeedHeartCount <= 0) return;
    const count = pendingFeedHeartCount;
    pendingFeedHeartCount = 0;
    if (pendingHeartTimer) {
      window.clearTimeout(pendingHeartTimer);
      pendingHeartTimer = null;
    }
    launchPixelHeartsToHud(count);
  }

  function bindEvents() {
    feedBtn.addEventListener('click', function () {
      attemptFeed();
    });
    feedBtn.addEventListener('keydown', handleFeedKeyDown);
    document.addEventListener('keydown', handleCeremonyDocumentKeyDown);
    document.addEventListener('pet:eat-complete', handleEatComplete);
    document.addEventListener('pet:click', handlePetClick);
    document.addEventListener('pet:species-change', handleSpeciesChange);
  }

  function init() {
    if (initialized) return true;
    panelEl = document.getElementById('bond-panel');
    if (!panelEl) return false;
    storage = resolveStorage();

    bondState =
      Storage && typeof Storage.loadBondState === 'function'
        ? Storage.loadBondState(storage)
        : Core.createDefaultState();

    const speciesFromPet =
      PetView && typeof PetView.getSpecies === 'function' ? PetView.getSpecies() : Core.DEFAULT_PET_ID;
    currentSpecies = Core.isValidPetId(speciesFromPet) ? speciesFromPet : Core.DEFAULT_PET_ID;

    const previousActive = Core.getActivePetId(bondState);
    const sync = Core.setActivePet(bondState, currentSpecies);
    if (sync.ok) {
      bondState = sync.state;
      if (sync.created || previousActive !== currentSpecies) {
        persistState();
      }
    }

    buildPanelMarkup();
    ensureFeedbackLayers();
    bindEvents();
    initialized = true;
    renderPanel();
    applyModifiersForCurrentPet();
    return true;
  }

  function ensureInitialized() {
    if (initialized) return true;
    if (typeof document === 'undefined') return false;
    return init();
  }

  function getView(speciesId) {
    return buildViewSnapshot(bondState, speciesId, currentSpecies, Date.now());
  }

  const api = {
    onFocusCompleted: onFocusCompleted,
    feedSpecialTreat: feedSpecialTreat,
    getView: getView,
    feed: feed,
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }

  try {
    if (typeof globalThis !== 'undefined') {
      const existingBridge = globalThis.PomodoroDesktopBridge;
      const bridge =
        existingBridge && typeof existingBridge === 'object'
          ? existingBridge
          : (globalThis.PomodoroDesktopBridge = {});
      bridge.getBondSnapshot = function (speciesId) {
        return getView(speciesId);
      };
      bridge.feedTreat = feed;
      bridge.feed = feed;
    }
  } catch (error) {
    /* 桌面桥注册失败不影响好感主流程 */
  }

  return api;
});
