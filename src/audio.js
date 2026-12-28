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

  function unlockAudio() {
    const ctx = getAudioContext();
    if (!ctx) {
      return Promise.resolve(false);
    }
    try {
      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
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
    const ctx = getAudioContext();
    if (!ctx) {
      return Promise.resolve(false);
    }
    try {
      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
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

  function isNotificationSupported() {
    return typeof window !== 'undefined' &&
      typeof window.Notification !== 'undefined' &&
      window.isSecureContext === true &&
      !!window.location &&
      window.location.protocol !== 'file:';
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
      new NotificationApi(String(title || ''), {
        body: String(body || ''),
        tag: NOTIFICATION_TAG,
      });
      return true;
    } catch (error) {
      return false;
    }
  }

  return {
    unlockAudio: unlockAudio,
    playCompletionChime: playCompletionChime,
    isNotificationSupported: isNotificationSupported,
    sendBrowserNotification: sendBrowserNotification,
  };
});
