/* FAZ Arbeitsplatz – Service Worker (App V1, 27.11.2026).
   - Die Hülle (Seite, Skript, Schriften, Symbole) liegt im Gerät, damit die App ohne Netz startet.
   - Planbilder aus Fieldwire bleiben in einem eigenen Speicher (für die Begehung ohne Netz), er wird bei einem Update nicht geleert.
   - Kein Senden im Hintergrund (das iPhone kann es nicht): Die App sendet die Warteliste, sobald sie offen ist und Netz hat.
   - Mitteilungen aufs Handy: Der Empfang ist vorbereitet (push). Gesendet wird erst, wenn ein Lauf auf dem Server das übernimmt.
   Eigener Speichername „ap-…“: Die Monteur-App löscht beim Update nur „faz-…“, Petris App nur „petri-…“.
   Bei jeder Änderung an app.js: ?v= in index.html hochzählen und hier CACHE und HUELLE mitziehen. */
var CACHE = "ap-v9", PLAENE = "ap-plaene";
var HUELLE = ["./", "index.html", "app.js?v=9", "manifest.webmanifest", "icon-180.png", "icon-192.png", "icon-512.png",
  "fonts/lexend-latin.woff2", "fonts/lexend-latin-ext.woff2", "fonts/sourcesans3-latin.woff2", "fonts/sourcesans3-latin-ext.woff2"];

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(HUELLE.map(function (u) { return new Request(u, { cache: "reload" }); })); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k.indexOf("ap-") === 0 && k !== CACHE && k !== PLAENE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
function mitZeitlimit(p, ms) {
  return new Promise(function (res, rej) { var t = setTimeout(function () { rej(new Error("zeit")); }, ms); p.then(function (x) { clearTimeout(t); res(x); }, function (x) { clearTimeout(t); rej(x); }); });
}
self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET") return;
  var url = new URL(req.url);
  if (/(^|\.)fieldwire\.com$/.test(url.hostname) && req.destination === "image") { // Planbild: erst aus dem Gerät, sonst aus dem Netz und merken
    e.respondWith(caches.open(PLAENE).then(function (c) {
      return c.match(req.url).then(function (r) {
        return r || fetch(req).then(function (n) {
          // Prüfung 27.11.2026, Fund 14: Gemerkt wird nur eine gelungene Antwort. Ist der Status lesbar, entscheidet er (n.ok). Das Planbild kommt aber ohne Freigabe für
          // fremde Seiten, die Antwort ist dann undurchsichtig („opaque“, Status immer 0): Hier lässt sich ein Bild nicht von einer Fehlerseite unterscheiden. Sie muss
          // trotzdem gemerkt werden, sonst gäbe es ohne Netz keinen Plan. Ob sie taugt, merkt nur die Seite: Lässt sich das Bild nicht anzeigen, streicht app.js die
          // Adresse wieder aus diesem Speicher (planWeg), und der nächste Abruf geht ins Netz. Eine Fehlerantwort mit lesbarem Status wird nie gemerkt.
          if (n && (n.ok || n.type === "opaque")) { c.put(req.url, n.clone()); c.keys().then(function (ks) { if (ks.length > 40) c.delete(ks[0]); }); }
          return n;
        });
      });
    }));
    return;
  }
  if (url.origin !== self.location.origin) return; // Server (Apps Script) nie anfassen
  if (req.mode === "navigate") {
    // 30.11.2026: Die Seite selbst immer beim Server nachfragen („no-cache“), nicht aus dem Zwischenspeicher des Browsers nehmen (GitHub Pages lässt ihn 10 Minuten gelten).
    // Sonst lädt sich die App nach einem Update neu und bekommt noch einmal die alte Seite mit dem alten Zähler.
    e.respondWith(mitZeitlimit(fetch(req.url, { cache: "no-cache", credentials: "same-origin" }), 4000).then(function (r) {
      if (r && r.ok) { var k = r.clone(); caches.open(CACHE).then(function (c) { c.put("./", k); }); }
      return r;
    }).catch(function () { return caches.match("./").then(function (r) { return r || caches.match("index.html"); }); }));
    return;
  }
  e.respondWith(caches.match(req).then(function (r) {
    return r || fetch(req).then(function (n) { if (n && n.ok) { var k = n.clone(); caches.open(CACHE).then(function (c) { c.put(req, k); }); } return n; });
  }));
});
/* Mitteilung aufs Handy: Inhalt kommt vom Lauf auf dem Server (Text) oder ist leer, dann steht ein allgemeiner Satz da. */
self.addEventListener("push", function (e) {
  var d = {}; try { d = e.data ? e.data.json() : {}; } catch (x) { try { d = { body: e.data.text() }; } catch (y) {} }
  e.waitUntil(self.registration.showNotification(d.title || "FAZ Arbeitsplatz", { body: d.body || "Für dich ist etwas Neues da.", icon: "icon-192.png", badge: "icon-192.png", tag: d.tag || "ap-neu", data: { bereich: d.bereich || "" } }));
});
self.addEventListener("notificationclick", function (e) {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (l) {
    for (var i = 0; i < l.length; i++) if ("focus" in l[i]) return l[i].focus();
    return self.clients.openWindow("./");
  }));
});
