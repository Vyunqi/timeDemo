(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.PomodoroPwa = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const PWA_STORAGE_KEY = 'timeDemo.pwa.v1';
  const DESKTOP_DOWNLOAD_STORAGE_KEY = 'timeDemo.desktopDownload.v1';
  const DESKTOP_RELEASE_URL = 'https://github.com/Vyunqi/timeDemo/releases/latest';
  const THEME_COLORS = Object.freeze({
    focus: '#FDF6F4',
    shortBreak: '#F1F9F6',
    longBreak: '#F1F5FB',
  });
  const INSTALL_COPY = Object.freeze({
    prompt: Object.freeze({ text: '放到桌面，断网也能随时专注', action: '安装' }),
    ios: Object.freeze({ text: '添加到主屏幕，全屏离线更好用', action: '查看步骤' }),
    'in-app': Object.freeze({ text: '在系统浏览器打开，可放到手机桌面', action: '怎么打开' }),
  });
  const GUIDE_CONTENT = Object.freeze({
    ios: Object.freeze({
      title: '添加到手机桌面',
      subtitle: '两步即可像原生应用一样全屏打开，断网也能正常计时',
    }),
    'in-app': Object.freeze({ title: '在浏览器中打开', subtitle: '' }),
    generic: Object.freeze({
      title: '安装到桌面',
      subtitle: '全屏打开、断网可用，不占存储空间',
    }),
  });
  const TEXT = Object.freeze({
    toastDismissed: '已收起，之后可在「设置」里安装到桌面',
    toastInstalled: '已添加到桌面，下次直接点图标就能打开',
    toastUpdateReady: '已准备好新版本，重新打开即可生效',
  });

  const api = {};

  function hasDom() {
    return typeof window !== 'undefined' && typeof document !== 'undefined' && !!document.body;
  }

  function resolveThemeColor(mode) {
    return Object.prototype.hasOwnProperty.call(THEME_COLORS, mode)
      ? THEME_COLORS[mode]
      : THEME_COLORS.focus;
  }

  function canRegisterServiceWorker(env) {
    const source = env && typeof env === 'object' ? env : {};
    if (source.native === true) {
      return false;
    }
    const protocol = typeof source.protocol === 'string' ? source.protocol : '';
    const hostname = typeof source.hostname === 'string' ? source.hostname : '';
    if (protocol === 'https:') {
      return true;
    }
    if (protocol === 'http:' && (hostname === 'localhost' || hostname === '127.0.0.1')) {
      return true;
    }
    return false;
  }

  function shouldInjectManifest(protocol) {
    return protocol === 'http:' || protocol === 'https:';
  }

  function detectPlatform(env) {
    const source = env && typeof env === 'object' ? env : hasDom() ? readEnv() : {};
    const ua = typeof source.userAgent === 'string' ? source.userAgent : '';
    const protocol = typeof source.protocol === 'string' ? source.protocol : '';
    const isFile = protocol === 'file:';
    const isNative = source.native === true;
    const isStandalone = source.standalone === true;
    const maxTouchPoints =
      typeof source.maxTouchPoints === 'number' && isFinite(source.maxTouchPoints)
        ? source.maxTouchPoints
        : 0;

    const isIos = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && maxTouchPoints > 1);
    const isWeChat = /MicroMessenger/i.test(ua);
    const isQQ = /QQ\//i.test(ua);
    const isInApp = isWeChat || isQQ;
    const isAndroid = /Android/i.test(ua);
    const isWindows = /Windows/i.test(ua) && !isIos && !isAndroid;
    const isIosSafari =
      isIos &&
      !isInApp &&
      /Safari/i.test(ua) &&
      !/(CriOS|FxiOS|EdgiOS|OPiOS|YaBrowser|DuckDuckGo)/i.test(ua);
    const isAndroidChrome =
      isAndroid &&
      !isInApp &&
      /(Chrome\/|EdgA\/|Chromium\/)/i.test(ua) &&
      !/\bwv\b/i.test(ua);

    let scenario = 'desktop';
    let inAppKind = null;
    if (isWeChat) inAppKind = 'wechat';
    else if (isQQ) inAppKind = 'qq';

    if (isNative) {
      scenario = 'native';
    } else if (isFile) {
      scenario = 'file';
    } else if (isStandalone) {
      scenario = 'standalone';
    } else if (isInApp) {
      scenario = 'in-app';
    } else if (isIosSafari) {
      scenario = 'ios-safari';
    } else if (isAndroidChrome) {
      scenario = 'android-chrome';
    }

    return {
      isFile: isFile,
      isNative: isNative,
      isStandalone: isStandalone,
      isIos: isIos,
      isIosSafari: isIosSafari,
      isAndroid: isAndroid,
      isWindows: isWindows,
      isAndroidChrome: isAndroidChrome,
      isInApp: isInApp,
      inAppKind: inAppKind,
      isMobile: isIos || isAndroid,
      scenario: scenario,
    };
  }

  function isIosSafariUninstalled(env) {
    return detectPlatform(env).scenario === 'ios-safari';
  }

  function resolveInstallBarMode(platform, options) {
    const opts = options && typeof options === 'object' ? options : {};
    if (!platform) return null;
    if (platform.isFile || platform.isNative || platform.isStandalone) return null;
    if (opts.dismissed === true || opts.installed === true) return null;
    if (opts.status !== 'idle' && opts.status !== 'completed') return null;
    if (opts.hasDeferredPrompt === true) return 'prompt';
    if (platform.scenario === 'ios-safari') return 'ios';
    if (platform.scenario === 'in-app') return 'in-app';
    return null;
  }

  function getGuideVariant(platform) {
    if (platform && platform.scenario === 'ios-safari') return 'ios';
    if (platform && platform.scenario === 'in-app') return 'in-app';
    return 'generic';
  }

  function shouldShowDesktopDownloadSettings(platform) {
    return !!platform && !platform.isNative;
  }

  function shouldShowDesktopDownloadBar(platform, options) {
    if (!platform) return false;
    if (platform.isNative || platform.isMobile || platform.isInApp || !platform.isWindows) {
      return false;
    }
    const opts = options && typeof options === 'object' ? options : {};
    if (opts.dismissed === true || opts.pwaBarVisible === true) return false;
    if (opts.status !== 'idle' && opts.status !== 'completed') return false;
    return true;
  }

  function normalizeDismissState(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { schemaVersion: 1, dismissed: false, dismissedAt: 0 };
    }
    const dismissed = raw.dismissed === true;
    const dismissedAt =
      typeof raw.dismissedAt === 'number' && isFinite(raw.dismissedAt) && raw.dismissedAt >= 0
        ? Math.floor(raw.dismissedAt)
        : 0;
    return { schemaVersion: 1, dismissed: dismissed, dismissedAt: dismissed ? dismissedAt : 0 };
  }

  function loadDismissState(storage) {
    try {
      if (!storage || typeof storage.getItem !== 'function') {
        return normalizeDismissState(null);
      }
      const rawText = storage.getItem(PWA_STORAGE_KEY);
      if (typeof rawText !== 'string' || rawText.trim() === '') {
        return normalizeDismissState(null);
      }
      let parsed;
      try {
        parsed = JSON.parse(rawText);
      } catch (error) {
        return normalizeDismissState(null);
      }
      return normalizeDismissState(parsed);
    } catch (error) {
      return normalizeDismissState(null);
    }
  }

  function saveDismissState(storage, nowMs) {
    const dismissedAt =
      typeof nowMs === 'number' && isFinite(nowMs) ? Math.floor(nowMs) : Date.now();
    const payload = { schemaVersion: 1, dismissed: true, dismissedAt: dismissedAt };
    try {
      if (!storage || typeof storage.setItem !== 'function') {
        return false;
      }
      storage.setItem(PWA_STORAGE_KEY, JSON.stringify(payload));
      return true;
    } catch (error) {
      return false;
    }
  }

  function normalizeDesktopDownloadDismiss(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { schemaVersion: 1, dismissed: false, dismissedAt: 0 };
    }
    const dismissed = raw.dismissed === true;
    const dismissedAt =
      typeof raw.dismissedAt === 'number' && isFinite(raw.dismissedAt) && raw.dismissedAt >= 0
        ? Math.floor(raw.dismissedAt)
        : 0;
    return { schemaVersion: 1, dismissed: dismissed, dismissedAt: dismissed ? dismissedAt : 0 };
  }

  function loadDesktopDownloadDismiss(storage) {
    try {
      if (!storage || typeof storage.getItem !== 'function') {
        return normalizeDesktopDownloadDismiss(null);
      }
      const rawText = storage.getItem(DESKTOP_DOWNLOAD_STORAGE_KEY);
      if (typeof rawText !== 'string' || rawText.trim() === '') {
        return normalizeDesktopDownloadDismiss(null);
      }
      let parsed;
      try {
        parsed = JSON.parse(rawText);
      } catch (error) {
        return normalizeDesktopDownloadDismiss(null);
      }
      return normalizeDesktopDownloadDismiss(parsed);
    } catch (error) {
      return normalizeDesktopDownloadDismiss(null);
    }
  }

  function saveDesktopDownloadDismiss(storage, nowMs) {
    const dismissedAt =
      typeof nowMs === 'number' && isFinite(nowMs) ? Math.floor(nowMs) : Date.now();
    const payload = { schemaVersion: 1, dismissed: true, dismissedAt: dismissedAt };
    try {
      if (!storage || typeof storage.setItem !== 'function') {
        return false;
      }
      storage.setItem(DESKTOP_DOWNLOAD_STORAGE_KEY, JSON.stringify(payload));
      return true;
    } catch (error) {
      return false;
    }
  }

  function readEnv() {
    const nav = (typeof window !== 'undefined' && window.navigator) || {};
    const loc = (typeof window !== 'undefined' && window.location) || {};
    let standalone = false;
    try {
      if (typeof window.matchMedia === 'function') {
        standalone = !!window.matchMedia('(display-mode: standalone)').matches;
      }
    } catch (error) {
      standalone = false;
    }
    if (nav.standalone === true) {
      standalone = true;
    }
    let native = false;
    try {
      const bridge = typeof globalThis !== 'undefined' ? globalThis.PomodoroNativeBridge : null;
      if (bridge && typeof bridge.isNative === 'function' && bridge.isNative()) {
        native = true;
      }
      if (
        typeof window !== 'undefined' &&
        window.Capacitor &&
        typeof window.Capacitor.isNativePlatform === 'function' &&
        window.Capacitor.isNativePlatform()
      ) {
        native = true;
      }
    } catch (error) {
      native = false;
    }
    return {
      userAgent: typeof nav.userAgent === 'string' ? nav.userAgent : '',
      maxTouchPoints: typeof nav.maxTouchPoints === 'number' ? nav.maxTouchPoints : 0,
      standalone: standalone,
      protocol: typeof loc.protocol === 'string' ? loc.protocol : '',
      hostname: typeof loc.hostname === 'string' ? loc.hostname : '',
      native: native,
    };
  }

  function getStorage() {
    try {
      return window.localStorage;
    } catch (error) {
      return null;
    }
  }

  function dispatchToast(message) {
    try {
      document.dispatchEvent(new CustomEvent('pwa:toast', { detail: { message: message } }));
    } catch (error) {
      /* 忽略 */
    }
  }

  function applyThemeColor() {
    try {
      const mode = document.body && document.body.dataset ? document.body.dataset.mode : 'focus';
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) {
        meta.setAttribute('content', resolveThemeColor(mode));
      }
    } catch (error) {
      /* 忽略 */
    }
  }

  function injectManifestLink() {
    try {
      if (!shouldInjectManifest(window.location && window.location.protocol)) {
        return;
      }
      if (document.querySelector('link[rel="manifest"]')) {
        return;
      }
      const link = document.createElement('link');
      link.rel = 'manifest';
      link.href = './manifest.webmanifest';
      document.head.appendChild(link);
    } catch (error) {
      /* 忽略 */
    }
  }

  function bindActivationKey(element, handler) {
    if (!element || typeof element.addEventListener !== 'function') {
      return;
    }
    element.addEventListener('click', handler);
    element.addEventListener('keydown', function (event) {
      if (event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }
      const key = event.key;
      const isActivate =
        key === ' ' ||
        key === 'Spacebar' ||
        key === 'Enter' ||
        event.code === 'Space' ||
        event.code === 'Enter';
      if (!isActivate) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) {
        handler(event);
      }
    });
  }

  function bindLinkKeyGuard(element) {
    if (!element || typeof element.addEventListener !== 'function') {
      return;
    }
    element.addEventListener('keydown', function (event) {
      if (event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }
      const key = event.key;
      const isSpace = key === ' ' || key === 'Spacebar' || event.code === 'Space';
      const isEnter = key === 'Enter' || event.code === 'Enter';
      if (isSpace) {
        event.preventDefault();
        event.stopPropagation();
      } else if (isEnter) {
        event.stopPropagation();
      }
    });
  }

  function boot() {
    const el = {
      installBar: document.getElementById('pwa-install-bar'),
      installText: document.getElementById('pwa-install-text'),
      installActionBtn: document.getElementById('pwa-install-action-btn'),
      installDismissBtn: document.getElementById('pwa-install-dismiss-btn'),
      desktopSettingsGroup: document.getElementById('desktop-download-settings-group'),
      desktopSettingsLink: document.getElementById('desktop-download-settings-link'),
      desktopBar: document.getElementById('desktop-download-bar'),
      desktopBarLink: document.getElementById('desktop-download-bar-link'),
      desktopBarDismiss: document.getElementById('desktop-download-bar-dismiss'),
      guideOverlay: document.getElementById('pwa-guide-overlay'),
      guideModal: document.getElementById('pwa-guide-modal'),
      guideCloseBtn: document.getElementById('pwa-guide-close-btn'),
      guidePrimaryBtn: document.getElementById('pwa-guide-primary-btn'),
      guideTitle: document.getElementById('pwa-guide-title'),
      guideSubtitle: document.getElementById('pwa-guide-subtitle'),
      settingsGroup: document.getElementById('pwa-settings-group'),
      settingsLabel: document.getElementById('pwa-settings-label'),
      settingsHint: document.getElementById('pwa-settings-hint'),
      settingsActionBtn: document.getElementById('pwa-settings-action-btn'),
      settingsReady: document.getElementById('pwa-settings-ready'),
    };
    const guideVariants = el.guideOverlay
      ? Array.prototype.slice.call(el.guideOverlay.querySelectorAll('[data-pwa-guide-variant]'))
      : [];

    const initialDismiss = loadDismissState(getStorage());
    let dismissed = initialDismiss.dismissed;
    const initialDesktopDismiss = loadDesktopDownloadDismiss(getStorage());
    let desktopDismissed = initialDesktopDismiss.dismissed;
    let installedThisSession = false;
    let deferredPrompt = null;
    let guideOpen = false;
    let guideTriggerEl = null;
    let updateToastShown = false;

    function readBodyStatus() {
      return (document.body && document.body.dataset && document.body.dataset.status) || 'idle';
    }

    function setGuideVariant(variant) {
      const normalized = variant === 'ios' || variant === 'in-app' ? variant : 'generic';
      const content = GUIDE_CONTENT[normalized] || GUIDE_CONTENT.generic;
      if (el.guideTitle) {
        el.guideTitle.textContent = content.title;
      }
      if (el.guideSubtitle) {
        if (content.subtitle) {
          el.guideSubtitle.textContent = content.subtitle;
          el.guideSubtitle.hidden = false;
        } else {
          el.guideSubtitle.textContent = '';
          el.guideSubtitle.hidden = true;
        }
      }
      guideVariants.forEach(function (node) {
        const nodeVariant = node.getAttribute('data-pwa-guide-variant');
        node.hidden = nodeVariant !== normalized;
      });
    }

    function getGuideFocusables() {
      if (!el.guideOverlay) return [];
      const selector =
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
      return Array.prototype.slice
        .call(el.guideOverlay.querySelectorAll(selector))
        .filter(function (node) {
          if (node.hasAttribute('hidden')) return false;
          if (node.closest('[hidden]')) return false;
          return node.tabIndex >= 0;
        });
    }

    function trapGuideFocus(event) {
      const focusables = getGuideFocusables();
      const panel = el.guideModal || el.guideOverlay;
      if (!focusables.length) {
        event.preventDefault();
        if (panel && typeof panel.focus === 'function') {
          panel.focus({ preventScroll: true });
        }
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

    function openGuide(variant) {
      if (!el.guideOverlay) return;
      guideTriggerEl =
        document.activeElement && typeof document.activeElement.focus === 'function'
          ? document.activeElement
          : null;
      setGuideVariant(variant || getGuideVariant(detectPlatform(readEnv())));
      el.guideOverlay.hidden = false;
      guideOpen = true;
      document.body.classList.add('pwa-guide-open');
      try {
        if (el.guideModal && typeof el.guideModal.focus === 'function') {
          el.guideModal.focus({ preventScroll: true });
        }
      } catch (error) {
        /* 忽略 */
      }
    }

    function closeGuide(returnFocus) {
      if (!el.guideOverlay || !guideOpen) return;
      guideOpen = false;
      el.guideOverlay.hidden = true;
      document.body.classList.remove('pwa-guide-open');
      const target = guideTriggerEl;
      guideTriggerEl = null;
      if (returnFocus && target && typeof target.focus === 'function' && document.contains(target)) {
        try {
          target.focus({ preventScroll: true });
        } catch (error) {
          try {
            target.focus();
          } catch (innerError) {
            /* 忽略 */
          }
        }
      }
    }

    function refreshUI() {
      const platform = detectPlatform(readEnv());
      const bodyStatus = readBodyStatus();
      let pwaBarVisible = false;
      if (el.installBar) {
        const mode = resolveInstallBarMode(platform, {
          dismissed: dismissed,
          installed: installedThisSession,
          status: bodyStatus,
          hasDeferredPrompt: !!deferredPrompt,
        });
        if (mode && INSTALL_COPY[mode]) {
          if (el.installText) el.installText.textContent = INSTALL_COPY[mode].text;
          if (el.installActionBtn) el.installActionBtn.textContent = INSTALL_COPY[mode].action;
          el.installBar.dataset.mode = mode;
          el.installBar.hidden = false;
          pwaBarVisible = true;
        } else {
          el.installBar.hidden = true;
          el.installBar.dataset.mode = '';
        }
      }

      if (el.desktopSettingsGroup) {
        el.desktopSettingsGroup.hidden = !shouldShowDesktopDownloadSettings(platform);
      }

      if (el.desktopBar) {
        const showDesktopBar = shouldShowDesktopDownloadBar(platform, {
          dismissed: desktopDismissed,
          pwaBarVisible: pwaBarVisible,
          status: bodyStatus,
        });
        el.desktopBar.hidden = !showDesktopBar;
      }

      if (el.settingsGroup) {
        const visible = !platform.isFile && !platform.isNative;
        el.settingsGroup.hidden = !visible;
        if (visible) {
          if (platform.isStandalone) {
            if (el.settingsLabel) el.settingsLabel.textContent = '已从桌面独立打开';
            if (el.settingsHint) el.settingsHint.textContent = '离线缓存已就绪，断网也能正常计时与互动';
            if (el.settingsActionBtn) el.settingsActionBtn.hidden = true;
            if (el.settingsReady) el.settingsReady.hidden = false;
          } else {
            if (el.settingsLabel) el.settingsLabel.textContent = '添加到手机或电脑桌面';
            if (el.settingsHint) el.settingsHint.textContent = '全屏打开、断网可用，不占存储空间';
            if (el.settingsReady) el.settingsReady.hidden = true;
            if (el.settingsActionBtn) {
              el.settingsActionBtn.hidden = false;
              let label = '安装说明';
              let mode = 'generic';
              if (deferredPrompt) {
                label = '立即安装';
                mode = 'prompt';
              } else if (platform.scenario === 'ios-safari') {
                label = '查看步骤';
                mode = 'ios';
              } else if (platform.scenario === 'in-app') {
                label = '怎么打开';
                mode = 'in-app';
              }
              el.settingsActionBtn.textContent = label;
              el.settingsActionBtn.dataset.mode = mode;
            }
          }
        }
      }
    }

    function promptInstall() {
      const promptEvent = deferredPrompt;
      if (!promptEvent || typeof promptEvent.prompt !== 'function') return;
      deferredPrompt = null;
      let result = null;
      try {
        result = promptEvent.prompt();
      } catch (error) {
        result = null;
      }
      refreshUI();
      if (result && typeof result.then === 'function') {
        result
          .then(function () {
            refreshUI();
          })
          .catch(function () {
            refreshUI();
          });
      }
    }

    function handleInstallAction() {
      if (el.installBar && el.installBar.dataset.mode === 'prompt' && deferredPrompt) {
        promptInstall();
        return;
      }
      openGuide();
    }

    function handleDismiss() {
      dismissed = true;
      saveDismissState(getStorage(), Date.now());
      refreshUI();
      dispatchToast(TEXT.toastDismissed);
      try {
        const primary = document.getElementById('primary-action-btn');
        if (primary && typeof primary.focus === 'function') {
          primary.focus({ preventScroll: true });
        }
      } catch (error) {
        /* 忽略 */
      }
    }

    function handleDesktopDownloadDismiss() {
      desktopDismissed = true;
      saveDesktopDownloadDismiss(getStorage(), Date.now());
      refreshUI();
      try {
        const primary = document.getElementById('primary-action-btn');
        if (primary && typeof primary.focus === 'function') {
          primary.focus({ preventScroll: true });
        }
      } catch (error) {
        /* 忽略 */
      }
    }

    function handleSettingsAction() {
      if (deferredPrompt) {
        promptInstall();
        return;
      }
      const platform = detectPlatform(readEnv());
      if (platform.scenario === 'ios-safari') {
        openGuide('ios');
      } else if (platform.scenario === 'in-app') {
        openGuide('in-app');
      } else {
        openGuide('generic');
      }
    }

    function observeBody() {
      if (typeof MutationObserver !== 'function' || !document.body) return;
      let lastMode = document.body.dataset.mode || '';
      let lastStatus = document.body.dataset.status || '';
      const observer = new MutationObserver(function (mutations) {
        const nextMode = (document.body && document.body.dataset && document.body.dataset.mode) || '';
        const nextStatus = (document.body && document.body.dataset && document.body.dataset.status) || '';
        if (nextMode !== lastMode) {
          lastMode = nextMode;
          applyThemeColor();
        }
        if (nextStatus !== lastStatus) {
          lastStatus = nextStatus;
          refreshUI();
        }
      });
      observer.observe(document.body, {
        attributes: true,
        attributeFilter: ['data-mode', 'data-status'],
      });
    }

    function registerServiceWorker() {
      const platform = detectPlatform(readEnv());
      if (
        !canRegisterServiceWorker({
          protocol: window.location && window.location.protocol,
          hostname: window.location && window.location.hostname,
          native: platform.isNative,
        })
      ) {
        return;
      }
      const nav = window.navigator;
      if (!nav || !('serviceWorker' in nav)) {
        return;
      }
      function notifyUpdateReady() {
        if (updateToastShown) return;
        updateToastShown = true;
        dispatchToast(TEXT.toastUpdateReady);
      }
      function watchRegistration(registration) {
        try {
          if (!registration) return;
          if (registration.waiting && nav.serviceWorker.controller) {
            notifyUpdateReady();
          }
          registration.addEventListener('updatefound', function () {
            const newWorker = registration.installing;
            if (!newWorker || typeof newWorker.addEventListener !== 'function') return;
            newWorker.addEventListener('statechange', function () {
              if (newWorker.state === 'installed' && nav.serviceWorker.controller) {
                notifyUpdateReady();
              }
            });
          });
        } catch (error) {
          /* 忽略 */
        }
      }
      try {
        const registrationPromise = nav.serviceWorker.register('./sw.js', { scope: './' });
        if (!registrationPromise || typeof registrationPromise.then !== 'function') {
          return;
        }
        registrationPromise
          .then(function (registration) {
            watchRegistration(registration);
          })
          .catch(function () {
            /* file:// 或受限环境静默降级，绝不产生控制台报错 */
          });
      } catch (error) {
        /* 忽略 */
      }
    }

    function bindUI() {
      bindActivationKey(el.installActionBtn, handleInstallAction);
      bindActivationKey(el.installDismissBtn, handleDismiss);
      bindActivationKey(el.desktopBarDismiss, handleDesktopDownloadDismiss);
      bindLinkKeyGuard(el.desktopSettingsLink);
      bindLinkKeyGuard(el.desktopBarLink);
      bindActivationKey(el.settingsActionBtn, handleSettingsAction);
      bindActivationKey(el.guideCloseBtn, function () {
        closeGuide(true);
      });
      bindActivationKey(el.guidePrimaryBtn, function () {
        closeGuide(true);
      });

      if (el.guideOverlay) {
        el.guideOverlay.addEventListener('keydown', function (event) {
          if (event.key === 'Escape' || event.key === 'Esc') {
            event.preventDefault();
            event.stopPropagation();
            closeGuide(true);
            return;
          }
          if (event.key === 'Tab') {
            event.stopPropagation();
            trapGuideFocus(event);
            return;
          }
          event.stopPropagation();
        });
        el.guideOverlay.addEventListener('click', function (event) {
          if (event.target === el.guideOverlay) {
            closeGuide(true);
          }
        });
      }

      window.addEventListener('beforeinstallprompt', function (event) {
        try {
          event.preventDefault();
        } catch (error) {
          /* 忽略 */
        }
        deferredPrompt = event;
        refreshUI();
      });

      window.addEventListener('appinstalled', function () {
        deferredPrompt = null;
        installedThisSession = true;
        refreshUI();
        dispatchToast(TEXT.toastInstalled);
      });

      window.addEventListener('pageshow', function () {
        refreshUI();
      });
    }

    const platform = detectPlatform(readEnv());
    if (!platform.isNative) {
      injectManifestLink();
    }
    applyThemeColor();
    registerServiceWorker();
    bindUI();
    observeBody();
    refreshUI();
  }

  api.PWA_STORAGE_KEY = PWA_STORAGE_KEY;
  api.DESKTOP_DOWNLOAD_STORAGE_KEY = DESKTOP_DOWNLOAD_STORAGE_KEY;
  api.DESKTOP_RELEASE_URL = DESKTOP_RELEASE_URL;
  api.THEME_COLORS = THEME_COLORS;
  api.INSTALL_COPY = INSTALL_COPY;
  api.resolveThemeColor = resolveThemeColor;
  api.canRegisterServiceWorker = canRegisterServiceWorker;
  api.shouldInjectManifest = shouldInjectManifest;
  api.detectPlatform = detectPlatform;
  api.isIosSafariUninstalled = isIosSafariUninstalled;
  api.resolveInstallBarMode = resolveInstallBarMode;
  api.getGuideVariant = getGuideVariant;
  api.shouldShowDesktopDownloadSettings = shouldShowDesktopDownloadSettings;
  api.shouldShowDesktopDownloadBar = shouldShowDesktopDownloadBar;
  api.normalizeDismissState = normalizeDismissState;
  api.loadDismissState = loadDismissState;
  api.saveDismissState = saveDismissState;
  api.loadDesktopDownloadDismiss = loadDesktopDownloadDismiss;
  api.saveDesktopDownloadDismiss = saveDesktopDownloadDismiss;
  api.readEnv = readEnv;

  if (hasDom()) {
    if (document.readyState === 'loading') {
      document.addEventListener(
        'DOMContentLoaded',
        function () {
          try {
            boot();
          } catch (error) {
            /* PWA 增强失败不影响计时主流程 */
          }
        },
        { once: true }
      );
    } else {
      try {
        boot();
      } catch (error) {
        /* PWA 增强失败不影响计时主流程 */
      }
    }
  }

  return api;
});
