(function () {
  'use strict';

  const Core = typeof globalThis !== 'undefined' ? globalThis.PomodoroCore : null;
  const Storage = typeof globalThis !== 'undefined' ? globalThis.PomodoroStorage : null;
  const AudioFx = typeof globalThis !== 'undefined' ? globalThis.PomodoroAudio : null;
  const SessionStorage = typeof globalThis !== 'undefined' ? globalThis.PomodoroSessionStorage : null;

  if (!Core || !Storage || !AudioFx) {
    console.error('[番茄闹钟] 核心脚本加载失败，请检查 index.html 中脚本的加载顺序。');
    return;
  }

  const MODES = Core.MODES;
  const RING_CIRCUMFERENCE = 716.28;
  const TICK_INTERVAL_MS = 250;
  const TOAST_DURATION_MS = 2200;

  const MODE_LABELS = { focus: '专注', shortBreak: '短休息', longBreak: '长休息' };
  const MODE_START_LABELS = { focus: '开始专注', shortBreak: '开始短休', longBreak: '开始长休' };
  const COMPLETED_START_LABELS = { focus: '开始专注', shortBreak: '开始短休息', longBreak: '开始长休息' };

  const TEXT = {
    soundOn: '关闭提示音（M）',
    soundOff: '开启提示音（M）',
    toastSaved: '设置已保存',
    toastSavedNextRound: '设置已保存，新时长将在下一轮生效',
    toastSoundOn: '已开启提示音',
    toastSoundOff: '已静音',
    toastDefaultsRestored: '已恢复默认设置',
    confirmSwitchTitle: '切换计时模式？',
    confirmSkipTitle: '跳过当前阶段？',
    confirmSwitchOk: '确认切换',
    confirmSwitchCancel: '继续当前计时',
    confirmSkipOk: '确认跳过',
    confirmSkipCancel: '取消',
    notifyFileHint: '本地打开时暂不支持系统通知，已使用页面内提醒',
    notifyDeniedHint: '已在浏览器中禁止通知，可到网站权限里重新开启',
    notifyIosHint: '先「添加到主屏幕」，再开启系统提醒',
    notifyUnsupportedHint: '当前浏览器不支持系统通知，已自动使用页面内提醒',
    toastRestoredCompleted: '上一轮计时已在后台完成',
  };

  /* ---------- DOM 引用 ---------- */
  const body = document.body;
  const tabByMode = {};
  Array.prototype.forEach.call(document.querySelectorAll('[data-mode-target]'), function (tab) {
    tabByMode[tab.dataset.modeTarget] = tab;
  });
  const timerPanel = document.getElementById('timer-panel');
  const statusBadge = document.getElementById('status-badge');
  const timerDisplay = document.getElementById('timer-display');
  const ringSub = document.getElementById('ring-sub');
  const progressRing = document.getElementById('progress-ring');
  const completionBanner = document.getElementById('completion-banner');
  const completionTitle = document.getElementById('completion-title');
  const completionDesc = document.getElementById('completion-desc');
  const completionPrimaryBtn = document.getElementById('completion-primary-btn');
  const completionSecondaryBtn = document.getElementById('completion-secondary-btn');
  const primaryActionBtn = document.getElementById('primary-action-btn');
  const resetBtn = document.getElementById('reset-btn');
  const skipBtn = document.getElementById('skip-btn');
  const soundToggleBtn = document.getElementById('sound-toggle-btn');
  const settingsOpenBtn = document.getElementById('settings-open-btn');
  const todayCountValue = document.getElementById('today-count-value');
  const cycleDotsEl = document.getElementById('cycle-dots');
  const cycleDotEls = Array.prototype.slice.call(cycleDotsEl.querySelectorAll('.cycle-dot'));
  const cycleLabelEl = document.getElementById('cycle-label');

  const settingsOverlay = document.getElementById('settings-overlay');
  const settingsModal = document.getElementById('settings-modal');
  const settingsCloseBtn = document.getElementById('settings-close-btn');
  const settingsForm = document.getElementById('settings-form');
  const settingsCancelBtn = document.getElementById('settings-cancel-btn');
  const settingsResetDefaultBtn = document.getElementById('settings-reset-default');
  const settingsSoundToggle = document.getElementById('setting-sound-toggle');
  const settingsSoundTestBtn = document.getElementById('setting-sound-test');
  const settingsNotifyToggle = document.getElementById('setting-notify-toggle');
  const notifyHintEl = document.getElementById('notify-hint');
  const durationInputs = {
    focus: document.getElementById('input-focus'),
    shortBreak: document.getElementById('input-shortBreak'),
    longBreak: document.getElementById('input-longBreak'),
  };
  const durationErrors = {
    focus: document.getElementById('error-focus'),
    shortBreak: document.getElementById('error-shortBreak'),
    longBreak: document.getElementById('error-longBreak'),
  };

  const confirmOverlay = document.getElementById('confirm-overlay');
  const confirmModal = document.getElementById('confirm-modal');
  const confirmTitleEl = document.getElementById('confirm-title');
  const confirmDescEl = document.getElementById('confirm-desc');
  const confirmOkBtn = document.getElementById('confirm-ok-btn');
  const confirmCancelBtn = document.getElementById('confirm-cancel-btn');

  const toastEl = document.getElementById('toast');
  const srAnnouncer = document.getElementById('sr-announcer');

  /* ---------- 运行态 ---------- */
  let state = null;
  let openModal = null; // null | 'settings' | 'confirm'
  let confirmContext = null; // { type: 'switch', target } | { type: 'skip' }
  let lastFocusedElement = null;
  let toastTimer = null;
  let notifyRequestToken = 0;
  let formNotifyChecked = false;
  let lastAnnouncedKey = '';
  let sessionDateKey = Core.getLocalDateKey(new Date());
  let completionEventSeq = 0;
  let activeSessionId = null;
  let sessionSeq = 0;
  let pendingRestoredCompletion = null;
  let audioUnlockedByGesture = false;
  let hasUserActivation = false;

  function resolveStorage() {
    try {
      return window.localStorage;
    } catch (error) {
      return null;
    }
  }

  const storage = resolveStorage();

  /* ---------- 持久化 ---------- */
  function buildSnapshot() {
    return {
      date: new Date(),
      todayCompletedCount: state.todayCompletedCount,
      cycleCount: state.cycleCount,
      soundEnabled: state.soundEnabled,
      notificationsEnabled: state.notificationsEnabled,
      durations: {
        focus: state.durations.focus,
        shortBreak: state.durations.shortBreak,
        longBreak: state.durations.longBreak,
      },
    };
  }

  function persist() {
    Storage.savePersistedState(storage, buildSnapshot());
  }

  // 页面长时间停留跨越本地自然日时，自动将今日计数与节拍归零
  function refreshLocalDay() {
    const todayKey = Core.getLocalDateKey(new Date());
    if (todayKey === sessionDateKey) {
      return false;
    }
    sessionDateKey = todayKey;
    if (state.todayCompletedCount !== 0 || state.cycleCount !== 0) {
      state = Object.assign({}, state, { todayCompletedCount: 0, cycleCount: 0 });
      persist();
      return true;
    }
    return false;
  }

  /* ---------- 运行态恢复、原生桥与后台保底（渐进增强，不阻塞主流程） ---------- */
  function getNativeBridge() {
    try {
      const bridge = typeof globalThis !== 'undefined' ? globalThis.PomodoroNativeBridge : null;
      return bridge && typeof bridge === 'object' ? bridge : null;
    } catch (error) {
      return null;
    }
  }

  function newSessionId(nowMs) {
    sessionSeq += 1;
    if (SessionStorage && typeof SessionStorage.createSessionId === 'function') {
      return SessionStorage.createSessionId(nowMs, sessionSeq);
    }
    return 's_' + nowMs + '_' + sessionSeq;
  }

  function saveRunningSession(nowMs) {
    if (!SessionStorage || typeof SessionStorage.saveRunningSession !== 'function' || !activeSessionId) {
      return;
    }
    try {
      SessionStorage.saveRunningSession(storage, state, activeSessionId, nowMs);
    } catch (error) {
      /* 存储不可用时静默降级 */
    }
  }

  function savePausedSession(nowMs) {
    if (!SessionStorage || typeof SessionStorage.savePausedSession !== 'function' || !activeSessionId) {
      return;
    }
    try {
      SessionStorage.savePausedSession(storage, state, activeSessionId, nowMs);
    } catch (error) {
      /* 忽略 */
    }
  }

  function refreshSessionSnapshot() {
    if (!state || !activeSessionId) {
      return;
    }
    const now = Date.now();
    if (state.status === 'running') {
      saveRunningSession(now);
    } else if (state.status === 'paused') {
      savePausedSession(now);
    }
  }

  function cancelNativeCompletion(sessionId) {
    const bridge = getNativeBridge();
    if (!bridge || typeof bridge.cancelCompletion !== 'function' || !sessionId) {
      return;
    }
    try {
      const result = bridge.cancelCompletion(sessionId);
      if (result && typeof result.catch === 'function') {
        result.catch(function () {});
      }
    } catch (error) {
      /* 忽略 */
    }
  }

  function clearActiveSession() {
    const sessionId = activeSessionId;
    activeSessionId = null;
    if (!sessionId) {
      return;
    }
    if (SessionStorage && typeof SessionStorage.clearActiveSession === 'function') {
      try {
        SessionStorage.clearActiveSession(storage, sessionId);
      } catch (error) {
        /* 忽略 */
      }
    }
    cancelNativeCompletion(sessionId);
  }

  function getScheduledCompletionCopy() {
    const durations = state.durations;
    if (state.mode === 'focus') {
      const nextCycle = Math.min(Core.CYCLE_TARGET, (state.cycleCount % Core.CYCLE_TARGET) + 1);
      if (nextCycle >= Core.CYCLE_TARGET) {
        return {
          title: '已完成 4 个番茄！',
          body: '辛苦了，建议长休息 ' + durations.longBreak + ' 分钟充分恢复。',
        };
      }
      return {
        title: '番茄专注已完成',
        body: '太棒了！休息 ' + durations.shortBreak + ' 分钟再继续吧。',
      };
    }
    return {
      title: '休息时间结束',
      body: '准备好进入下一轮 ' + durations.focus + ' 分钟专注了吗？',
    };
  }

  function scheduleNativeCompletion() {
    const bridge = getNativeBridge();
    if (!bridge || typeof bridge.scheduleCompletion !== 'function') {
      return;
    }
    if (!activeSessionId || state.status !== 'running' || typeof state.endTimestamp !== 'number') {
      return;
    }
    try {
      const copy = getScheduledCompletionCopy();
      const result = bridge.scheduleCompletion({
        sessionId: activeSessionId,
        triggerAtMs: state.endTimestamp,
        title: copy.title,
        body: copy.body,
      });
      if (result && typeof result.catch === 'function') {
        result.catch(function () {});
      }
    } catch (error) {
      /* 原生桥异常不影响 Web 主流程 */
    }
  }

  function triggerCompletionHaptic() {
    if (!state.soundEnabled) {
      return;
    }
    const bridge = getNativeBridge();
    if (bridge && typeof bridge.vibrate === 'function') {
      try {
        bridge.vibrate([160, 80, 160]);
        return;
      } catch (error) {
        /* 回退 Web 震动 */
      }
    }
    try {
      const userActivated =
        typeof navigator !== 'undefined' && navigator.userActivation
          ? navigator.userActivation.hasBeenActive === true
          : hasUserActivation;
      if (!userActivated) {
        return;
      }
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate([160, 80, 160]);
      }
    } catch (error) {
      /* 不支持则静默跳过 */
    }
  }

  /* ---------- Toast 与播报 ---------- */
  function showToast(message) {
    toastEl.textContent = message;
    toastEl.classList.add('is-visible');
    if (toastTimer) {
      window.clearTimeout(toastTimer);
    }
    toastTimer = window.setTimeout(function () {
      toastEl.classList.remove('is-visible');
      toastTimer = null;
    }, TOAST_DURATION_MS);
  }

  function announceStateChange() {
    const key = state.mode + '|' + state.status;
    if (key === lastAnnouncedKey) {
      return;
    }
    lastAnnouncedKey = key;
    if (state.status === 'completed') {
      const copy = getCompletionCopy();
      srAnnouncer.textContent = copy ? copy.title + '。' + copy.desc : getStatusBadgeText();
    } else {
      srAnnouncer.textContent = getStatusBadgeText() + '。' + getRingSubText();
    }
  }

  /* ---------- 展示文案计算 ---------- */
  function getStatusBadgeText() {
    if (state.status === 'completed') {
      return state.mode === 'focus' ? '本轮专注完成' : '休息结束';
    }
    if (state.status === 'paused') {
      return '已暂停';
    }
    if (state.status === 'running') {
      if (state.mode === 'focus') return '专注中';
      if (state.mode === 'shortBreak') return '短休息中';
      return '长休息中';
    }
    if (state.mode === 'focus') return '准备专注';
    if (state.mode === 'shortBreak') return '准备短休息';
    return '准备长休息';
  }

  function getRingSubText() {
    const cycle = state.cycleCount;
    if (state.status === 'completed') {
      return state.mode === 'focus'
        ? '今日已完成 ' + state.todayCompletedCount + ' 个番茄'
        : '准备开启下一轮专注';
    }
    if (state.status === 'paused') {
      return '按空格键或点击继续';
    }
    if (state.status === 'running') {
      if (state.mode === 'focus') {
        return '本轮第 ' + ((cycle % Core.CYCLE_TARGET) + 1) + ' / 4 个番茄';
      }
      if (state.mode === 'shortBreak') return '离开屏幕活动一下吧';
      return '放松身心，无需看时间';
    }
    if (state.mode === 'focus') {
      return '本轮进度 ' + cycle + ' / 4';
    }
    if (state.mode === 'shortBreak') return '小憩片刻，放松双眼';
    return '充分休息，恢复精力';
  }

  function getRingProgress() {
    if (state.status === 'idle') {
      return 1;
    }
    if (state.status === 'completed') {
      return 0;
    }
    const total = state.totalMs > 0 ? state.totalMs : state.durations[state.mode] * 60000;
    if (!(total > 0)) {
      return 0;
    }
    return Math.min(1, Math.max(0, state.remainingMs / total));
  }

  function getCompletionCopy() {
    if (state.status !== 'completed') {
      return null;
    }
    const durations = state.durations;
    if (state.mode === 'focus') {
      if (state.cycleCount >= Core.CYCLE_TARGET) {
        return {
          title: '已完成 4 个番茄！',
          desc: '专注力满满，建议进入 ' + durations.longBreak + ' 分钟长休息恢复精力',
          primary: '开始长休息',
          secondary: '只短休一下',
          notifyTitle: '已完成 4 个番茄！',
          notifyBody: '辛苦了，建议长休息 ' + durations.longBreak + ' 分钟充分恢复。',
        };
      }
      return {
        title: '这一轮专注完成啦',
        desc: '起身活动一下，来个 ' + durations.shortBreak + ' 分钟短休息吧',
        primary: '开始短休息',
        secondary: '再专注一轮',
        notifyTitle: '番茄专注已完成',
        notifyBody: '太棒了！休息 ' + durations.shortBreak + ' 分钟再继续吧。',
      };
    }
    const isShort = state.mode === 'shortBreak';
    return {
      title: isShort ? '短休息结束' : '长休息结束',
      desc: isShort
        ? '状态调整好了吗？准备开启下一轮专注'
        : '新一轮 4 番茄节奏已就绪，继续保持好状态',
      primary: '开始专注',
      secondary: '稍后再说',
      notifyTitle: '休息时间结束',
      notifyBody: '准备好进入下一轮 ' + durations.focus + ' 分钟专注了吗？',
    };
  }

  function getPrimaryAction() {
    if (state.status === 'idle') {
      return { kind: 'start', label: MODE_START_LABELS[state.mode] };
    }
    if (state.status === 'running') {
      return { kind: 'pause', label: '暂停' };
    }
    if (state.status === 'paused') {
      return { kind: 'resume', label: '继续' };
    }
    const next = state.recommendedNextMode || Core.getRecommendedNextMode(state.mode, state.cycleCount);
    return { kind: 'next', label: COMPLETED_START_LABELS[next], next: next };
  }

  /* ---------- 渲染 ---------- */
  function renderSoundButton() {
    const soundOn = state.soundEnabled;
    const label = soundOn ? TEXT.soundOn : TEXT.soundOff;
    soundToggleBtn.classList.toggle('is-muted', !soundOn);
    soundToggleBtn.setAttribute('aria-pressed', soundOn ? 'false' : 'true');
    soundToggleBtn.setAttribute('aria-label', label);
    soundToggleBtn.setAttribute('title', label);
  }

  function renderStats() {
    const cycle = Math.max(0, Math.min(Core.CYCLE_TARGET, state.cycleCount));
    todayCountValue.textContent = String(state.todayCompletedCount);
    cycleDotsEl.setAttribute('aria-label', '本轮进度 ' + cycle + '/' + Core.CYCLE_TARGET);
    cycleDotEls.forEach(function (dot, index) {
      dot.classList.toggle('is-filled', index < cycle);
    });
    if (cycle >= Core.CYCLE_TARGET) {
      cycleLabelEl.textContent = '建议长休息';
      cycleLabelEl.classList.add('is-full');
    } else {
      cycleLabelEl.textContent = '本轮 ' + cycle + '/4';
      cycleLabelEl.classList.remove('is-full');
    }
  }

  function renderCompletionBanner() {
    const copy = getCompletionCopy();
    if (!copy) {
      completionBanner.hidden = true;
      return;
    }
    completionTitle.textContent = copy.title;
    completionDesc.textContent = copy.desc;
    completionPrimaryBtn.textContent = copy.primary;
    completionSecondaryBtn.textContent = copy.secondary;
    completionBanner.hidden = false;
  }

  function render() {
    body.dataset.mode = state.mode;
    body.dataset.status = state.status;

    MODES.forEach(function (mode) {
      const tab = tabByMode[mode];
      if (!tab) return;
      const selected = mode === state.mode;
      tab.setAttribute('aria-selected', selected ? 'true' : 'false');
      tab.classList.toggle('is-active', selected);
    });
    timerPanel.setAttribute('aria-labelledby', 'tab-' + state.mode);

    statusBadge.textContent = getStatusBadgeText();
    ringSub.textContent = getRingSubText();

    const timeText = Core.formatTime(state.remainingMs);
    if (timerDisplay.textContent !== timeText) {
      timerDisplay.textContent = timeText;
    }

    const progress = getRingProgress();
    const offsetText = (RING_CIRCUMFERENCE * (1 - progress)).toFixed(2);
    progressRing.setAttribute('stroke-dasharray', String(RING_CIRCUMFERENCE));
    progressRing.setAttribute('stroke-dashoffset', offsetText);
    progressRing.style.strokeDashoffset = offsetText;

    const primary = getPrimaryAction();
    primaryActionBtn.textContent = primary.label;
    primaryActionBtn.setAttribute('aria-label', primary.label);
    resetBtn.disabled = state.status === 'idle';

    renderCompletionBanner();
    renderStats();
    renderSoundButton();

    document.title = Core.formatDocumentTitle(state);
    announceStateChange();
  }

  /* ---------- 计时核心操作 ---------- */
  function unlockAudioNow() {
    hasUserActivation = true;
    audioUnlockedByGesture = true;
    try {
      AudioFx.unlockAudio();
    } catch (error) {
      /* 忽略自动播放策略导致的异常 */
    }
  }

  function handleCompletion() {
    if (state.status !== 'completed') {
      return;
    }
    if (openModal === 'confirm') {
      closeConfirmModal(true);
    }
    const copy = getCompletionCopy();
    const completedSessionId = activeSessionId;
    const rewardToken = completedSessionId
      ? 'session:' + completedSessionId
      : 'c' + (++completionEventSeq);
    if (state.soundEnabled) {
      try {
        AudioFx.playCompletionChime();
      } catch (error) {
        /* 音频播放失败不阻塞主流程 */
      }
    }
    if (state.notificationsEnabled && copy) {
      try {
        AudioFx.sendBrowserNotification(copy.notifyTitle, copy.notifyBody);
      } catch (error) {
        /* 通知失败静默降级为站内提醒 */
      }
    }
    persist();
    if (completedSessionId && SessionStorage && typeof SessionStorage.clearActiveSession === 'function') {
      try {
        SessionStorage.clearActiveSession(storage, completedSessionId);
      } catch (error) {
        /* 忽略 */
      }
    }
    activeSessionId = null;
    cancelNativeCompletion(completedSessionId);
    triggerCompletionHaptic();
    if (typeof globalThis !== 'undefined' && globalThis.PomodoroBondView && typeof globalThis.PomodoroBondView.onFocusCompleted === 'function') {
      try {
        globalThis.PomodoroBondView.onFocusCompleted({
          mode: state.completedMode || state.mode,
          token: rewardToken,
          atMs: Date.now(),
          soundEnabled: state.soundEnabled,
        });
      } catch (error) {
        /* 好感发奖异常不阻塞计时主流程 */
      }
    }
    if (typeof globalThis !== 'undefined' && globalThis.PomodoroShopView && typeof globalThis.PomodoroShopView.onFocusCompleted === 'function') {
      try {
        globalThis.PomodoroShopView.onFocusCompleted({
          mode: state.completedMode || state.mode,
          token: rewardToken,
          atMs: Date.now(),
          totalMs: state.totalMs,
          soundEnabled: state.soundEnabled,
        });
      } catch (error) {
        /* 商店发币异常不阻塞计时主流程 */
      }
    }
  }

  function handleTick() {
    if (!state) {
      return;
    }
    const dayChanged = refreshLocalDay();
    if (state.status !== 'running') {
      if (dayChanged) {
        render();
      }
      return;
    }
    const result = Core.tickTimer(state, Date.now());
    if (result.justCompleted) {
      state = result.state;
      handleCompletion();
      render();
      return;
    }
    if (result.state !== state) {
      state = result.state;
      render();
    }
  }

  function handlePrimaryAction() {
    if (openModal) {
      return;
    }
    const action = getPrimaryAction();
    if (action.kind === 'start' || action.kind === 'resume') {
      unlockAudioNow();
      const now = Date.now();
      if (state.status === 'idle' || !activeSessionId) {
        activeSessionId = newSessionId(now);
      }
      state = Core.startTimer(state, now);
      saveRunningSession(now);
      scheduleNativeCompletion();
      persist();
      render();
      return;
    }
    if (action.kind === 'pause') {
      const now = Date.now();
      state = Core.pauseTimer(state, now);
      if (state.status === 'completed') {
        handleCompletion();
      } else {
        savePausedSession(now);
        cancelNativeCompletion(activeSessionId);
      }
      persist();
      render();
      return;
    }
    if (action.kind === 'next') {
      unlockAudioNow();
      const now = Date.now();
      state = Core.switchMode(state, action.next);
      activeSessionId = newSessionId(now);
      state = Core.startTimer(state, now);
      saveRunningSession(now);
      scheduleNativeCompletion();
      persist();
      render();
    }
  }

  function handleReset() {
    if (state.status === 'idle') {
      return;
    }
    state = Core.resetTimer(state);
    clearActiveSession();
    persist();
    render();
  }

  function handleSkip() {
    if (openModal) {
      return;
    }
    if (state.status === 'running' || state.status === 'paused') {
      openConfirmModal({ type: 'skip' });
      return;
    }
    state = Core.skipPhase(state);
    clearActiveSession();
    persist();
    render();
  }

  function requestModeSwitch(targetMode) {
    if (openModal) {
      return;
    }
    if (MODES.indexOf(targetMode) === -1) {
      return;
    }
    if (targetMode === state.mode) {
      if (state.status === 'idle' || state.status === 'running' || state.status === 'paused') {
        return;
      }
      // completed 态点击当前模式：关闭完成横幅并回到空闲态
      state = Core.switchMode(state, targetMode);
      clearActiveSession();
      persist();
      render();
      return;
    }
    if (Core.needsModeSwitchConfirm(state, targetMode)) {
      openConfirmModal({ type: 'switch', target: targetMode });
      return;
    }
    state = Core.switchMode(state, targetMode);
    clearActiveSession();
    persist();
    render();
  }

  function handleCompletionPrimary() {
    if (state.status !== 'completed') {
      return;
    }
    const target = state.recommendedNextMode || Core.getRecommendedNextMode(state.mode, state.cycleCount);
    unlockAudioNow();
    const now = Date.now();
    state = Core.switchMode(state, target);
    activeSessionId = newSessionId(now);
    state = Core.startTimer(state, now);
    saveRunningSession(now);
    scheduleNativeCompletion();
    persist();
    render();
  }

  function handleCompletionSecondary() {
    if (state.status !== 'completed') {
      return;
    }
    if (state.mode === 'focus') {
      const target = state.cycleCount >= Core.CYCLE_TARGET ? 'shortBreak' : 'focus';
      unlockAudioNow();
      const now = Date.now();
      state = Core.switchMode(state, target);
      activeSessionId = newSessionId(now);
      state = Core.startTimer(state, now);
      saveRunningSession(now);
      scheduleNativeCompletion();
    } else {
      // 休息结束后的「稍后再说」：回到专注空闲态，不自动开始
      state = Core.switchMode(state, 'focus');
      clearActiveSession();
    }
    persist();
    render();
  }

  function toggleSound() {
    if (openModal) {
      return;
    }
    state = Object.assign({}, state, { soundEnabled: !state.soundEnabled });
    if (state.soundEnabled) {
      unlockAudioNow();
      showToast(TEXT.toastSoundOn);
    } else {
      showToast(TEXT.toastSoundOff);
    }
    persist();
    render();
  }

  /* ---------- 焦点与模态框辅助 ---------- */
  function getFocusableElements(container) {
    const selector = 'button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';
    return Array.prototype.slice.call(container.querySelectorAll(selector)).filter(function (element) {
      if (element.hasAttribute('hidden')) {
        return false;
      }
      if (element.closest('[hidden]')) {
        return false;
      }
      return element.tabIndex >= 0;
    });
  }

  function trapFocus(event) {
    const panel = openModal === 'settings' ? settingsModal : openModal === 'confirm' ? confirmModal : null;
    if (!panel) {
      return;
    }
    const focusables = getFocusableElements(panel);
    if (focusables.length === 0) {
      event.preventDefault();
      panel.focus();
      return;
    }
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement;
    if (event.shiftKey) {
      if (active === first || !panel.contains(active)) {
        event.preventDefault();
        last.focus();
      }
    } else if (active === last || !panel.contains(active)) {
      event.preventDefault();
      first.focus();
    }
  }

  function restoreFocus() {
    const target = lastFocusedElement;
    lastFocusedElement = null;
    if (target && typeof target.focus === 'function' && document.contains(target)) {
      try {
        target.focus({ preventScroll: true });
      } catch (error) {
        target.focus();
      }
    }
  }

  function isNotificationGranted() {
    return AudioFx.isNotificationSupported() && window.Notification.permission === 'granted';
  }

  function isIosSafariUninstalledForHint() {
    try {
      const Pwa = typeof globalThis !== 'undefined' ? globalThis.PomodoroPwa : null;
      if (Pwa && typeof Pwa.isIosSafariUninstalled === 'function') {
        return Pwa.isIosSafariUninstalled();
      }
      const nav = window.navigator || {};
      const ua = typeof nav.userAgent === 'string' ? nav.userAgent : '';
      const ios = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && (nav.maxTouchPoints || 0) > 1);
      const inApp = /MicroMessenger/i.test(ua) || /QQ\//i.test(ua);
      return (
        ios &&
        !inApp &&
        /Safari/i.test(ua) &&
        !/(CriOS|FxiOS|EdgiOS)/i.test(ua) &&
        nav.standalone !== true
      );
    } catch (error) {
      return false;
    }
  }

  function getNotifyUnavailableHint() {
    const protocol = (window.location && window.location.protocol) || '';
    if (protocol === 'file:') {
      return TEXT.notifyFileHint;
    }
    try {
      if (typeof window.Notification !== 'undefined' && window.Notification.permission === 'denied') {
        return TEXT.notifyDeniedHint;
      }
    } catch (error) {
      /* 忽略 */
    }
    if (isIosSafariUninstalledForHint()) {
      return TEXT.notifyIosHint;
    }
    return TEXT.notifyUnsupportedHint;
  }

  function syncNotifyControl() {
    if (!AudioFx.isNotificationSupported()) {
      formNotifyChecked = false;
      settingsNotifyToggle.disabled = true;
      settingsNotifyToggle.checked = false;
      notifyHintEl.hidden = false;
      notifyHintEl.textContent = getNotifyUnavailableHint();
      return;
    }
    if (window.Notification.permission === 'denied') {
      formNotifyChecked = false;
      settingsNotifyToggle.disabled = true;
      settingsNotifyToggle.checked = false;
      notifyHintEl.hidden = false;
      notifyHintEl.textContent = TEXT.notifyDeniedHint;
      return;
    }
    settingsNotifyToggle.disabled = false;
    settingsNotifyToggle.checked = formNotifyChecked;
    notifyHintEl.hidden = true;
    notifyHintEl.textContent = '';
  }

  function clearDurationErrors() {
    MODES.forEach(function (mode) {
      durationInputs[mode].classList.remove('is-invalid');
      durationInputs[mode].removeAttribute('aria-invalid');
      durationErrors[mode].textContent = '';
    });
  }

  function resetSettingsForm() {
    MODES.forEach(function (mode) {
      durationInputs[mode].value = String(state.durations[mode]);
    });
    clearDurationErrors();
    settingsSoundToggle.checked = state.soundEnabled;
    formNotifyChecked = state.notificationsEnabled && isNotificationGranted();
    syncNotifyControl();
  }

  function openSettingsModal() {
    if (openModal) {
      return;
    }
    lastFocusedElement = document.activeElement;
    openModal = 'settings';
    notifyRequestToken += 1;
    resetSettingsForm();
    settingsOverlay.hidden = false;
    body.classList.add('modal-open');
    try {
      durationInputs.focus.focus({ preventScroll: true });
    } catch (error) {
      durationInputs.focus.focus();
    }
  }

  function closeSettingsModal(shouldRestoreFocus) {
    if (openModal !== 'settings') {
      return;
    }
    notifyRequestToken += 1;
    settingsOverlay.hidden = true;
    body.classList.remove('modal-open');
    openModal = null;
    if (shouldRestoreFocus !== false) {
      restoreFocus();
    }
  }

  function openConfirmModal(context) {
    if (openModal) {
      return;
    }
    lastFocusedElement = document.activeElement;
    confirmContext = context;
    if (context.type === 'switch') {
      confirmTitleEl.textContent = TEXT.confirmSwitchTitle;
      confirmDescEl.textContent = '当前「' + MODE_LABELS[state.mode] + '」尚未结束，切换到「' +
        MODE_LABELS[context.target] + '」将清空本次进度。';
      confirmOkBtn.textContent = TEXT.confirmSwitchOk;
      confirmCancelBtn.textContent = TEXT.confirmSwitchCancel;
    } else {
      confirmTitleEl.textContent = TEXT.confirmSkipTitle;
      confirmDescEl.textContent = state.mode === 'focus'
        ? '跳过后本次专注不会计入今日番茄数，也不会获得零食与好感度，确定跳过吗？'
        : '确定提前结束当前休息并进入下一阶段吗？';
      confirmOkBtn.textContent = TEXT.confirmSkipOk;
      confirmCancelBtn.textContent = TEXT.confirmSkipCancel;
    }
    openModal = 'confirm';
    confirmOverlay.hidden = false;
    body.classList.add('modal-open');
    try {
      confirmCancelBtn.focus({ preventScroll: true });
    } catch (error) {
      confirmCancelBtn.focus();
    }
  }

  function closeConfirmModal(shouldRestoreFocus) {
    if (openModal !== 'confirm') {
      return;
    }
    confirmOverlay.hidden = true;
    body.classList.remove('modal-open');
    openModal = null;
    confirmContext = null;
    if (shouldRestoreFocus !== false) {
      restoreFocus();
    }
  }

  function handleConfirmOk() {
    if (openModal !== 'confirm' || !confirmContext) {
      return;
    }
    const context = confirmContext;
    if (context.type === 'switch') {
      state = Core.switchMode(state, context.target);
    } else {
      state = Core.skipPhase(state);
    }
    clearActiveSession();
    closeConfirmModal(true);
    persist();
    render();
  }

  /* ---------- 设置弹层交互 ---------- */
  function parseDurationInput(input) {
    const raw = String(input.value).trim();
    if (raw === '') {
      return NaN;
    }
    return Number(raw);
  }

  function showDurationErrors(errors) {
    clearDurationErrors();
    let firstInvalid = null;
    MODES.forEach(function (mode) {
      const message = errors && errors[mode];
      if (!message) return;
      durationInputs[mode].classList.add('is-invalid');
      durationInputs[mode].setAttribute('aria-invalid', 'true');
      durationErrors[mode].textContent = message;
      if (!firstInvalid) {
        firstInvalid = durationInputs[mode];
      }
    });
    if (firstInvalid) {
      try {
        firstInvalid.focus({ preventScroll: true });
      } catch (error) {
        firstInvalid.focus();
      }
    }
  }

  function handleSettingsSubmit(event) {
    event.preventDefault();
    if (openModal !== 'settings') {
      return;
    }
    const parsed = {
      focus: parseDurationInput(durationInputs.focus),
      shortBreak: parseDurationInput(durationInputs.shortBreak),
      longBreak: parseDurationInput(durationInputs.longBreak),
    };
    const validation = Core.validateDurations(parsed);
    if (!validation.valid) {
      showDurationErrors(validation.errors);
      return;
    }
    const notificationsEnabled = formNotifyChecked && isNotificationGranted();
    const result = Core.applySettings(state, {
      durations: parsed,
      soundEnabled: settingsSoundToggle.checked,
      notificationsEnabled: notificationsEnabled,
    });
    if (!result.valid) {
      showDurationErrors(result.errors);
      return;
    }
    state = result.state;
    persist();
    closeSettingsModal(true);
    render();
    showToast(result.appliedImmediately ? TEXT.toastSaved : TEXT.toastSavedNextRound);
  }

  function handleResetDefaults() {
    if (openModal !== 'settings') {
      return;
    }
    const defaults = Core.DEFAULT_DURATIONS;
    const defaultsCopy = {
      focus: defaults.focus,
      shortBreak: defaults.shortBreak,
      longBreak: defaults.longBreak,
    };
    durationInputs.focus.value = String(defaultsCopy.focus);
    durationInputs.shortBreak.value = String(defaultsCopy.shortBreak);
    durationInputs.longBreak.value = String(defaultsCopy.longBreak);
    clearDurationErrors();
    settingsSoundToggle.checked = true;
    formNotifyChecked = false;
    syncNotifyControl();

    const result = Core.applySettings(state, {
      durations: defaultsCopy,
      soundEnabled: true,
      notificationsEnabled: false,
    });
    if (result.valid) {
      state = result.state;
      persist();
    }
    closeSettingsModal(true);
    render();
    showToast(TEXT.toastDefaultsRestored);
  }

  function handleSoundTest() {
    try {
      unlockAudioNow();
      AudioFx.playCompletionChime();
    } catch (error) {
      /* 试听失败不影响设置 */
    }
  }

  function handleNotifyToggleChange() {
    if (openModal !== 'settings') {
      return;
    }
    if (!settingsNotifyToggle.checked) {
      formNotifyChecked = false;
      syncNotifyControl();
      return;
    }
    if (!isNotificationGranted()) {
      if (!AudioFx.isNotificationSupported()) {
        formNotifyChecked = false;
        syncNotifyControl();
        return;
      }
      if (window.Notification.permission === 'denied') {
        formNotifyChecked = false;
        syncNotifyControl();
        return;
      }
      const token = ++notifyRequestToken;
      formNotifyChecked = true;
      settingsNotifyToggle.disabled = true;
      let permissionPromise;
      try {
        permissionPromise = window.Notification.requestPermission();
      } catch (error) {
        formNotifyChecked = false;
        syncNotifyControl();
        return;
      }
      Promise.resolve(permissionPromise).then(function (permission) {
        if (token !== notifyRequestToken || openModal !== 'settings') {
          return;
        }
        formNotifyChecked = permission === 'granted';
        syncNotifyControl();
      }).catch(function () {
        if (token !== notifyRequestToken || openModal !== 'settings') {
          return;
        }
        formNotifyChecked = false;
        syncNotifyControl();
      });
      return;
    }
    formNotifyChecked = true;
    syncNotifyControl();
  }

  /* ---------- 键盘事件 ---------- */
  function isEditableElement(element) {
    if (!element || element === document.body || element === document.documentElement) {
      return false;
    }
    if (element.isContentEditable) {
      return true;
    }
    const tag = element.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  }

  function handleKeyDown(event) {
    if (event.defaultPrevented) {
      return;
    }
    if (event.isComposing) {
      return;
    }
    if (openModal) {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (openModal === 'settings') {
          closeSettingsModal(true);
        } else if (openModal === 'confirm') {
          closeConfirmModal(true);
        }
        return;
      }
      if (event.key === 'Tab') {
        trapFocus(event);
      }
      return;
    }
    if (isEditableElement(document.activeElement)) {
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }
    if (event.key === ' ' || event.key === 'Spacebar' || event.code === 'Space') {
      event.preventDefault();
      if (!event.repeat) {
        handlePrimaryAction();
      }
      return;
    }
    if (event.repeat) {
      return;
    }
    let key = event.key;
    if (typeof key !== 'string') {
      return;
    }
    if (key.length === 1) {
      key = key.toLowerCase();
    }
    switch (key) {
      case 'r':
        event.preventDefault();
        handleReset();
        break;
      case 's':
        event.preventDefault();
        handleSkip();
        break;
      case 'm':
        event.preventDefault();
        toggleSound();
        break;
      case '1':
        event.preventDefault();
        requestModeSwitch('focus');
        break;
      case '2':
        event.preventDefault();
        requestModeSwitch('shortBreak');
        break;
      case '3':
        event.preventDefault();
        requestModeSwitch('longBreak');
        break;
      default:
        break;
    }
  }

  function handleVisibilityChange() {
    if (!state) {
      return;
    }
    if (document.hidden) {
      refreshSessionSnapshot();
      return;
    }
    tryRecoverAudio();
    handleTick();
  }

  function tryRecoverAudio() {
    if (!audioUnlockedByGesture) {
      return;
    }
    try {
      if (AudioFx && typeof AudioFx.unlockAudio === 'function') {
        AudioFx.unlockAudio();
      }
    } catch (error) {
      /* 忽略 */
    }
  }

  function handlePageHide() {
    if (!state) {
      return;
    }
    persist();
    refreshSessionSnapshot();
  }

  function handlePageShow(event) {
    if (event && event.persisted) {
      tryRecoverAudio();
    }
    if (state) {
      handleTick();
    }
  }

  function handleUserGestureAudio() {
    hasUserActivation = true;
    audioUnlockedByGesture = true;
    tryRecoverAudio();
  }

  function handlePwaToast(event) {
    const message = event && event.detail && event.detail.message;
    if (typeof message === 'string' && message) {
      showToast(message);
    }
  }

  /* ---------- 事件绑定与启动 ---------- */
  function bindEvents() {
    MODES.forEach(function (mode) {
      const tab = tabByMode[mode];
      if (tab) {
        tab.addEventListener('click', function () {
          requestModeSwitch(mode);
        });
      }
      durationInputs[mode].addEventListener('input', function () {
        durationInputs[mode].classList.remove('is-invalid');
        durationInputs[mode].removeAttribute('aria-invalid');
        durationErrors[mode].textContent = '';
      });
    });

    primaryActionBtn.addEventListener('click', handlePrimaryAction);
    resetBtn.addEventListener('click', handleReset);
    skipBtn.addEventListener('click', handleSkip);
    completionPrimaryBtn.addEventListener('click', handleCompletionPrimary);
    completionSecondaryBtn.addEventListener('click', handleCompletionSecondary);
    soundToggleBtn.addEventListener('click', toggleSound);
    settingsOpenBtn.addEventListener('click', openSettingsModal);

    settingsCloseBtn.addEventListener('click', function () {
      closeSettingsModal(true);
    });
    settingsCancelBtn.addEventListener('click', function () {
      closeSettingsModal(true);
    });
    settingsForm.addEventListener('submit', handleSettingsSubmit);
    settingsResetDefaultBtn.addEventListener('click', handleResetDefaults);
    settingsSoundTestBtn.addEventListener('click', handleSoundTest);
    settingsNotifyToggle.addEventListener('change', handleNotifyToggleChange);
    settingsOverlay.addEventListener('click', function (event) {
      if (event.target === settingsOverlay) {
        closeSettingsModal(true);
      }
    });

    confirmOkBtn.addEventListener('click', handleConfirmOk);
    confirmCancelBtn.addEventListener('click', function () {
      closeConfirmModal(true);
    });
    confirmOverlay.addEventListener('click', function (event) {
      if (event.target === confirmOverlay) {
        closeConfirmModal(true);
      }
    });

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    document.addEventListener('pwa:toast', handlePwaToast);
    window.addEventListener('focus', handleTick);
    window.addEventListener('pageshow', handlePageShow);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handlePageHide);
    document.addEventListener('pointerdown', handleUserGestureAudio, { passive: true });
    document.addEventListener('touchstart', handleUserGestureAudio, { passive: true });
  }

  function init() {
    const persisted = Storage.loadPersistedState(storage, new Date());
    state = Core.createInitialState(persisted);
    let restored = null;
    if (SessionStorage && typeof SessionStorage.restoreOnLaunch === 'function') {
      try {
        restored = SessionStorage.restoreOnLaunch(storage, state, Date.now());
        if (restored && restored.state) {
          state = restored.state;
        }
        if (restored && restored.sessionId && !restored.settled) {
          activeSessionId = restored.sessionId;
        }
      } catch (error) {
        restored = null;
      }
    }
    bindEvents();
    if (restored && restored.settled) {
      pendingRestoredCompletion = { sessionId: restored.sessionId };
      try {
        persist();
      } catch (error) {
        /* 忽略 */
      }
    }
    render();
    window.setInterval(handleTick, TICK_INTERVAL_MS);
    if (pendingRestoredCompletion) {
      const finishRestored = function () {
        const pending = pendingRestoredCompletion;
        pendingRestoredCompletion = null;
        if (!pending) {
          return;
        }
        if (state.status === 'completed') {
          activeSessionId = pending.sessionId;
          handleCompletion();
          render();
          showToast(TEXT.toastRestoredCompleted);
        }
      };
      if (document.readyState === 'complete') {
        window.setTimeout(finishRestored, 0);
      } else {
        document.addEventListener('DOMContentLoaded', finishRestored, { once: true });
      }
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  /* ---------- 桌面小宠桥（仅追加注册，不参与计时状态机与主循环） ---------- */
  try {
    if (typeof globalThis !== 'undefined') {
      const existingBridge = globalThis.PomodoroDesktopBridge;
      const bridge =
        existingBridge && typeof existingBridge === 'object'
          ? existingBridge
          : (globalThis.PomodoroDesktopBridge = {});

      bridge.getTimerSnapshot = function () {
        try {
          if (!state) return null;
          const primary = getPrimaryAction();
          const completion = getCompletionCopy();
          return {
            mode: state.mode,
            status: state.status,
            remainingMs: state.remainingMs,
            totalMs: state.totalMs,
            endTimestamp: state.endTimestamp,
            todayCompletedCount: state.todayCompletedCount,
            cycleCount: state.cycleCount,
            soundEnabled: state.soundEnabled,
            notificationsEnabled: state.notificationsEnabled,
            completedMode: state.completedMode,
            recommendedNextMode:
              state.recommendedNextMode ||
              (state.status === 'completed'
                ? Core.getRecommendedNextMode(state.mode, state.cycleCount)
                : null),
            durations: {
              focus: state.durations.focus,
              shortBreak: state.durations.shortBreak,
              longBreak: state.durations.longBreak,
            },
            primary: {
              kind: primary.kind,
              label: primary.label,
              next: primary.next || null,
            },
            completion: completion
              ? {
                  title: completion.title,
                  desc: completion.desc,
                  primary: completion.primary,
                  secondary: completion.secondary,
                }
              : null,
          };
        } catch (error) {
          return null;
        }
      };

      bridge.tickNow = function () {
        try {
          if (!state) {
            return { justCompleted: false, snapshot: null };
          }
          const dayChanged = refreshLocalDay();
          if (state.status === 'running') {
            const result = Core.tickTimer(state, Date.now());
            if (result.justCompleted) {
              state = result.state;
              handleCompletion();
              render();
              return {
                justCompleted: true,
                snapshot: bridge.getTimerSnapshot ? bridge.getTimerSnapshot() : null,
              };
            }
            if (result.state !== state) {
              state = result.state;
              render();
            }
          } else if (dayChanged) {
            render();
          }
          return {
            justCompleted: false,
            snapshot: bridge.getTimerSnapshot ? bridge.getTimerSnapshot() : null,
          };
        } catch (error) {
          return { justCompleted: false, snapshot: null };
        }
      };

      bridge.primaryAction = function () {
        try {
          handlePrimaryAction();
        } catch (error) {
          /* 忽略 */
        }
        return bridge.getTimerSnapshot ? bridge.getTimerSnapshot() : null;
      };

      bridge.skip = function () {
        try {
          if (openModal) {
            return bridge.getTimerSnapshot ? bridge.getTimerSnapshot() : null;
          }
          state = Core.skipPhase(state);
          clearActiveSession();
          persist();
          render();
        } catch (error) {
          /* 忽略 */
        }
        return bridge.getTimerSnapshot ? bridge.getTimerSnapshot() : null;
      };

      bridge.focusMainWindow = function () {
        try {
          if (typeof window !== 'undefined' && typeof window.focus === 'function') {
            window.focus();
          }
          return true;
        } catch (error) {
          return false;
        }
      };
    }
  } catch (error) {
    /* 桌面桥注册失败不影响计时主流程 */
  }
})();
