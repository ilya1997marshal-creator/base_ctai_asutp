/**
 * Service worker: офлайн-режим.
 * Ядро приложения кладём в кэш при установке и отдаём из кэша сразу —
 * поэтому всё открывается без сети. Навигация идёт в сеть, а без неё
 * отдаётся сохранённая копия страницы.
 */

const CACHE_NAME = 'ctai-base-v59';
const OFFLINE_PAGE = './index.html';
const HALL_PAGE = './bshu1/index.html';
const HALL_URL = new URL(HALL_PAGE, self.registration.scope).href;

const CORE = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './ranges.js?v=V125',
  HALL_PAGE,
  './bshu1/hall.css',
  './bshu1/fonts.css',
  './bshu1/stations.mjs',
  './bshu1/plan.js',
  './bshu1/room.js',
  './bshu1/viewer.js',
  './bshu1/three.js',
  './bshu1/licenses.txt',
  './diagnostics-data.js',
  './diagnostics.js',
  './dock.js',
  './hero.js',
  './data.js',
  './troubles.js',
  './questions.js',
  './questions-fire.js',
  './questions-labor.js',
  './questions-prof.js',
  './ordering.js',
  './credentials.js',
  './manifest.json',
  './apple-touch-icon.png'
];
const CORE_URLS = new Set(CORE.map(path => new URL(path, self.registration.scope).href));

const FONT_CSS = 'https://fonts.googleapis.com/css2?family=Golos+Text:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500;600&family=Unbounded:wght@400;600&display=swap';

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    // локальные файлы обязательны: если хоть один не сохранится, офлайн будет дырявым
    // Новая версия должна получить свежие файлы, даже если HTTP-кэш ещё хранит старые.
    await cache.addAll(CORE.map(path => new Request(path, { cache: 'reload' })));
    // шрифты необязательны — их отсутствие не должно ломать установку
    try {
      const res = await fetch(FONT_CSS, { cache: 'no-cache' });
      if (res && res.ok) await cache.put(FONT_CSS, res);
    } catch (err) {
      // нет сети при первой установке — не страшно
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
  // Справочник проверяется и хранится в IndexedDB. Не отдаём его старую копию из кэша PWA.
  if (req.cache === 'no-store' && url.pathname === new URL('./directories/eb1.json', self.registration.scope).pathname) return;

  // Встроенную страницу зала открываем из того же кэша, что и её модули.
  // Для остальных переходов сначала проверяем сеть.
  if (req.mode === 'navigate' && req.url !== HALL_URL) {
    event.respondWith((async () => {
      const base = self.registration.scope;
      const appPage = url.pathname === new URL(base).pathname ||
        url.pathname === new URL(OFFLINE_PAGE, base).pathname;
      const fresh = await fetch(req).catch(() => null);
      // Новая страница может ссылаться на скрипты, которые ещё не скачались.
      // Сохранённая оболочка сменяется целиком только при успешном install.
      if (fresh && fresh.ok) return fresh;
      const cache = await caches.open(CACHE_NAME);
      if (!appPage) return (await cache.match(req)) || fresh || Response.error();
      return (await cache.match(OFFLINE_PAGE)) || (await cache.match('./')) ||
        fresh || Response.error();
    })());
    return;
  }

  // остальное: сразу из кэша, а в фоне обновляем копию
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(req);
    if (cached && CORE_URLS.has(req.url)) return cached;

    const network = fetch(req).then(res => {
      if (res && (res.ok || res.type === 'opaque')) {
        cache.put(req, res.clone());
      }
      return res;
    }).catch(() => null);

    if (cached) return cached;
    const res = await network;
    return res || Response.error();
  })());
});

self.addEventListener('message', event => {
  if (event.data && event.data.action === 'skipWaiting') {
    self.skipWaiting();
  }
});
