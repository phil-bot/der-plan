// Cached nur die statische Oberfläche. API-Antworten werden nie zwischengespeichert.
const CACHE = "der-plan-shell-v17";
const SHELL = [
  "./", "index.html", "style.css", "app.js", "manifest.webmanifest",
  "icon.svg", "favicon.svg",
  "favicon-16.png", "favicon-16-dark.png", "favicon-32.png", "favicon-32-dark.png",
  "icon-192.png", "icon-192-dark.png", "icon-512.png", "icon-512-dark.png", "icon-maskable-512.png",
  "apple-touch-icon.png",
];
self.addEventListener("install", (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL))));
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))));
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.pathname.startsWith("/api/")) return;
  e.respondWith(fetch(e.request).catch(() => caches.match(e.request)));
});
