// Bump SHELL_CACHE when the precached file list changes. The app page itself is always
// fetched network-first, so normal releases reach users without a bump.
const SHELL_CACHE = 'mtg-proxy-shell-v10';
const API_CACHE = 'mtg-proxy-scryfall-api-v1';
const IMAGE_CACHE = 'mtg-proxy-scryfall-images-v1';
// The text recognition library (about 7 MB) is fetched only when a picture needs reading, then kept:
// its files never change in place (a new version gets a new cache name), so they are served cache first.
const OCR_CACHE = 'mtg-proxy-ocr-v1';
const OCR_PATH = '/vendor/tesseract/';
// The mana symbols are built into the app, so nothing is kept for them; activating removes the cache an older worker kept them in.
const KNOWN_CACHES = [SHELL_CACHE, API_CACHE, IMAGE_CACHE, OCR_CACHE];

// Oldest entries are dropped past these limits. Card PNGs are roughly 0.3–1.5 MB each. The image limit counts entries, not cards: a card
// seen as a quick preview and then as its full picture is two, so 1200 is about 600 cards.
const MAX_IMAGE_ENTRIES = 1200;
const MAX_API_ENTRIES = 2000;

const APP_SHELL = [
  './MTG Proxy Maker.html',
  './manifest.json',
  './card-back.jpg',
  './vendor/jspdf.umd.min.js',
  './vendor/fonts/InstrumentSans.ttf',
  './vendor/fonts/OFL.txt'
];

self.addEventListener('install', function(event) {
  event.waitUntil(
    caches.open(SHELL_CACHE).then(function(cache) {
      return cache.addAll(APP_SHELL.map(function(url) { return new Request(url, { cache: 'no-cache' }); }));
    })
  );
  self.skipWaiting();
});

// The suggestions under the search box ask Scryfall for cards whose name matches what was typed. Every
// keystroke makes a different query that is never asked again, so keeping them only fills the cache and
// pushes out the printings and card lookups that are worth keeping. A printings search (unique=prints) is
// kept; so is every other call. The app keeps what it needs of the other searches (the token names) itself.
function isSuggestionSearch(url) {
  return url.hostname === 'api.scryfall.com' && url.pathname === '/cards/search' &&
    url.searchParams.get('unique') !== 'prints';
}

// Suggestion searches that an earlier version of this worker kept are removed.
function dropSuggestionSearches() {
  return caches.open(API_CACHE).then(function(cache) {
    return cache.keys().then(function(keys) {
      return Promise.all(keys.filter(function(key) { return isSuggestionSearch(new URL(key.url)); })
                             .map(function(key) { return cache.delete(key); }));
    });
  });
}

self.addEventListener('activate', function(event) {
  event.waitUntil(
    caches.keys().then(function(keys) {
      return Promise.all(
        keys.filter(function(key) { return KNOWN_CACHES.indexOf(key) === -1; })
            .map(function(key) { return caches.delete(key); })
      );
    }).then(dropSuggestionSearches)
      .catch(function(err) { console.warn('Service worker clean-up failed', err); })
      .then(function() { return self.clients.claim(); })
  );
});

function trimCache(cacheName, maxEntries) {
  return caches.open(cacheName).then(function(cache) {
    return cache.keys().then(function(keys) {
      const excess = keys.length - maxEntries;
      if (excess <= 0) return;
      return Promise.all(keys.slice(0, excess).map(function(key) { return cache.delete(key); }));
    });
  });
}

function putInCache(cacheName, request, response, maxEntries) {
  return caches.open(cacheName)
    .then(function(cache) { return cache.put(request, response); })
    .then(function() { return maxEntries ? trimCache(cacheName, maxEntries) : undefined; })
    .catch(function(err) { console.warn('Service worker cache write failed', err); });
}

// Network first so a new release shows up on the next visit; cache when offline.
function networkFirst(event, cacheName, fetchRequest, maxEntries, matchOptions) {
  return fetch(fetchRequest).then(function(response) {
    if (response && response.ok) {
      event.waitUntil(putInCache(cacheName, event.request, response.clone(), maxEntries));
    }
    return response;
  }).catch(function(err) {
    return caches.open(cacheName)
      .then(function(cache) { return cache.match(event.request, matchOptions); })
      .then(function(cached) { if (cached) return cached; throw err; });
  });
}

// Scryfall image URLs are versioned (?timestamp), so a cached copy never goes stale.
// Only CORS responses are stored: opaque ones can't be checked and bloat storage quota.
function cacheFirstImage(event) {
  return caches.open(IMAGE_CACHE).then(function(cache) {
    return cache.match(event.request).then(function(cached) {
      if (cached) return cached;
      return fetch(event.request).then(function(response) {
        if (response && response.ok && response.type === 'cors') {
          event.waitUntil(putInCache(IMAGE_CACHE, event.request, response.clone(), MAX_IMAGE_ENTRIES));
        }
        return response;
      });
    });
  });
}

function cacheFirstOcr(event) {
  return caches.open(OCR_CACHE).then(function(cache) {
    return cache.match(event.request).then(function(cached) {
      if (cached) return cached;
      return fetch(event.request).then(function(response) {
        if (response && response.ok && response.status === 200) {
          event.waitUntil(putInCache(OCR_CACHE, event.request, response.clone(), 0));
        }
        return response;
      });
    });
  });
}

self.addEventListener('fetch', function(event) {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  if (url.hostname === 'cards.scryfall.io') {
    event.respondWith(cacheFirstImage(event));
    return;
  }

  if (isSuggestionSearch(url)) return;   // straight to the network, nothing kept

  if (url.hostname === 'api.scryfall.com') {
    event.respondWith(networkFirst(event, API_CACHE, request, MAX_API_ENTRIES));
    return;
  }

  if (url.origin === self.location.origin && url.pathname.indexOf(OCR_PATH) !== -1) {
    event.respondWith(cacheFirstOcr(event));
    return;
  }

  if (url.origin === self.location.origin) {
    // Revalidate with the server (cheap ETag check) instead of trusting the HTTP cache.
    // Navigations must get redirects back unfollowed, or the browser rejects the response.
    const fresh = new Request(request.url, {
      cache: 'no-cache',
      credentials: 'same-origin',
      redirect: request.mode === 'navigate' ? 'manual' : 'follow'
    });
    event.respondWith(networkFirst(event, SHELL_CACHE, fresh, 0, { ignoreSearch: true }));
  }
});
