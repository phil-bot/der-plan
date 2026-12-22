// Cached nur die statische Oberfläche. API-Antworten werden nie zwischengespeichert.
const CACHE = "der-plan-shell-v51";
const SHELL = [
  "./", "index.html", "css/tokens.css", "css/layout.css", "css/controls.css", "css/components.css", "css/views.css", "css/themes.css", "js/core/config.js", "js/core/dom.js", "js/core/datum.js", "js/core/refresh.js", "js/ui/formulare.js", "js/ui/karte.js", "js/ui/personen.js", "js/ui/teilen.js", "js/ui/faktor.js", "js/ui/farben.js", "js/ui/installieren.js", "js/ui/verlauf.js", "js/ui/katalog.js", "js/ui/produktzeile.js", "js/views/kosten.js", "js/views/einkauf.js", "js/views/essen.js", "js/views/listen.js", "js/views/anwesenheit.js", "js/views/planung.js", "js/views/einstellungen.js", "js/app.js", "manifest.webmanifest",
  "media/icon.svg", "media/favicon.svg",
  "media/favicon-16.png", "media/favicon-16-dark.png", "media/favicon-32.png", "media/favicon-32-dark.png",
  "media/icon-192.png", "media/icon-192-dark.png", "media/icon-512.png", "media/icon-512-dark.png", "media/icon-maskable-512.png",
  "media/apple-touch-icon.png",
];
self.addEventListener("install", (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL))));
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))));
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.pathname.startsWith("/api/")) return;
  e.respondWith(fetch(e.request).catch(() => caches.match(e.request)));
});
