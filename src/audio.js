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

  function getAudioContext() {
    if (audioContext) {
      return audioContext;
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

  function scheduleTreatFeedback(ctx) {
    const baseTime = ctx.currentTime + 0.02;
    TREAT_NOTES.forEach(function (note) {
      const startTime = baseTime + note.offset;
      const endTime = startTime + note.duration;
      const stopTime = endTime + 0.03;

      const oscillator = ctx.createOscillator();
      const gainNode = ctx.createGain();

      oscillator.type = 'triangle';
      oscillator.frequency.setValueAtTime(note.from, startTime);
      oscillator.frequency.linearRampToValueAtTime(note.to, endTime);

      gainNode.gain.setValueAtTime(SILENCE_GAIN, startTime);
      gainNode.gain.linearRampToValueAtTime(TREAT_PEAK_GAIN, startTime + TREAT_ATTACK_SECONDS);
      gainNode.gain.exponentialRampToValueAtTime(SILENCE_GAIN, endTime);

      oscillator.connect(gainNode);
      gainNode.connect(ctx.destination);

      oscillator.start(startTime);
      oscillator.stop(stopTime);
    });
    return true;
  }

  function scheduleLevelUpCheer(ctx) {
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

  function playTreatFeedback() {
    try {
      return playScheduledSound(scheduleTreatFeedback);
    } catch (error) {
      return Promise.resolve(false);
    }
  }

  function playLevelUpCheer() {
    try {
      return playScheduledSound(scheduleLevelUpCheer);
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
