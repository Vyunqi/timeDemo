/* timeDemo Service Worker（经典脚本，非 ES Module）
 * 全相对路径预缓存，兼容根路径 / 与 GitHub Pages 子路径 /timeDemo/。
 * 策略：页面导航 Network-First（超时/离线回退缓存的 ./index.html）；
 *       同源静态资源 Cache-First（随 CACHE_NAME 版本号整体原子切换）。
 */
'use strict';

const CACHE_NAME = 'timedemo-shell-v8';
const INDEX_URL = new URL('./index.html', self.location.href).href;
const NAVIGATE_TIMEOUT_MS = 3000;

const PRECACHE_URLS = [
  './',
  './index.html',
  './styles.css',
  './pet.css',
  './bond.css',
  './pwa.css',
  './shop.css',
  './desktop-pet.css',
  './pet-play.css',
  './standby.css',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon-180.png',
  './src/timer-core.js',
  './src/storage.js',
  './src/audio.js',
  './src/pet-core.js',
  './src/pet-storage.js',
  './src/pet-pixels.js',
  './src/pet-play.js',
  './src/bond-core.js',
  './src/bond-storage.js',
  './src/session-storage.js',
  './src/shop-core.js',
  './src/shop-storage.js',
  './src/app.js',
  './src/pet-view.js',
  './src/bond-view.js',
  './src/shop-view.js',
  './src/pwa.js',
  './src/desktop-pet.js',
  './src/standby-mode.js',
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return cache.addAll(PRECACHE_URLS);
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches
      .keys()
      .then(function (keys) {
        return Promise.all(
          keys
            .filter(function (key) {
              return key.indexOf('timedemo-shell-') === 0 && key !== CACHE_NAME;
            })
            .map(function (key) {
              return caches.delete(key);
            })
        );
      })
      .then(function () {
        return self.clients.claim();
      })
  );
});

function cachePutSafely(cacheKey, response) {
  try {
    const copy = response.clone();
    caches.open(CACHE_NAME).then(function (cache) {
      cache.put(cacheKey, copy).catch(function () {});
    }).catch(function () {});
  } catch (error) {
    /* 忽略缓存写入失败 */
  }
}

function fallbackToIndex() {
  return caches
    .match(INDEX_URL)
    .then(function (cached) {
      if (cached) return cached;
      return caches.match('./index.html').then(function (legacy) {
        if (legacy) return legacy;
        return new Response('离线状态，请重新连接后打开。', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        });
      });
    })
    .catch(function () {
      return new Response('离线状态，请重新连接后打开。', {
        status: 503,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    });
}

self.addEventListener('fetch', function (event) {
  const request = event.request;
  if (request.method !== 'GET') {
    return;
  }
  let url;
  try {
    url = new URL(request.url);
  } catch (error) {
    return;
  }
  if (url.origin !== self.location.origin) {
    return;
  }

  if (request.mode === 'navigate') {
    // Network-First + 超时/离线回退缓存 index.html
    event.respondWith(
      new Promise(function (resolve) {
        let settled = false;
        const finish = function (response) {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve(response);
        };
        const timer = setTimeout(function () {
          fallbackToIndex().then(finish);
        }, NAVIGATE_TIMEOUT_MS);
        fetch(request)
          .then(function (response) {
            if (response && response.ok) {
              cachePutSafely(INDEX_URL, response);
              finish(response);
            } else {
              fallbackToIndex().then(finish);
            }
          })
          .catch(function () {
            fallbackToIndex().then(finish);
          });
      })
    );
    return;
  }

  event.respondWith(
    caches.match(request).then(function (cached) {
      if (cached) {
        return cached;
      }
      return fetch(request).then(function (response) {
        if (response && response.ok && response.type === 'basic') {
          cachePutSafely(request, response);
        }
        return response;
      });
    })
  );
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then(function (clientList) {
        for (let i = 0; i < clientList.length; i += 1) {
          const client = clientList[i];
          if (client && typeof client.focus === 'function') {
            return client.focus();
          }
        }
        if (typeof self.clients.openWindow === 'function') {
          return self.clients.openWindow('./');
        }
        return undefined;
      })
      .catch(function () {
        return undefined;
      })
  );
});
