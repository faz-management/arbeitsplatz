/* FAZ Arbeitsplatz – die App für Pati, Petri und Florin (App V1, braucht Server V39, 27.11.2026, Auftrag Florin „Ja, so bauen“)
   Brain: 10_Florin/wiki/App Morgen startklar – Stand.md, Abschnitte „Übergabe für den Bau“ und „Bau-Stand“.
   - Links die Bereiche, in der Mitte die Seite des Bereichs (Überschrift, ein Satz, Aufgaben als Zeilen zum Aufklappen),
     am PC rechts das Wichtigste vom Tag. „Mein Tag“ zeigt alles untereinander zum Durchscrollen.
   - Die Seite kennt keine Fachregeln. Der Server liefert je Person Bereiche, Abschnitte, Punkte und Knöpfe („apSicht“),
     jeder Tipp geht als „apTun“ zurück. Wer man ist, entscheidet der Geräte-Schlüssel (Link aus dem Büro: …/#t=<Schlüssel>).
   - Alles, was etwas ändert oder nach außen geht, zeigt zuerst den Text, dann „Ja, los“. Der Tipp zählt als Ja (Florin 27.11.2026).
   - Ohne Netz: Der letzte Stand bleibt im Gerät. Tipps warten in einer Liste (IndexedDB) und gehen der Reihe nach raus, sobald Netz da ist.
     Begehungen samt Plan liegen im Gerät, Fotos warten mit.
   - Vorschau mit Testdaten: Ist window.__AP_VORSCHAU__ gesetzt (demo.js), gibt es den Schalter Pati/Petri/Florin und keinen echten Server. */
var APP_VERSION = "1";
var EPS = {
  live: "https://script.google.com/macros/s/AKfycbxdQUCFR1Q-sdk3ULFHVKR354qCerUiEtVr0FlLJkRF80VmndhaIl7v6uu0wLiqkYm_bg/exec", // eigene Bereitstellung für den Arbeitsplatz: Adresse beim Ausrollen eintragen (dann ?v= in index.html und CACHE in sw.js hochzählen)
  test: "https://script.google.com/macros/s/AKfycbxY7Otv8aduO8SyULy5SAcxsrWd5kuetX8wKVdYde4psC_k6OuF3TUP_S1YZRHZumWcSw/exec"
};
var CLAUDE_URL = "https://claude.ai/new"; // öffnet am Handy die Claude-App (am Gerät prüfen)
var CLAUDE_CODE_URL = "claude://code/new"; // öffnet am Rechner einen neuen Chat im Code-Tab der Claude-App (30.11.2026)
// Rest-Punkt R5, 27.11.2026 (Rest zu Fund 03): Zeitgrenze für jede Anfrage an den Server, in Millisekunden. Mit Foto im Körper dauert das Hochladen länger.
// Beide Werte stehen hier oben, damit der lokale Test sie verkürzen kann (siehe post()).
var ZEIT_ANFRAGE = 60000, ZEIT_FOTO = 240000;
// Rest-Punkt R5, 27.11.2026 (Nachbesserung nach dem Gegenlesen): Die lange Grenze gilt auch, wo der Server selbst lange arbeitet („Neu prüfen“, „Neu laden“ einer Begehung,
// „Begehung beendet“: jedes Mal ein voller Neuaufbau aus Fieldwire). Mit 60 Sekunden konnten diese drei bei einem großen Projekt nie gelingen, jeder Versuch kostete neue Abrufe.
// Und: Eine abgelaufene Zeitgrenze heißt nicht „kein Netz“. Die App weiß nur, dass keine Antwort kam, und sagt genau das.
var ZEIT_TEXT = "Der Server hat nicht rechtzeitig geantwortet (schwaches Netz, oder er braucht gerade länger).";
var VORSCHAU = !!window.__AP_VORSCHAU__;
function $(id) { return document.getElementById(id); }
function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { return null; } }
function pad(n) { return (n < 10 ? "0" : "") + n; }
function hhmm(ms) { var d = new Date(ms); return pad(d.getHours()) + ":" + pad(d.getMinutes()); }

