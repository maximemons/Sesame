/**
 * Sésame — service worker.
 *  - Appli entière en cache : fonctionne hors ligne (tout est généré dans le navigateur).
 *  - Aucun secret ne transite par le réseau ni par le cache : seuls les fichiers de l’appli y sont.
 *  - Polices Google : mises en cache à la première visite.
 */
const VERSION = "ses-v1.0.0";
const SHELL = [
  "./",
  "index.html",
  "css/style.css",
  "js/app.js",
  "js/random-core.js",
  "js/effects.js",
  "js/store.js",
  "js/wordlist.js",
  "manifest.webmanifest",
  "favicon.svg",
  "favicon.ico",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/maskable-512.png",
  "icons/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

const isFont = (url) => url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com";

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // Polices : cache d'abord, réseau en secours
  if (isFont(url)) {
    event.respondWith(
      caches.open(VERSION).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok || res.type === "opaque") cache.put(req, res.clone());
        return res;
      })
    );
    return;
  }

  // Le reste hors de notre origine passe tel quel
  if (url.origin !== self.location.origin) return;

  // Pages : réseau d'abord pour avoir la dernière version, cache si hors ligne
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put("index.html", copy));
          return res;
        })
        .catch(() => caches.match("index.html"))
    );
    return;
  }

  // Fichiers statiques : cache, puis mise à jour en arrière-plan
  event.respondWith(
    caches.open(VERSION).then(async (cache) => {
      const hit = await cache.match(req);
      const net = fetch(req)
        .then((res) => {
          if (res.ok) cache.put(req, res.clone());
          return res;
        })
        .catch(() => hit);
      return hit || net;
    })
  );
});
