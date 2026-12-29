(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.PomodoroAudio = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const CHIME_NOTES = Object.freeze([523.25, 659.25, 783.99]);
  const NOTE_STAGGER_SECONDS = 0.13;
  const ATTACK_SECONDS = 0.02;
  const DECAY_SECONDS = 0.95;
  const PEAK_GAIN = 0.14;
  const SILENCE_GAIN = 0.0001;
  const NOTIFICATION_TAG = 'timeDemo.pomodoro';

  // 阶段二新增：投喂咀嚼音与升级欢呼琶音参数（保持原 4 个导出不变）
  const TREAT_NOTES = Object.freeze([
    Object.freeze({ from: 260, to: 195, offset: 0, duration: 0.075 }),
    Object.freeze({ from: 295, to: 215, offset: 0.1, duration: 0.075 }),
    Object.freeze({ from: 360, to: 430, offset: 0.2, duration: 0.075 }),
  ]);
  const TREAT_ATTACK_SECONDS = 0.012;
  const TREAT_PEAK_GAIN = 0.1;

  const LEVEL_UP_NOTES = Object.freeze([523.25, 659.25, 783.99, 1046.5]);
  const LEVEL_UP_STAGGER_SECONDS = 0.085;
  const LEVEL_UP_ATTACK_SECONDS = 0.02;
  const LEVEL_UP_DECAY_SECONDS = 0.65;
  const LEVEL_UP_PEAK_GAIN = 0.13;

  let audioContext = null;

  function getAudioContextConstructor() {
    if (typeof window === 'undefined') {
      return null;
    }
    return window.AudioContext || window.webkitAudioContext || null;
  }

  function hasUserActivation() {
    try {
      if (
        typeof navigator !== 'undefined' &&
        navigator.userActivation &&
        typeof navigator.userActivation.hasBeenActive === 'boolean'
      ) {
        return navigator.userActivation.hasBeenActive;
      }
    } catch (error) {
      /* 无法判断用户激活时保持兼容旧行为 */
    }
    return true;
  }

  function getAudioContext() {
    if (audioContext) {
      return audioContext;
    }
    if (!hasUserActivation()) {
      return null;
    }
    const Ctor = getAudioContextConstructor();
    if (!Ctor) {
      return null;
    }
    try {
      audioContext = new Ctor();
    } catch (error) {
      audioContext = null;
    }
    return audioContext;
  }

  // iOS Safari 切后台/来电后 AudioContext 会进入 interrupted，与 suspended 一并在用户轻触或回前台时尝试恢复
  function needsResume(ctx) {
    return !!ctx && (ctx.state === 'suspended' || ctx.state === 'interrupted');
  }

  function unlockAudio() {
    const ctx = getAudioContext();
    if (!ctx) {
      return Promise.resolve(false);
    }
    try {
      if (needsResume(ctx) && typeof ctx.resume === 'function') {
        return Promise.resolve(ctx.resume()).then(function () {
          return true;
        }).catch(function () {
          return false;
        });
      }
      return Promise.resolve(true);
    } catch (error) {
      return Promise.resolve(false);
    }
  }

  function scheduleChime(ctx) {
    const baseTime = ctx.currentTime + 0.02;
    CHIME_NOTES.forEach(function (frequency, index) {
      const startTime = baseTime + index * NOTE_STAGGER_SECONDS;
      const stopTime = startTime + ATTACK_SECONDS + DECAY_SECONDS + 0.04;
      const envelopeEnd = startTime + ATTACK_SECONDS + DECAY_SECONDS;

      const oscillator = ctx.createOscillator();
      const gainNode = ctx.createGain();

      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(frequency, startTime);

      gainNode.gain.setValueAtTime(SILENCE_GAIN, startTime);
      gainNode.gain.linearRampToValueAtTime(PEAK_GAIN, startTime + ATTACK_SECONDS);
      gainNode.gain.exponentialRampToValueAtTime(SILENCE_GAIN, envelopeEnd);

      oscillator.connect(gainNode);
      gainNode.connect(ctx.destination);

      oscillator.start(startTime);
      oscillator.stop(stopTime);
    });
    return true;
  }

  function playCompletionChime() {
    // 仅在本次页面会话已通过用户手势解锁（audioContext 已存在）后播放，
    // 避免后台恢复等非手势场景触发浏览器自动播放策略警告
    const ctx = audioContext;
    if (!ctx) {
      return Promise.resolve(false);
    }
    try {
      if (needsResume(ctx) && typeof ctx.resume === 'function') {
        return Promise.resolve(ctx.resume()).then(function () {
          return scheduleChime(ctx);
        }).catch(function () {
          return false;
        });
      }
      return Promise.resolve(scheduleChime(ctx));
    } catch (error) {
      return Promise.resolve(false);
    }
  }

  function scheduleSimpleTone(ctx, wave, fromHz, toHz, offsetSec, durationSec, peakGain, attackSec) {
    const baseTime = ctx.currentTime + 0.02;
    const startTime = baseTime + offsetSec;
    const endTime = startTime + durationSec;
    const stopTime = endTime + 0.03;
    const attack = typeof attackSec === 'number' && attackSec > 0 ? attackSec : 0.015;
    const oscillator = ctx.createOscillator();
    const gainNode = ctx.createGain();
    oscillator.type = wave;
    oscillator.frequency.setValueAtTime(fromHz, startTime);
    if (typeof toHz === 'number' && toHz !== fromHz) {
      oscillator.frequency.linearRampToValueAtTime(toHz, endTime);
    }
    gainNode.gain.setValueAtTime(SILENCE_GAIN, startTime);
    gainNode.gain.linearRampToValueAtTime(Math.min(0.14, Math.max(0.001, peakGain)), startTime + attack);
    gainNode.gain.exponentialRampToValueAtTime(SILENCE_GAIN, endTime);
    oscillator.connect(gainNode);
    gainNode.connect(ctx.destination);
    oscillator.start(startTime);
    oscillator.stop(stopTime);
  }

  function scheduleTreatBase(ctx, opts) {
    const o = opts && typeof opts === 'object' && !Array.isArray(opts) ? opts : null;
    const rawCombo = o && typeof o.combo === 'number' && isFinite(o.combo) ? o.combo : 1;
    const combo = Math.max(1, Math.min(4, Math.floor(rawCombo)));
    const rawLevel =
      o && typeof o.levelIndex === 'number' && isFinite(o.levelIndex) ? o.levelIndex : 0;
    const levelIndex = Math.max(0, Math.min(4, Math.floor(rawLevel)));
    const species = o && typeof o.species === 'string' ? o.species : '';
    const mul = o ? 1 + 0.065 * Math.min(combo - 1, 3) : 1;
    const wave = o && species === 'penguin' ? 'sine' : 'triangle';
    const baseTime = ctx.currentTime + 0.02;
    TREAT_NOTES.forEach(function (note) {
      const startTime = baseTime + note.offset;
      const endTime = startTime + note.duration;
      const stopTime = endTime + 0.03;

      const oscillator = ctx.createOscillator();
      const gainNode = ctx.createGain();

      oscillator.type = wave;
      oscillator.frequency.setValueAtTime(note.from * mul, startTime);
      oscillator.frequency.linearRampToValueAtTime(note.to * mul, endTime);

      gainNode.gain.setValueAtTime(SILENCE_GAIN, startTime);
      gainNode.gain.linearRampToValueAtTime(TREAT_PEAK_GAIN, startTime + TREAT_ATTACK_SECONDS);
      gainNode.gain.exponentialRampToValueAtTime(SILENCE_GAIN, endTime);

      oscillator.connect(gainNode);
      gainNode.connect(ctx.destination);

      oscillator.start(startTime);
      oscillator.stop(stopTime);
    });
    if (o && combo >= 2) {
      const bellFreq = [783.99, 880, 987.77][Math.min(2, combo - 2)];
      scheduleSimpleTone(ctx, 'sine', bellFreq, bellFreq, 0.26, 0.22, 0.08, 0.015);
    }
    if (o && levelIndex >= 2) {
      scheduleSimpleTone(ctx, 'sine', 659.25 * mul, 659.25 * mul, 0.28, 0.24, 0.045, 0.015);
    }
    if (o && species === 'redPanda') {
      scheduleSimpleTone(ctx, 'sine', 392, 392, 0.11, 0.18, 0.035, 0.015);
    }
    return true;
  }

  function scheduleTreatFeedback(ctx, opts) {
    const o = opts && typeof opts === 'object' && !Array.isArray(opts) ? opts : null;
    const variant = o && typeof o.variant === 'string' ? o.variant : 'feed';
    if (variant === 'cooldown') {
      scheduleSimpleTone(ctx, 'triangle', 190, 155, 0, 0.07, 0.06, 0.012);
      return true;
    }
    if (variant === 'pet') {
      const rawCombo = o && typeof o.combo === 'number' && isFinite(o.combo) ? o.combo : 1;
      const combo = Math.max(1, Math.min(3, Math.floor(rawCombo)));
      const freq = 540 + Math.min(2, combo - 1) * 90;
      scheduleSimpleTone(ctx, 'sine', freq, freq * 1.14, 0, 0.09, 0.07, 0.012);
      return true;
    }
    if (variant === 'signature') {
      [587.33, 739.99, 880, 1174.66].forEach(function (frequency, index) {
        scheduleSimpleTone(ctx, 'sine', frequency, frequency, index * 0.065, 0.22, 0.09, 0.015);
      });
      return true;
    }
    if (variant === 'shopBuy') {
      scheduleSimpleTone(ctx, 'triangle', 659.25, 659.25, 0, 0.08, 0.09, 0.014);
      scheduleSimpleTone(ctx, 'sine', 987.77, 987.77, 0.06, 0.11, 0.09, 0.014);
      scheduleSimpleTone(ctx, 'sine', 1318.5, 1318.5, 0.12, 0.22, 0.1, 0.014);
      return true;
    }
    if (variant === 'coinGain') {
      scheduleSimpleTone(ctx, 'sine', 784, 784, 0, 0.11, 0.09, 0.014);
      scheduleSimpleTone(ctx, 'sine', 1046.5, 1046.5, 0.07, 0.18, 0.1, 0.014);
      return true;
    }
    if (variant === 'specialMagic') {
      [523.25, 587.33, 659.25, 783.99, 1046.5, 1318.5].forEach(function (frequency, index) {
        scheduleSimpleTone(ctx, 'sine', frequency, frequency, index * 0.055, 0.24, 0.085, 0.014);
      });
      return true;
    }
    if (variant === 'specialFeast') {
      [523.25, 659.25, 783.99, 1046.5].forEach(function (frequency, index) {
        scheduleSimpleTone(ctx, 'triangle', frequency, frequency, index * 0.07, 0.32, 0.1, 0.014);
      });
      scheduleSimpleTone(ctx, 'sine', 1567.98, 1567.98, 0.28, 0.42, 0.09, 0.014);
      return true;
    }
    /* V2 轻柔互动音（峰值 ≤ 0.08，保持 6 键导出不变；未知 variant 仍回退旧 feed） */
    if (variant === 'purr') {
      scheduleSimpleTone(ctx, 'triangle', 118, 134, 0, 0.15, 0.055, 0.014);
      scheduleSimpleTone(ctx, 'sine', 130, 112, 0.16, 0.16, 0.05, 0.014);
      return true;
    }
    if (variant === 'nuzzle') {
      scheduleSimpleTone(ctx, 'sine', 659.25, 783.99, 0, 0.13, 0.065, 0.014);
      scheduleSimpleTone(ctx, 'sine', 1046.5, 1046.5, 0.11, 0.18, 0.06, 0.014);
      return true;
    }
    if (variant === 'lift') {
      scheduleSimpleTone(ctx, 'triangle', 240, 390, 0, 0.1, 0.055, 0.014);
      return true;
    }
    if (variant === 'drop') {
      scheduleSimpleTone(ctx, 'sine', 300, 165, 0, 0.1, 0.06, 0.014);
      return true;
    }
    if (variant === 'toyBounce') {
      scheduleSimpleTone(ctx, 'triangle', 320, 195, 0, 0.075, 0.05, 0.012);
      return true;
    }
    if (variant === 'gift') {
      scheduleSimpleTone(ctx, 'sine', 783.99, 783.99, 0, 0.12, 0.06, 0.014);
      scheduleSimpleTone(ctx, 'sine', 987.77, 987.77, 0.08, 0.12, 0.06, 0.014);
      scheduleSimpleTone(ctx, 'sine', 1174.66, 1174.66, 0.16, 0.18, 0.065, 0.014);
      return true;
    }
    if (variant === 'welcome') {
      scheduleSimpleTone(ctx, 'sine', 523.25, 659.25, 0, 0.14, 0.06, 0.014);
      scheduleSimpleTone(ctx, 'sine', 783.99, 1046.5, 0.12, 0.2, 0.065, 0.014);
      return true;
    }
    if (variant !== 'feed') {
      return scheduleTreatBase(ctx, null);
    }
    return scheduleTreatBase(ctx, o);
  }

  function scheduleLevelUpBase(ctx) {
    const baseTime = ctx.currentTime + 0.02;
    LEVEL_UP_NOTES.forEach(function (frequency, index) {
      const startTime = baseTime + index * LEVEL_UP_STAGGER_SECONDS;
      const envelopeEnd = startTime + LEVEL_UP_ATTACK_SECONDS + LEVEL_UP_DECAY_SECONDS;
      const stopTime = envelopeEnd + 0.04;

      const oscillator = ctx.createOscillator();
      const gainNode = ctx.createGain();

      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(frequency, startTime);

      gainNode.gain.setValueAtTime(SILENCE_GAIN, startTime);
      gainNode.gain.linearRampToValueAtTime(LEVEL_UP_PEAK_GAIN, startTime + LEVEL_UP_ATTACK_SECONDS);
      gainNode.gain.exponentialRampToValueAtTime(SILENCE_GAIN, envelopeEnd);

      oscillator.connect(gainNode);
      gainNode.connect(ctx.destination);

      oscillator.start(startTime);
      oscillator.stop(stopTime);
    });
  }

  function scheduleLevelUpCheer(ctx, opts) {
    scheduleLevelUpBase(ctx);
    const o = opts && typeof opts === 'object' && !Array.isArray(opts) ? opts : null;
    if (!o) {
      return true;
    }
    let rawLevel = o.levelIndex;
    if (typeof rawLevel === 'undefined') rawLevel = 1;
    if (typeof rawLevel !== 'number' || !isFinite(rawLevel)) {
      return true;
    }
    const lv = Math.max(1, Math.min(4, Math.floor(rawLevel)));
    if (lv >= 1) {
      scheduleSimpleTone(ctx, 'triangle', 261.63, 261.63, 0, 0.55, 0.055, 0.02);
    }
    if (lv >= 2) {
      scheduleSimpleTone(ctx, 'sine', 1318.51, 1318.51, 0.34, 0.52, 0.08, 0.02);
    }
    if (lv >= 3) {
      scheduleSimpleTone(ctx, 'sine', 1567.98, 1567.98, 0.42, 0.58, 0.085, 0.02);
      scheduleSimpleTone(ctx, 'sine', 1046.5, 1318.51, 0.5, 0.36, 0.06, 0.02);
    }
    if (lv >= 4) {
      scheduleSimpleTone(ctx, 'sine', 2093, 2093, 0.48, 0.72, 0.075, 0.02);
      scheduleSimpleTone(ctx, 'triangle', 523.25, 523.25, 0.35, 0.7, 0.05, 0.02);
    }
    return true;
  }

  function playScheduledSound(scheduler) {
    const ctx = audioContext;
    if (!ctx) {
      return Promise.resolve(false);
    }
    try {
      if (needsResume(ctx) && typeof ctx.resume === 'function') {
        return Promise.resolve(ctx.resume()).then(function () {
          return scheduler(ctx);
        }).catch(function () {
          return false;
        });
      }
      return Promise.resolve(scheduler(ctx));
    } catch (error) {
      return Promise.resolve(false);
    }
  }

  function playTreatFeedback(opts) {
    try {
      return playScheduledSound(function (ctx) {
        return scheduleTreatFeedback(ctx, opts);
      });
    } catch (error) {
      return Promise.resolve(false);
    }
  }

  function playLevelUpCheer(opts) {
    try {
      return playScheduledSound(function (ctx) {
        return scheduleLevelUpCheer(ctx, opts);
      });
    } catch (error) {
      return Promise.resolve(false);
    }
  }

  function isNotificationSupported() {
    return typeof window !== 'undefined' &&
      typeof window.Notification !== 'undefined' &&
      window.isSecureContext === true &&
      !!window.location &&
      window.location.protocol !== 'file:';
  }

  function showLegacyNotification(title, body) {
    try {
      if (typeof window === 'undefined' || !window.Notification) {
        return false;
      }
      const NotificationApi = window.Notification;
      if (NotificationApi.permission !== 'granted') {
        return false;
      }
      new NotificationApi(String(title || ''), {
        body: String(body || ''),
        tag: NOTIFICATION_TAG,
      });
      return true;
    } catch (error) {
      return false;
    }
  }

  function sendBrowserNotification(title, body) {
    try {
      if (!isNotificationSupported()) {
        return false;
      }
      const NotificationApi = window.Notification;
      if (NotificationApi.permission !== 'granted') {
        return false;
      }
      // 移动端（Android Chrome / iOS 主屏 PWA）页面级 new Notification() 会被拒绝，优先走已激活 SW 的 showNotification
      let registrationPromise = null;
      try {
        const nav = window.navigator;
        if (nav && nav.serviceWorker && typeof nav.serviceWorker.getRegistration === 'function') {
          registrationPromise = nav.serviceWorker.getRegistration();
        }
      } catch (error) {
        registrationPromise = null;
      }
      if (!registrationPromise || typeof registrationPromise.then !== 'function') {
        return showLegacyNotification(title, body);
      }
      return Promise.resolve(registrationPromise)
        .then(function (registration) {
          if (registration && registration.active && typeof registration.showNotification === 'function') {
            try {
              return Promise.resolve(
                registration.showNotification(String(title || ''), {
                  body: String(body || ''),
                  tag: NOTIFICATION_TAG,
                  icon: './icons/icon-192.png',
                  badge: './icons/icon-192.png',
                  vibrate: [160, 80, 160],
                  renotify: true,
                })
              ).then(function () {
                return true;
              }).catch(function () {
                return showLegacyNotification(title, body);
              });
            } catch (error) {
              return showLegacyNotification(title, body);
            }
          }
          return showLegacyNotification(title, body);
        })
        .catch(function () {
          return showLegacyNotification(title, body);
        });
    } catch (error) {
      return false;
    }
  }

  return {
    unlockAudio: unlockAudio,
    playCompletionChime: playCompletionChime,
    isNotificationSupported: isNotificationSupported,
    sendBrowserNotification: sendBrowserNotification,
    playTreatFeedback: playTreatFeedback,
    playLevelUpCheer: playLevelUpCheer,
  };
});
