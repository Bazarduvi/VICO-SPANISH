// ================================================================
// VICO Spanish — Service Worker
// Estrategia: Cache-First para assets, Network-First para API calls
// ================================================================

const CACHE_NAME     = 'vico-spanish-v1';
const CACHE_DYNAMIC  = 'vico-dynamic-v1';

// Archivos que se cachean al instalar (shell de la app)
const PRECACHE_ASSETS = [
  './index.html',
  './manifest.json',
  './icon.png',
];

// ── Install ────────────────────────────────────────────────────
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => {
        console.log('[SW] Pre-cacheando shell...');
        return cache.addAll(PRECACHE_ASSETS);
      })
      .then(() => {
        console.log('[SW] Instalado ✅');
        return self.skipWaiting(); // Activa inmediatamente
      })
      .catch(err => {
        console.warn('[SW] Error en pre-cache (no crítico):', err.message);
        return self.skipWaiting();
      })
  );
});

// ── Activate ───────────────────────────────────────────────────
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys
          .filter(k => k !== CACHE_NAME && k !== CACHE_DYNAMIC)
          .map(k => {
            console.log('[SW] Eliminando caché antigua:', k);
            return caches.delete(k);
          })
      )
    ).then(() => {
      console.log('[SW] Activado ✅');
      return self.clients.claim(); // Toma control de todas las pestañas
    })
  );
});

// ── Fetch ──────────────────────────────────────────────────────
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);

  // No interceptar peticiones a APIs externas (IA, Analytics, etc.)
  const isApiCall =
    url.hostname.includes('anthropic.com')   ||
    url.hostname.includes('groq.com')         ||
    url.hostname.includes('googleapis.com')   ||
    url.hostname.includes('openrouter.ai')    ||
    url.hostname.includes('api.')             ||
    url.protocol === 'chrome-extension:'      ||
    event.request.method !== 'GET';

  if (isApiCall) return; // Deja pasar sin interceptar

  // Solo interceptar same-origin o recursos estáticos
  event.respondWith(
    caches.match(event.request).then(cached => {
      if (cached) {
        // Sirve desde caché y actualiza en background (stale-while-revalidate)
        const networkUpdate = fetch(event.request)
          .then(response => {
            if (response && response.status === 200) {
              caches.open(CACHE_DYNAMIC).then(cache => {
                cache.put(event.request, response.clone());
              });
            }
            return response;
          })
          .catch(() => {}); // Silenciar errores de red en background
        return cached;
      }

      // No está en caché — buscar en red y guardar
      return fetch(event.request)
        .then(response => {
          if (!response || response.status !== 200 || response.type === 'opaque') {
            return response;
          }
          const responseClone = response.clone();
          caches.open(CACHE_DYNAMIC).then(cache => {
            cache.put(event.request, responseClone);
          });
          return response;
        })
        .catch(() => {
          // Offline fallback: devolver index.html para navegación
          if (event.request.mode === 'navigate') {
            return caches.match('./index.html');
          }
        });
    })
  );
});

// ── Background Sync (guardar XP/progreso offline) ──────────────
self.addEventListener('sync', event => {
  if (event.tag === 'sync-progress') {
    event.waitUntil(
      // En una app real enviaría los datos al servidor
      Promise.resolve(console.log('[SW] Sync de progreso completado'))
    );
  }
});

// ── Push Notifications ─────────────────────────────────────────
self.addEventListener('push', event => {
  const data = event.data ? event.data.json() : {};
  const title   = data.title   || '📚 VICO Spanish';
  const options = {
    body:    data.body    || '¡Tienes lecciones pendientes! Sigue practicando 🔥',
    icon:    './icon.png',
    badge:   './icon.png',
    vibrate: [200, 100, 200],
    data:    { url: data.url || './' },
    actions: [
      { action: 'open',    title: '▶ Abrir App' },
      { action: 'dismiss', title: '✕ Cerrar'   },
    ]
  };
  event.waitUntil(
    self.registration.showNotification(title, options)
  );
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  if (event.action === 'open' || !event.action) {
    event.waitUntil(
      clients.openWindow(event.notification.data?.url || './')
    );
  }
});

console.log('[SW] VICO Spanish Service Worker cargado 🚀');
