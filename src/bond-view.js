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

  const FEED_LEVELUP_DELAY_MS = 650;
  const FOCUS_CHEER_DELAY_MS = 450;
  const FOCUS_LEVELUP_DELAY_MS = 900;
  const FLOAT_TIP_DURATION_MS = 1500;
  const BADGE_BOUNCE_MS = 950;
  const FOCUS_SAY_DURATION_MS = 3400;
  const LEVELUP_SAY_DURATION_MS = 3600;
  const PET_SAY_DURATION_MS = 2800;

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
      getView: function (speciesId) {
        if (!Core || !nodeState) {
          return null;
        }
        return buildViewSnapshot(nodeState, speciesId, nodeSpecies, 0);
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

  let bondState = Core.createDefaultState();
  let currentSpecies = Core.DEFAULT_PET_ID;

  let cooldownTimer = null;
  let levelUpTimer = null;
  let focusCheerTimer = null;
  let focusLevelUpTimer = null;
  let floatTipTimer = null;
  let badgeTimer = null;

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

  function renderPanel() {
    if (!initialized || !panelEl) return;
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
      progressEl.classList.toggle('is-max', progress.isMax);
    }
    if (progressFillEl) {
      progressFillEl.style.width = progress.percent + '%';
    }
    if (affectionTextEl) {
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

  function showFloatTip(text) {
    if (!floatTipEl) return;
    floatTipEl.textContent = text;
    floatTipEl.classList.remove('is-visible');
    void floatTipEl.offsetWidth;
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
  }

  function persistState() {
    if (Storage && typeof Storage.saveBondState === 'function') {
      Storage.saveBondState(storage, bondState);
    }
  }

  function playSoundSafely(methodName) {
    try {
      if (AudioFx && typeof AudioFx[methodName] === 'function') {
        AudioFx[methodName]();
      }
    } catch (error) {
      /* 音效失败不影响交互 */
    }
  }

  function unlockAndPlay(methodName) {
    try {
      if (AudioFx && typeof AudioFx.unlockAudio === 'function') {
        AudioFx.unlockAudio();
      }
    } catch (error) {
      /* 自动播放策略导致失败时静默 */
    }
    playSoundSafely(methodName);
  }

  /* ======================================================================
     投喂两段式编排
     ====================================================================== */

  function scheduleFeedLevelUp(prevLevel, newLevel, treatName, result) {
    if (levelUpTimer) {
      window.clearTimeout(levelUpTimer);
      levelUpTimer = null;
    }
    const speciesAtFeed = currentSpecies;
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
          PetView.triggerReaction('levelUp', levelUpPayload);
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
        playSoundSafely('playLevelUpCheer');
      }

      bounceBadge();
      announce('好感升级到 ' + Core.getLevelBadgeText(newLevel.index) + '！');
      dispatchBondChanged({
        type: 'levelUp',
        species: speciesAtFeed,
        prevLevelIndex: prevLevel.index,
        levelIndex: newLevel.index,
        levelName: newLevel.name,
        treatName: treatName,
        leveledUp: true,
      });
    }, FEED_LEVELUP_DELAY_MS);
  }

  function attemptFeed() {
    if (!initialized) {
      if (!ensureInitialized()) return null;
    }
    const now = Date.now();
    const result = Core.applyFeed(bondState, { atMs: now });
    if (!result.ok) {
      return result;
    }

    const prevLevel = result.levelBefore;
    const newLevel = result.levelAfter;
    const treatName = result.treatName;
    const soundOn = isSoundOnFromToggle();

    bondState = result.state;
    persistState();

    if (soundOn) {
      unlockAndPlay('playTreatFeedback');
    }

    renderPanel();
    showFloatTip('+' + result.gainedAffection + ' 好感');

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
    };

    try {
      if (PetView && typeof PetView.setModifiers === 'function') {
        PetView.setModifiers(Core.getModifiers(prevLevel.index));
      }
    } catch (error) {
      /* 忽略 */
    }
    try {
      if (PetView && typeof PetView.triggerReaction === 'function') {
        PetView.triggerReaction('eat', eatPayload);
      }
    } catch (error) {
      /* 忽略 */
    }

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
      leveledUp: result.leveledUp,
      levelIndex: newLevel.index,
      levelName: newLevel.name,
    });

    if (result.leveledUp) {
      scheduleFeedLevelUp(prevLevel, newLevel, treatName, result);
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
    renderPanel();

    const tipText = treatGained
      ? '+' +
        result.gainedTreats +
        ' ' +
        treatName +
        ' · +' +
        result.gainedAffection +
        ' 好感'
      : '+' + result.gainedAffection + ' 好感 · 零食已满';
    showFloatTip(tipText);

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
        PetView.triggerReaction('celebrate', celebratePayload);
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
          playSoundSafely('playLevelUpCheer');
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
            PetView.triggerReaction('levelUp', levelUpPayload);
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
        bounceBadge();
        announce('好感升级到 ' + Core.getLevelBadgeText(levelIndexAfter) + '！');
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

  function bindEvents() {
    feedBtn.addEventListener('click', function () {
      attemptFeed();
    });
    feedBtn.addEventListener('keydown', handleFeedKeyDown);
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
    getView: getView,
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }

  return api;
});