var STANDALONE = (window.navigator.standalone === true) || !!(window.matchMedia && matchMedia("(display-mode: standalone)").matches);
var IOS = /iPhone|iPad|iPod/.test(navigator.userAgent || "");
var HANDY = IOS || /Android|Mobile/i.test(navigator.userAgent || ""); // am Handy gibt es keinen Code-Tab der Claude-App
var token = null, ENDPOINT = "https://vorschau.invalid/", netzAus = false; // netzAus: nur in der Vorschau, zum Ausprobieren ohne Netz
var wer = "pati", bereich = "tag", offen = {}, warte = {}, online = true, geladenUm = 0, laedt = false, zustand = "";
var sichten = window.__AP_START__ || {};
(function () {
  if (VORSCHAU) return;
  var m = location.hash.match(/[#&]t=([A-Za-z0-9]+)/) || location.search.match(/[?&]t=([A-Za-z0-9]+)/), e = location.hash.match(/[#&]e=(live|test)/);
  if (e) ls("ap_ep", e[1]);
  if (m && m[1] !== ls("ap_token")) { ls("ap_token", m[1]); ls("ap_sicht", null); }
  token = ls("ap_token") || null;
  ENDPOINT = EPS[ls("ap_ep") || "live"] || EPS.live || EPS.test;
  // Am iPhone bleibt der Schlüssel in Safari in der Adresse, damit „Zum Home-Bildschirm“ ihn mitnimmt. Überall sonst wird die Adresse geleert.
  if ((m || e) && (STANDALONE || !IOS)) { try { history.replaceState(null, "", location.pathname); } catch (x) {} }
  try { var c = JSON.parse(ls("ap_sicht") || "null"); if (c && c.wer) { sichten[c.wer] = c; wer = c.wer; } } catch (x) {}
})();
var PFEIL = '<svg class="pfeil" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

function ausHash() { if (!VORSCHAU) return false; var m = String(location.hash || "").match(/^#(pati|petri|florin)-([a-z]+)$/); if (!m) return false; wer = m[1]; bereich = m[2]; return true; }
function setzeHash() { if (!VORSCHAU) return; var h = "#" + wer + "-" + bereich; if (location.hash !== h) { try { location.hash = h; } catch (e) {} } }

function post(body) {
  body.v = APP_VERSION; if (VORSCHAU) body.wer = wer; else body.token = token;
  if (netzAus) return Promise.reject(new TypeError("Vorschau: kein Netz"));
  // Rest-Punkt R5, 27.11.2026 (Rest zu Fund 03): Blieb die Verbindung hängen (Funkloch mitten in der Antwort), kam weder Antwort noch Fehler. Die Eingabe galt dann für immer
  // als „unterwegs“: Die Warteliste stand, und genau diese Eingabe ließ sich nicht verwerfen. Beim Abruf der Sicht und beim Laden einer Begehung ging danach kein neuer Abruf mehr raus.
  // Läuft die Zeitgrenze ab, endet die Anfrage hier mit einem Fehler wie bei „kein Netz“ (seit der Nachbesserung mit dem Merkmal „zeit“, damit die Aufrufer beides unterscheiden): Die Aufrufer lassen die Eingabe in der Liste, sie geht später mit derselben Nummer (cid) noch einmal raus,
  // und der Doppelschutz des Servers fängt, was er doch schon ausgeführt hat. Die Uhr entscheidet selbst und wartet nicht darauf, dass fetch nach dem Abbruch ablehnt.
  // Eine Antwort, die danach doch noch kommt, löst nichts mehr aus: Das Versprechen ist dann schon entschieden.
  var opt = { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(body), redirect: "follow" }, ab = null;
  try { ab = new AbortController(); opt.signal = ab.signal; } catch (e) { ab = null; } // wo es ihn gibt: Damit endet die Verbindung wirklich
  return new Promise(function (res, rej) {
    var lang = body.b64 || body.pruefen || body.frisch || (body.action === "apBeg" && body.was === "ende"); // Nachbesserung R5, siehe ZEIT_TEXT oben
    var uhr = setTimeout(function () { var zg = new Error("Zeitgrenze"); zg.zeit = true; rej(zg); if (ab) { try { ab.abort(); } catch (e) {} } }, lang ? ZEIT_FOTO : ZEIT_ANFRAGE); // zeit: Daran erkennen die Aufrufer die Zeitgrenze
    fetch(ENDPOINT, opt).then(function (r) { if (!r.ok) throw new Error("http " + r.status); return r.json(); })
      .then(function (r) { clearTimeout(uhr); res(r); }, function (e) { clearTimeout(uhr); rej(e); });
  });
}
function toast(t, ms) { var el = $("toast"); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(function () { el.hidden = true; }, ms || 3600); }
function netz(da) { if (online !== da) { online = da; band(); } }

/* ---------- Laden ---------- */
function gleich(a, b) { function k(x) { if (!x) return ""; var c = Object.assign({}, x); delete c.zeit; return JSON.stringify(c); } return k(a) === k(b); }
function nimmSicht(r, still) {
  var alt = sichten[r.wer] || null;
  // Prüfung 27.11.2026, Fund 01: Abruf und Eingabe laufen nebeneinander. Kommt die ältere Antwort zuletzt an, darf sie die neuere Sicht nicht überschreiben
  // (der eben erledigte Punkt stünde wieder offen da). Verglichen wird nur, wenn beide die Zeit des Servers tragen (die Vorschau hat keine). Liegt die neue Antwort
  // mehr als 10 Minuten zurück, ist das kein Wettlauf mehr, sondern eine verstellte Uhr: Dann gilt sie, sonst bliebe die Anzeige für immer stehen.
  if (alt && alt.zeit && r.zeit && r.zeit < alt.zeit && alt.zeit - r.zeit < 600000) return;
  sichten[r.wer] = r;
  if (!VORSCHAU) { wer = r.wer; zustand = ""; try { ls("ap_sicht", JSON.stringify(r)); } catch (e) {} }
  merkeNeu(r);
  // Still im Hintergrund geladen: nur neu zeichnen, wenn sich etwas geändert hat und gerade niemand tippt (Dialog offen, mitten in einer Begehung).
  if (!still || (!gleich(r, alt) && !begAktiv && $("dlg").hidden)) render(); else zeigeNeu();
}
/* Prüfung 27.11.2026, Fund 01 (derselbe wie 08, 26 und 37): Der Server bestätigt eine Eingabe manchmal ohne neue Sicht (es geht gleich noch eine raus, oder er kannte die
   Eingabe schon). Die gezeigte Sicht kennt die Wirkung dann noch nicht: Der erledigte Punkt und der Stempel stünden wieder mit Knopf da, ein zweiter Tipp stempelt doppelt.
   Solche Eingaben stehen in sichtOffen, bis eine Sicht da ist, die sie kennt. So lange bleibt der Punkt als wartend markiert und der Stempel zählt in „Meine Zeit“ mit.
   Die Sicht wird nachgeholt, sobald keine Eingabe mehr sofort rausgeht (sichtNachholen, aufgerufen aus qFlush). */
var sichtOffen = [];
function warteWeg(id) { if (id && !Q.some(function (x) { return x.p.id === id; }) && !sichtOffen.some(function (p) { return p.id === id; })) delete warte[id]; }
/** Diese bestätigten Eingaben stehen jetzt in der Sicht: Marken lösen. Sagt, ob eine dabei war. */
function sichtDa(liste) {
  var war = false;
  liste.forEach(function (p) { var i = sichtOffen.indexOf(p); if (i < 0) return; sichtOffen.splice(i, 1); war = true; warteWeg(p.id); });
  return war;
}
function sichtNachholen() { if (sichtOffen.length && !qBusy) laden(false, true); }
function laden(neuPruefen, still) {
  if ((!token && !VORSCHAU) || laedt) return Promise.resolve();
  laedt = true;
  var gedeckt = sichtOffen.slice(); // Fund 01: Was bis hierher bestätigt ist, steht in der Sicht, die jetzt geholt wird. Was erst danach bestätigt wird, vielleicht nicht.
  return post({ action: "apSicht", pruefen: !!neuPruefen }).then(function (r) {
    laedt = false; netz(true);
    if (r && r.ok) {
      geladenUm = Date.now();
      var nach = sichtDa(gedeckt); nimmSicht(r, still && !nach); // eine nachgeholte Sicht gehört zum eigenen Tipp: zeichnen wie bei der Antwort auf den Tipp
      if (neuPruefen) toast("Geprüft um " + String(r.lauf).slice(-5) + " Uhr."); begVorladen();
      sichtNachholen(); // inzwischen ist noch etwas ohne Sicht bestätigt worden
    }
    else if (r && (r.error === "token" || r.error === "kein_arbeitsplatz")) { zustand = r.error; render(); }
    else if (!still) toast("Laden ging nicht: " + ((r && (r.msg || r.error)) || "unbekannt"), 6000);
  }, function (e) {
    laedt = false;
    // Rest-Punkt R5, 27.11.2026 (Nachbesserung nach dem Gegenlesen): Nach einer Zeitgrenze nicht „Kein Netz“ melden und das Netz nicht als weg merken. Sonst nahm der Knopf
    // „Neu prüfen“ bis zur nächsten gelungenen Anfrage (bis zu 5 Minuten) nichts mehr an, obwohl das Netz die ganze Zeit da war und nur der Server länger brauchte.
    if (e && e.zeit) { if (!still) toast(ZEIT_TEXT + (sichten[wer] ? " Du siehst den letzten Stand." : ""), 6000); return; }
    netz(false); if (!still) toast(sichten[wer] ? "Kein Netz. Du siehst den letzten Stand." : "Kein Netz.", 4500);
  });
}

/* ---------- Senden: Jede Eingabe bekommt eine Nummer (cid) und wartet in einer Liste im Gerät, bis der Server sie bestätigt hat ---------- */
var Q = [], qBusy = false, qZaehler = 0, qGeladen = false, qFertig = {}; // qFertig: in dieser Sitzung schon erledigte Nummern (sie dürfen aus dem Gerätespeicher nie zurück in die Liste kommen)
function idb() {
  if (idb.p) return idb.p;
  // Der Gerätespeicher darf die App nie aufhalten: Antwortet er nicht (gesperrt, hängende Löschanfrage, privater Modus), gilt das nach
  // 2 Sekunden als Fehler. Die App arbeitet dann ohne ihn weiter (Eingaben liegen nur im Arbeitsspeicher) und versucht es später wieder.
  var p, tot = false;
  function weg() { tot = true; if (idb.p === p) idb.p = null; } // diese Verbindung gilt nicht mehr: Der nächste Zugriff öffnet eine neue
  p = new Promise(function (res, rej) {
    var fertig = false, uhr = setTimeout(function () { ende(new Error("Gerätespeicher antwortet nicht")); }, 2000);
    function ende(fehler, db) {
      if (fertig) { if (db) { try { db.close(); } catch (e) {} } return; } // kam die Antwort erst nach der Zeitgrenze: Verbindung wieder schließen
      fertig = true; clearTimeout(uhr);
      if (fehler) { weg(); rej(fehler); } else res(db);
    }
    try {
      var r = indexedDB.open("faz_ap", 1);
      r.onupgradeneeded = function () { if (!r.result.objectStoreNames.contains("q")) r.result.createObjectStore("q", { keyPath: "id" }); };
      r.onsuccess = function () { var db = r.result;
        db.onversionchange = function () { try { db.close(); } catch (e) {} weg(); }; // einem anderen Reiter nie im Weg stehen
        db.onclose = weg; // der Browser hat die Verbindung von sich aus beendet
        ende(null, db); };
      r.onerror = function () { ende(r.error || new Error("Gerätespeicher")); };
      r.onblocked = function () { ende(new Error("Gerätespeicher ist gesperrt")); };
    } catch (e) { ende(e); }
  });
  if (!tot) idb.p = p;
  return p;
}
/** Eine Arbeit am Gerätespeicher. Ist die Verbindung tot (am iPhone reißt sie ab, wenn die App lange im Hintergrund lag), wirft der Zugriff
    einen Fehler: Dann wird die Verbindung einmal neu geöffnet und die Arbeit wiederholt, statt die Eingabe still zu verlieren. */
function idbTun(arbeit, zweiter) {
  var p = idb();
  return p.then(function (db) {
    try { return arbeit(db); }
    catch (e) { try { db.close(); } catch (e2) {} if (idb.p === p) idb.p = null; if (zweiter) throw e; return idbTun(arbeit, true); }
  });
}
// Ließ sich eine Eingabe nicht ablegen oder nicht streichen, stimmt der Gerätespeicher nicht mehr mit der Liste überein: Die App gleicht alle 20 Sekunden
// wieder ab (qLaden legt nach, was nur im Arbeitsspeicher liegt, und streicht, was schon gesendet ist).
function qMerken(item) { if (VORSCHAU) return; idbTun(function (db) { db.transaction("q", "readwrite").objectStore("q").put(item); }).catch(function () { qGeladen = false; }); }
function qStreichen(id) { if (VORSCHAU) return; idbTun(function (db) { db.transaction("q", "readwrite").objectStore("q").delete(id); }).catch(function () { qGeladen = false; }); }
function qLaden() {
  if (VORSCHAU) return Promise.resolve();
  return idbTun(function (db) { var rq = db.transaction("q").objectStore("q").getAll(); // wirft bei toter Verbindung, dann öffnet idbTun neu
    return new Promise(function (res) {
    rq.onsuccess = function () {
      // Kam der Speicher erst später (beim Start hing er), sind inzwischen vielleicht schon Eingaben im Arbeitsspeicher: beides zusammenführen
      // Was in dieser Sitzung schon gesendet ist, aber noch im Speicher liegt (das Streichen ging damals nicht), kommt nicht zurück in die Liste
      var vorher = Q, imGeraet = (rq.result || []).filter(function (x) { if (!qFertig[x.id]) return true; qStreichen(x.id); return false; });
      // Gibt es eine Nummer im Gerät und im Arbeitsspeicher, gilt die Fassung aus dem Arbeitsspeicher: In einer Sitzung ist sie nie älter. Sonst käme
      // z. B. ein Foto mit der vorläufigen Schott-Nummer aus dem Gerät zurück und würde unten als verwaist gestrichen (zweite Nachprüfung 27.11.2026).
      Q = imGeraet.filter(function (x) { return !vorher.some(function (y) { return y.id === x.id; }); }).concat(vorher);
      vorher.forEach(function (x) { qMerken(x); });
      Q.sort(function (a, b) { return a.ts - b.ts; }); qGeladen = true;
      // Eingaben zu einem im Gerät angelegten Schott, dessen Anlage nicht mehr wartet, können nie ankommen: nicht ewig liegen lassen (sonst ließe sich die Begehung nie beenden)
      var waise = Q.filter(function (x) { var t = String(x.p.tid || ""); return t.indexOf("neu-") === 0 && !Q.some(function (y) { return "neu-" + y.id === t; }); });
      waise.forEach(function (x) { qFertig[x.id] = 1; qStreichen(x.id); Q = Q.filter(function (y) { return y !== x; }); });
      if (waise.length) toast(waise.length + (waise.length === 1 ? " Eingabe" : " Eingaben") + " zu einem zusätzlichen Schott ließ" + (waise.length === 1 ? "" : "en") + " sich nicht mehr zuordnen und wurde" + (waise.length === 1 ? "" : "n") + " verworfen. Bitte die zusätzlichen Schotts prüfen.", 9000);
      Q.forEach(function (x) { if (x.p.id) warte[x.p.id] = 1; }); res();
    }; rq.onerror = function () { res(); }; }); }).catch(function () {});
}
function neueCid() { return "a" + Date.now().toString(36) + (qZaehler++).toString(36) + Math.floor(Math.random() * 46656).toString(36); }
/** Prüfung 27.11.2026, Fund 04: das Ziel einer kleinen Eingabe (dasselbe Schott oder derselbe Punkt). Leer heißt: kein Ziel (Stempel, Nachricht, Anlage eines Schotts). */
// Schlussprüfung 27.11.2026 (A2, Lücke 1): Stempel haben jetzt ein gemeinsames Ziel. Ruht ein Stempel (nach einer Zeitgrenze oder einem Serverfehler), bleibt jeder spätere hinter ihm.
// Vorher ging der spätere zuerst raus. Seine Antwort brachte eine Sicht ohne den wartenden, „Meine Zeit“ hängte den wartenden hinten an und bot den Knopf des späteren noch einmal an:
// Ein Tipp darauf stempelte doppelt. Die Uhrzeit jedes Stempels bleibt die vom Tipp (p.zeit), das Warten ändert daran nichts.
function qZiel(x) { var p = x.p; return p.action === "apBeg" ? (p.tid ? p.bid + "#" + p.tid : "") : (p.id ? "#" + p.id : (p.action === "apZeit" && p.was === "stempel" ? "zeit#stempel" : "")); }
/** Reihenfolge: der Reihe nach. Fotos erst nach den kleinen Eingaben, „Begehung beendet“ erst, wenn von dieser Begehung nichts mehr wartet.
    Was auf ein Schott wartet, das im Gerät angelegt und noch nicht beim Server ist („neu-…“), bleibt liegen, bis das Schott seine echte Nummer hat.
    ohne: diese Eingabe nicht mitrechnen. So lässt sich fragen, was nach der gerade gesendeten als Nächstes rausginge (Prüfung 27.11.2026, Fund 01). */
function qNaechster(ohne) {
  var jetzt = Date.now(), i, x, z, zu = {}, lief = {};
  // Rest-Punkt R5, 27.11.2026 (Nachbesserung nach dem Gegenlesen): Eine Begehungs-Eingabe, die nach einer Zeitgrenze oder nach „beschäftigt“ wartet (Marke „lief“), läuft vielleicht noch
  // im Server. Ginge inzwischen eine andere Eingabe derselben Begehung raus, arbeiteten zwei Durchgänge zugleich am gemerkten Stand der Begehung, und der spätere überschriebe dort,
  // was der frühere eingetragen hat (Foto-Zahl, Leistung, Status). Bis diese Eingabe geklärt ist, geht deshalb von derselben Begehung nur sie selbst raus.
  Q.forEach(function (y) { if (y !== ohne && y.lief && y.p.action === "apBeg" && !lief[y.p.bid]) lief[y.p.bid] = y; });
  function frei(y) { var l = y.p.action === "apBeg" ? lief[y.p.bid] : null; return y !== ohne && !(l && l !== y) && !(y.next && y.next > jetzt) && String(y.p.tid || "").indexOf("neu-") !== 0; }
  // Prüfung 27.11.2026, Fund 04: Je Ziel gilt die Reihenfolge der Eingabe. Wartet eine ältere kleine Eingabe noch (Wartezeit nach einem Serverfehler), bleibt jede
  // spätere zum selben Schott oder Punkt hinter ihr liegen. Sonst käme erst die Korrektur an und danach die alte Eingabe darüber. Fotos zählen dabei nicht mit.
  // Schlussprüfung 27.11.2026 (A1): Die Eingabe mit der Marke „lief“ geht vor den beiden Reihenfolge-Regeln unten (je Schott der Reihe nach; „Begehung beendet“ erst, wenn von der
  // Begehung nichts mehr wartet). Sonst klemmte es für immer: Hing „Begehung beendet“ an der Zeitgrenze und kam danach noch ein Foto zur selben Begehung dazu, wartete das Foto
  // auf „Begehung beendet“ (Marke) und „Begehung beendet“ auf das Foto (Regel). Dasselbe, wenn vor der markierten Eingabe eine ältere zum selben Schott in der Liste stand.
  // Die markierte war schon einmal unterwegs und muss zuerst geklärt werden. Der Server führt sie unter ihrer Nummer nur einmal aus.
  function zuerst(y) { return y.p.action === "apBeg" && lief[y.p.bid] === y; }
  for (i = 0; i < Q.length; i++) { x = Q[i]; if (x === ohne || x.p.was === "foto" || x.p.was === "ende") continue; z = qZiel(x); if (frei(x) && (zuerst(x) || !(z && zu[z]))) return x; if (z) zu[z] = 1; }
  for (i = 0; i < Q.length; i++) { x = Q[i]; if (x.p.was === "foto" && frei(x)) return x; }
  for (i = 0; i < Q.length; i++) { x = Q[i]; if (x.p.was === "ende" && frei(x) && (zuerst(x) || !Q.some(function (y) { return y !== x && y !== ohne && y.p.bid === x.p.bid; }))) return x; }
  return null;
}
var qLaeuft = null; // Prüfung 27.11.2026, Fund 03: die Nummer der Eingabe, die gerade unterwegs ist
function qFlush() {
  if (qBusy || (!token && !VORSCHAU)) return Promise.resolve();
  var item = Q.length ? qNaechster() : null;
  if (!item) { sichtNachholen(); begNachholen(); return Promise.resolve(); } // Fund 01: Jetzt geht nichts mehr sofort raus. Steht noch eine Sicht aus, wird sie geholt. Schlussprüfung 27.11.2026 (A4): ebenso ein vorgemerkter Stand einer Begehung.
  qBusy = true; qLaeuft = item.id;
  // Prüfung 27.11.2026, Fund 01: Die Sicht nur weglassen, wenn gleich danach eine Eingabe rausgeht, die selbst eine mitbringt. Vorher reichte irgendeine weitere Eingabe in der
  // Liste, auch Fotos (deren Antwort bringt nie eine Sicht) oder eine, die nach einem Serverfehler in der Wartezeit hängt: Der Stempel stand dann wieder mit Knopf da.
  // Prüfung 27.11.2026, Fund 01 und 26 (Nachbesserung): Ein Stempel bringt seine Sicht immer selbst mit. Ohne sie stünde er nur im Arbeitsspeicher (sichtOffen), nicht in der abgelegten Sicht:
  // Scheitert die Eingabe danach am Netz und wird die App geschlossen, böte „Meine Zeit“ beim nächsten Start denselben Knopf noch einmal an, und ein Tipp stempelte doppelt.
  var body = Object.assign({}, item.p), danach = qNaechster(item); if (body.action !== "apBeg" && body.action !== "apZeit" && danach && danach.p.action !== "apBeg") body.ohneSicht = true;
  return post(body).then(function (r) {
    qBusy = false; qLaeuft = null; netz(true);
    if (r && (r.ok || r.fest)) {
      Q = Q.filter(function (x) { return x.id !== item.id; }); qFertig[item.id] = 1;
      if (item.p.was === "neu") { // das neue Schott hat jetzt seine echte Nummer: alles, was im Gerät schon dazu eingegeben wurde, zieht um
        var vorl = "neu-" + item.id, alt = item.p.bid + "#" + vorl, dazu = Q.filter(function (x) { return x.p.tid === vorl; });
        if (r.ok && r.tid) {
          tidEcht[vorl] = String(r.tid); // Fund 02 und 07: Was auf dem Bildschirm, in der Kamera oder in einem Dialog noch die vorläufige Nummer trägt, wird ab jetzt übersetzt
          dazu.forEach(function (x) { x.p.tid = r.tid; qMerken(x); }); if (begForm[alt]) { begForm[item.p.bid + "#" + r.tid] = begForm[alt]; delete begForm[alt]; begFormMerken(); } if (begOffen === vorl) begOffen = String(r.tid);
        }
        else { // abgelehnt, oder angelegt ohne dass die Antwort die echte Nummer nennt: Die Eingaben dazu können nicht mehr ankommen
          tidEcht[vorl] = ""; // Fund 07: Eine Eingabe, die danach noch mit dieser Nummer kommt, nimmt sende() mit einer Meldung nicht mehr an
          dazu.forEach(function (x) { qFertig[x.id] = 1; qStreichen(x.id); }); Q = Q.filter(function (x) { return x.p.tid !== vorl; });
          if (r.ok && dazu.length) r = Object.assign({}, r, { text: "Das zusätzliche Schott ist angelegt. Foto und Angaben dazu ließen sich nicht zuordnen: Bitte bei diesem Schott noch einmal eintragen." });
          // Prüfung 27.11.2026, Fund 23: nie still. Wird die Anlage endgültig abgelehnt, sagt die Meldung auch, was mit ihr aus dem Gerät verschwunden ist.
          else if (dazu.length) r = Object.assign({}, r, { msg: (r.msg || r.error || "abgelehnt") + " Damit " + (dazu.length === 1 ? "ist auch 1 Eingabe" : "sind auch " + dazu.length + " Eingaben") + " zu diesem Schott (Foto, Angaben) verworfen." });
        }
      }
      qStreichen(item.id); // erst jetzt, nach den Eingaben dazu: Bricht die App dazwischen ab, geht die Anlage noch einmal raus und der Server nennt die echte Nummer wieder
      nachAntwort(item.p, r);
      return qFlush();
    }
    if (r && r.error === "token") { zustand = "token"; render(); return; }
    // Prüfung 27.11.2026, Fund 03: nur neu ablegen, was noch in der Liste steht. Sonst läge eine inzwischen gestrichene Eingabe wieder im Gerät und ginge nach dem nächsten Start raus.
    if (!qFertig[item.id] && Q.some(function (x) { return x.id === item.id; })) {
      item.n = (item.n || 0) + 1; item.next = Date.now() + Math.min(15000 * Math.pow(2, item.n - 1), 600000);
      // Prüfung 27.11.2026, Fund 23: den Grund in ganzen Worten merken. Er steht am Schott und unter „Wartende Eingaben“ (ein abgelehntes Foto bleibt jetzt im Gerät).
      item.fehler = (r && r.msg) || (r && r.error === "busy" ? "Der Server ist gerade beschäftigt." : "Der Server hat nicht richtig geantwortet" + (r && r.error ? " (" + r.error + ")" : "") + ".");
      item.lief = (r && r.error === "busy") ? 1 : 0; // Nachbesserung R5 (siehe qNaechster): „beschäftigt“ heißt, die Eingabe läuft vielleicht gerade im Server. Jede andere Antwort heißt: Dort läuft sie nicht mehr.
      qMerken(item);
      if (item.n === 1) toast(item.fehler + (/bleibt im Gerät/.test(item.fehler) ? "" : " Die Eingabe bleibt im Gerät und geht von selbst noch einmal raus."), 7000);
    }
    render(); sichtNachholen(); begNachholen(); // Fund 01: Die Kette endet hier, also steht eine fehlende Sicht jetzt an (A4: und ein vorgemerkter Stand einer Begehung)
  }, function (e) {
    qBusy = false; qLaeuft = null;
    // Rest-Punkt R5, 27.11.2026 (Nachbesserung nach dem Gegenlesen): Eine Zeitgrenze zählt als Versuch, mit Grund und Wartezeit (30 Sekunden, dann 1 Minute, dann je 2 Minuten).
    // Vorher merkte die Eingabe nichts: Der nächste Anstoß (spätestens nach 20 Sekunden, sofort beim Zurückwechseln in die App) schickte sie wieder los. Sie war damit fast immer
    // „unterwegs“ und ließ sich kaum verwerfen, und brauchte der Server nur länger, lief dort Runde um Runde. Jetzt ruht sie, der Grund steht unter „Wartende Eingaben“ und am Schott,
    // und in der Ruhe lässt sie sich verwerfen. Die Marke „lief“ sagt: Sie kann beim Server angekommen sein (siehe qNaechster und verwerfen). Das Netz gilt dabei nicht als weg.
    if (e && e.zeit) {
      if (!qFertig[item.id] && Q.some(function (x) { return x.id === item.id; })) {
        item.n = (item.n || 0) + 1; item.lief = 1; item.next = Date.now() + Math.min(30000 * Math.pow(2, item.n - 1), 120000);
        item.fehler = ZEIT_TEXT + " Die Eingabe bleibt im Gerät. Sie kann trotzdem angekommen sein: Die App sendet sie mit derselben Nummer noch einmal, der Server führt sie nur einmal aus.";
        qMerken(item);
        if (item.n === 1) toast(item.fehler, 8000);
      }
    } else netz(false);
    render();
  });
}
function nachAntwort(p, r) {
  // Prüfung 27.11.2026, Fund 01: Bestätigt ohne Sicht: Der Punkt bleibt als wartend markiert, bis die Sicht nachgeholt ist (siehe sichtOffen). Antworten auf Begehungs-Eingaben
  // bringen nie eine Sicht (außer „Begehung beendet“), sie ändern an den Punkten auch nichts.
  if (r.ok && !r.sicht && !(p.action === "apBeg" && p.was !== "ende")) sichtOffen.push(p); else warteWeg(p.id);
  if (r.beg) { begNimm(r.beg); delete begNachzug[r.beg.id]; } // Schlussprüfung 27.11.2026 (A4): Dieser Stand ist frisch, ein vorgemerktes Nachladen ist damit erledigt
  // „Schon da“ heißt: Der Server hatte die Eingabe längst ausgeführt, nur seine Antwort kam nicht an (Funkloch). Der Stand der Begehung kommt dann frisch vom Server.
  // Rest-Punkt R5, 27.11.2026 (Nachbesserung nach dem Gegenlesen): Das gilt jetzt auch für eine Ablehnung, die der Server sich gemerkt hat (er schickt sie bei der Wiederholung
  // ohne den Stand der Begehung). Vorher stand diese Zeile nur im Zweig für gelungene Eingaben.
  // Schlussprüfung 27.11.2026 (A4): über begNachholen. Wartet noch eine andere Eingabe derselben Begehung, wird das Laden vorgemerkt statt still ausgelassen.
  if (r.dup && p.action === "apBeg" && !r.beg && p.bid) begNachholen(p.bid);
  if (r.ok) {
    if (r.sicht) { sichtDa(sichtOffen.slice()); nimmSicht(r.sicht, false); } // diese Sicht hat der Server nach allen bisher bestätigten Eingaben gerechnet
    if (r.text) toast(r.text, Math.max(5200, Math.min(12000, String(r.text).length * 55))); // 01.12.2026: lange Meldungen (z. B. „Achtung, er steht dort auch noch im Einsatz“) etwas länger zeigen
  } else {
    toast("Nicht geklappt: " + (r.msg || r.error || "unbekannt"), 7000);
    if (p.action === "apBeg" && p.tid) begAbgelehnt[p.bid + "#" + p.tid] = r.msg || r.error || "abgelehnt";
    sichtOffen.push({}); // Fund 01: nach einer Ablehnung die Sicht holen, sobald nichts mehr sofort rausgeht (vorher nur bei leerer Liste)
  }
  render();
}
/* Prüfung 27.11.2026, Fund 02 und 07: Ein im Gerät angelegtes Schott heißt „neu-<Nummer der Anlage>“, bis der Server die Anlage bestätigt. Danach gilt die echte Nummer.
   Was dann noch die vorläufige trägt (ein Feld, in dem gerade getippt wird, die offene Kamera, der Dialog „+ Leistung“), wird hierüber übersetzt. Leerer Eintrag: Die Anlage
   wurde abgelehnt oder verworfen, das Schott gibt es nicht. Die Tabelle lebt bis zum Neustart, danach steht keine alte Nummer mehr in der Seite. */
var tidEcht = {};
function echteTid(tid) { tid = String(tid == null ? "" : tid); return tidEcht[tid] || tid; }
var TID_TOT = "Dieses zusätzliche Schott gibt es nicht mehr (nicht angelegt oder verworfen). Die Eingabe dazu ist nicht gespeichert: Bitte das Schott neu anlegen und sie dort noch einmal machen.";
/** Eine Eingabe absenden. Sie liegt sofort im Gerät und geht raus, sobald der Server erreichbar ist. */
function sende(body) {
  if (body.action === "apBeg" && body.tid) { // Fund 02 und 07: hier zentral, damit keine Eingabe unter einer toten vorläufigen Nummer in der Liste hängen bleibt
    if (tidEcht[body.tid] === "") { toast(TID_TOT, 9000); return Promise.resolve(); }
    body.tid = echteTid(body.tid);
  }
  body.cid = body.cid || neueCid(); if (!body.zeit) body.zeit = Date.now();
  var item = { id: body.cid, ts: Math.max(Date.now(), (sende.ts || 0) + 1), p: body, n: 0, next: 0 }; sende.ts = item.ts;
  Q.push(item); qMerken(item);
  if (body.id) warte[body.id] = 1;
  render();
  if (!online && !VORSCHAU) toast("Kein Netz. Die Eingabe wartet im Gerät und geht raus, sobald wieder Netz da ist.", 4500);
  return qFlush();
}
function tun(p) { return sende(Object.assign({ action: "apTun" }, p)); }
/** Zeile oben unter dem Kopf: Vorschau-Hinweis, kein Netz, wartende Eingaben. */
function band() {
  var el = $("band"); if (!el) return;
  var n = Q.length, fehler = Q.filter(function (x) { return x.n > 0; }).length, t = "";
  if (VORSCHAU) t = "Vorschau mit Testdaten. Nichts wird gesendet, nichts in Fieldwire, im Kalender oder im Postfach geändert." + (netzAus ? " Das Netz ist zum Ausprobieren aus: " + n + (n === 1 ? " Eingabe wartet." : " Eingaben warten.") : "");
  else if (!online) t = "Kein Netz. Du siehst den letzten Stand" + (geladenUm ? " von " + hhmm(geladenUm) + " Uhr" : "") + "." + (n ? " " + n + (n === 1 ? " Eingabe wartet" : " Eingaben warten") + " im Gerät und " + (n === 1 ? "geht" : "gehen") + " raus, sobald wieder Netz da ist." : "");
  // Prüfung 27.11.2026, Fund 23: „Der Server hat nicht geantwortet“ stimmte nicht, wenn Fieldwire ein Foto abgelehnt hat. Der Grund steht in der Liste der wartenden Eingaben.
  else if (n && (fehler || n > 1)) t = n + (n === 1 ? " Eingabe wartet" : " Eingaben warten") + " aufs Senden." + (fehler ? " " + (fehler === 1 ? "Eine ging" : fehler + " gingen") + " zuletzt nicht durch, die App versucht es von selbst wieder. Den Grund zeigt „So geht’s“ unter „Wartende Eingaben ansehen“." : "");
  el.textContent = t; el.hidden = !t; el.className = "vorschau" + (VORSCHAU && !netzAus ? "" : " band");
}

/* ---------- Hilfen ---------- */
function allePunkte(b) {
  var l = [];
  (b.abschnitte || []).forEach(function (a) { l = l.concat(a.punkte || []); });
  (b.tage || []).forEach(function (t) { l = l.concat(t.punkte || []); });
  return l;
}
function zahl(b) { if (b.zaehlt === false) return 0; return allePunkte(b).filter(function (o) { return !o.fertig && o.zaehlt !== false; }).length; }
function finde(id) {
  var s = sichten[wer], hit = null; if (!s) return null;
  s.bereiche.forEach(function (b) { allePunkte(b).forEach(function (o) { if (o.id === id) hit = o; }); });
  (s.zuerst || []).forEach(function (o) { if (o.id === id && !hit) hit = o; });
  return hit;
}
var RANG = { haelt: 0, heute: 1 };
function rang(o) { if (o.fertig) return 3; var r = RANG[o.dring]; return r === undefined ? 2 : r; }
function sortiert(l) { return l.map(function (o, i) { return [o, i]; }).sort(function (a, b) { return rang(a[0]) - rang(b[0]) || a[1] - b[1]; }).map(function (x) { return x[0]; }); }

/* Liste von Paaren [Name, Wert], was auch immer vom Server kommt (Text, Liste von Texten, Objekt). Nie werfen: Ein schiefer Punkt darf nicht die ganze Seite ausfallen lassen. */
function paare(v) {
  if (v === undefined || v === null || v === "") return [];
  if (typeof v !== "object") return [["", String(v)]];
  if (!Array.isArray(v)) return Object.keys(v).map(function (k) { return [k, v[k]]; });
  return v.filter(function (a) { return a !== undefined && a !== null && a !== ""; }).map(function (a) { return Array.isArray(a) ? (a.length > 1 ? [a[0], a[1]] : ["", a[0]]) : ["", typeof a === "object" ? JSON.stringify(a) : a]; });
}

/* ---------- Eine Aufgabe als Zeile ---------- */
function zeile(o) {
  var auf = !!offen[o.id], w = !!warte[o.id];
  var pk = o.fertig ? "fertig" : (o.dring || "");
  var st = o.fertig ? "gut" : (/wartet auf deine freigabe|wartet auf dich|wartet auf euch|vorschlag|^neu/i.test(o.stand) ? "ja" : (/in arbeit|läuft/i.test(o.stand) ? "arbeit" : ""));
  var h = '<div class="zeile' + (auf ? " auf" : "") + (o.fertig ? " fertig" : "") + '">';
  h += '<button type="button" class="zk" data-z="' + esc(o.id) + '" aria-expanded="' + auf + '"><span class="pkt ' + pk + '"></span><span class="ztx"><span class="zt">' + esc(o.titel) + "</span>" +
       (o.unter ? '<span class="zu">' + esc(o.unter) + "</span>" : "") + "</span>" +
       (w ? '<span class="stand">' + (online && !netzAus ? "wird gesendet …" : "wartet aufs Senden") + "</span>" : (o.stand && o.stand !== "offen" ? '<span class="stand ' + st + '">' + esc(o.stand) + "</span>" : '<span class="stand" hidden></span>')) + PFEIL + "</button>"; // „offen“ sagt schon der Punkt vorn
  if (auf) h += innen(o, w);
  return h + "</div>";
}
function innen(o, w) {
  var h = '<div class="innen">';
  if (o.fertig && o.fertigText) h += '<p class="quit">' + esc(o.fertigText) + "</p>";
  if (o.hinweis && !o.fertig) h += '<p class="hinweis">' + esc(o.hinweis) + "</p>";
  if (o.beide) h += '<p class="fl2">Das müssen beide erledigen</p><ul class="beide">' + o.beide.map(function (t) { return '<li class="' + (t.ok ? "ok" : "") + '"><i style="background:var(--' + esc(t.f) + ')"></i><span><b>' + esc(t.n) + ":</b> " + esc(t.tut) + '<small>' + (t.ok ? "erledigt um " + esc(t.wann) + " Uhr" + (t.erg ? " · " + esc(t.erg) : "") : "noch offen") + "</small></span></li>"; }).join("") + "</ul>";
  if (o.rueckText) h += '<p class="hinweis" style="white-space:pre-wrap">' + esc(o.rueckText) + "</p>";
  // 30.11.2026: Daten von Claudia vorsichtig lesen. Die Brücke hatte „angaben“ als Text geschickt statt als Liste von Paaren, daran fiel die ganze Seite aus.
  var ang = paare(o.angaben), vg = paare(o.vorgeschichte);
  if (ang.length) h += '<dl class="angaben">' + ang.map(function (a) { return "<dt>" + esc(a[0]) + "</dt><dd>" + esc(a[1]) + "</dd>"; }).join("") + "</dl>";
  if (o.verlauf && o.verlauf.length) h += '<ul class="chat">' + o.verlauf.map(function (v) { return '<li class="' + (v.ich ? "ich" : "du") + '"><small>' + esc(v.ich ? "Du" : v.wer) + ", " + esc(v.zeit) + " Uhr" + (v.zu ? " · zu: " + esc(v.zu) : "") + "</small>" + esc(v.text) + "</li>"; }).join("") + "</ul>";
  else if (o.chat) h += '<p class="satz klein">Keine offene Nachricht.</p>';
  if (o.mail) h += '<p class="fl2">Die Mail</p><div class="wortlaut">' + esc(o.mail) + "</div>";
  if (vg.length) h += '<p class="fl2">Vorgeschichte</p><ul class="vg">' + vg.map(function (v) { return "<li><span>" + esc(v[0]) + "</span>" + esc(v[1]) + "</li>"; }).join("") + "</ul>";
  if (o.text) h += (o.mail ? '<p class="fl2">Vorschlag für die Antwort</p>' : "") + '<div class="wortlaut">' + esc(o.text) + "</div>";
  if (!o.fertig && !w) {
    h += '<div class="knoepfe">';
    var fest = false;
    (o.gesperrt ? [] : (o.aktionen || [])).forEach(function (a, i) {
      if (!a || typeof a !== "object") return;
      if (a.typ === "wahl") { fest = true; (Array.isArray(a.optionen) ? a.optionen : []).forEach(function (op, j) { h += '<button type="button" class="kn' + (j === 0 ? " haupt" : "") + '" data-p="' + esc(o.id) + '" data-a="' + i + '" data-o="' + j + '">' + esc(op) + "</button>"; }); return; }
      if (a.typ === "ok" || a.typ === "nein") fest = true;
      h += '<button type="button" class="kn' + (a.haupt ? " haupt" : "") + '" data-p="' + esc(o.id) + '" data-a="' + i + '">' + esc(a.label || a.typ) + "</button>";
    });
    if (!fest && o.erledigbar !== false && !o.gesperrt) h += '<button type="button" class="kn leise" data-p="' + esc(o.id) + '" data-a="erledigt">Erledigt</button>';
    if (o.ablauf) h += '<button type="button" class="kn leise" data-p="' + esc(o.id) + '" data-a="ablauf">Ablauf erklären</button>';
    if (!o.chat) h += '<button type="button" class="kn leise" data-p="' + esc(o.id) + '" data-a="claudia">Besprechen</button>';
    h += "</div>";
  }
  if (o.fertig && o.zurueck && !w) h += '<div class="knoepfe"><button type="button" class="kn" data-p="' + esc(o.id) + '" data-a="zurueck">' + esc(o.zurueckLabel || "Ja zurücknehmen") + "</button></div>"; // geht, solange Claudia den Auftrag nicht geholt hat
  if (o.quelle || o.seit) h += '<p class="quelle">' + esc([o.quelle, o.seit ? "offen seit " + o.seit : ""].filter(Boolean).join(" · ")) + "</p>";
  return h + "</div>";
}

/* ---------- Bausteine der Seiten ---------- */
function abschnitt(a) {
  var l = a.punkte || [];
  var vw = a.verweis ? '<p class="satz klein">' + esc(a.verweis.text) + ' <button type="button" class="lnk" data-b="' + esc(a.verweis.bereich) + '">' + esc(a.verweis.label) + "</button></p>" : "";
  if (!l.length) return (a.leer || a.verweis) ? "<h2>" + esc(a.titel) + "</h2>" + (a.leer ? '<p class="satz klein">' + esc(a.leer) + "</p>" : "") + vw + frageKnopf(a) : "";
  var n = l.filter(function (o) { return !o.fertig && o.zaehlt !== false; }).length;
  return "<h2>" + esc(a.titel) + (a.still ? "" : ' <span class="n' + (n ? "" : " gut") + '">' + (n ? n + " offen" : "nichts offen") + "</span>") + "</h2>" +
         (a.satz ? '<p class="satz klein">' + esc(a.satz) + "</p>" : "") + '<div class="liste">' + sortiert(l).map(zeile).join("") + "</div>" + frageKnopf(a);
}
function frageKnopf(a) { return a.neuFrage ? '<div class="knoepfe"><button type="button" class="kn haupt" data-nf="1">' + esc(typeof a.neuFrage === "string" ? a.neuFrage : "Frage stellen") + "</button></div>" : ""; }
function tageBlock(b) {
  return b.tage.map(function (t) {
    var arbeit = t.m.filter(function (x) { return x.e === "ok" || x.e === "punkt"; }), ok = arbeit.filter(function (x) { return x.e === "ok"; }).length;
    var frei = t.m.filter(function (x) { return x.e === "frei"; }).length, leer = t.m.filter(function (x) { return x.e === "leer"; }).length;
    var h = "<h2>" + esc(t.t) + ' <span class="n' + (arbeit.length && ok === arbeit.length ? " gut" : "") + '">' + (arbeit.length ? ok + " von " + arbeit.length + " startklar" : "niemand eingeplant") + "</span></h2>";
    h += '<div class="liste"><div class="chips">' + t.m.filter(function (x) { return x.e !== "frei" && x.e !== "leer"; }).map(function (x) {
      var z = x.e === "ok" ? "startklar" : (x.e === "punkt" ? "offen" : (x.t || "nicht da"));
      return '<span class="chip ' + esc(x.e) + '" title="' + esc(x.t || "") + '"><i style="background:var(--' + esc(x.e === "abw" ? "grafit" : (x.f || "grafit")) + ')"></i>' + esc(x.v) + " <small>" + esc(z) + "</small></span>";
    }).join("") + (leer ? '<span class="chip"><small>' + leer + " nicht eingeplant</small></span>" : "") + (frei ? '<span class="chip"><small>' + frei + " frei</small></span>" : "") + "</div>" + sortiert(t.punkte || []).map(zeile).join("") + "</div>";
    return h;
  }).join("");
}
function wochen(w) {
  // Florin 01.12.2026: Wer mehrere Tage nicht da ist oder woanders eingeplant wird, trägt man hier ein (Fenster „Nicht da oder einplanen“). Den Knopf und die
  // antippbaren Zellen gibt es nur, wenn der Server die Tage dafür schickt (planung.zr, ab Server-Datei vom 01.12.2026).
  var s0 = sichten[wer], zrDa = !!(s0 && s0.planung && s0.planung.zr && Array.isArray(s0.planung.zr.wochen));
  var h = "<h2>" + esc(w.titel) + '</h2><p class="satz klein">' + esc(w.satz || "") + "</p>";
  if (zrDa) h += '<div class="knoepfe"><button type="button" class="kn" data-zr="">Nicht da oder einplanen</button></div><p class="satz klein">Für mehrere Tage: frei, krank, Urlaub oder bei einer Baustelle. Du kannst auch in der Tabelle auf einen Namen oder einen Tag tippen.</p>';
  w.wochen.forEach(function (wk) {
    h += '<p class="wtitel">' + esc(wk.titel) + '</p><div class="tabwrap"><table class="wo"><thead><tr><th>Monteur</th>' + wk.tage.map(function (t) { return '<th' + (t.we ? ' class="we"' : "") + "><b>" + esc(t.wt) + "</b>" + esc(t.d) + "</th>"; }).join("") + "</tr></thead><tbody>";
    wk.zeilen.forEach(function (r) {
      var zn = zrDa ? ' class="zrk" data-zr="' + esc(r.v) + '" role="button" tabindex="0" title="Nicht da oder einplanen: ' + esc(r.v) + '"' : "";
      h += "<tr><td" + zn + '><i style="background:var(--' + esc(r.f) + ')"></i> ' + esc(r.v) + "</td>" + r.z.map(function (c, i) {
        var tg = wk.tage[i] || {}, kl = [c.e, tg.we ? "we" : "", c.neu ? "neu" : "", zrDa && !tg.we && tg.k ? "zrk" : ""].filter(Boolean).join(" ");
        var tx = c.e === "leer" ? "–" : (c.e === "frei" ? "" : c.t);
        var zt = zrDa && !tg.we && tg.k ? ' data-zr="' + esc(r.v) + '" data-zt="' + esc(tg.k) + '" role="button" tabindex="0"' : "";
        return '<td class="' + kl + '"' + zt + ">" + esc(tx) + "</td>";
      }).join("") + "</tr>";
    });
    h += '</tbody><tfoot><tr><td>startklar</td>' + wk.fuss.map(function (f, i) { return '<td class="' + (wk.tage[i].we ? "we " : "") + (f.gut ? "gut" : "") + '">' + esc(f.t) + "</td>"; }).join("") + "</tr></tfoot></table></div>";
  });
  return h + '<p class="fuss">' + esc(w.fuss || "") + "</p>";
}
function tabelle(t) {
  // Prüfung 27.11.2026, Fund 35: Tabellen kommen zum Teil aus Daten, die Claudias Läufe liefern (Finanzen, Zahlen). Fehlt „kopf“ oder „zeilen“, oder ist eine Zeile
  // keine Liste, gilt das als leer. Vorher brach hier das Zeichnen der ganzen Seite ab.
  var kopf = Array.isArray(t.kopf) ? t.kopf : [], zeilen = Array.isArray(t.zeilen) ? t.zeilen : [];
  var h = (t.titel ? "<h2>" + esc(t.titel) + "</h2>" : "") + (t.satz ? '<p class="satz klein">' + esc(t.satz) + "</p>" : "") + '<div class="tabwrap"><table><thead><tr>' + kopf.map(function (k, i) { return "<th" + (i >= (t.zahlAb || 99) ? ' class="zahl"' : "") + ">" + esc(k) + "</th>"; }).join("") + "</tr></thead><tbody>";
  zeilen.forEach(function (z) { if (!Array.isArray(z)) return; h += "<tr>" + z.map(function (c, i) { return "<td" + (i >= (t.zahlAb || 99) ? ' class="zahl"' : "") + ">" + esc(c) + "</td>"; }).join("") + "</tr>"; });
  return h + "</tbody></table></div>";
}

/* ---------- Seiten ---------- */
function seiteBereich(s, b) {
  var h = '<p class="weg"><button type="button" class="lnk" data-b="tag">Mein Tag</button> <span aria-hidden="true">›</span> ' + esc(b.titel) + "</p>";
  h += "<h1>" + esc(b.titel) + "</h1>" + (b.satz ? '<p class="satz">' + esc(b.satz) + "</p>" : "");
  if (b.wochenOben && b.wochen) h += wochen(b.wochen);
  if (b.tage) h += tageBlock(b);
  (Array.isArray(b.tabellen) ? b.tabellen : []).forEach(function (t) { if (t && typeof t === "object") h += tabelle(t); }); // Prüfung 27.11.2026, Fund 35: Daten von Claudia vorsichtig lesen
  (b.abschnitte || []).forEach(function (a) { h += abschnitt(a); });
  if (b.tabelle && typeof b.tabelle === "object") h += tabelle(b.tabelle);
  if (!b.wochenOben && b.wochen) h += wochen(b.wochen);
  if (!allePunkte(b).length && !b.tage && !b.tabelle && !b.tabellen && !b.wochen) h += '<p class="leer">Hier ist gerade nichts offen.</p>';
  if (b.fuss) h += '<p class="fuss">' + esc(b.fuss) + "</p>";
  return h;
}
function seiteTag(s) {
  var oben = {}; (s.zuerst || []).forEach(function (o) { oben[o.id] = 1; });
  var gesamt = 0; s.bereiche.forEach(function (x) { gesamt += zahl(x); });
  var z = (s.zuerst || []).filter(function (o) { return !o.fertig; });
  var h = "<h1>" + esc(s.gruss) + '</h1><p class="satz">' + esc(s.datum) + " · " + (gesamt ? gesamt + (gesamt === 1 ? " Punkt" : " Punkte") + " offen" + (z.length ? ", " + z.length + " davon zuerst" : "") : "alles erledigt") + ". Hier steht alles untereinander, links springst du in einen Bereich.</p>";
  if ((s.zuerst || []).length) h += '<h2>Zuerst</h2><p class="satz klein">Das hält heute jemanden auf oder hat heute eine Frist.</p><div class="liste">' + sortiert(s.zuerst).map(zeile).join("") + "</div>";
  if ((s.termine || []).length) {
    h += '<h2>Meine Termine heute</h2><div class="tabwrap"><table><thead><tr><th>Zeit</th><th>Was</th><th>Wo</th></tr></thead><tbody>';
    s.termine.forEach(function (t) { h += "<tr><td>" + esc(t.zeit) + "</td><td>" + esc(t.titel) + "</td><td>" + (t.ort ? '<a href="https://maps.apple.com/?q=' + encodeURIComponent(t.ort) + '" target="_blank" rel="noopener">' + esc(t.ort) + "</a>" : "") + "</td></tr>"; });
    h += "</tbody></table></div>";
  }
  s.bereiche.forEach(function (b) {
    if (b.id === "tag" || b.id === "hilfe") return;
    var n = zahl(b), alle = allePunkte(b), l = alle.filter(function (o) { return !oben[o.id]; });
    h += '<h2><button type="button" class="lnk" data-b="' + esc(b.id) + '">' + esc(b.titel) + "</button>" + (b.zaehlt === false ? "" : ' <span class="n' + (n ? "" : " gut") + '">' + (n ? n + " offen" : "nichts offen") + "</span>") + "</h2>";
    if (b.kurz) h += '<p class="satz klein">' + esc(b.kurz) + "</p>";
    var tb = b.tabelle || (Array.isArray(b.tabellen) && b.tabellen[0]);
    if (tb && typeof tb === "object") h += tabelle({ kopf: tb.kopf, zeilen: tb.zeilen, zahlAb: tb.zahlAb }); else tb = null; // Prüfung 27.11.2026, Fund 35
    if (l.length) h += '<div class="liste">' + sortiert(l).map(zeile).join("") + "</div>";
    else if (alle.length) h += '<p class="satz klein">Steht alles oben unter „Zuerst“.</p>';
    else if (!tb && !b.kurz) h += '<p class="satz klein">Hier ist gerade nichts offen.</p>';
  });
  return h + '<p class="fuss">Etwas soll anders aussehen oder woanders stehen? Sag es Claudia, sie stellt deinen Arbeitsplatz um. <button type="button" class="lnk" data-b="hilfe">Beispiele ansehen</button></p>';
}
function seiteHilfe(s) {
  var h = '<p class="weg"><button type="button" class="lnk" data-b="tag">Mein Tag</button> <span aria-hidden="true">›</span> So geht’s</p><h1>So geht’s</h1>' +
    '<p class="satz">Claudia bereitet vor, du entscheidest, die App führt aus. Mehr musst du dir nicht merken.</p>' +
    '<h2>Wer macht was</h2><div class="tabwrap"><table><thead><tr><th>Wer</th><th>Was</th></tr></thead><tbody>' +
    "<tr><td>Claudia</td><td>prüft Fieldwire, Kalender und Postfach, schreibt die Entwürfe und legt jeden Punkt in den passenden Bereich.</td></tr>" +
    "<tr><td>Du</td><td>liest den Text und tippst „Ja, los“, „Ändern“ oder „Nicht ausführen“. Dein Tipp zählt wie ein Ja im Chat.</td></tr>" +
    "<tr><td>Die App</td><td>stellt Tickets um, legt Termine an, lädt Trupp-Konten ein und öffnet WhatsApp oder Mail mit dem fertigen Text.</td></tr>" +
    "</tbody></table></div>" +
    '<h2>Feste Regeln</h2><ul class="regeln"><li>Du siehst immer zuerst den Text. Erst dein „Ja, los“ führt aus.</li><li>WhatsApp und Mails ohne Anhang gehen über dein eigenes Handy oder Mail-Programm. Auf Senden tippst du dort selbst.</li>' +
    "<li>Mails mit Anhang (KV, Aufmaß) und das LEB erledigt Claudia nach deinem Ja beim nächsten Lauf. Rechts unter „Claudia erledigt als Nächstes“ siehst du, was ansteht.</li>" +
    "<li>Die Texte sind nach dem bekannten Schema geschrieben: Du oder Sie wie bisher mit der Person, bei der FMG mit Vornamen.</li><li>Nichts geht nach außen ohne dein Ja. Gelöscht wird nichts, Erledigtes bleibt heute grau stehen.</li>" +
    "<li>Jeder sieht seine Aufgaben. „Morgen startklar“ und „Monteure einplanen“ seht ihr alle.</li></ul>" +
    '<h2>Deinen Arbeitsplatz anpassen</h2><p class="satz">Sag Claudia, was du anders haben willst: Reihenfolge, was oben steht, was du nicht sehen willst, Schriftgröße, hell oder dunkel. Sie stellt es um, beim nächsten Öffnen ist es da. Wer was freigeben darf, bleibt für alle gleich.</p>' +
    '<p class="satz klein">' + (VORSCHAU ? "In der Vorschau kannst du die Beispiele antippen." : "Diese Beispiele kannst du auch gleich antippen.") + '</p><div class="wunsch">' +
    (s.wuensche || []).map(function (wu) { return '<button type="button" class="kn' + (wu.an ? " an" : "") + '" data-wu="' + esc(wu.k) + '">„' + esc(wu.t) + "“</button>"; }).join("") + "</div>" +
    '<h2>Bereiche</h2><div class="tabwrap"><table><thead><tr><th>Bereich</th><th>Wofür</th></tr></thead><tbody>';
  s.bereiche.forEach(function (x) { if (x.id !== "tag" && x.id !== "hilfe") h += '<tr><td><button type="button" class="lnk" data-b="' + esc(x.id) + '">' + esc(x.titel) + "</button></td><td>" + esc(x.wofuer || "") + "</td></tr>"; });
  return h + "</tbody></table></div>" +
    '<h2>Die Punkte vor den Zeilen</h2><div class="leg"><span><i style="background:var(--ton)"></i>hält heute jemanden auf</span><span><i style="background:var(--ocker)"></i>hat heute eine Frist</span>' +
    '<span><i style="border:2px solid var(--linie)"></i>offen, ohne Eile</span><span><i style="background:var(--gut)"></i>erledigt</span></div>' +
    '<h2>Die Farben bei den Namen</h2><p class="satz">Es sind die Farben aus dem FAZ-Kalender: Jeder Monteur hat die Farbe seines letzten Termins.</p><div class="leg">' +
    (s.kollegen || []).map(function (m) { return '<span><i style="background:var(--' + esc(m.f) + ')"></i>' + esc(m.n) + "</span>"; }).join("") + '<span><i style="background:var(--grafit)"></i>krank, frei, Urlaub oder noch kein Termin</span></div>' + geraetHtml(s);
}
/* Nur in der echten App: dieses Gerät (Home-Bildschirm koppeln, Mitteilungen, wartende Eingaben, Version). */
function geraetHtml(s) {
  if (VORSCHAU) return "";
  var h = "<h2>Dieses Gerät</h2>", mit = ("Notification" in window);
  h += '<p class="satz">App V' + esc(APP_VERSION) + ", Server V" + esc(s.v || "?") + (ls("ap_ep") === "test" ? " (Test-Server)" : "") + ". " + (Q.length ? Q.length + (Q.length === 1 ? " Eingabe wartet" : " Eingaben warten") + " aufs Senden." : "Keine Eingabe wartet.") + "</p>";
  h += '<div class="knoepfe">';
  if (Q.length) h += '<button type="button" class="kn" data-g="warte">Wartende Eingaben ansehen</button>';
  if (!STANDALONE) h += '<button type="button" class="kn" data-g="code">Code für die App auf dem Home-Bildschirm</button>';
  if (mit && Notification.permission !== "granted") h += '<button type="button" class="kn" data-g="mit">Mitteilungen einschalten</button>';
  h += "</div>";
  h += '<p class="satz klein">' + (mit && Notification.permission === "granted" ? "Mitteilungen sind an: Neues meldet sich, solange die App offen ist, auch wenn sie im Hintergrund liegt." : "Mit Mitteilungen meldet sich Neues auch, wenn die App im Hintergrund liegt.") +
       " Am iPhone geht das nur in der App auf dem Home-Bildschirm.</p>";
  return h;
}
function randHtml(s) {
  return (s.rand || []).map(function (t) {
    var h = '<section class="tafel"><h3>' + esc(t.titel) + "</h3>", zeilen = Array.isArray(t.zeilen) ? t.zeilen.filter(Boolean) : []; // Prüfung 27.11.2026, Fund 35: die Tafel „Finanzen“ kommt aus Claudias Daten
    if (!zeilen.length) h += '<p class="tleer">' + esc(t.leer || "") + "</p>";
    zeilen.forEach(function (z) {
      if (t.art === "stat") h += '<div class="tz stat"><span>' + esc(z.l) + '</span><span class="tr">' + esc(z.r) + '</span><div class="balken"><b style="width:' + Math.round(Math.max(0, Math.min(1, z.anteil || 0)) * 100) + '%"></b></div></div>';
      else if (t.art === "wer") h += '<div class="tz ort"><i style="background:var(--' + esc(z.f || "grafit") + ')"></i><span>' + esc(z.l) + "<small" + (z.auf ? ' class="auf"' : "") + ">" + esc(z.r) + "</small></span></div>";
      else h += '<div class="tz"><span class="tl">' + esc(z.l) + "</span><span>" + esc(z.r) + "</span></div>";
    });
    if (t.fuss) h += '<p class="tfuss">' + esc(t.fuss) + "</p>";
    return h + "</section>";
  }).join("");
}

/** Prüfung 27.11.2026, Fund 35: Eine Ausnahme beim Zeichnen (zum Beispiel Daten in unerwarteter Form) darf die App nicht anhalten. Beim Start kam nach dem ersten render()
    sonst nichts mehr: kein Abruf, keine Warteliste, keine Zeitgeber, und der berichtigte Stand wurde nie geholt. Jetzt steht eine klare Zeile da, alles andere läuft weiter,
    und der nächste Abruf zeichnet neu. */
function render() {
  try { zeichnen(); }
  catch (e) {
    try { console.error("Arbeitsplatz: Zeichnen ging nicht", e); } catch (e2) {}
    try { $("main").innerHTML = '<p class="leer">Diese Seite lässt sich gerade nicht anzeigen: In den Daten vom Server steckt ein Fehler. Die App arbeitet weiter, Eingaben gehen raus, und sie fragt den Server von selbst wieder. Bleibt es so, sag bitte Claudia Bescheid.</p>'; } catch (e3) {}
  }
}
function zeichnen() {
  var s = sichten[wer];
  // Tippt gerade jemand in ein Feld der Begehung, wird nicht neu gezeichnet (am Handy ginge sonst die Tastatur zu). Nachgeholt wird beim Verlassen des Feldes.
  var ae = document.activeElement; if (ae && ae.hasAttribute && ae.hasAttribute("data-bf")) { render.offen = true; return; }
  render.offen = false;
  $("werBox").hidden = !VORSCHAU;
  if (VORSCHAU) ["pati", "petri", "florin"].forEach(function (w) { $("wer" + w.charAt(0).toUpperCase() + w.slice(1)).setAttribute("aria-pressed", wer === w); });
  band();
  if (!VORSCHAU && (!token || zustand)) return einrichten();
  if (!s) { $("app").className = "app leer"; $("nav").innerHTML = ""; $("main").innerHTML = '<p class="leer">' + (online ? "Lädt …" : "Kein Netz. Sobald wieder Netz da ist, lädt dein Arbeitsplatz.") + "</p>"; $("rand").innerHTML = ""; return; }
  var b = s.bereiche.filter(function (x) { return x.id === bereich; })[0] || s.bereiche[0]; bereich = b.id;
  var ein = s.einst || {};
  document.documentElement.setAttribute("data-ap-farbe", ein.farbe || "dunkel"); document.documentElement.setAttribute("data-ap-schrift", ein.schrift || "normal");
  var h = "", gruppe = null;
  s.bereiche.forEach(function (x) {
    if (x.id === "hilfe") return;
    if ((x.gruppe || "") !== gruppe) { gruppe = x.gruppe || ""; if (gruppe) h += '<div class="gr">' + esc(gruppe) + "</div>"; }
    var n = zahl(x);
    h += '<button type="button" class="nb' + (x.id === bereich ? " an" : "") + '" data-b="' + esc(x.id) + '"' + (x.id === bereich ? ' aria-current="page"' : "") + "><span>" + esc(x.titel) + "</span>" + (n ? '<span class="n">' + n + "</span>" : "") + "</button>";
  });
  $("nav").innerHTML = h;
  $("hilfeKn").className = "nb" + (bereich === "hilfe" ? " an" : "");
  $("marke").textContent = s.titel;
  $("werzeile").textContent = "Fire Safety A-Z";
  $("kopftitel").textContent = b.art === "tag" ? s.titel : b.titel;
  $("stand").textContent = "geprüft " + s.lauf + " Uhr";
  $("app").className = "app" + (b.art === "tag" ? " tagseite" : "") + ($("schleier").hidden ? "" : " auf");
  var inBeg = b.id === "begehungen" && !!begAktiv, merk = inBeg ? planMerken() : null;
  $("main").innerHTML = inBeg ? seiteBegehung(s, begSicht(begAktiv)) : (b.art === "tag" ? seiteTag(s) : (b.art === "hilfe" ? seiteHilfe(s) : (b.art === "zeit" ? seiteZeit(s, b) : seiteBereich(s, b))));
  $("rand").innerHTML = randHtml(s);
  if (inBeg) planNach(merk);
  try { var nOffen = 0; s.bereiche.forEach(function (x) { nOffen += zahl(x); }); document.title = (nOffen ? "(" + nOffen + ") " : "") + s.titel; } catch (e) {}
  zeigeNeu();
}
function geh(b) { bereich = b; begAktiv = null; schublade(false); setzeHash(); if (!VORSCHAU) { try { history.pushState({ b: b }, ""); } catch (e) {} } render(); window.scrollTo(0, 0); }
function wechsel(w) { if (!VORSCHAU || w === wer) return; wer = w; bereich = "tag"; begAktiv = null; offen = {}; schublade(false); setzeHash(); render(); laden(); window.scrollTo(0, 0); }
/* Noch kein Schlüssel, Gerät gesperrt oder kein Arbeitsplatz: statt der Bereiche eine ruhige Seite, die sagt, was zu tun ist. */
function einrichten() {
  $("app").className = "app leer"; $("nav").innerHTML = ""; $("rand").innerHTML = ""; $("plopp").hidden = true;
  var h = '<div class="setup">';
  if (zustand === "token") h += "<h2>Dieses Gerät ist nicht freigeschaltet</h2><p>Der Schlüssel dieses Geräts gilt nicht mehr. Bitte im Büro melden, du bekommst einen neuen Link.</p>";
  else if (zustand === "kein_arbeitsplatz") h += "<h2>Für dieses Gerät gibt es keinen Arbeitsplatz</h2><p>Das Gerät ist für die FAZ-App der Monteure freigeschaltet, nicht für den Arbeitsplatz. Bitte im Büro melden.</p>";
  else if (STANDALONE) h += '<h2>Einmal koppeln</h2><p>Öffne deinen Link aus dem Büro im Browser, geh dort auf „So geht’s“ und tipp auf „Code für die App auf dem Home-Bildschirm“. Die vier Ziffern gibst du hier ein.</p>' +
    '<input id="sCode" inputmode="numeric" maxlength="4" autocomplete="one-time-code" aria-label="Code mit vier Ziffern"><div class="knoepfe"><button type="button" class="kn haupt" data-g="koppeln">Koppeln</button></div><p id="sMsg"></p>';
  else h += "<h2>Willkommen</h2><p>Bitte öffne den Link, den du aus dem Büro bekommen hast. Danach kennt dieses Gerät deinen Arbeitsplatz.</p>";
  $("main").innerHTML = h + "</div>";
}
function schublade(an) { $("schleier").hidden = !an; var c = $("app").className.replace(/\s*\bauf\b/, ""); $("app").className = c + (an ? " auf" : ""); }

/* ---------- Knöpfe ---------- */
document.addEventListener("click", function (ev) {
  var t = ev.target.closest ? ev.target.closest("[data-z],[data-b],[data-w],[data-a],[data-mic],[data-wu],[data-pin],[data-bz],[data-bc],[data-bk],[data-netz],[data-st],[data-uz],[data-ua],[data-nf],[data-g],[data-pl],[data-zm],[data-planfl],[data-zr]") : null; if (!t) return;
  // Am iPhone bleibt die Schreibmarke im Feld, wenn man einen Knopf antippt: erst das Feld verlassen, dann zeichnet die App wieder neu
  var feldAktiv = document.activeElement; if (feldAktiv && feldAktiv !== t && feldAktiv.hasAttribute && feldAktiv.hasAttribute("data-bf")) { try { feldAktiv.blur(); } catch (e) {} }
  if (t.hasAttribute("data-mic")) { schublade(false); return sprechen(); }
  if (t.hasAttribute("data-g")) return geraetKnopf(t.getAttribute("data-g"), t);
  if (t.hasAttribute("data-wu")) return sende({ action: "apWunsch", k: t.getAttribute("data-wu") }); // die Beispiele von „So geht’s“ gehen auch direkt
  if (t.hasAttribute("data-st")) {
    // Prüfung 27.11.2026, Fund 06 und 09: Nach einem Stempel-Tipp steht sofort der nächste Knopf an derselben Stelle (nach „Kommen“ steht dort „Gehen“). Ein Doppeltipp
    // stempelte so gleich das Gegenteil. Deshalb nehmen die Stempelknöpfe 1,5 Sekunden lang keinen Tipp an und sind so lange ausgegraut (seiteZeit).
    var seit = Date.now() - stempelUm; if (seit >= 0 && seit < 1500) return;
    stempelUm = Date.now(); setTimeout(render, 1550); // danach neu zeichnen: Die Knöpfe sind wieder frei
    return sende({ action: "apZeit", was: "stempel", typ: t.getAttribute("data-st") });
  }
  if (t.hasAttribute("data-uz")) return sende({ action: "apZeit", was: "urlaubZurueck", id: t.getAttribute("data-uz") });
  if (t.hasAttribute("data-ua")) return urlaubDialog();
  if (t.hasAttribute("data-nf")) return frageDialog();
  if (t.hasAttribute("data-zr")) return zeitraum(t.getAttribute("data-zr"), "", t.getAttribute("data-zt") || "", "");
  if (t.hasAttribute("data-pl")) { begPlan = t.getAttribute("data-pl"); begZoom = 1; return render(); }
  if (t.hasAttribute("data-zm")) return planZoom(t.getAttribute("data-zm") === "+" ? begZoom * 1.6 : begZoom / 1.6);
  if (t.hasAttribute("data-pin") || t.hasAttribute("data-bz")) {
    if (begSetzen && t.hasAttribute("data-pin")) return; // im Setz-Modus zählt der Tipp auf den Plan, nicht auf einen Pin
    var bn = echteTid(t.getAttribute("data-pin") || t.getAttribute("data-bz")), ausPlan = t.hasAttribute("data-pin"); // Prüfung 27.11.2026, Fund 02 und 07: Die Zeile kann noch die vorläufige Nummer tragen
    begOffen = (begOffen === bn && !ausPlan) ? null : bn; render();
    var bz = document.querySelector('[data-bz="' + bn + '"]'); if (bz) { if (ausPlan && bz.scrollIntoView) bz.scrollIntoView({ block: "start" }); try { bz.focus({ preventScroll: true }); } catch (e) {} }
    return;
  }
  if (t.hasAttribute("data-planfl")) return planTipp(ev, t);
  if (t.hasAttribute("data-bc")) {
    var bcT = echteTid(t.getAttribute("data-t")); // Prüfung 27.11.2026, Fund 02 und 07: Der Knopf kann noch die vorläufige Nummer tragen, der Tipp darf nicht verpuffen
    var bg = begSicht(begAktiv), ct = bg && bg.tickets.filter(function (x) { return String(x.id) === bcT; })[0];
    if (ct) { var cf = begF(bg, ct), ck = t.getAttribute("data-bc"), cv = t.getAttribute("data-v"); cf[ck] = cf[ck] === cv ? "" : cv; begFormMerken(); render(); }
    else if (tidEcht[bcT] === "") { toast(TID_TOT, 9000); render(); }
    return;
  }
  if (t.hasAttribute("data-bk")) return begKnopf(t.getAttribute("data-bk"), t.getAttribute("data-t"));
  if (t.hasAttribute("data-netz")) { netzAus = !netzAus; online = !netzAus; render(); if (!netzAus) qFlush(); return; } // nur in der Vorschau: ohne Netz ausprobieren
  if (t.hasAttribute("data-z")) {
    var id = t.getAttribute("data-z"); offen[id] = !offen[id]; render();
    var el = document.querySelector('[data-z="' + id.replace(/"/g, "") + '"]'); if (el) { try { el.focus({ preventScroll: true }); } catch (e) {} }
    return;
  }
  if (t.hasAttribute("data-b")) return geh(t.getAttribute("data-b"));
  if (t.hasAttribute("data-w")) return wechsel(t.getAttribute("data-w"));
  if (t.hasAttribute("data-a")) return knopf(finde(t.getAttribute("data-p")), t.getAttribute("data-a"), t.getAttribute("data-o"));
});
function knopf(o, a, opt) {
  if (!o) return;
  if (a === "claudia") return besprechen(o);
  if (a === "ablauf") return erklaeren(o);
  if (a === "erledigt") return tun({ id: o.id, was: "erledigt" });
  if (a === "zurueck") return frage((o.zurueckLabel || "Ja zurücknehmen") + "?", o.titel + "\n\nClaudia hat es noch nicht geholt. Der Punkt wartet danach wieder auf dich.", "Ja, zurücknehmen", function () { tun({ id: o.id, was: "zurueck" }); });
  var i = Number(a), x = (o.aktionen || [])[i]; if (!x) return;
  if (x.typ === "fw" || x.typ === "link" || x.typ === "pdf") return oeffnen(x.url, x.typ);
  if (x.typ === "tel") return oeffnen("tel:" + String(x.nr || "").replace(/[^\d+]/g, ""), "tel");
  if (x.typ === "karte") return oeffnen("https://maps.apple.com/?q=" + encodeURIComponent(x.ort || ""), "karte");
  if (x.typ === "kopieren") return kopiere(x.text, x.ok || "Kopiert.");
  if (x.typ === "ok") return tun({ id: o.id, was: "ok", i: i });
  if (x.typ === "wahl") {
    var op = (x.optionen || [])[Number(opt)], wort = x.tippen && x.tippen[Number(opt)];
    if (wort) return tippen(op, (x.folgen && x.folgen[Number(opt)] ? x.folgen[Number(opt)] + "\n\n" : "") + "Das lässt sich nicht zurückholen. Tippe zur Sicherheit: " + wort, wort, function (getippt) { tun({ id: o.id, was: "antwort", i: i, o: Number(opt), text: op, fh: o.fh, wort: getippt }); });
    // Florin 30.11.2026 („Ja, so umbauen“): Eine Antwort geht ohne zweites Ja raus. Zurücknehmen geht, solange Claudia sie noch nicht geholt hat.
    // Die Sicherheitsfrage bleibt nur, wo die Antwort Folgen hat, die hier beschrieben sind (x.folgen), und beim Eintippen oben.
    if (!(x.folgen && x.folgen[Number(opt)])) { tun({ id: o.id, was: "antwort", i: i, o: Number(opt), text: op, fh: o.fh }); return toast("Gesendet: „" + op + "“", 4000); }
    return frage(x.frage || "Antwort senden?", op + (x.folgen && x.folgen[Number(opt)] ? "\n\n" + x.folgen[Number(opt)] : ""), "Ja, los", function () { tun({ id: o.id, was: "antwort", i: i, o: Number(opt), text: op, fh: o.fh }); });
  }
  if (x.typ === "antwort") return eingabe(x.titel || "Antwort an Claudia", o.titel, "", function (t) { tun({ id: o.id, was: "antwort", i: i, text: t }); });
  if (x.typ === "aendern") return eingabe("Was soll anders sein?", "Claudia baut es um und legt es dir neu vor.", "", function (t) { tun({ id: o.id, was: "aendern", text: t }); });
  if (x.typ === "nein") return frage((x.label || "Nicht ausführen") + "?", o.titel + "\n\nDer Punkt wird als „nicht ausgeführt“ abgelegt. Gelöscht wird nichts.", "Ja, so ablegen", function () { tun({ id: o.id, was: "nein" }); });
  if (x.typ === "ja") return frage(x.frage || "So ausführen?", x.zeigt || o.text || o.titel, x.jaText || "Ja, los", function () { tun({ id: o.id, was: "ja", i: i, fh: o.fh }); }); // fh: das Ja gilt nur für die Fassung, die gerade gezeigt wird
  if (x.typ === "wa") {
    return eingabe("WhatsApp an " + (x.an || ""), "Text prüfen, dann „Ja, los“. WhatsApp geht mit dem Text auf, du tippst dort auf Senden.", x.text || "", function (t) {
      oeffnen("https://wa.me/" + String(x.nr || "").replace(/\D/g, "") + "?text=" + encodeURIComponent(t), "wa"); gesendetFragen(o, i, t, "WhatsApp");
    }, null, false);
  }
  if (x.typ === "mail") {
    return eingabe("Mail an " + (x.an || ""), (x.betreff ? "Betreff: " + x.betreff + "\n" : "") + "Text prüfen, dann „Ja, los“. Dein Mail-Programm geht auf, du tippst dort auf Senden.", x.text || "", function (t) {
      oeffnen("mailto:" + encodeURIComponent(x.adresse || "") + "?subject=" + encodeURIComponent(x.betreff || "") + "&body=" + encodeURIComponent(t), "mail"); gesendetFragen(o, i, t, "Mail");
    }, null, false);
  }
  if (x.typ === "einplanen") return einplanen(o, x, i);
  if (x.typ === "zeitraum") return zeitraum(x.mon || "", x.zr || "", x.tag || "", o.id);
  if (x.typ === "nachricht") return eingabe("Nachricht an " + o.titel, "Sie ploppt bei " + o.titel + " auf.", "", function (t) { tun({ id: o.id, was: "nachricht", text: t }); }, "Senden");
  if (x.typ === "begehung") return begStart(x.bid);
}
function oeffnen(url, art) {
  if (!url) return; if (window.__AP_OEFFNEN__) return window.__AP_OEFFNEN__(url, art);
  // Prüfung 27.11.2026, Fund 11: Die Adresse eines Knopfs kommt aus den Daten (Claudias Läufe, im Zweifel aus einer fremden Mail). Geöffnet wird nur eine Web-Adresse mit
  // http:// oder https://, dazu Mail und Telefon in der festen Form, die die App selbst baut. Alles andere (javascript:, data: …) liefe mit den Rechten dieser Person.
  url = String(url);
  if (!(/^https?:\/\//i.test(url) || (art === "mail" && /^mailto:/i.test(url)) || (art === "tel" && /^tel:[\d+]*$/.test(url)))) return toast("Dieser Knopf hat keine gültige Adresse, die App öffnet sie nicht. Bitte Claudia Bescheid geben.", 6000);
  var w = window.open(url, "_blank"); if (!w) location.href = url;
}
function kopiere(text, ok) {
  var zeigen = function () { frage("Zum Kopieren markieren", text, "Schließen", function () {}); };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function () { toast(ok); }, zeigen); else zeigen();
}
/* Florin 30.11.2026: „Mit Claudia sprechen“ soll am Rechner einen Chat im Code-Tab der Claude-App öffnen, in dem der Punkt schon drinsteht (vorher: leerer Chat in Chrome).
   Am Rechner: claude://code/new?q=… (Hilfe-Artikel 14729294 von Claude und Programmtext der App 6.28899.6: q füllt das Eingabefeld, gesendet wird erst mit Enter).
   Am Handy gibt es keinen Code-Tab: dort claude.ai/new?q=… (öffnet die Claude-App). Der ganze Text liegt zusätzlich in der Zwischenablage, falls ein Gerät ihn nicht übernimmt.
   Die Adresse baut nur die App selbst; der Text ist kodiert und gekürzt, damit die Adresse unter 1.900 Zeichen bleibt (lange Adressen lehnt die Claude-App ab). */
function claudeAdresse(t) {
  var basis = HANDY ? CLAUDE_URL : CLAUDE_CODE_URL; if (!t) return basis;
  var q = String(t), grenze = 1900 - basis.length - 3;
  if (encodeURIComponent(q).length > grenze) { while (q.length > 40 && encodeURIComponent(q + " …").length > grenze) q = q.slice(0, -40); q += " …"; }
  return basis + "?q=" + encodeURIComponent(q);
}
function claudeAuf(t) {
  var url = claudeAdresse(t);
  if (window.__AP_OEFFNEN__) return window.__AP_OEFFNEN__(url, "claude");
  if (HANDY) return oeffnen(url, "claude");
  location.href = url; // eigenes Protokoll: Die Seite bleibt stehen, Chrome fragt beim ersten Mal „Claude öffnen?“
  toast(t ? "Der Punkt steht im neuen Chat der Claude-App. Öffnet sie sich nicht: Der Text ist kopiert, in Claude einfügen." : "Die Claude-App öffnet einen neuen Chat.", 7000);
}
/* Florin 30.11.2026 („Beides“): Beim Chef führt „Mit Claudia sprechen“ in den Generalchat, nicht mehr in einen neuen Chat (er schreibt nur noch dort).
   Am Rechner: Der Generalchat öffnet sich (claude://code/continue?session=<Chat-ID>, im Programmtext der Claude-App 6.28899.6 nachgelesen). Einen Text kann die App dort nicht
   ins Eingabefeld legen, er liegt in der Zwischenablage (Strg+V). Die Chat-ID trägt jeder Generalchat beim Server ein, je Rechner eine (s.claudia.chats).
   Am Handy, oder wenn kein Generalchat eingetragen ist: Der Punkt geht mit einem Satz über den Server (apBesprechen), Claudias Lauf legt ihn in den Generalchat.
   Pati und Petri haben eigene Konten: bei ihnen wie bisher ein neuer Chat in ihrer eigenen Claude-App. */
function generalchats() { // null: nicht der Chef
  var s = sichten[wer], c = s && s.rolle === "chef" && s.claudia; if (!c) return null;
  return (Array.isArray(c.chats) ? c.chats : []).filter(function (x) { return x && /^local_[0-9a-f-]{36}$/.test(String(x.id || "")); });
}
/* Florin 30.11.2026, 17:13 Uhr: „Draufgedrückt und nichts des passiert“. Die Adresse kam an (Protokoll der Claude-App), aber der Generalchat war schon offen, also änderte sich nichts,
   und der Hinweis stand nur 8 Sekunden unten. Den Text legt die Claude-App bei einem vorhandenen Chat nicht ins Eingabefeld (Programmtext der App 6.28899.6 am 01.12.2026 gelesen:
   „/continue“ gibt nur die Chat-ID weiter, „q“ gilt nur für einen neuen Chat). Deshalb jetzt ein Fenster, das stehen bleibt, mit dem zweiten Weg über Claudias Lauf. */
function generalchatAuf(chat, t, o) {
  var url = "claude://code/continue?session=" + encodeURIComponent(chat.id), kopiert = false;
  var hinweis = function () {
    dlg("<h3>Der Generalchat ist offen</h3>" + '<div class="gross">' + (t ? (kopiert ? "Dein Punkt ist kopiert. In der Claude-App unten ins Eingabefeld klicken, dann Strg+V und Enter." : "Der Punkt ließ sich nicht kopieren. Schick ihn lieber über Claudias Lauf.") : "Die Claude-App zeigt jetzt den Generalchat. Schreib dort einfach los.") +
      "\n\nSiehst du die Claude-App nicht, schau unten in der Taskleiste nach.</div>" +
      '<div class="reihe">' + (t ? '<button type="button" class="kn" id="dLauf">Lieber über Claudias Lauf schicken</button>' : "") + '<button type="button" class="kn haupt" id="dJa">Verstanden</button></div>');
    $("dJa").onclick = zu; if ($("dLauf")) $("dLauf").onclick = function () { zu(); ueberServer(o || null); };
  };
  var auf = function () {
    if (window.__AP_OEFFNEN__) window.__AP_OEFFNEN__(url, "claude"); else location.href = url; // eigenes Protokoll: Die Seite bleibt stehen
    hinweis();
  };
  if (t && navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(function () { kopiert = true; auf(); }, auf); else auf();
}
/* Der Generalchat ist an jedem Rechner ein anderer, und die Seite weiß nicht, an welchem Rechner sie läuft. Deshalb fragt sie je Gerät einmal und merkt sich die Antwort.
   „Anderes Gerät“ heißt: Hier läuft kein eingetragener Generalchat, also über den Server. Kommt ein Rechner dazu oder fällt einer weg, fragt sie neu. */
function rechnerWahl(chats, fn, sonst) {
  var bekannt = chats.map(function (x) { return x.r; }).join("|"), merk = null; try { merk = JSON.parse(ls("ap_rechner") || "null"); } catch (e) {}
  if (merk && merk.bekannt === bekannt) { if (merk.r === "-") return sonst(); var hit = chats.filter(function (x) { return x.r === merk.r; })[0]; if (hit) return fn(hit); }
  dlg("<h3>An welchem Rechner bist du?</h3>" + '<p class="dl">Der Generalchat ist an jedem Rechner ein anderer. Die App merkt sich deine Wahl für dieses Gerät.</p><div class="wahl unter">' +
    chats.map(function (x, i) { return '<button type="button" data-rw="' + i + '">' + esc(x.r) + "</button>"; }).join("") + '<button type="button" data-rw="-">Anderes Gerät</button></div><div class="reihe"><button type="button" class="kn" id="dNein">Abbrechen</button></div>');
  $("dNein").onclick = zu;
  Array.prototype.forEach.call($("dlgBox").querySelectorAll("[data-rw]"), function (b) { b.onclick = function () {
    var k = b.getAttribute("data-rw"), c = k === "-" ? null : chats[Number(k)]; zu(); ls("ap_rechner", JSON.stringify({ r: c ? c.r : "-", bekannt: bekannt }));
    if (c) fn(c); else sonst();
  }; });
}
function ueberServer(o) {
  var t = o ? claudiaText(o) : "";
  eingabe(o ? "Mit Claudia besprechen" : "Nachricht an Claudia", (o ? "„" + o.titel + "“ geht mit deinem Satz" : "Dein Satz geht") + " in den Generalchat. Claudia holt ihn beim nächsten Lauf ab, das dauert bis zu 15 Minuten.", "",
    function (satz) { sende({ action: "apBesprechen", pid: o ? o.id : "", titel: o ? o.titel : "", text: t, satz: satz }); }, "An Claudia");
}
function sprechen() {
  if (window.__AP_SPRECHEN__) return window.__AP_SPRECHEN__();
  var gc = generalchats(); if (gc === null) return claudeAuf("");
  if (HANDY || !gc.length) return ueberServer(null);
  rechnerWahl(gc, function (c) { generalchatAuf(c, ""); }, function () { ueberServer(null); });
}
function claudiaText(o) {
  var s = sichten[wer], b = s && (s.bereiche || []).filter(function (x) { return x.id === bereich; })[0], z = [];
  z.push("Hallo Claudia, hier ist " + (s ? s.name : "") + ". Ich will mit dir über diesen Punkt aus meinem Arbeitsplatz sprechen" + (b && b.titel ? " (Bereich „" + b.titel + "“)" : "") + ":");
  z.push(""); z.push(String(o.titel || ""));
  if (o.unter) z.push(String(o.unter));
  paare(o.angaben).forEach(function (a) { if (a[1] !== "" && a[1] != null) z.push((a[0] ? a[0] + ": " : "") + a[1]); });
  if (o.text) z.push(String(o.text));
  if (o.hinweis) z.push("Hinweis: " + o.hinweis);
  var fuss = [o.stand ? "Stand: " + o.stand : "", o.seit ? "seit " + o.seit : "", o.quelle ? "Quelle: " + o.quelle : ""].filter(Boolean).join(" · "); if (fuss) z.push(fuss);
  z.push(""); z.push("Lies bitte zuerst nach, was du dazu findest, und sag mir kurz den Stand. Dann besprechen wir es.");
  return z.join("\n");
}
function zuClaudia(o) {
  var t = claudiaText(o), auf = function () { claudeAuf(t); };
  if (window.__AP_SPRECHEN__) return window.__AP_SPRECHEN__(t);
  var gc = generalchats();
  if (gc !== null) { if (HANDY || !gc.length) return ueberServer(o); return rechnerWahl(gc, function (c) { generalchatAuf(c, t, o); }, function () { ueberServer(o); }); }
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(auf, auf); else auf();
}

/* ---------- Dialoge ---------- */
var dlgZurueck = null;
function dlg(html) { dlgZurueck = document.activeElement; $("dlgBox").innerHTML = html; $("dlg").hidden = false; try { $("dlgBox").focus(); } catch (e) {} }
function zu() { $("dlg").hidden = true; if (dlgZurueck && dlgZurueck.focus) { try { dlgZurueck.focus({ preventScroll: true }); } catch (e) {} } }
$("dlg").addEventListener("click", function (e) { if (e.target === $("dlg")) zu(); });
document.addEventListener("keydown", function (e) { if (e.key === "Escape") { if (!$("dlg").hidden) zu(); else schublade(false); } });
function frage(titel, text, ja, fn, nein) {
  dlg("<h3>" + esc(titel) + '</h3><div class="gross">' + esc(text) + '</div><div class="reihe"><button type="button" class="kn" id="dNein">' + esc(nein || "Abbrechen") + '</button><button type="button" class="kn haupt" id="dJa">' + esc(ja) + "</button></div>");
  $("dNein").onclick = zu; $("dJa").onclick = function () { zu(); fn(); };
}
/* Was sich nicht zurückholen lässt, braucht das ausgeschriebene Wort (Florin 26.11.2026: „mit Endlieferkennzeichen“ nur ausgeschrieben). */
function tippen(titel, text, wort, fn) {
  dlg("<h3>" + esc(titel) + '</h3><div class="gross">' + esc(text) + '</div><input class="wort" id="dWort" autocomplete="off" autocapitalize="off" aria-label="Zur Sicherheit eintippen"><div class="reihe"><button type="button" class="kn" id="dNein">Abbrechen</button><button type="button" class="kn haupt" id="dJa" disabled>Ja, los</button></div>');
  var inp = $("dWort"); inp.oninput = function () { $("dJa").disabled = inp.value.trim().toLowerCase() !== wort.toLowerCase(); };
  setTimeout(function () { inp.focus(); }, 50);
  $("dNein").onclick = zu; $("dJa").onclick = function () { var getippt = inp.value.trim(); zu(); fn(getippt); };
}
/* „Erklär mir den ganzen Ablauf“ (Florin 27.11.2026): wo der Vorgang steht und was die Entscheidung auslöst. */
function erklaeren(o) {
  var ab = o.ablauf || {}, h = "<h3>So läuft dieser Vorgang</h3>" + '<p class="dl">' + esc(o.titel) + "</p>";
  if (ab.kette) h += '<ol class="kette">' + ab.kette.map(function (k, i) { return '<li class="' + (i < ab.jetzt ? "war" : (i === ab.jetzt ? "jetzt" : "")) + '">' + esc(k) + "</li>"; }).join("") + "</ol>";
  h += '<div class="gross">' + esc(ab.text || "") + '</div><div class="reihe"><button type="button" class="kn" id="dNein">Schließen</button><button type="button" class="kn haupt" id="dJa">Claudia mehr fragen</button></div>';
  dlg(h); $("dNein").onclick = zu; $("dJa").onclick = function () { zu(); zuClaudia(o); };
}
/* Neues ploppt auf (neue Mail, neue Aufgabe): Die App fragt den Server regelmäßig und zeigt, was dazugekommen ist. */
var bekannt = {}, neuDa = {};
function merkeNeu(s) {
  var l = [], alt = bekannt[s.wer], m = {};
  s.bereiche.forEach(function (b) { allePunkte(b).forEach(function (o) { l.push({ id: o.id, key: o.marke || o.id, titel: o.ploppTitel || o.titel, bereich: b.id, ploppt: o.ploppt !== false }); }); });
  if (alt) l.forEach(function (x) { var q = neuDa[s.wer] = neuDa[s.wer] || []; if (!alt[x.key] && x.ploppt && !q.some(function (n) { return n.key === x.key; })) { q.push(x); melde(x.titel); } });
  l.forEach(function (x) { m[x.key] = 1; }); bekannt[s.wer] = m;
}
function zeigeNeu() {
  var n = (neuDa[wer] || [])[0], el = $("plopp");
  if (!n) { el.hidden = true; return; }
  el.innerHTML = "<span><b>Neu für dich</b><br>" + esc(n.titel) + '</span><span class="nk"><button type="button" class="kn klein haupt" id="neuAn">Ansehen</button><button type="button" class="kn klein" id="neuWeg">Später</button></span>';
  el.hidden = false;
  $("neuAn").onclick = function () { neuDa[wer].shift(); offen[n.id] = true; geh(n.bereich); var z = document.querySelector('[data-z="' + n.id + '"]'); if (z && z.scrollIntoView) z.scrollIntoView({ block: "center" }); };
  $("neuWeg").onclick = function () { neuDa[wer].shift(); zeigeNeu(); };
}
/* WhatsApp und Mail gehen über das eigene Handy. Ob wirklich gesendet wurde, weiß die App nicht: Sie fragt bei der Rückkehr. */
function gesendetFragen(o, i, t, womit) {
  setTimeout(function () {
    frage("Gesendet?", "Hast du die " + (womit === "WhatsApp" ? "WhatsApp" : "Mail") + " abgeschickt?\n\n" + o.titel, "Ja, gesendet", function () { tun({ id: o.id, was: "raus", i: i, text: t }); }, "Noch nicht");
  }, window.__AP_VORSCHAU__ ? 1600 : 400);
}
/* Patis Wunsch, Florin 30.11.2026 („Ja, so umbauen“): Eine Antwort geht mit Enter direkt raus, ohne zweites Ja. Umschalt+Enter macht eine neue Zeile.
   Nicht bei WhatsApp und Mail (enter === false): Dort steht ein fertiger Text zum Prüfen und Ändern, Enter soll da eine neue Zeile bleiben. */
var ENTER_HINWEIS = '<p class="dl enterh">Enter sendet. Umschalt+Enter macht eine neue Zeile.</p>';
function enterSendet(ta, knopf) {
  ta.addEventListener("keydown", function (e) {
    if (e.key !== "Enter" || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey || e.isComposing || e.keyCode === 229) return;
    e.preventDefault(); knopf.click();
  });
}
function eingabe(titel, hinweis, wert, fn, ja, enter) {
  dlg("<h3>" + esc(titel) + "</h3>" + (hinweis ? '<p class="dl">' + esc(hinweis) + "</p>" : "") +
      '<textarea id="dTxt" aria-label="' + esc(titel) + '"></textarea>' + (enter === false ? "" : ENTER_HINWEIS) + '<div class="reihe"><button type="button" class="kn" id="dNein">Abbrechen</button><button type="button" class="kn haupt" id="dJa">' + esc(ja || "Ja, los") + "</button></div>");
  var ta = $("dTxt"); ta.value = wert || ""; if (!wert) setTimeout(function () { ta.focus(); }, 50);
  $("dNein").onclick = zu; $("dJa").onclick = function () { var v = ta.value.trim(); if (!v) { ta.focus(); return; } zu(); fn(v); };
  if (enter !== false) enterSendet(ta, $("dJa"));
}
function einplanen(o, x, i) {
  var s = sichten[wer], pl = (s && s.planung) || { tage: [], leute: [] };
  var tag = x.tag || (pl.tage[0] && pl.tage[0].k), gew = {}; (x.vorschlag || []).forEach(function (n) { gew[n] = 1; });
  function namen() { return pl.leute.filter(function (m) { return gew[m.v]; }).map(function (m) { return m.v; }); }
  function zeichne() {
    var tt = (pl.tage.filter(function (t) { return t.k === tag; })[0] || {}).t || "", nn = namen();
    var doppelt = pl.leute.filter(function (m) { return gew[m.v] && m.wo && m.wo[tag]; }).map(function (m) { return m.v + " (" + m.wo[tag] + ")"; });
    var h = "<h3>" + esc(x.label || "Einplanen") + '</h3><p class="dl">' + esc(o.titel) + "</p>" +
      '<div class="fl">Tag</div><div class="wahl">' + pl.tage.map(function (t) { return '<button type="button" data-et="' + esc(t.k) + '" aria-pressed="' + (t.k === tag) + '">' + esc(t.t) + "</button>"; }).join("") + "</div>" +
      '<div class="fl">Wer</div><div class="wahl">' + pl.leute.map(function (m) {
        var wo = m.wo && m.wo[tag];
        return '<button type="button" data-em="' + esc(m.v) + '" aria-pressed="' + !!gew[m.v] + '"><i style="background:var(--' + esc(m.f) + ')"></i>' + esc(m.v) + (wo ? " <small>" + esc(wo) + "</small>" : "") + "</button>";
      }).join("") + "</div>" +
      (doppelt.length ? '<p class="hinweis" style="margin-top:12px">Schon eingeplant an dem Tag: ' + esc(doppelt.join(", ")) + ". Der neue Termin kommt dazu, der alte bleibt.</p>" : "") +
      '<div class="fl">Das passiert bei „Ja, los“</div><ul class="folgen"><li>Termin im FAZ-Kalender: „' + esc((nn.join(", ") || "…") + " / " + x.titel) + "“ am " + esc(tt) + ", in der Farbe des Trupps</li><li>" + esc(x.tickets || "Tickets") + " auf „Zu Schotten“</li><li>Trupp-Konto im Fieldwire-Projekt wird geprüft und eingeladen</li></ul>" +
      '<div class="reihe"><button type="button" class="kn" id="dNein">Abbrechen</button><button type="button" class="kn haupt" id="dJa"' + (nn.length ? "" : " disabled") + ">Ja, los</button></div>";
    $("dlgBox").innerHTML = h;
    $("dNein").onclick = zu;
    $("dJa").onclick = function () { zu(); tun({ id: o.id, was: "einplanen", i: i, tag: tag, leute: namen() }); };
    Array.prototype.forEach.call($("dlgBox").querySelectorAll("[data-et]"), function (b) { b.onclick = function () { tag = b.getAttribute("data-et"); zeichne(); }; });
    Array.prototype.forEach.call($("dlgBox").querySelectorAll("[data-em]"), function (b) { b.onclick = function () { var n = b.getAttribute("data-em"); if (gew[n]) delete gew[n]; else gew[n] = 1; zeichne(); }; });
  }
  dlg(""); zeichne();
}
/* ---------- Nicht da oder einplanen, von … bis … (Florin 01.12.2026) ----------
   Florin 01.12.2026: „Ich möchte in meinem Arbeitsplatz jetzt bei Flavius eintippen, dass er jetzt diese ganze Woche nicht in der Arbeit ist.“ Beispiel dazu: Ovidiu ab heute
   mit Bogdi bei Pro7. Ein Fenster für beides: wer, nicht da (frei, krank, Urlaub) oder einplanen bei einer Baustelle, erster und letzter Tag. Die Regeln (welche Tage, Titel,
   Farbe, nichts doppelt) stehen im Server (apZeitraum_), die App zeigt nur, was er schickt (planung.zr). Das Feld für den Monteur heißt „mon“: „v“ trägt die Version der App. */
function zeitraum(mon, art, tag, pid) {
  var s = sichten[wer], pl = (s && s.planung) || {}, zr = pl.zr;
  if (!zr || !Array.isArray(zr.wochen) || !zr.wochen.length) return toast("Dafür braucht die App den neuen Stand vom Server. Bitte die App einmal schließen und neu öffnen.", 6000);
  var leute = Array.isArray(pl.leute) ? pl.leute : [], gr = Array.isArray(zr.gruende) && zr.gruende.length ? zr.gruende : ["Frei", "Krank", "Urlaub"], orte = Array.isArray(zr.orte) ? zr.orte : [];
  var alle = []; zr.wochen.forEach(function (w) { (Array.isArray(w) ? w : []).forEach(function (t) { if (t && t.k) alle.push(t); }); });
  var st = { mon: "", art: art === "ein" ? "ein" : "abw", grund: String(gr[0]), wo: "", mit: {}, von: "", bis: "" };
  if (mon && leute.some(function (m) { return m.v === mon; })) st.mon = mon;
  if (tag && alle.some(function (t) { return t.k === tag && !t.ft; })) { st.von = tag; st.bis = tag; }
  function waehlbar(t) { return !t.ft && !(st.art === "ein" && t.alt); } // einplanen geht ab heute, „nicht da“ auch rückwirkend bis Montag
  function tagText(k) { return (alle.filter(function (t) { return t.k === k; })[0] || {}).t || k; }
  function tage() { return alle.filter(function (t) { return st.von && t.k >= st.von && t.k <= st.bis && !t.ft; }); }
  function person() { return leute.filter(function (m) { return m.v === st.mon; })[0] || null; }
  function bereit() { return !!(st.mon && tage().length && (st.art === "abw" ? st.grund : st.wo.trim())); }
  function folgen() {
    var nt = tage(), sache = st.art === "abw" ? st.grund : (st.wo.trim() || "…"), m = person(), h = "";
    if (!st.mon) return '<p class="dl">Bitte zuerst wählen, um wen es geht.</p>';
    if (!nt.length) return '<p class="dl">Bitte den ersten und den letzten Tag antippen.</p>';
    var mit = Object.keys(st.mit).filter(function (x) { return st.mit[x] && x !== st.mon; });
    h += '<ul class="folgen"><li>Termin im FAZ-Kalender: „' + esc(st.mon + " / " + sache) + "“, " + esc(st.von === st.bis ? tagText(st.von) : tagText(st.von) + " bis " + tagText(st.bis)) +
         (nt.length > 1 ? " (" + nt.length + " Arbeitstage)" : "") + "</li><li>Samstag, Sonntag und Feiertage bleiben frei.</li>" +
         (st.art === "ein" && mit.length ? "<li>Im Termin steht: mit " + esc(mit.join(", ")) + "</li>" : "") +
         (st.art === "ein" ? "<li>Fieldwire bleibt, wie es ist. Ob er dort seine Schotts sieht (Tickets, Trupp-Konto), prüft die App ab dem nächsten Arbeitstag. Für heute bitte selbst nachsehen.</li>" : "") + // Gegenlesen 01.12.2026, Fund 4
         "<li>Steht derselbe Eintrag an einem Tag schon da, kommt kein zweiter dazu. Gelöscht wird nichts.</li></ul>";
    var schon = m && m.wo ? nt.filter(function (t) { return m.wo[t.k] && m.wo[t.k] !== "kein Termin"; }).map(function (t) { return t.t + " " + m.wo[t.k]; }) : [];
    if (schon.length) h += '<p class="hinweis" style="margin-top:10px">' + esc(st.mon) + " steht an diesen Tagen schon im Kalender: " + esc(schon.slice(0, 5).join(", ") + (schon.length > 5 ? " und an " + (schon.length - 5) + (schon.length === 6 ? " weiteren Tag" : " weiteren Tagen") : "")) + ". Der alte Eintrag bleibt stehen" + (st.art === "abw" ? ", bitte danach umplanen." : ".") + "</p>";
    return h;
  }
  function knopfJa() { var j = $("dJa"); if (j) j.disabled = !bereit(); var f = $("zFolgen"); if (f) f.innerHTML = folgen(); }
  function zeichne() {
    if (st.von && !alle.some(function (t) { return t.k === st.von && waehlbar(t); })) { st.von = ""; st.bis = ""; } // nach dem Wechsel auf „einplanen“ kein Tag vor heute
    var h = "<h3>Nicht da oder einplanen</h3><p class=\"dl\">Für einen oder mehrere Tage. Es kommt gleich in den FAZ-Kalender, die Monteur-App liest es von dort.</p>";
    h += '<div class="fl">Wer</div><div class="wahl">' + leute.map(function (m) { return '<button type="button" data-zw="' + esc(m.v) + '" aria-pressed="' + (m.v === st.mon) + '"><i style="background:var(--' + esc(m.f || "grafit") + ')"></i>' + esc(m.v) + "</button>"; }).join("") + "</div>";
    h += '<div class="fl">Was</div><div class="wahl"><button type="button" data-za="abw" aria-pressed="' + (st.art === "abw") + '">Nicht da</button><button type="button" data-za="ein" aria-pressed="' + (st.art === "ein") + '">Einplanen bei …</button></div>';
    if (st.art === "abw") h += '<div class="fl">Grund</div><div class="wahl">' + gr.map(function (g) { return '<button type="button" data-zg="' + esc(g) + '" aria-pressed="' + (g === st.grund) + '">' + esc(g) + "</button>"; }).join("") + "</div>";
    else {
      h += '<div class="fl">Wo</div>' + (orte.length ? '<div class="wahl">' + orte.map(function (o, i) { return '<button type="button" data-zo="' + i + '" aria-pressed="' + (o.t === st.wo) + '" title="' + esc(o.t) + '">' + esc(o.k || o.t) + "</button>"; }).join("") + "</div>" : "") +
           '<input class="wort" id="zWo" style="margin-top:8px" autocomplete="off" aria-label="Baustelle" placeholder="' + (orte.length ? "oder selbst eintippen" : "Baustelle eintippen, mit Antragsnummer") + '">';
      var andere = leute.filter(function (m) { return m.v !== st.mon; });
      if (andere.length) h += '<div class="fl">Zusammen mit (freiwillig)</div><div class="wahl">' + andere.map(function (m) { var wo = st.von && m.wo && m.wo[st.von]; if (wo === "kein Termin") wo = ""; return '<button type="button" data-zk="' + esc(m.v) + '" aria-pressed="' + !!st.mit[m.v] + '"><i style="background:var(--' + esc(m.f || "grafit") + ')"></i>' + esc(m.v) + (wo ? " <small>" + esc(wo) + "</small>" : "") + "</button>"; }).join("") + "</div>";
    }
    h += '<div class="fl">Von … bis …</div><p class="dl">Ersten und letzten Tag antippen. Ein Tipp in die Auswahl fängt neu an.</p>';
    zr.wochen.forEach(function (w) {
      h += '<div class="zrg">' + (Array.isArray(w) ? w : []).map(function (t) {
        var an = st.von && t.k >= st.von && t.k <= st.bis && !t.ft, lbl = String(t.t || ""), wt = lbl.slice(0, 2), dt = lbl.slice(3);
        return '<button type="button" data-zd="' + esc(t.k) + '" aria-pressed="' + !!an + '"' + (waehlbar(t) ? "" : " disabled") + (t.k === zr.heute ? ' class="heute"' : "") + "><b>" + esc(wt) + "</b>" + esc(t.ft ? "Feiertag" : dt) + "</button>";
      }).join("") + "</div>";
    });
    h += '<div class="fl">Das passiert bei „Ja, eintragen“</div><div id="zFolgen">' + folgen() + "</div>" +
         '<div class="reihe"><button type="button" class="kn" id="dNein">Abbrechen</button><button type="button" class="kn haupt" id="dJa"' + (bereit() ? "" : " disabled") + ">Ja, eintragen</button></div>";
    var box = $("dlgBox"), oben = box.scrollTop; box.innerHTML = h; box.scrollTop = oben;
    var wo = $("zWo"); if (wo) { wo.value = orte.some(function (o) { return o.t === st.wo; }) ? "" : st.wo; wo.oninput = function () { st.wo = wo.value; Array.prototype.forEach.call(box.querySelectorAll("[data-zo]"), function (b) { b.setAttribute("aria-pressed", "false"); }); knopfJa(); }; }
    $("dNein").onclick = zu;
    $("dJa").onclick = function () {
      if (!bereit()) return;
      var body = { id: (pid && st.mon === mon) ? pid : "Z-" + st.mon, was: "zeitraum", zr: st.art, mon: st.mon, von: st.von, bis: st.bis };
      if (st.art === "abw") body.grund = st.grund; else { body.wo = st.wo.trim(); body.mit = Object.keys(st.mit).filter(function (x) { return st.mit[x] && x !== st.mon; }); }
      zu(); tun(body);
    };
    function je(sel, fn) { Array.prototype.forEach.call(box.querySelectorAll(sel), function (b) { b.onclick = function () { fn(b); zeichne(); }; }); }
    je("[data-zw]", function (b) { st.mon = b.getAttribute("data-zw"); delete st.mit[st.mon]; }); // nicht „data-zm“: das ist der Zoom im Plan der Begehung (Klick-Weiche oben)
    je("[data-za]", function (b) { st.art = b.getAttribute("data-za"); });
    je("[data-zg]", function (b) { st.grund = b.getAttribute("data-zg"); });
    je("[data-zo]", function (b) { var o = orte[Number(b.getAttribute("data-zo"))]; if (o) st.wo = String(o.t); });
    je("[data-zk]", function (b) { var n = b.getAttribute("data-zk"); if (st.mit[n]) delete st.mit[n]; else st.mit[n] = 1; });
    // Ein Tipp vor oder hinter der Auswahl verlängert sie bis dorthin, ein Tipp in die Auswahl fängt mit diesem Tag neu an.
    // So geht „Mittwoch steht schon, Montag und Freitag antippen“ ohne Umweg (Flavius, Mo bis Fr).
    je("[data-zd]", function (b) { var k = b.getAttribute("data-zd"); if (!st.von) { st.von = k; st.bis = k; } else if (k < st.von) st.von = k; else if (k > st.bis) st.bis = k; else { st.von = k; st.bis = k; } });
  }
  dlg(""); zeichne();
}
/* Die antippbaren Zellen der Tabelle („Nicht da oder einplanen“) gehen auch mit der Tastatur: Enter oder Leertaste. */
document.addEventListener("keydown", function (e) {
  if ((e.key !== "Enter" && e.key !== " ") || !e.target || !e.target.hasAttribute || !e.target.hasAttribute("data-zr") || e.target.tagName !== "TD") return;
  e.preventDefault(); e.target.click();
});

/* ---------- Dieses Gerät: Home-Bildschirm koppeln, Mitteilungen, wartende Eingaben ---------- */
function geraetKnopf(was) {
  if (was === "code") { // am iPhone hat die App auf dem Home-Bildschirm einen eigenen Speicher: einmal mit vier Ziffern koppeln
    dlg('<h3>Code für die App auf dem Home-Bildschirm</h3><p class="dl">Am iPhone: unten auf „Teilen“, dann „Zum Home-Bildschirm“. Fragt die App dort nach einem Code, gib diese vier Ziffern ein. Der Code gilt einmal und 10 Minuten.</p><div class="code" id="dCode">…</div><div class="reihe"><button type="button" class="kn haupt" id="dJa">Fertig</button></div>');
    $("dJa").onclick = zu;
    // Schlussprüfung 27.11.2026 (A7): Nach einer Zeitgrenze stand hier „kein Netz“, obwohl nur die Antwort ausblieb (wie beim Koppeln unten, dort seit R5 unterschieden).
    // Der Satz dazu steht im Dialog selbst und nicht als Meldung unten: Am Handy läge die Meldung genau über dem Feld.
    return post({ action: "apKoppelCode" }).then(function (r) { if ($("dCode")) $("dCode").textContent = (r && r.ok) ? r.code : "Fehler"; }, function (e) {
      if (!$("dCode")) return;
      if (e && e.zeit) { $("dCode").textContent = "keine Antwort"; $("dCode").insertAdjacentHTML("afterend", '<p class="dl">' + esc(ZEIT_TEXT) + " Bitte schließen und noch einmal tippen.</p>"); } else $("dCode").textContent = "kein Netz";
    });
  }
  if (was === "koppeln") {
    var c = String(($("sCode") || {}).value || "").replace(/\D/g, ""), msg = $("sMsg");
    if (c.length !== 4) { if (msg) msg.textContent = "Bitte die vier Ziffern eingeben."; return; }
    return post({ action: "apKoppeln", code: c }).then(function (r) {
      if (r && r.ok && r.token) { ls("ap_token", r.token); token = r.token; zustand = ""; toast("Gekoppelt."); render(); laden(); }
      else if (msg) msg.textContent = (r && r.msg) || "Code falsch oder abgelaufen.";
    // Rest-Punkt R5, 27.11.2026 (Nachbesserung nach dem Gegenlesen): Der Server verbraucht den Code, bevor er antwortet. Kam bis zur Zeitgrenze keine Antwort, ist der Code
    // also vielleicht schon weg: „Kein Netz“ führte dazu, denselben Code noch einmal zu tippen („Code falsch oder abgelaufen“).
    }, function (e) { if (msg) msg.textContent = (e && e.zeit) ? "Keine Antwort. Bitte einen neuen Code holen und noch einmal versuchen." : "Kein Netz."; });
  }
  if (was === "mit") {
    if (!("Notification" in window)) return toast("Dieses Gerät kann keine Mitteilungen.");
    return Notification.requestPermission().then(function (p) { if (p !== "granted") { toast("Mitteilungen sind am Gerät nicht erlaubt."); return; } toast("Mitteilungen sind an."); pushAnmelden(); render(); });
  }
  if (was === "warte") {
    var h = "<h3>Wartende Eingaben</h3>" + (Q.length ? '<p class="dl">Sie gehen der Reihe nach raus. Verwerfen nur, wenn eine Eingabe hängen bleibt.</p>' : '<p class="dl">Es wartet nichts.</p>') + '<div class="liste">';
    Q.forEach(function (x) {
      h += '<div class="zeile"><div class="einz"><span><b>' + esc(hhmm(x.p.zeit || x.ts)) + " Uhr</b> · " + esc(({ apTun: "Tipp", apBeg: "Begehung", apZeit: "Meine Zeit", apFrage: "Nachricht", apWunsch: "Einstellung" })[x.p.action] || x.p.action) + (x.p.was ? " (" + esc(x.p.was) + ")" : "") +
           (x.fehler ? "<br><small>" + esc(x.fehler) + " (" + x.n + (x.n === 1 ? " Versuch" : " Versuche") + ")</small>" : "") + '</span><span class="sp"></span><button type="button" class="kn klein" data-qx="' + esc(x.id) + '">Verwerfen</button></div></div>';
    });
    dlg(h + '</div><div class="reihe"><button type="button" class="kn haupt" id="dJa">Schließen</button></div>'); $("dJa").onclick = zu;
    Array.prototype.forEach.call($("dlgBox").querySelectorAll("[data-qx]"), function (b) { b.onclick = function () { verwerfen(b.getAttribute("data-qx"), false); }; });
  }
}
/** Eine wartende Eingabe von Hand verwerfen (Dialog „Wartende Eingaben“). */
function verwerfen(id, sicher) {
  var it = Q.filter(function (x) { return x.id === id; })[0];
  if (!it) { zu(); render(); return toast("Diese Eingabe ist inzwischen gesendet."); }
  // Prüfung 27.11.2026, Fund 03: Was gerade unterwegs ist, lässt sich nicht verwerfen. Der Server führt es vielleicht in diesem Moment aus, „nicht gesendet“ wäre dann falsch.
  // Rest-Punkt R5, 27.11.2026 (Nachbesserung nach dem Gegenlesen): Ausnahme ist eine Eingabe, die schon einmal an der Zeitgrenze hing oder auf „beschäftigt“ lief (Marke „lief“).
  // Bei ihr läuft fast immer gerade ein neuer Versuch, sie ließe sich sonst kaum je verwerfen. Die App sagt dann ehrlich, dass sie angekommen sein kann (unten), und holt den Stand neu.
  // Kommt die Antwort auf den laufenden Versuch danach noch, zeigt die App sie an, legt die Eingabe aber nicht wieder ab (qFlush prüft das, Fund 03).
  if (qBusy && qLaeuft === id && !it.lief) return toast("Diese Eingabe wird gerade gesendet. Bitte kurz warten und dann noch einmal tippen.", 5200);
  // Prüfung 27.11.2026, Fund 05: Mit der Anlage eines zusätzlichen Schotts gehen die Eingaben dazu mit weg (Foto, Angaben). Allein könnten sie nie ankommen und hielten
  // „Begehung beendet“ auf. Weil Fotos dabei endgültig verloren gehen, fragt die App vorher und sagt es.
  var vorl = "neu-" + id, dazu = it.p.was === "neu" ? Q.filter(function (x) { return x.p.tid === vorl; }) : [], nf = dazu.filter(function (x) { return x.p.was === "foto"; }).length;
  // Schlussprüfung 27.11.2026 (A6): Hing die Anlage schon an der Zeitgrenze (Marke „lief“), kann der Server das Schott längst angelegt haben. „Wird dann nicht angelegt“ wäre dann
  // falsch, und die Person entschiede auf dieser Annahme über ihre Fotos. Wer wartet, behält sie: Die Wiederholung bringt die echte Nummer, Foto und Angaben gehen an das Schott.
  if (dazu.length && !sicher) return frage("Zusätzliches Schott verwerfen?", "„" + (it.p.name || "") + "“ " + (it.lief ? "ist vielleicht schon angelegt. Die App hat es schon einmal gesendet und keine Antwort bekommen. Wenn du wartest, sendet sie es noch einmal. Dann gehen Foto und Angaben an das Schott." : "wird dann nicht angelegt.") + "\n\nZu diesem Schott " + (dazu.length === 1 ? "wartet noch 1 Eingabe" : "warten noch " + dazu.length + " Eingaben") +
    (nf ? " (davon " + nf + (nf === 1 ? " Foto" : " Fotos") + ")" : "") + ". " + (dazu.length === 1 ? "Sie wird mit verworfen und ist" : "Sie werden mit verworfen und sind") + " dann weg.", "Ja, alles verwerfen", function () { verwerfen(id, true); });
  [it].concat(dazu).forEach(function (x) { Q = Q.filter(function (y) { return y.id !== x.id; }); qFertig[x.id] = 1; qStreichen(x.id); warteWeg(x.p.id); });
  // Schlussprüfung 27.11.2026 (A2, Lücke 3): Ein verworfener Stempel, der schon unterwegs war, kann beim Server gespeichert sein. Er zählt in „Meine Zeit“ weiter mit (als „verworfen, wird geprüft“),
  // bis eine frische Sicht da ist. Sonst stünde derselbe Knopf sofort wieder da, wenn der Abruf der Sicht im selben schwachen Netz scheitert, und ein Tipp stempelte doppelt.
  if (it.lief && it.p.action === "apZeit" && it.p.was === "stempel") { it.p.verworfen = 1; sichtOffen.push(it.p); }
  if (it.p.was === "neu") tidEcht[vorl] = ""; // Fund 07: Was danach noch mit dieser vorläufigen Nummer kommt (offene Kamera), nimmt sende() mit einer Meldung nicht mehr an
  var wegText = dazu.length ? "Das zusätzliche Schott und " + (dazu.length === 1 ? "1 Eingabe" : dazu.length + " Eingaben") + " dazu sind verworfen. Sie gehen nicht mehr raus." : "Eingabe verworfen. Sie geht nicht mehr raus.";
  // Rest-Punkt R5, 27.11.2026 (Nachbesserung nach dem Gegenlesen): „Sie geht nicht mehr raus“ allein wäre nach einer Zeitgrenze zu wenig. Der Server kann sie längst ausgeführt haben.
  if (it.lief) wegText += " Die verworfene Eingabe war aber schon unterwegs und kann beim Server trotzdem angekommen sein. Die App holt den Stand neu, bitte dort nachsehen.";
  zu(); toast(wegText, it.lief ? 9000 : (dazu.length ? 6000 : 0)); render(); laden(false, true);
  // Schlussprüfung 27.11.2026 (A4): über begNachholen (wartet noch eine andere Eingabe derselben Begehung, wird das Laden vorgemerkt). Ohne Marke „lief“ wird nur nachgeholt, was schon vorgemerkt war.
  begNachholen(it.lief && it.p.action === "apBeg" && it.p.bid ? it.p.bid : "");
}
/* Mitteilungen aufs Handy bei geschlossener App: Die Anmeldung geht an den Server. Gesendet wird von einem Lauf (Einrichtung offen). */
function pushAnmelden() {
  var s = sichten[wer]; if (VORSCHAU || !s || !s.push || !("serviceWorker" in navigator) || !("PushManager" in window)) return;
  function bytes(b64) { var p = "=".repeat((4 - b64.length % 4) % 4), raw = atob((b64 + p).replace(/-/g, "+").replace(/_/g, "/")), a = new Uint8Array(raw.length); for (var i = 0; i < raw.length; i++) a[i] = raw.charCodeAt(i); return a; }
  navigator.serviceWorker.ready.then(function (reg) { return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(s.push) }); })
    .then(function (abo) { return post({ action: "apPush", abo: abo.toJSON() }); }).catch(function () {});
}
/* Neues melden, wenn die App offen ist, aber im Hintergrund liegt (am PC ein anderes Fenster, am Handy eine andere App). */
function melde(titel) {
  try {
    if (VORSCHAU || document.visibilityState !== "hidden" || !("Notification" in window) || Notification.permission !== "granted") return;
    if (navigator.serviceWorker && navigator.serviceWorker.ready) navigator.serviceWorker.ready.then(function (reg) { reg.showNotification("Neu für dich", { body: titel, icon: "icon-192.png", tag: "ap-neu" }); }).catch(function () { new Notification("Neu für dich", { body: titel }); });
    else new Notification("Neu für dich", { body: titel });
  } catch (e) {}
}

/* ---------- Fragen untereinander (Florin 27.11.2026: „sozusagen wie eine WhatsApp“) ---------- */
function besprechen(o) {
  var s = sichten[wer], leute = (s && s.kollegen) || [];
  dlg("<h3>Mit wem besprechen?</h3>" + '<p class="dl">' + esc(o.titel) + '</p><div class="wahl unter"><button type="button" data-mw="claudia">Mit Claudia sprechen</button>' +
    leute.map(function (m) { return '<button type="button" data-mw="' + esc(m.k) + '"><i style="background:var(--' + esc(m.f) + ')"></i>Frage an ' + esc(m.n) + "</button>"; }).join("") +
    '</div><div class="reihe"><button type="button" class="kn" id="dNein">Abbrechen</button></div>');
  $("dNein").onclick = zu;
  Array.prototype.forEach.call($("dlgBox").querySelectorAll("[data-mw]"), function (b) { b.onclick = function () { var k = b.getAttribute("data-mw"); zu(); if (k === "claudia") zuClaudia(o); else frageDialog(k, o.titel, o.id); }; });
}
function frageDialog(an, zuTitel, zuId) {
  var s = sichten[wer], leute = (s && s.kollegen) || [], ziel = an || (leute[0] && leute[0].k), text = "";
  function zeichne() {
    $("dlgBox").innerHTML = "<h3>Nachricht schreiben</h3>" + (zuTitel ? '<p class="dl">Zu: ' + esc(zuTitel) + "</p>" : '<p class="dl">Sie ploppt bei der Person auf, die Antwort bei dir. Alles steht danach unter „Nachrichten“.</p>') +
      '<div class="fl">An</div><div class="wahl">' + leute.map(function (m) { return '<button type="button" data-fa="' + esc(m.k) + '" aria-pressed="' + (m.k === ziel) + '"><i style="background:var(--' + esc(m.f) + ')"></i>' + esc(m.n) + "</button>"; }).join("") + "</div>" +
      '<div class="fl">Deine Nachricht</div><textarea id="dTxt" aria-label="Deine Nachricht" style="min-height:120px"></textarea>' + ENTER_HINWEIS +
      '<div class="reihe"><button type="button" class="kn" id="dNein">Abbrechen</button><button type="button" class="kn haupt" id="dJa">Senden</button></div>';
    var ta = $("dTxt"); ta.value = text; ta.oninput = function () { text = ta.value; };
    $("dNein").onclick = zu;
    $("dJa").onclick = function () { var v = ta.value.trim(); if (!v) { ta.focus(); return; } zu(); sende({ action: "apFrage", an: ziel, text: v, zu: zuTitel || "", zuId: zuId || "" }); };
    enterSendet(ta, $("dJa"));
    Array.prototype.forEach.call($("dlgBox").querySelectorAll("[data-fa]"), function (b) { b.onclick = function () { ziel = b.getAttribute("data-fa"); zeichne(); }; });
  }
  dlg(""); zeichne(); setTimeout(function () { var ta = $("dTxt"); if (ta) ta.focus(); }, 50);
}

/* ---------- Meine Zeit: Kommen, Pause, Gehen, Stunden und Urlaub wie in der FAZ-App der Monteure ---------- */
var stempelUm = 0; // Prüfung 27.11.2026, Fund 06 und 09: Zeit des letzten Stempel-Tipps
function seiteZeit(s, b) {
  var z = b.zeit, h = '<p class="weg"><button type="button" class="lnk" data-b="tag">Mein Tag</button> <span aria-hidden="true">›</span> ' + esc(b.titel) + "</p><h1>" + esc(b.titel) + '</h1><p class="satz">' + esc(b.satz) + "</p>";
  // Stempel, die noch im Gerät warten (kein Netz), zählen für die Anzeige schon mit: sonst böte die App denselben Knopf noch einmal an
  // Prüfung 27.11.2026, Fund 01: Dasselbe gilt für Stempel, die der Server schon bestätigt hat, die aber in der gezeigten Sicht noch fehlen (sichtOffen)
  var wartend = sichtOffen.filter(function (p) { return p.action === "apZeit" && p.was === "stempel"; }).map(function (p) { return [p.typ, hhmm(p.zeit) + " Uhr" + (p.verworfen ? " (verworfen, wird geprüft)" : "")]; }) // „verworfen“: Schlussprüfung 27.11.2026 (A2), siehe verwerfen()
    .concat(Q.filter(function (x) { return x.p.action === "apZeit" && x.p.was === "stempel"; }).map(function (x) { return [x.p.typ, hhmm(x.p.zeit) + " Uhr (wartet aufs Senden)"]; }));
  var heute = z.heute.map(function (x) { return [x[0], x[1] + " Uhr"]; }).concat(wartend), stand = z.zustand, knoepfe = z.knoepfe;
  if (wartend.length) { var lt = heute[heute.length - 1]; knoepfe = lt[0] === "Gehen" ? ["Kommen"] : (lt[0] === "Pause Beginn" ? ["Pause Ende"] : ["Gehen", "Pause Beginn"]); stand = lt[0] + " um " + lt[1]; }
  var stSeit = Date.now() - stempelUm, stZu = stSeit >= 0 && stSeit < 1500; // Fund 06 und 09: kurz nach einem Stempel-Tipp nehmen die Knöpfe nichts an
  h += '<h2>Heute</h2><div class="liste zeitbox"><p class="zs">' + esc(stand) + '</p><p class="zh">' + esc(heute.map(function (x) { return x[0] + " " + x[1]; }).join(" · ") || "Heute noch nichts gestempelt.") + '</p><div class="knoepfe">' +
       knoepfe.map(function (k, i) { return '<button type="button" class="kn gross' + (i === 0 ? " haupt" : "") + '" data-st="' + esc(k) + '"' + (stZu ? " disabled" : "") + ">" + esc(k) + "</button>"; }).join("") + "</div></div>";
  if (z.woche.length) h += tabelle({ titel: "Diese Woche", kopf: ["Tag", "Kommen", "Gehen", "Pause", "Stunden"], zahlAb: 1, zeilen: z.woche });
  if (z.stand.length) h += tabelle({ titel: "Stunden und Urlaub", kopf: ["Was", "Stand"], zahlAb: 1, zeilen: z.stand });
  if (z.urlaubDarf === false) return h + '<p class="fuss">' + esc(z.regel) + " Für Urlaub ist bei dir kein Konto eingerichtet, bitte Simo fragen.</p>";
  h += "<h2>Urlaub</h2>" + (z.urlaub.length ? '<div class="liste">' + z.urlaub.map(function (u) {
    return '<div class="zeile"><div class="einz"><span><b>' + esc(u.von + " bis " + u.bis) + "</b>" + (u.bem ? " · " + esc(u.bem) : "") + '</span><span class="sp"></span><span class="stand ' + (/genehmigt/.test(u.stand) ? "gut" : "ja") + '">' + esc(u.stand) + "</span>" +
           (/wartet/.test(u.stand) ? '<button type="button" class="kn klein" data-uz="' + esc(u.id) + '">Zurückziehen</button>' : "") + "</div></div>";
  }).join("") + "</div>" : '<p class="satz klein">Kein Antrag offen.</p>') + '<div class="knoepfe"><button type="button" class="kn" data-ua="1">Urlaub beantragen</button></div>';
  return h + '<p class="fuss">' + esc(z.regel) + "</p>";
}
function urlaubDialog() {
  dlg('<h3>Urlaub beantragen</h3><p class="dl">Der Antrag geht an Simo. Hier siehst du, ob er genehmigt ist.</p><div class="paar"><label class="feld">Von<input type="date" id="uVon"></label><label class="feld">Bis<input type="date" id="uBis"></label></div>' +
      '<label class="feld">Bemerkung (freiwillig)<input type="text" id="uBem"></label><div class="reihe"><button type="button" class="kn" id="dNein">Abbrechen</button><button type="button" class="kn haupt" id="dJa">Beantragen</button></div>');
  $("dNein").onclick = zu;
  $("dJa").onclick = function () {
    var v = $("uVon").value, b = $("uBis").value; if (!v || !b || b < v) { toast("Bitte Von und Bis wählen. Bis darf nicht vor Von liegen."); return; }
    var bem = $("uBem").value.trim(); zu(); sende({ action: "apZeit", was: "urlaub", von: v, bis: b, bem: bem });
  };
}

/* ---------- Begehung (Bauleiter): Plan und Schotts aus Fieldwire, Pflichtangaben und Fotos, auch ohne Netz ---------- */
var begAktiv = null, begOffen = null, begForm = {}, begFehlt = {}, begDaten = {}, begAbgelehnt = {}, begLaedt = {}, begPlan = null, begZoom = 1, begSetzen = null;
var BEG_ST = { offen: "aufzunehmen", aufgenommen: "aufgenommen", kein_zugang: "Kein Zugang", kein_mangel: "Kein Mangel", sonst: "anderer Status" };
var BEG_STD = { kat: ["Kabelschott", "Rohrschott", "Kombischott", "Steinschott", "Kernbohrung"], einbau: ["Wand", "Decke"], bq: ["S90", "F90", "MG III", "CP"], neu: ["Neu", "Rep."] }; // falls Fieldwire für das Feld keine Auswahlliste hat
var BEISPIELFOTO = "data:image/svg+xml;utf8," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#22332d"/><text x="32" y="37" font-family="sans-serif" font-size="13" fill="#84b8a5" text-anchor="middle">Foto</text></svg>');
if (!VORSCHAU) { try { begForm = JSON.parse(ls("ap_begform") || "{}") || {}; } catch (e) { begForm = {}; } }
function begFormMerken() { if (!VORSCHAU) { try { ls("ap_begform", JSON.stringify(begForm)); } catch (e) {} } }
/** Stand vom Server: bleibt im Gerät, damit die Begehung auch ohne Netz aufgeht. */
function begNimm(beg) {
  if (!beg || !beg.id) return;
  // Rest-Punkt R4, 27.11.2026 (Nachbesserung nach dem Gegenlesen, Fund 12): Der Server merkt sich Foto-Zahl und Leistungen höchstens 6 Stunden. Bei der Fortsetzung am nächsten Tag
  // baut er die Begehung neu auf und liefert für schon aufgenommene Schotts 0 Fotos und keine Leistungen (er liest sie nur für Schotts auf „Zu Aufnehmen“ aus Fieldwire).
  // Die Kopie im Gerät wusste es noch und wurde hier damit überschrieben: Bei einer Korrektur verlangte die App wieder ein Pflichtfoto, es lag dann doppelt in Fieldwire.
  // Für Schotts, die nicht auf „aufzunehmen“ stehen, bleibt deshalb erhalten, was das Gerät dazu schon wusste (gleiche Ticket-ID): die größere Foto-Zahl und die Leistungen,
  // die der neue Stand nicht nennt. Für offene Schotts gilt weiter allein der Server, der sie frisch aus Fieldwire liest.
  try {
    var alt = begHolen(beg.id), vor = {};
    if (alt && alt !== beg) (alt.tickets || []).forEach(function (t) { if (t && t.id) vor[String(t.id)] = t; });
    (beg.tickets || []).forEach(function (t) {
      var v = t && vor[String(t.id)]; if (!v || t.st === "offen" || !t.f) return;
      // Schlussprüfung 27.11.2026 (A3): Nicht mehr „die größere von beiden Zahlen“, sondern Zahl des Servers plus das, was das Gerät darüber hinaus schon kannte (fs: Zahl des Servers
      // beim letzten Abgleich). Vorher: Hatte der Server die Fotos vergessen (nächster Tag, er zählt wieder ab 0) und kam ein Foto dazu, meldete er 1, das Gerät kannte 1, es blieb bei 1.
      // Die Anzeige fiel beim Bestätigen von „2 Fotos“ auf „1 Foto“, als sei das Foto nicht angekommen. Zählt der Server kleiner als beim letzten Abgleich, hat er vergessen:
      // Dann gilt als Rest alles, was das Gerät über seine neue Zahl hinaus kennt. Derselbe Stand zweimal ergibt dieselbe Zahl (nichts wird doppelt gezählt).
      var nf = Math.round(Number(v.f && v.f.foto) || 0), sNeu = Math.round(Number(t.f.foto) || 0), sAlt = v.fs >= 0 ? Math.round(v.fs) : nf;
      t.fs = sNeu; t.f.foto = sNeu + Math.max(0, nf - Math.min(sAlt, sNeu));
      var mehr = (Array.isArray(v.leist) ? v.leist : []).filter(function (l) { return (t.leist || []).indexOf(l) < 0; }).slice(0, 40);
      if (mehr.length) t.leist = mehr.concat(t.leist || []);
    });
  } catch (e) {}
  begDaten[beg.id] = beg; if (!VORSCHAU) { try { ls("ap_beg_" + beg.id, JSON.stringify(beg)); } catch (e) {} }
}
function begHolen(bid) {
  if (begDaten[bid]) return begDaten[bid];
  if (VORSCHAU) return null;
  try { var b = JSON.parse(ls("ap_beg_" + bid) || "null"); if (b) begDaten[bid] = b; return b; } catch (e) { return null; }
}
/** Stand für die Anzeige: was der Server kennt, dazu alles, was im Gerät noch aufs Senden wartet. */
function begSicht(bid) {
  var roh = begHolen(bid); if (!roh) return null;
  var bg = JSON.parse(JSON.stringify(roh));
  Q.forEach(function (x) {
    var p = x.p; if (p.action !== "apBeg" || p.bid !== bid) return;
    if (p.was === "ende") { bg.endeWartet = true; return; }
    if (p.was === "neu") { bg.tickets.push({ id: "neu-" + x.id, nr: "neu", name: p.name, unter: "zusätzlich, nicht im Antrag", fpid: p.fpid || "", px: p.px || 0, py: p.py || 0, st: "offen", zusatz: true, wartet: true, haengt: x.fehler || "", f: { foto: 0 }, leist: [] }); return; }
    var t = bg.tickets.filter(function (y) { return String(y.id) === String(p.tid); })[0]; if (!t) return;
    t.wartet = true; if (x.fehler) t.haengt = x.fehler; // Prüfung 27.11.2026, Fund 23: Hängt eine Eingabe (zum Beispiel ein von Fieldwire abgelehntes Foto), steht der Grund am Schott
    if (p.was === "status") t.st = p.st;
    else if (p.was === "foto") { t.f.foto = (t.f.foto || 0) + 1; (t.fotoNeu = t.fotoNeu || []).push(p.b64); }
    else if (p.was === "leistung") t.leist.push(p.text);
    else if (p.was === "pin") { t.fpid = p.fpid; t.px = p.px; t.py = p.py; }
  });
  return bg;
}
function begF(bg, t) { var k = bg.id + "#" + t.id; if (!begForm[k]) { begForm[k] = JSON.parse(JSON.stringify(t.f || {})); delete begForm[k].foto; } return begForm[k]; }
function begStart(bid) {
  begAktiv = bid; begOffen = null; begPlan = null; begZoom = 1; begSetzen = null;
  if (!VORSCHAU) { try { history.pushState({ b: "begehungen", beg: bid }, ""); } catch (e) {} }
  bereich = "begehungen"; render(); window.scrollTo(0, 0);
  begLaden(bid, false, false);
}
function begLaden(bid, still, frisch) {
  if (begLaedt[bid] || Q.some(function (x) { return x.p.bid === bid; })) return Promise.resolve(); // solange Eingaben warten, gilt der Stand im Gerät
  begLaedt[bid] = 1;
  return post({ action: "apBeg", was: "laden", bid: bid, frisch: !!frisch }).then(function (r) {
    delete begLaedt[bid]; netz(true);
    if (r && r.ok && r.beg) {
      // Schlussprüfung 27.11.2026 (A5), siehe begBaut: Kam ein neuerer Stand (oder ein frischer Aufbau gelang), ist der hängende Aufbau geklärt. Sonst sagt die App, dass er vielleicht noch läuft.
      var bb = begBaut[bid];
      if (bb && (frisch || (r.beg.stand || 0) > bb.stand || Date.now() - bb.um >= 360000)) delete begBaut[bid];
      else if (bb && !still) toast("Der Server ist mit dem neuen Stand vielleicht noch nicht fertig. Bitte in ein paar Minuten noch einmal auf „Neu laden“ tippen.", 6000);
      begNimm(r.beg); planVorladen(r.beg);
    }
    else if (!still) toast("Die Begehung ließ sich nicht laden: " + ((r && (r.msg || r.error)) || "unbekannt"), 6000);
    if (begAktiv === bid) render();
  }, function (e) {
    delete begLaedt[bid];
    // Rest-Punkt R5, 27.11.2026 (Nachbesserung nach dem Gegenlesen): Nach einer Zeitgrenze gilt das Netz nicht als weg (siehe laden()). Weil dann auch die Zeile „Kein Netz“
    // nicht erscheint, sagt die App nach einem Tipp von Hand („Neu laden“, Begehung öffnen), was los ist.
    // Schlussprüfung 27.11.2026 (A5): Der Server baut in der Zeit oft weiter und merkt sich den Stand. Der nächste Tipp auf „Neu laden“ holt deshalb erst diesen Stand (begBaut, begKnopf),
    // statt den Server noch einmal alles aus Fieldwire aufbauen zu lassen. Vorher stand hier, ein späterer Tipp bekomme den Stand: Das stimmte für „Neu laden“ nicht, es baute jedes Mal neu.
    if (e && e.zeit) {
      if (frisch) begBaut[bid] = { um: Date.now(), stand: (begHolen(bid) || {}).stand || 0 };
      if (!still) toast("Die Begehung ließ sich nicht laden: " + ZEIT_TEXT + (begHolen(bid) ? " Der Stand im Gerät gilt weiter." : "") + " Bitte in ein paar Minuten noch einmal versuchen.", 8000);
    }
    else netz(false);
    if (begAktiv === bid) render();
  });
}
/* Schlussprüfung 27.11.2026 (A5): Lief „Neu laden“ in die Zeitgrenze, baut der Server vielleicht noch (oder ist inzwischen fertig und hat den Stand gemerkt). Jeder weitere frische Abruf
   wäre ein zweiter voller Aufbau aus Fieldwire daneben, und bei einem großen Projekt liefe auch der wieder in die Zeitgrenze. begBaut merkt je Begehung die Zeit der Zeitgrenze und
   den Stand der Kopie im Gerät. Bis 6 Minuten danach (länger läuft ein Aufruf im Server nicht) holt „Neu laden“ den gemerkten Stand des Servers, ohne neuen Aufbau. Ist er neuer als
   die Kopie von damals, ist die Sache geklärt, und der nächste Tipp baut wieder frisch auf. */
var begBaut = {};
/* Schlussprüfung 27.11.2026 (A4): Nach „schon da“ und nach dem Verwerfen einer Eingabe, die schon unterwegs war, kommt der Stand der Begehung frisch vom Server. Solange noch eine
   andere Eingabe derselben Begehung wartet, lädt begLaden nicht (der Stand im Gerät gilt). Vorher fiel das Laden dann still aus: Ging die nächste Eingabe nicht durch, zeigte die App
   einen alten Stand (ein schon aufgenommenes Schott stand weiter als „aufzunehmen“ da). Jetzt wird die Begehung vorgemerkt und einmal geladen, sobald nichts mehr zu ihr wartet
   (Anstoß aus qFlush und verwerfen). Bringt vorher eine Antwort den Stand mit, ist die Vormerkung erledigt (nachAntwort). Kein zweiter Versuch, wenn das Laden scheitert. */
var begNachzug = {};
function begNachholen(bid) {
  if (bid) begNachzug[bid] = 1;
  Object.keys(begNachzug).forEach(function (b) { if (Q.some(function (x) { return x.p.bid === b; })) return; delete begNachzug[b]; begLaden(b, true, false); });
}
/** Geplante Begehungen samt Planbild schon holen, solange Netz da ist: Vor Ort gibt es oft keins. */
function begVorladen() {
  var s = sichten[wer]; if (VORSCHAU || !s || !s.begehungen) return;
  Object.keys(s.begehungen).slice(0, 4).forEach(function (bid) { var b = begHolen(bid); if (!b || Date.now() - (b.stand || 0) > 30 * 60000) begLaden(bid, true, false); else planVorladen(b); });
}
function planVorladen(beg) { Object.keys(beg.plaene || {}).forEach(function (k) { var p = beg.plaene[k], u = p.a || p.u; if (u && !planVorladen.da[u]) { planVorladen.da[u] = 1; var i = new Image(); i.onerror = function () { planWeg(u); }; i.src = u; } }); }
planVorladen.da = {};
/** Prüfung 27.11.2026, Fund 14: Das Planbild kommt ohne Freigabe für fremde Seiten von Fieldwire. Der Service Worker sieht deshalb nicht, ob die Antwort ein Bild oder eine
    Fehlerseite ist, und hat auch die Fehlerseite dauerhaft in den Speicher „ap-plaene“ gelegt: Das Planbild blieb auf dem Gerät kaputt. Ob das Bild taugt, merkt nur die Seite.
    Lässt es sich nicht anzeigen, wird die Adresse aus dem Speicher gestrichen, der nächste Abruf geht wieder ins Netz. Nur mit Netz: Ohne Netz wäre eine gute Kopie sonst weg. */
function planWeg(u) {
  delete planVorladen.da[u];
  try { if (u && window.caches && navigator.onLine) caches.open("ap-plaene").then(function (c) { return c.delete(u); }).catch(function () {}); } catch (e) {}
}

/* Plan: Bild aus Fieldwire, die Schotts als Nummern an ihrer Stelle (Pin). Zoomen mit + und − oder mit zwei Fingern. */
function planHtml(bg) {
  var ids = Object.keys(bg.plaene || {});
  if (!ids.length) return '<p class="satz klein">Zu dieser Begehung gibt es in Fieldwire keinen Plan mit Bild. Die Schotts stehen unten.</p>';
  if (!begPlan || !bg.plaene[begPlan]) { var mit = ids.filter(function (k) { return bg.tickets.some(function (t) { return t.fpid === k; }); }); begPlan = mit[0] || ids[0]; }
  var p = bg.plaene[begPlan], h = "";
  if (ids.length > 1) h += '<div class="wahl" style="margin-bottom:8px">' + ids.map(function (k) { var n = bg.tickets.filter(function (t) { return t.fpid === k; }).length; return '<button type="button" data-pl="' + esc(k) + '" aria-pressed="' + (k === begPlan) + '">' + esc(bg.plaene[k].n) + " <small>" + n + "</small></button>"; }).join("") + "</div>";
  h += '<div class="planleiste"><span class="planst" id="planSt">' + esc(p.n) + '</span><span class="sp"></span><button type="button" class="kn klein" data-zm="-" aria-label="Plan kleiner">−</button><button type="button" class="kn klein" data-zm="+" aria-label="Plan größer">+</button></div>';
  if (begSetzen) h += '<p class="netz">Tipp im Plan auf die Stelle ' + (begSetzen.name ? "für das neue Schott „" + esc(begSetzen.name) + "“" : "für Schott #" + esc(begSetzen.nr)) + '. <button type="button" class="lnk" data-bk="setzenAus">Abbrechen</button>' +
    (begSetzen.name ? ' · <button type="button" class="lnk" data-bk="ohnePin">Ohne Pin anlegen</button>' : "") + "</p>";
  h += '<div class="planbox" id="planBox"><div class="planfl' + (begSetzen ? " setzen" : "") + '" id="planFl" data-planfl="1" style="width:' + Math.round(begZoom * 100) + "%;aspect-ratio:" + Number(p.w) + " / " + Number(p.h) + '"><img id="planImg" alt="" draggable="false">';
  bg.tickets.forEach(function (t) {
    if (t.fpid !== begPlan || !(t.px > 0 || t.py > 0)) return;
    h += '<button type="button" class="pinb ' + esc(t.st) + (begOffen === String(t.id) ? " an" : "") + '" data-pin="' + esc(t.id) + '" style="left:' + (t.px / p.w * 100) + "%;top:" + (t.py / p.h * 100) + '%" aria-label="Schott ' + esc(t.nr) + '">' + esc(t.nr) + "</button>";
  });
  h += "</div></div>";
  var ohne = bg.tickets.filter(function (t) { return !t.fpid || !bg.plaene[t.fpid]; });
  return h + '<p class="satz klein" style="margin-top:6px">Tipp auf eine Nummer öffnet das Schott.' + (ohne.length ? " Ohne Pin im Plan: " + ohne.map(function (t) { return "#" + t.nr; }).join(", ") + "." : "") + "</p>";
}
function planMerken() { var b = $("planBox"); return b ? { l: b.scrollLeft, t: b.scrollTop, plan: begPlan } : null; }
function planNach(merk) {
  var bg = begSicht(begAktiv), box = $("planBox"), img = $("planImg"), fl = $("planFl"); if (!bg || !box || !img || !bg.plaene[begPlan]) return;
  var p = bg.plaene[begPlan], quellen = [], qi = 0, st = $("planSt");
  if (p.a) quellen.push(p.a); if (p.u && quellen.indexOf(p.u) < 0) quellen.push(p.u); // erst das kleine Bild (schnell bei schwachem Netz), sonst das große
  img.onerror = function () { planWeg(quellen[qi]); if (qi < quellen.length - 1) { qi++; img.src = quellen[qi]; } else if (st) st.textContent = p.n + " · das Planbild lädt gerade nicht, die Nummern sitzen trotzdem richtig"; }; // planWeg: Prüfung 27.11.2026, Fund 14
  if (quellen.length) img.src = quellen[0];
  if (merk && merk.plan === begPlan) { box.scrollLeft = merk.l; box.scrollTop = merk.t; }
  var d0 = 0, z0 = 1;
  function dist(e) { var a = e.touches[0], b = e.touches[1]; return Math.sqrt(Math.pow(a.clientX - b.clientX, 2) + Math.pow(a.clientY - b.clientY, 2)); }
  box.addEventListener("touchstart", function (e) { if (e.touches.length === 2) { d0 = dist(e); z0 = begZoom; } }, { passive: true });
  box.addEventListener("touchmove", function (e) { if (e.touches.length === 2 && d0) { e.preventDefault(); planZoom(z0 * dist(e) / d0); } }, { passive: false });
  box.addEventListener("touchend", function (e) { if (e.touches.length < 2) d0 = 0; }, { passive: true });
}
function planZoom(z) {
  z = Math.max(1, Math.min(12, z)); var box = $("planBox"), fl = $("planFl");
  if (!box || !fl) { begZoom = z; return; }
  var cx = box.clientWidth / 2, cy = box.clientHeight / 2, fx = (box.scrollLeft + cx) / (fl.offsetWidth || 1), fy = (box.scrollTop + cy) / (fl.offsetHeight || 1);
  begZoom = z; fl.style.width = Math.round(z * 100) + "%";
  box.scrollLeft = fx * fl.offsetWidth - cx; box.scrollTop = fy * fl.offsetHeight - cy;
}
/** Tipp in den Plan, wenn eine Stelle gesetzt werden soll (zusätzliches Schott oder Schott ohne Pin). */
function planTipp(ev, fl) {
  if (!begSetzen) return;
  var bg = begSicht(begAktiv), p = bg && bg.plaene[begPlan]; if (!p) return;
  var r = fl.getBoundingClientRect(), px = Math.round((ev.clientX - r.left) / r.width * p.w), py = Math.round((ev.clientY - r.top) / r.height * p.h);
  if (!(px > 0 && py > 0 && px < p.w && py < p.h)) return;
  var s = begSetzen; begSetzen = null;
  if (s.name) sende({ action: "apBeg", bid: bg.id, was: "neu", name: s.name, fpid: begPlan, px: px, py: py });
  else sende({ action: "apBeg", bid: bg.id, was: "pin", tid: s.tid, fpid: begPlan, px: px, py: py });
}

function begWerte(bg, k) { var f = (bg.felder || {})[k]; return (f && f.typ === "wahl" && f.werte && f.werte.length) ? f.werte : BEG_STD[k]; }
function chips(k, f, werte, tid) { return '<div class="wahl">' + werte.map(function (v) { return '<button type="button" data-bc="' + k + '" data-v="' + esc(v) + '" data-t="' + esc(tid) + '" aria-pressed="' + (f[k] === v) + '">' + esc(v) + "</button>"; }).join("") + "</div>"; }
function feld(k, f, label, tid, fehlt, mehr) { return '<label class="feld' + (fehlt[k] ? " fehlt" : "") + '">' + esc(label) + '<input data-bf="' + k + '" data-t="' + esc(tid) + '" value="' + esc(f[k] || "") + '"' + (mehr || "") + "></label>"; }
function begTicket(bg, t) {
  // Prüfung 27.11.2026, Fund 13: hier nur lesen. Vorher legte schon das Zeichnen für jedes Schott der Liste ein Formular im Gerät an (begF), das nie mehr aufgefrischt wurde:
  // „Neu laden“ änderte die Felder nicht, und alte Werte gingen bei „Aufgenommen“ über berichtigte Werte in Fieldwire. Ein Formular entsteht jetzt erst mit dem ersten
  // eigenen Tipp (Feld, Auswahl, „Kein Schild da“). Was getippt ist, bleibt wie bisher stehen und wird nie überschrieben.
  var tid = String(t.id), auf = begOffen === tid, f = begForm[bg.id + "#" + tid] || t.f || {}, fehlt = begFehlt[bg.id + "#" + tid] || {}, st = t.st === "kein_zugang" ? "ja" : "gut", abg = begAbgelehnt[bg.id + "#" + tid], n = t.f.foto || 0;
  var h = '<div class="zeile' + (auf ? " auf" : "") + '"><button type="button" class="zk" data-bz="' + esc(tid) + '" aria-expanded="' + auf + '"><span class="pkt ' + (t.st === "offen" ? "" : (t.st === "kein_zugang" ? "haelt" : "fertig")) + '"></span><span class="ztx"><span class="zt">#' + esc(t.nr) + " " + esc(t.name) + '</span><span class="zu">' + esc(t.unter || "") + (t.wartet ? (t.haengt ? " · hängt beim Senden" : " · wartet aufs Senden") : "") + (abg ? " · nicht gespeichert" : "") + "</span></span>" +
      '<span class="stand ' + st + '"' + (t.st === "offen" ? " hidden" : "") + ">" + esc(t.st === "sonst" ? (t.stText || BEG_ST.sonst) : BEG_ST[t.st]) + "</span>" + PFEIL + "</button>";
  if (!auf) return h + "</div>";
  h += '<div class="bform">';
  if (abg) h += '<p class="hinweis">Nicht gespeichert: ' + esc(abg) + " Bitte prüfen und noch einmal tippen.</p>";
  // Prüfung 27.11.2026, Fund 23: Eine Eingabe zu diesem Schott ging nicht durch und liegt weiter im Gerät. Hier steht, warum, und wo man sie verwerfen kann.
  if (t.haengt) h += '<p class="hinweis">Noch nicht gesendet: ' + esc(t.haengt) + (/bleibt im Gerät/.test(t.haengt) ? "" : " Die Eingabe bleibt im Gerät, die App versucht es von selbst wieder.") + ' Soll sie nicht mehr rausgehen, kannst du sie unter „Wartende Eingaben“ verwerfen.</p>' +
    '<div class="knoepfe" style="margin-top:0"><button type="button" class="kn klein" data-g="warte">Wartende Eingaben ansehen</button></div>';
  if (t.zusatz) h += '<p class="hinweis">Zusätzliches Schott, nicht im Antrag.</p>';
  h += feld("schild", f, "Schottnummer laut Schild", tid, fehlt) + (f.ohneNr ? '<p class="hinweis">Kein Schild da. Das Büro vergibt eine neue Nummer im VisMan.</p>' : "");
  h += '<div class="fl' + (fehlt.kat ? " fehlt" : "") + '">Kategorie</div>' + chips("kat", f, begWerte(bg, "kat"), tid);
  h += '<div class="paar">' + feld("b", f, "Breite (mm)", tid, fehlt, ' inputmode="numeric"') + feld("h", f, "Höhe (mm)", tid, fehlt, ' inputmode="numeric"') + feld("d", f, "oder Durchmesser (mm)", tid, fehlt, ' inputmode="numeric"') + "</div>";
  h += '<div class="fl' + (fehlt.einbau ? " fehlt" : "") + '">Einbau in</div>' + chips("einbau", f, begWerte(bg, "einbau"), tid);
  h += '<div class="fl' + (fehlt.bq ? " fehlt" : "") + '">Brand-Qualität</div>' + chips("bq", f, begWerte(bg, "bq"), tid);
  h += '<div class="paar">' + feld("raum1", f, "Raumnummer 1", tid, fehlt) + (/wand/i.test(f.einbau || "") ? feld("raum2", f, "Raumnummer 2 (andere Seite)", tid, fehlt) : "") + "</div>";
  h += '<div class="fl' + (fehlt.neu ? " fehlt" : "") + '">Neu oder Reparatur</div>' + chips("neu", f, begWerte(bg, "neu"), tid);
  h += '<div class="paar">' + feld("zul", f, "Zulassung", tid, fehlt) + feld("beleg", f, "Belegung (%)", tid, fehlt, ' inputmode="numeric"') + "</div>";
  h += '<div class="fl' + (fehlt.foto ? " fehlt" : "") + '">Foto</div><div class="knoepfe" style="margin-top:0"><button type="button" class="kn" data-bk="foto" data-t="' + esc(tid) + '">Foto aufnehmen</button>' + (VORSCHAU ? "" : '<button type="button" class="kn leise" data-bk="galerie" data-t="' + esc(tid) + '">Aus der Galerie</button>') +
       // Prüfung 27.11.2026, Fund 12 (nur der Text): Für Schotts, die nicht mehr auf „Zu Aufnehmen“ stehen, zählt der Server nach einem Neuaufbau keine Fotos. „Noch kein Foto“ wäre dann falsch.
       '<span class="satz" style="align-self:center;margin:0">' + (n ? n + (n === 1 ? " Foto" : " Fotos") + ((t.fotoNeu || []).length ? ", " + t.fotoNeu.length + " wartet aufs Senden" : "") : (t.st === "offen" ? "noch kein Foto" : "Fotos und Leistungen von vorher zeigt die App hier nicht (siehe Fieldwire)")) + "</span></div>";
  if ((t.fotoNeu || []).length) h += '<div class="thumbs">' + t.fotoNeu.map(function (b) { return '<img src="' + esc(b) + '" alt="Foto, wartet aufs Senden">'; }).join("") + "</div>";
  if ((t.leist || []).length) h += '<div class="fl">Leistungen</div><ul class="leist">' + t.leist.map(function (l) { return "<li>" + esc(l) + "</li>"; }).join("") + "</ul>";
  h += '<div class="knoepfe"><button type="button" class="kn haupt" data-bk="aufgenommen" data-t="' + esc(tid) + '">Aufgenommen</button><button type="button" class="kn" data-bk="kein_zugang" data-t="' + esc(tid) + '">Kein Zugang</button><button type="button" class="kn" data-bk="kein_mangel" data-t="' + esc(tid) + '">Kein Mangel</button>' +
       '<button type="button" class="kn leise" data-bk="ohnenr" data-t="' + esc(tid) + '">Kein Schild da</button><button type="button" class="kn leise" data-bk="leistung" data-t="' + esc(tid) + '">+ Leistung</button>' +
       (Object.keys(bg.plaene || {}).length && tid.indexOf("neu-") !== 0 ? '<button type="button" class="kn leise" data-bk="pin" data-t="' + esc(tid) + '">' + (t.fpid ? "Pin versetzen" : "Pin im Plan setzen") + "</button>" : "") + "</div>";
  return h + "</div></div>";
}
function seiteBegehung(s, bg) {
  var kurz = (bg && bg.kurz) || (s.begehungen && s.begehungen[begAktiv] && s.begehungen[begAktiv].kurz) || "Begehung";
  var h = '<p class="weg"><button type="button" class="lnk" data-b="tag">Mein Tag</button> <span aria-hidden="true">›</span> <button type="button" class="lnk" data-b="begehungen">Begehungen</button> <span aria-hidden="true">›</span> ' + esc(kurz) + "</p>";
  if (!bg) return h + "<h1>" + esc(kurz) + '</h1><p class="leer">' + (begLaedt[begAktiv] ? "Lädt die Begehung aus Fieldwire …" : ((online && !netzAus) ? "Die Begehung ließ sich nicht laden." : "Kein Netz, und diese Begehung liegt noch nicht im Gerät. Bitte einmal mit Netz öffnen.")) + "</p>" +
    (begLaedt[begAktiv] ? "" : '<div class="knoepfe"><button type="button" class="kn" data-bk="laden">Noch einmal laden</button></div>');
  var fertig = bg.tickets.filter(function (t) { return t.st !== "offen"; }).length, wartend = Q.filter(function (x) { return x.p.bid === bg.id; }).length, zu = bg.fertig || bg.endeWartet;
  h += "<h1>" + esc(bg.titel) + '</h1><p class="satz">' + esc(bg.satz || "") + "</p>";
  h += '<div class="bleiste"><b>' + fertig + " von " + bg.tickets.length + ' Schotts aufgenommen</b><span class="sp"></span>' +
       (VORSCHAU ? '<button type="button" class="kn klein" data-netz="1" aria-pressed="' + netzAus + '">' + (netzAus ? "Vorschau: Netz wieder einschalten" : "Vorschau: Netz ausschalten") + "</button>" : '<button type="button" class="kn klein" data-bk="laden">Neu laden</button>') + "</div>";
  if (!online || netzAus) h += '<p class="netz">Kein Netz. Pläne und Schotts sind im Gerät gespeichert, du kannst weiterarbeiten.' + (wartend ? " " + wartend + (wartend === 1 ? " Eingabe wartet" : " Eingaben warten") + " aufs Senden." : "") + "</p>";
  // Schlussprüfung 27.11.2026 (F1): Nennt Fieldwire das Projekt nicht mehr, bleiben die Eingaben jetzt im Gerät, bis das Projekt wieder da ist oder Petri sie verwirft. Das kann lange
  // dauern. „Werden gerade gesendet“ stimmt dann nicht: Geht eine Eingabe nicht durch, sagt die Zeile das und führt zu „Wartende Eingaben“ (dort steht der Grund, dort lässt sie sich verwerfen).
  else if (wartend) {
    var hakt = Q.filter(function (x) { return x.p.bid === bg.id && x.n > 0; }).length;
    h += '<p class="netz">' + (hakt ? wartend + (wartend === 1 ? " Eingabe wartet" : " Eingaben warten") + " aufs Senden. " + (hakt === 1 ? "Eine ging" : hakt + " gingen") + ' zuletzt nicht durch, die App versucht es von selbst wieder. <button type="button" class="lnk" data-g="warte">Wartende Eingaben ansehen</button>'
      : wartend + (wartend === 1 ? " Eingabe wird" : " Eingaben werden") + " gerade gesendet.") + "</p>";
  }
  if (zu) h += '<p class="quit">Begehung beendet' + (bg.endeWartet ? " (wartet aufs Senden)" : "") + ". Claudia rechnet die Positionen und baut den KV.</p>";
  h += "<h2>Plan</h2>" + planHtml(bg);
  h += "<h2>Schotts</h2>" + '<div class="liste">' + bg.tickets.map(function (t) { return begTicket(bg, t); }).join("") + "</div>";
  if (!zu) h += '<div class="knoepfe"><button type="button" class="kn" data-bk="neu">+ Zusätzliches Schott</button><button type="button" class="kn haupt" data-bk="ende"' + (fertig === bg.tickets.length ? "" : " disabled") + ">Begehung beendet</button></div>";
  return h + '<p class="fuss">Die Begehung geht auch ohne Netz: Was du eingibst, bleibt im Gerät und geht raus, sobald wieder Netz da ist. Jede Eingabe landet im Fieldwire-Ticket.</p>';
}
function zumPlan() { var b = $("planBox"); if (b && b.scrollIntoView) b.scrollIntoView({ block: "center" }); }
function begKnopf(was, tid) {
  if (was === "laden") {
    // Schlussprüfung 27.11.2026 (F1): Hängt eine Eingabe länger (zum Beispiel weil Fieldwire das Projekt nicht mehr nennt), sagt die App hier, wo der Grund steht und wie man herauskommt.
    var wB = Q.filter(function (x) { return x.p.bid === begAktiv; }), hakt = wB.some(function (x) { return x.n > 0; });
    if (wB.length) return toast("Erst wenn alle Eingaben gesendet sind." + (hakt ? " Eine geht gerade nicht durch. Den Grund siehst du unter „Wartende Eingaben“. Dort kannst du sie auch verwerfen." : ""), hakt ? 7000 : 0);
    // Schlussprüfung 27.11.2026 (A5): Nach einer Zeitgrenze beim frischen Laden erst den Stand holen, den der Server inzwischen gebaut hat (siehe begBaut), 6 Minuten lang.
    var bb = begBaut[begAktiv], baut = !!bb && Date.now() - bb.um < 360000; if (bb && !baut) delete begBaut[begAktiv];
    render(); return begLaden(begAktiv, false, !baut);
  }
  var bg = begSicht(begAktiv); if (!bg) return;
  if (was === "setzenAus") { begSetzen = null; return render(); }
  if (was === "ohnePin") { var s0 = begSetzen; begSetzen = null; if (s0 && s0.name) sende({ action: "apBeg", bid: bg.id, was: "neu", name: s0.name }); else render(); return; }
  if (was === "neu") return eingabe("Zusätzliches Schott", "Was ist es, und wo? Es wird als „zusätzliches Schott, nicht im Antrag“ angelegt.", "", function (name) {
    if (Object.keys(bg.plaene || {}).length) { begSetzen = { name: name }; render(); zumPlan(); toast("Tipp jetzt im Plan auf die Stelle.", 4200); }
    else sende({ action: "apBeg", bid: bg.id, was: "neu", name: name });
  }, "Weiter");
  if (was === "ende") return frage("Begehung beenden?", bg.endeText || "Alle Schotts sind aufgenommen. Claudia baut jetzt den KV.", "Ja, beendet", function () { sende({ action: "apBeg", bid: bg.id, was: "ende" }); begAktiv = null; begOffen = null; render(); window.scrollTo(0, 0); });
  tid = echteTid(tid); // Prüfung 27.11.2026, Fund 02 und 07: Der Knopf kann noch die vorläufige Nummer eines eben angelegten Schotts tragen
  var t = bg.tickets.filter(function (x) { return String(x.id) === String(tid); })[0]; if (!t) { if (tidEcht[tid] === "") { toast(TID_TOT, 9000); render(); } return; }
  var k = bg.id + "#" + tid, f = begForm[k] || t.f || {}; // Fund 13: nur lesen, ein Formular entsteht erst mit dem ersten eigenen Tipp
  if (was === "foto" || was === "galerie") return fotoAufnehmen(bg, t, was === "galerie");
  if (was === "ohnenr") { f = begF(bg, t); f.ohneNr = !f.ohneNr; if (f.ohneNr) f.schild = ""; begFormMerken(); return render(); }
  if (was === "pin") { begSetzen = { tid: String(tid), nr: t.nr }; render(); zumPlan(); return toast("Tipp jetzt im Plan auf die Stelle.", 4200); }
  if (was === "leistung") return eingabe("Leistung dazu", "Leistung mit Menge und Einheit, zum Beispiel „Kabel nachbelegen, 4 Stück“.", "", function (txt) { sende({ action: "apBeg", bid: bg.id, tid: String(tid), was: "leistung", text: txt }); }, "Dazu");
  var fehlt = {};
  if (was === "aufgenommen") { // Pflichtangaben aus „Petri – Begehung und KV-Aufnahme“
    if (!f.schild && !f.ohneNr) fehlt.schild = 1;
    if (!f.kat) fehlt.kat = 1;
    if (!(f.d || (f.b && f.h))) { fehlt.b = 1; fehlt.h = 1; }
    if (!f.einbau) fehlt.einbau = 1;
    if (!f.bq) fehlt.bq = 1;
    if (!f.raum1) fehlt.raum1 = 1;
    if (!f.neu) fehlt.neu = 1;
  }
  if (!t.f.foto) fehlt.foto = 1; // Foto ist immer Pflicht, auch bei Kein Zugang (Tür und Schild) und bei Kein Mangel
  begFehlt[k] = fehlt;
  if (Object.keys(fehlt).length) { toast("Es fehlt noch etwas. Die Stellen sind markiert."); return render(); }
  delete begAbgelehnt[k]; begOffen = null;
  var fs = JSON.parse(JSON.stringify(f)); delete fs.foto; // Fund 13: ohne eigenes Formular gehen die Angaben vom Server mit, die Foto-Zahl gehört nicht dazu
  sende({ action: "apBeg", bid: bg.id, tid: String(tid), was: "status", st: was, f: fs });
}
/** Foto: am Handy die Kamera, verkleinert auf höchstens 1600 Pixel. Es liegt sofort im Gerät und geht mit der Warteliste raus. */
function fotoAufnehmen(bg, t, galerie) {
  if (VORSCHAU) { sende({ action: "apBeg", bid: bg.id, tid: String(t.id), was: "foto", b64: BEISPIELFOTO }); return toast("Am Handy geht jetzt die Kamera auf. In der Vorschau zählt ein Beispielbild.", 4200); }
  var inp = $("fotoInput"); if (!inp) return;
  inp.value = ""; if (galerie) inp.removeAttribute("capture"); else inp.setAttribute("capture", "environment");
  inp.onchange = function () {
    var file = inp.files && inp.files[0]; if (!file) return;
    var img = new Image(), url = URL.createObjectURL(file);
    img.onload = function () {
      var s = Math.min(1, 1600 / Math.max(img.width, img.height)), c = document.createElement("canvas"); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      sende({ action: "apBeg", bid: bg.id, tid: String(t.id), was: "foto", b64: c.toDataURL("image/jpeg", 0.72) });
    };
    img.onerror = function () { URL.revokeObjectURL(url); toast("Das Foto ließ sich nicht lesen. Bitte noch einmal aufnehmen.", 5000); };
    img.src = url;
  };
  inp.click();
}
document.addEventListener("input", function (ev) {
  var t = ev.target; if (!t || !t.hasAttribute || !t.hasAttribute("data-bf") || !begAktiv) return;
  // Prüfung 27.11.2026, Fund 02 und 07: Solange getippt wird, zeichnet die App nicht neu, das Feld trägt also noch die vorläufige Nummer, auch wenn das Schott inzwischen
  // seine echte hat. Ohne Übersetzung landete alles weiter Getippte in einem Formular, das niemand mehr liest, und war nach dem nächsten Neuzeichnen weg.
  var tidF = echteTid(t.getAttribute("data-t")), k = begAktiv + "#" + tidF;
  if (!begForm[k]) { var roh = begHolen(begAktiv), tk = roh && roh.tickets.filter(function (x) { return String(x.id) === tidF; })[0]; begForm[k] = JSON.parse(JSON.stringify((tk && tk.f) || {})); delete begForm[k].foto; }
  begForm[k][t.getAttribute("data-bf")] = t.value; begFormMerken();
});

/* ---------- Start ---------- */
$("menu").onclick = function () { schublade(true); };
$("schleier").onclick = function () { schublade(false); };
$("neu").onclick = function () { if (!online && !VORSCHAU) return toast("Kein Netz."); toast("Prüfe jetzt alle Monteure … das dauert etwa eine halbe Minute.", 2500); laden(true); };
window.addEventListener("hashchange", function () { if (!VORSCHAU) return; var w = wer; if (ausHash()) { if (w !== wer) { offen = {}; laden(); } schublade(false); render(); } });
// Zurück-Taste und Wischgeste am Handy: vom Bereich zurück zu „Mein Tag“, aus der Begehung zurück zur Liste
window.addEventListener("popstate", function (ev) { if (VORSCHAU) return; var st = ev.state || {}; if (!$("dlg").hidden) zu(); bereich = st.b || "tag"; begAktiv = st.beg || null; begSetzen = null; schublade(false); render(); });
// Wurde während des Tippens in einem Feld nicht neu gezeichnet (sonst ginge die Tastatur zu), holt die App das beim Verlassen des Feldes nach
document.addEventListener("focusout", function () { if (render.offen) setTimeout(function () { if (render.offen) render(); }, 40); });
ausHash();
try { Object.keys(sichten).forEach(function (k) { merkeNeu(sichten[k]); }); } catch (e) {} // Prüfung 27.11.2026, Fund 35: Eine abgelegte Sicht in unerwarteter Form darf den Start nicht abbrechen
render();
// Der erste Abruf wartet nicht auf den Gerätespeicher (Nachprüfung 27.11.2026: hing der Speicher, blieb die App bei „Lädt …“ und fragte den Server nie).
// Die Warteliste kommt nach, sobald der Speicher antwortet. Antwortet er gar nicht, versucht es die App alle 20 Sekunden wieder.
function warteliste() { return qLaden().then(function () { if (Q.length) { render(); qFlush(); } }); }
if (VORSCHAU) { if (!sichten[wer]) laden(); }
else { laden(false, !!sichten[wer]); warteliste(); }
// Regelmäßig nachsehen, ob etwas Neues da ist (alle 5 Minuten, Vorschau: alle 7 Sekunden). Wartende Eingaben alle 20 Sekunden noch einmal versuchen.
// Prüfung 27.11.2026, Fund 01: Die Abfrage hängt nicht mehr an einer leeren Liste. Hing eine Eingabe, kam sonst gar nichts Neues mehr an. Was wartet, bleibt markiert,
// und eine ältere Sicht überschreibt keine neuere (nimmSicht).
// Fund 10: Sie läuft auch, wenn die App im Hintergrund liegt, sofern Mitteilungen erlaubt sind. Sonst erfuhr die App im Hintergrund nichts Neues, und „Neu für dich“
// konnte sich am PC nie als Mitteilung melden (melde() meldet nur im Hintergrund).
function mitteilungenAn() { try { return !VORSCHAU && ("Notification" in window) && Notification.permission === "granted"; } catch (e) { return false; } }
function nachsehen() { if (document.visibilityState !== "hidden" || mitteilungenAn()) laden(false, true); }
setInterval(nachsehen, VORSCHAU ? 7000 : 300000);
setInterval(function () { if (document.visibilityState === "hidden") return; if (!VORSCHAU && !qGeladen) warteliste(); else if (Q.length || sichtOffen.length) qFlush(); }, VORSCHAU ? 4000 : 20000);
document.addEventListener("visibilitychange", function () { if (VORSCHAU || document.visibilityState !== "visible") return; qFlush(); if (Date.now() - geladenUm > 60000) laden(false, true); });
window.addEventListener("online", function () { if (VORSCHAU) return; netz(true); render(); qFlush(); laden(false, true); });
window.addEventListener("offline", function () { if (VORSCHAU) return; netz(false); render(); });
/* 30.11.2026: Nach einem Update lief im offenen Fenster die alte App weiter, bis man es schloss (um 15:04 Uhr öffnete deshalb noch die alte Fassung einen neuen Chat statt des
   Generalchats). Jetzt: Mit jedem Nachsehen (alle 5 Minuten) fragt die Seite nach einem neuen Service Worker. Übernimmt ein neuer, lädt sie sich einmal selbst neu, sobald gerade
   kein Dialog offen ist, niemand tippt, keine Begehung läuft und nichts gesendet wird. Eingaben gehen dabei nicht verloren: Die Warteliste liegt im Gerät. */
var swReg = null, swNeu = false;
function swPruefen() { try { if (swReg && swReg.update) swReg.update().catch(function () {}); } catch (e) {} }
function neuLadenWennRuhig() {
  if (!swNeu) return;
  var ae = document.activeElement, tippt = !!(ae && (ae.tagName === "TEXTAREA" || ae.tagName === "INPUT"));
  if (!$("dlg").hidden || tippt || begAktiv || qBusy || Q.length) return void setTimeout(neuLadenWennRuhig, 20000);
  if (window.__AP_NEU_LADEN__) return window.__AP_NEU_LADEN__(); // nur im Test
  location.reload();
}
if (!VORSCHAU && "serviceWorker" in navigator) {
  try {
    var swHatte = !!navigator.serviceWorker.controller; // beim allerersten Start übernimmt der Service Worker auch: Das ist kein Update
    navigator.serviceWorker.register("sw.js", { scope: "./" }).then(function (r) { swReg = r; }).catch(function () {});
    navigator.serviceWorker.addEventListener("controllerchange", function () { if (swHatte) { swNeu = true; neuLadenWennRuhig(); } swHatte = true; });
    setInterval(swPruefen, 300000);
    document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") swPruefen(); });
  } catch (e) {}
}
