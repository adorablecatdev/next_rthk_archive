// Minimal service worker: makes the site installable and keeps the app shell available offline.
// It never touches audio or RTHK requests (cross-origin) and never caches the API.

const CACHE = 'rthk-shell-v1';
const SHELL = ['/', '/pages/selectProgram', '/pages/bookmark', '/pages/history', '/pages/instruction', '/image/rthk_logo.png', '/icons/icon-192.png'];

self.addEventListener('install', (event) =>
{
    event.waitUntil(
        caches.open(CACHE)
            .then((cache) => cache.addAll(SHELL))
            .catch(() => { })
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', (event) =>
{
    event.waitUntil(
        caches.keys()
            .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (event) =>
{
    const { request } = event;
    const url = new URL(request.url);

    // only our own GET requests; leave RTHK / CDN / API calls alone
    if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;

    // pages: network first (always fresh), fall back to the cached copy when offline
    if (request.mode === 'navigate')
    {
        event.respondWith(
            fetch(request)
                .then((response) =>
                {
                    const copy = response.clone();
                    caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => { });
                    return response;
                })
                .catch(() => caches.match(request).then((cached) => cached || caches.match('/')))
        );
        return;
    }

    // static files: cache first, refresh in the background
    event.respondWith(
        caches.match(request).then((cached) =>
        {
            const network = fetch(request)
                .then((response) =>
                {
                    if (response.ok)
                    {
                        const copy = response.clone();
                        caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => { });
                    }
                    return response;
                })
                .catch(() => cached);

            return cached || network;
        })
    );
});
