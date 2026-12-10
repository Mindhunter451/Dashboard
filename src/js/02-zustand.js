/* Zustand: Datenmodell mit Seiten und Widgets, Umzug vom alten Format, Speichern im Browser
 *
 * state.pages    Seiten in Tab-Reihenfolge: { id, name, tiles, smart, items: [{ w: Widget-ID, s: Breite 1 bis 3 }] }
 *                smart: Karten nach Tageszeit ordnen (die Reihenfolge in items gilt, wenn es aus ist)
 * state.widgets  alle Widgets: { [id]: { type, title, cfg } }. Ein Widget kann auf mehreren Seiten liegen.
 *                Pendeln, Wetter und Urlaub gibt es genau einmal (ID = Typ), den Rest beliebig oft.
 * state.page     zuletzt geöffnete Seite
 * state.meta     wann zuletzt geändert und gesichert wurde (für die Erinnerung ans Sichern), zuletzt gesehene Version
 * state.flex     alte Gleitzeit-Daten (Widget gibt es seit 2.3 nicht mehr, die Daten bleiben für die Sicherung)
 * state.pomo     erledigte Pomodoro-Runden pro Tag
 * state.bdays    Geburtstage: { list: [{ id, name, m, d, y }] }, y fehlt, wenn das Jahr unbekannt ist
 * state.waste    Müllabfuhr: { bins: [{ id, name, color, dates[], every, start }], file: { name, at } }
 * state.tv       eigene Sender pro Spiel oder Rennwochenende: { ov: { 'fb:bl1:12345': ['sky', 'rtl'], 'f1:2026:vegas': { race: ['sky'] } } }
 */
/* Längste Notiz in Zeichen, rund 25 Seiten Text */
const NOTE_MAX = 50000;
const KIND_NAME = { day: 'Arbeitstag', workweek: 'Arbeitswoche', month: 'Monat', year: 'Jahr', range: 'Zeitraum' };
/* Kacheln oben. Die Reihenfolge steht in ui.order, Countdowns stehen dort als „cd:ID“ mittendrin. */
const TILES = { fa: 'Feierabend', we: 'Wochenende', ft: 'Nächster Feiertag', ur: 'Nächster Urlaub', cal: 'Nächster Termin', sun: 'Sonne' };
const TILE_ON = { fa: true, we: true, ft: true, ur: true, cal: false, sun: false };
/* Kopf: Stil der Uhr samt Standard-Schriftstärke */
const HEAD_STYLES = { classic: ['Klassisch', 220], giant: ['Riesig', 200], compact: ['Kompakt', 330], center: ['Zentriert', 240] };
/* Spiegel: Bausteine und Bereiche */
const MB = { clock: 'Uhr und Datum', now: 'Jetzt wichtig', eve: 'Morgen-Vorschau', notes: 'Hinweise', wx: 'Wetter', cm: 'Pendeln', cal: 'Termine', dep: 'Abfahrten', lines: 'Kurzzeilen', cd: 'Kacheln und Countdowns', rot: 'Wechselplatz' };
const MB_SUB = { now: 'Das Dringendste, morgens anders als abends', notes: 'Warnungen, Geburtstage, Müllabfuhr', wx: 'Jetzt und die nächsten Stunden', cm: 'Fahrzeit, Ankunft und was bremst', eve: 'Ab abends: was morgen ansteht', cal: 'Heute und morgen', lines: 'Feste Zeilen aus deinen Widgets', dep: 'Deine erste Haltestelle', cd: 'Wie oben, in derselben Reihenfolge', rot: 'Blättert alle 15 Sekunden weiter' };
const MZ = { top: 'Oben Mitte', tl: 'Oben links', tr: 'Oben rechts', mid: 'Mitte', bl: 'Unten links', br: 'Unten rechts', bottom: 'Unten Mitte' };
const M_PRESETS = {
  classic: { name: 'Klassisch', blocks: [['clock', 'tl', 1], ['now', 'tl', 1], ['eve', 'tl', 1], ['notes', 'tl', 0], ['wx', 'tr', 1], ['cm', 'tr', 1], ['cal', 'bl', 1], ['dep', 'br', 1], ['lines', 'br', 1], ['cd', 'br', 0], ['rot', 'bottom', 1]] },
  center: { name: 'Zentriert', blocks: [['clock', 'top', 1], ['wx', 'top', 1], ['now', 'top', 1], ['notes', 'top', 0], ['cal', 'bl', 1], ['lines', 'bl', 1], ['dep', 'br', 1], ['cm', 'br', 1], ['eve', 'br', 1], ['cd', 'bottom', 0], ['rot', 'bottom', 1]] },
  calm: { name: 'Ruhig', blocks: [['clock', 'mid', 1], ['wx', 'mid', 1], ['now', 'mid', 1], ['notes', 'mid', 0], ['eve', 'mid', 1], ['cal', 'bl', 0], ['lines', 'bl', 0], ['dep', 'br', 0], ['cm', 'br', 0], ['cd', 'bottom', 0], ['rot', 'bottom', 1]] }
};
const mPresetBlocks = k => M_PRESETS[k].blocks.map(([b, z, on]) => ({ k: b, z, on: !!on }));
/* Widgets, die im Spiegel als Kurzzeile taugen, und wie sie ohne eigene Wahl starten. Pomodoro und Schnellzugriff sind nur Knöpfe. */
const ML_TYPES = ['tasks', 'progress', 'vacation', 'learn', 'habits', 'football', 'f1', 'fuel', 'notes'];
const ML_DEF = { tasks: 'fix', progress: 'fix', vacation: 'fix', learn: 'rot', habits: 'rot', football: 'rot', f1: 'rot', fuel: 'rot', notes: 'off' };
const ML_MODES = { off: 'Aus', fix: 'Fest', rot: 'Wechsel' };
const SIZES = { s: 320, m: 380, l: 470 };
const DENSITY = { tight: 'Dicht', normal: 'Normal', airy: 'Luftig' };

/* Widget-Typen. multi: kann es mehrfach geben, jede Kopie hat eigene Daten. w: Standardbreite in Spalten */
const TYPES = {
  now:      { name: 'Jetzt wichtig', multi: false, w: 2, cat: 'day', since: '2.6', desc: 'Das Wichtigste aus allen Widgets auf einen Blick, je nach Tageszeit: Warnungen, Termine, Abfahrten, Müll und mehr. Dazu ein Feld zum schnellen Notieren.' },
  tasks:    { name: 'Aufgaben', multi: true, w: 1, cat: 'day', desc: 'Deine Todoist-Projekte zum Abhaken. Pro Widget legst du fest, welche Projekte es zeigt.' },
  progress: { name: 'Fortschritt', multi: true, w: 1, cat: 'plan', desc: 'Balken für Arbeitstag, Arbeitswoche, Monat, Jahr oder eigene Zeiträume.' },
  vacation: { name: 'Urlaub', multi: false, w: 1, cat: 'plan', desc: 'Resturlaub, geplante und genommene Tage, mit Feiertagen und halben Tagen.' },
  commute:  { name: 'Pendeln', multi: false, w: 1, cat: 'go', desc: 'Mit dem Auto Fahrzeit, Staus und Baustellen, mit Öffis deine nächsten Verbindungen von Tür zu Tür.' },
  weather:  { name: 'Wetter', multi: false, w: 2, cat: 'go', desc: 'Wetter jetzt, Regen der nächsten 2 Stunden, Stundenleiste und Regenradar.' },
  planet:   { name: 'Wetterplanet', multi: true, w: 1, cat: 'go', since: '3.12', desc: 'Ein kleiner Planet mit Häuschen und See, der dein Wetter live nachspielt: Sonne und Mond zur echten Uhrzeit, Wolken, Regen, Schnee und Gewitter, nachts Sterne und Licht im Fenster. Zum Drehen ziehen.' },
  links:    { name: 'Schnellzugriff', multi: true, w: 1, cat: 'day', desc: 'Deine wichtigsten Seiten als Kacheln, zum Beispiel Webmail oder Ticketsystem.' },
  notes:    { name: 'Notizen', multi: true, w: 1, cat: 'day', desc: 'Ein Notizzettel mit Markdown wie in Obsidian: Überschriften, Listen, Aufgaben zum Abhaken und Links, gespeichert beim Tippen.' },
  pomodoro: { name: 'Pomodoro', multi: false, w: 1, cat: 'plan', since: '2.1', desc: 'Fokus-Timer mit Pausen, Ton am Ende, Aufgabe aus Todoist und deinen Runden von heute.' },
  habits:   { name: 'Gewohnheiten', multi: true, w: 1, cat: 'plan', since: '2.1', desc: 'Tracker für Sport, Lernen und Co. mit Rhythmus, Serie und Verlauf zum Nachtragen.' },
  learn:    { name: 'Lernfortschritt', multi: true, w: 1, cat: 'plan', since: '2.1', desc: 'Countdown zur Prüfung mit Themenliste, Fortschritt und ob dein Tempo reicht.' },
  football: { name: 'Fußball', multi: true, w: 1, cat: 'fun', since: '2.2', desc: 'Eine Liga mit deinem Verein: nächstes Spiel und wo es läuft, Form, Live-Stand, Spieltag, Tabelle und Torjäger. Vereine antippen für mehr.' },
  f1:       { name: 'Formel 1', multi: false, w: 1, cat: 'fun', since: '2.2', desc: 'Nächstes Rennen mit allen Sessions und wo sie laufen, auch gratis in Österreich und der Schweiz, dazu WM-Stand und letztes Ergebnis. Fahrer und Teams antippen für mehr.' },
  f1an:     { name: 'F1 Rennanalyse', multi: false, w: 2, cat: 'fun', since: '3.7', desc: 'Das letzte Rennen zum Nachschauen: alle Fahrer als Punkte auf der Streckenkarte im Zeitraffer, dazu Positionsverlauf, Reifen und Boxenstopps. Gibt es etwa 30 Minuten nach dem Ziel.' },
  fuel:     { name: 'Spritpreise', multi: false, w: 1, cat: 'go', since: '2.2', desc: 'Günstige Tankstellen auf deiner Pendelstrecke, rund um Zuhause, an einem Ort deiner Wahl oder da, wo du gerade bist.' },
  cal:      { name: 'Kalender', multi: false, w: 1, cat: 'plan', since: '2.3', desc: 'Deine nächsten Termine aus iCloud, Google, Outlook oder jedem Kalender mit ICS-Link, nach Tagen sortiert, mit Farbe pro Kalender.' },
  dep:      { name: 'Abfahrten', multi: true, w: 1, cat: 'go', since: '2.4', desc: 'Live-Abfahrten an deiner Haltestelle mit Verspätungen, Ausfällen und wann du loslaufen musst. Bus, Bahn, U-Bahn und Fähre.' },
  bday:     { name: 'Geburtstage', multi: false, w: 1, cat: 'plan', since: '2.4', desc: 'Die nächsten Geburtstage mit Alter und Countdown. Aus deinen iPhone-Kontakten übernommen oder selbst eingetragen.' },
  waste:    { name: 'Müllabfuhr', multi: false, w: 1, cat: 'day', since: '2.4', desc: 'Welche Tonne wann rausmuss, mit Erinnerung am Vorabend. Termine aus der Datei deines Entsorgers oder als eigener Rhythmus.' }
};
const SOON = [];
/* Register in der Galerie */
const CATS = { day: 'Alltag', plan: 'Planung', go: 'Unterwegs', fun: 'Freizeit' };
const FB_LEAGUES = { bl1: '1. Bundesliga', bl2: '2. Bundesliga', bl3: '3. Liga' };
/* Sender für Fußball und Formel 1 (Namen, Regeln und Links stehen in 33-sender.js). Eigene Änderungen pro Spiel oder Rennen höchstens TV_OV_MAX. */
const FB_TV_CH = ['sky', 'dazn', 'magenta', 'rtl', 'sat1', 'ard'];
const F1_TV_CH = ['sky', 'rtl', 'orf', 'servus', 'srf'];
const F1_TV_KINDS = { fp: 'Training', sq: 'Sprint-Quali', sprint: 'Sprint', quali: 'Qualifying', race: 'Rennen' };
const TV_OV_MAX = 300;
/* Verkehrsmittel im Abfahrten-Widget */
const DP_CATS = { s: 'S-Bahn', u: 'U-Bahn', bus: 'Bus', tram: 'Straßenbahn', ferry: 'Fähre', re: 'Regionalzug', fv: 'Fernzug' };
const svgIco = p => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const TICON = {
  now: svgIco('<path d="M13.2 2.8L5.4 13.2h5.9l-1 8 7.9-10.6h-6z"/>'),
  tasks: svgIco('<rect x="4" y="4" width="16" height="16" rx="3.5"/><path d="M8.2 12.3l2.6 2.6 5-5.4"/>'),
  progress: svgIco('<rect x="3.5" y="5.5" width="17" height="4.5" rx="2.25"/><rect x="3.5" y="14" width="17" height="4.5" rx="2.25"/><path d="M6 7.75h7M6 16.25h10"/>'),
  vacation: svgIco('<circle cx="12" cy="10" r="3.6"/><path d="M12 3v1.4M5 10H3.6M20.4 10H19M7 5l1 1M17 5l-1 1M3 18.5c3-2 6-2 9 0s6 2 9 0"/>'),
  commute: svgIco('<path d="M5 17h14v-4.6l-2.1-5H7.1L5 12.4z"/><path d="M5 12.4h14M6.6 17v2.2M17.4 17v2.2"/><circle cx="8.2" cy="14.7" r=".6"/><circle cx="15.8" cy="14.7" r=".6"/>'),
  weather: svgIco('<circle cx="9" cy="8" r="3"/><path d="M9 2.6v1M3.6 8h1M5.2 4.2l.7.7M12.8 4.2l-.7.7"/><path d="M7.5 19.5h9.5a3.4 3.4 0 0 0 .3-6.8 4.8 4.8 0 0 0-9.1-.6 3.7 3.7 0 0 0-.7 7.4z"/>'),
  planet: svgIco('<circle cx="11" cy="13" r="7"/><path d="M4.4 11.4c2.2 1.3 5 1.9 8.1 1.4 2.2-.4 4-1.2 5.2-2.3M6.3 18c2.3-.6 4.7-2.1 6.2-4.3"/><circle cx="19" cy="4.8" r="1.8"/>'),
  links: svgIco('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'),
  notes: svgIco('<path d="M6 3.5h8.5L18.5 7.5v13H6z"/><path d="M14.5 3.5v4h4M9 12h6M9 16h6"/>'),
  pomodoro: svgIco('<circle cx="12" cy="13" r="7.5"/><path d="M12 9.2V13l2.6 1.8M10 2.6h4"/>'),
  habits: svgIco('<path d="M12 21c-3.8 0-6.5-2.6-6.5-6 0-3.6 3-5.4 3.8-9 2.7 1.7 3.4 4 3.2 6 1-.6 1.8-1.7 2-3 1.7 1.6 2.9 3.6 2.9 6 0 3.4-2.6 6-5.4 6z"/>'),
  learn: svgIco('<path d="M2.5 9.5L12 5l9.5 4.5L12 14z"/><path d="M6.5 11.6v4c1.5 1.6 3.4 2.4 5.5 2.4s4-.8 5.5-2.4v-4"/>'),
  football: svgIco('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.6l3.7 2.7-1.4 4.4H9.7l-1.4-4.4z"/>'),
  f1: svgIco('<path d="M5 21V4"/><path d="M5 4.6c4-2 6 2 10 0s4 0 4 0v8.6s-1-2-4 0-6-2-10 0"/>'),
  f1an: svgIco('<path d="M6.5 18.5c-2.2 0-3.5-1.6-3.5-3.4 0-2.6 2.4-3.3 4.4-3.6 2.6-.4 3.1-1.6 3.1-3.1C10.5 6.2 12 4.5 14.6 4.5c2.9 0 4.4 1.9 4.4 4.2 0 3.7-3.2 4.6-3.2 6.6 0 1.6 1.2 2 2.2 2.4"/><circle cx="6.5" cy="18.5" r="1.6" fill="currentColor"/><circle cx="14.6" cy="4.5" r="1.6" fill="currentColor"/>'),
  fuel: svgIco('<path d="M5 20V5.5A1.5 1.5 0 0 1 6.5 4h6A1.5 1.5 0 0 1 14 5.5V20M3.5 20h12M5 10h9"/><path d="M14 8.5l3 2.5v6.5a1.5 1.5 0 0 0 3 0V9l-2.5-2.5"/>'),
  cal: svgIco('<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/><circle cx="8.5" cy="14.5" r=".9" fill="currentColor"/><circle cx="12" cy="14.5" r=".9" fill="currentColor"/>'),
  dep: svgIco('<rect x="5" y="3.5" width="14" height="14" rx="3"/><path d="M5 11h14M9 6.6h6M8.5 17.5l-1.6 3M15.5 17.5l1.6 3"/><circle cx="8.7" cy="14.2" r=".8" fill="currentColor"/><circle cx="15.3" cy="14.2" r=".8" fill="currentColor"/>'),
  bday: svgIco('<path d="M4.5 20.5h15v-7a2 2 0 0 0-2-2h-11a2 2 0 0 0-2 2z"/><path d="M4.5 15.6c1.3 1 2.5 1 3.75 0s2.5-1 3.75 0 2.5 1 3.75 0 2.5-1 3.75 0M12 11.5V8.4"/><path d="M12 3.5c.9 1 1.3 1.8 1.3 2.5a1.3 1.3 0 0 1-2.6 0c0-.7.4-1.5 1.3-2.5z"/>'),
  waste: svgIco('<path d="M4 6.5h16M9.5 6.5V4h5v2.5M6 6.5l1.2 14h9.6L18 6.5"/><path d="M10 10.5v6.5M14 10.5v6.5"/>')
};

const DEF_WIDGETS_V1 = [['tasks', 1], ['commute', 1], ['weather', 2], ['progress', 1], ['vacation', 1], ['links', 1], ['notes', 1]];
const DEF_BARS = () => [
  { id: 'b1', kind: 'day', name: 'Arbeitstag', start: '07:30', end: '16:00', days: [1, 2, 3, 4, 5], example: true },
  { id: 'b2', kind: 'workweek', name: 'Arbeitswoche', start: '07:30', end: '16:00', days: [1, 2, 3, 4, 5], example: true },
  { id: 'b3', kind: 'month', name: 'Monat' },
  { id: 'b4', kind: 'year', name: 'Jahr' },
  { id: 'b5', kind: 'range', name: 'Ausbildung', from: '2024-08-01', to: '2027-07-31', example: true }
];
const DEF_UI = () => ({
  greet: 'Moin Jere', theme: 'auto', dark: 'graphite', accent: 'amber', accentHex: '#E8A126', size: 'm', density: 'normal', radius: 18,
  seconds: true, region: 'HH', sky: true,
  tiles: { ...TILE_ON }, countdowns: [], order: Object.keys(TILES),
  head: { style: 'classic', size: 100, weight: 220, date: true, kw: true, greet: true },
  mirror: { v: 2, preset: 'classic', blocks: mPresetBlocks('classic'), lines: null, wxh: true, eve: '20:00', size: 100, secs: false, shift: true, dim: { on: false, from: '22:00', to: '06:00', lvl: 40 } },
  start: { mode: 'last', page: '', work: '', free: '' }
});
/* Ausgangslage im alten Format (Version 1). Neue Nutzer laufen durch denselben Umzug wie alte Daten. */
const v1Defaults = () => ({
  v: 1, edited: false,
  vacation: { allowance: 30, carry: 0, year: new Date().getFullYear(), allowanceExample: true, halfXmas: true, entries: [{ id: 'ex1', from: '2026-10-19', to: '2026-10-23', label: 'Herbsturlaub', example: true }] },
  ui: {}, notes: '', links: [], bars: DEF_BARS(), loc: { mode: 'auto' }, commute: { home: null, work: null }
});

function normPlace(p) {
  if (!p || typeof p.text !== 'string' || !p.text.trim()) return null;
  const ok = v => v !== null && v !== undefined && v !== '' && Number.isFinite(+v);
  return { text: p.text.trim(), label: String(p.label || ''), lat: ok(p.lat) ? +p.lat : null, lon: ok(p.lon) ? +p.lon : null };
}
/* Orte unterwegs fürs Streckenband, in Fahrtrichtung zur Arbeit. lat/lon/ext nur, wenn die Kartensuche sie gebraucht hat,
 * nf: die Kartensuche kennt den Ort nicht (dann wird nicht ständig neu gesucht) */
function normVia(list) {
  const ok = v => v !== null && v !== undefined && v !== '' && Number.isFinite(+v), seen = new Set();
  return (Array.isArray(list) ? list : []).filter(x => x && typeof x.text === 'string' && x.text.trim()).map(x => {
    const o = { text: x.text.trim().replace(/\s+/g, ' ').slice(0, 60) };
    if (ok(x.lat) && ok(x.lon)) { o.lat = +x.lat; o.lon = +x.lon; }
    if (o.lat !== undefined && Array.isArray(x.ext) && x.ext.length === 4 && x.ext.every(ok)) o.ext = x.ext.map(Number);
    if (x.nf === true && o.lat === undefined) o.nf = true;
    return o;
  }).filter(o => { const k = o.text.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 8);
}
function safeUrl(u) {
  let s = String(u || '').trim();
  if (!s) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = 'https://' + s;
  try { const x = new URL(s); return /^https?:$/.test(x.protocol) && x.hostname ? x.href : null; } catch { return null; }
}
function normProjects(list) {
  const out = [], seen = new Set();
  for (const p of Array.isArray(list) ? list : []) {
    const n = String(p || '').trim().slice(0, 40);
    if (n && !seen.has(n.toLowerCase())) { seen.add(n.toLowerCase()); out.push(n); }
  }
  return out.length ? out.slice(0, 4) : ['Arbeit', 'Privat'];
}
function normBars(list) {
  return (Array.isArray(list) ? list : []).filter(b => b && KIND_NAME[b.kind]).slice(0, 12).map(b => {
    const o = { id: String(b.id || uid()).slice(0, 20), kind: b.kind, name: String(b.name || KIND_NAME[b.kind]).slice(0, 40) };
    if (b.example) o.example = true;
    if (b.kind === 'day' || b.kind === 'workweek') {
      o.start = validHm(b.start) ? b.start : '08:00';
      o.end = validHm(b.end) ? b.end : '16:30';
      o.days = Array.isArray(b.days) ? [...new Set(b.days.map(Number).filter(x => x >= 0 && x <= 6))] : [1, 2, 3, 4, 5];
    }
    if (b.kind === 'range') { o.from = validYmd(b.from) ? b.from : ''; o.to = validYmd(b.to) ? b.to : ''; }
    return o;
  });
}
const normLinks = list => (Array.isArray(list) ? list : [])
  .map(l => l && { id: String(l.id || uid()).slice(0, 20), name: String(l.name || '').slice(0, 30), url: safeUrl(l.url) })
  .filter(l => l && l.url).slice(0, 40);
const intIn = (x, lo, hi, d) => x !== null && x !== '' && Number.isFinite(+x) && +x >= lo && +x <= hi ? Math.round(+x) : d;
const normDays = (list, d) => Array.isArray(list) ? [...new Set(list.map(Number).filter(x => Number.isInteger(x) && x >= 0 && x <= 6))] : d;
const HB_RHYTHM = ['daily', 'workdays', 'weekly'];
/* Reiseziel eines Urlaubs für den Wetterplanet (seit 3.13): nur mit gültigen Koordinaten */
function normVacPlace(e) {
  const P = e.place;
  if (P && typeof P === 'object' && Number.isFinite(+P.lat) && Number.isFinite(+P.lon) && Math.abs(+P.lat) <= 90 && Math.abs(+P.lon) <= 180) {
    e.place = { q: String(P.q || P.name || '').slice(0, 60), name: String(P.name || P.q || 'Reiseziel').slice(0, 60), admin: String(P.admin || '').slice(0, 60), country: String(P.country || '').slice(0, 60), lat: +P.lat, lon: +P.lon };
  } else delete e.place;
  return e;
}
const normHabits = list => (Array.isArray(list) ? list : []).filter(h => h && String(h.name || '').trim()).slice(0, 20).map(h => ({
  id: String(h.id || uid()).slice(0, 20),
  name: String(h.name).trim().slice(0, 40),
  rhythm: HB_RHYTHM.includes(h.rhythm) ? h.rhythm : 'daily',
  n: intIn(h.n, 1, 7, 3),
  log: [...new Set((Array.isArray(h.log) ? h.log : []).filter(validYmd))].sort().slice(-800)
}));
const normTopics = list => (Array.isArray(list) ? list : []).filter(t => t && String(t.name || '').trim()).slice(0, 300)
  .map(t => ({ id: String(t.id || uid()).slice(0, 20), name: String(t.name).trim().slice(0, 80), done: validYmd(t.done) ? t.done : null }));
function normFlexDays(o) {
  const out = {};
  if (!o || typeof o !== 'object') return out;
  for (const k of Object.keys(o).filter(validYmd).sort().slice(-800)) {
    const d = o[k];
    if (!d || typeof d !== 'object') continue;
    const e = { in: validHm(d.in) ? d.in : '', out: validHm(d.out) ? d.out : '', pause: intIn(d.pause, 0, 600, 0), kind: ['school', 'sick', 'flexday'].includes(d.kind) ? d.kind : '' };
    if (!e.in) { e.out = ''; e.pause = 0; }
    if (e.in || e.kind) out[k] = e;
  }
  return out;
}
/* Einstellungen des früheren Gleitzeit-Widgets aufheben, damit nichts verloren geht */
function flexCfgKeep(s) {
  const w = s.widgets && s.widgets.flex && s.widgets.flex.type === 'flex' ? s.widgets.flex.cfg : s.flex && s.flex.cfg;
  if (!w || typeof w !== 'object') return null;
  const out = {};
  for (const k of ['soll', 'carry']) if (Number.isFinite(+w[k])) out[k] = Math.round(+w[k]);
  if (Array.isArray(w.days)) out.days = normDays(w.days, []);
  if (validYmd(w.from)) out.from = w.from;
  if (w.autoBreak === false) out.autoBreak = false;
  return Object.keys(out).length ? out : null;
}
function normPomoLog(o) {
  const out = {};
  if (!o || typeof o !== 'object') return out;
  for (const k of Object.keys(o).filter(validYmd).sort().slice(-120)) {
    const d = o[k] || {};
    out[k] = { n: intIn(d.n, 0, 60, 0), min: intIn(d.min, 0, 1440, 0) };
  }
  return out;
}
const strIn = (x, n) => typeof x === 'string' ? x.trim().slice(0, n) : '';
function normStop(p) {
  if (!p || typeof p !== 'object' || typeof p.id !== 'string' || !p.id.trim()) return null;
  const ok = v => v !== null && v !== undefined && v !== '' && Number.isFinite(+v);
  return { id: p.id.trim().slice(0, 200), name: strIn(p.name, 60) || 'Haltestelle', lat: ok(p.lat) ? +p.lat : null, lon: ok(p.lon) ? +p.lon : null };
}
const normCats = list => { const a = (Array.isArray(list) ? list : []).filter(k => DP_CATS[k]); return a.length ? [...new Set(a)] : Object.keys(DP_CATS); };
/* Geburtstage: Monat und Tag müssen ein echtes Datum ergeben (29.2. ist erlaubt), das Jahr ist freiwillig */
function normBdays(o) {
  const list = o && Array.isArray(o.list) ? o.list : [];
  const out = [], seen = new Set();
  for (const b of list) {
    if (out.length >= 600 || !b || typeof b !== 'object') continue;
    const name = strIn(b.name, 60), m = intIn(b.m, 1, 12, 0), d = intIn(b.d, 1, 31, 0);
    if (!name || !m || !d || d > [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1]) continue;
    const y = intIn(b.y, 1880, 2200, null), key = `${name.toLowerCase()}|${m}|${d}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ id: String(b.id || uid()).replace(/[^a-z0-9]/gi, '').slice(0, 16) || uid(), name, m, d, y: y && !(m === 2 && d === 29 && !leapYear(y)) ? y : null });
  }
  return { list: out };
}
const leapYear = y => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
/* Müllabfuhr: pro Tonne Termine aus einer Datei und/oder ein fester Rhythmus in Wochen ab einem Starttermin */
const WS_COLORS = ['#6B7280', '#8B5E34', '#2B6CC4', '#E2B007', '#2F8458', '#8A5CD8', '#C2410C', '#1A9AA0'];
function normWaste(o) {
  o = o && typeof o === 'object' ? o : {};
  const bins = (Array.isArray(o.bins) ? o.bins : []).filter(b => b && strIn(b.name, 40)).slice(0, 12).map((b, i) => ({
    id: String(b.id || uid()).replace(/[^a-z0-9]/gi, '').slice(0, 16) || uid(),
    name: strIn(b.name, 40),
    color: /^#[0-9a-f]{6}$/i.test(b.color) ? b.color : WS_COLORS[i % WS_COLORS.length],
    dates: [...new Set((Array.isArray(b.dates) ? b.dates : []).filter(validYmd))].sort().slice(-500),
    every: [1, 2, 3, 4].includes(+b.every) && validYmd(b.start) ? +b.every : 0,
    start: [1, 2, 3, 4].includes(+b.every) && validYmd(b.start) ? b.start : ''
  }));
  const f = o.file && typeof o.file === 'object' && strIn(o.file.name, 80) ? { name: strIn(o.file.name, 80), at: isoOrNull(o.file.at) } : null;
  return { bins, file: f };
}
/* Spritpreise: eigener Ort gesucht (fixed), derselbe wie beim Wetter (wx) oder dein Standort (geo). Das alte „Hier“ wird zum Standort. */
function normFuel(c) {
  const P = c.place && typeof c.place === 'object' ? c.place : null;
  let place = null;
  if (P && P.how === 'fixed' && Number.isFinite(+P.lat) && Number.isFinite(+P.lon) && Math.abs(+P.lat) <= 90 && Math.abs(+P.lon) <= 180) place = { how: 'fixed', name: strIn(P.name, 60) || 'Eigener Ort', lat: +P.lat, lon: +P.lon };
  else if (P && (P.how === 'wx' || P.how === 'geo')) place = { how: P.how };
  let mode = ['route', 'home', 'place'].includes(c.mode) ? c.mode : c.mode === 'here' ? 'place' : 'route';
  if (c.mode === 'here' && !place) place = { how: 'geo' };
  if (mode === 'place' && !place) mode = 'route';
  return { type: ['e5', 'e10', 'diesel'].includes(c.type) ? c.type : 'e5', mode, place, rad: [3, 5, 10, 25].includes(+c.rad) ? +c.rad : 5, sort: c.sort === 'dist' ? 'dist' : 'price' };
}
/* Senderanzeige in Fußball und Formel 1: an, welche Sender, nur Free-TV, auch in der Liste, Livestream-Links.
 * Formel 1 dazu die Sessions und den VPN-Hinweis, Fußball die Konferenzen. Neue Sender sind von selbst an. */
function normTvCfg(t, chs, kinds) {
  t = t && typeof t === 'object' ? t : {};
  const pick = (l, all) => (Array.isArray(l) ? all.filter(x => l.includes(x)) : all.slice());
  const o = { on: t.on !== false, ch: pick(t.ch, chs), free: !!t.free, all: t.all !== false, link: t.link !== false };
  if (kinds) { o.ses = pick(t.ses, Object.keys(kinds)); o.vpn = t.vpn !== false; } else o.conf = t.conf !== false;
  return o;
}
/* Eigene Sender pro Spiel (fb:Liga:Spiel-ID, Liste) oder Rennwochenende (f1:Saison:Strecke, Liste pro Session-Art) */
function normTv(t) {
  const src = t && typeof t === 'object' && t.ov && typeof t.ov === 'object' && !Array.isArray(t.ov) ? t.ov : {};
  const ov = {}, keep = (l, all) => all.filter(c => l.includes(c));
  for (const [k, v] of Object.entries(src).slice(-TV_OV_MAX)) {
    const fb = /^fb:([a-z0-9]{1,6}):\d{1,10}$/.exec(k);
    if (fb && FB_LEAGUES[fb[1]] && Array.isArray(v)) ov[k] = keep(v, FB_TV_CH);
    else if (/^f1:\d{4}:[a-z0-9_]{1,40}$/.test(k) && v && typeof v === 'object' && !Array.isArray(v)) {
      const o = {};
      for (const kk of Object.keys(F1_TV_KINDS)) if (Array.isArray(v[kk])) o[kk] = keep(v[kk], F1_TV_CH);
      if (Object.keys(o).length) ov[k] = o;
    }
  }
  return { ov };
}
function normCfg(type, c) {
  c = c && typeof c === 'object' ? c : {};
  switch (type) {
    case 'now': return { n: [3, 4, 6, 8].includes(+c.n) ? +c.n : 6, cap: c.cap !== false };
    case 'pomodoro': return { focus: intIn(c.focus, 1, 120, 25), short: intIn(c.short, 1, 60, 5), long: intIn(c.long, 1, 90, 15), every: intIn(c.every, 2, 8, 4), sound: c.sound !== false, auto: !!c.auto };
    case 'habits': return { items: normHabits(c.items) };
    case 'learn': return { date: validYmd(c.date) ? c.date : '', time: validHm(c.time) ? c.time : '', start: validYmd(c.start) ? c.start : '', topics: normTopics(c.topics) };
    case 'football': return { league: FB_LEAGUES[c.league] ? c.league : 'bl1', team: intIn(c.team, 1, 1e7, 0), teamName: typeof c.teamName === 'string' ? c.teamName.slice(0, 60) : '', tv: normTvCfg(c.tv, FB_TV_CH) };
    case 'f1': return { fav: typeof c.fav === 'string' ? c.fav.replace(/[^a-z0-9_]/gi, '').slice(0, 40) : '', tv: normTvCfg(c.tv, F1_TV_CH, F1_TV_KINDS) };
    case 'f1an': return { sprint: c.sprint !== false, labels: ['top', 'all', 'none'].includes(c.labels) ? c.labels : 'top' };
    case 'cal': return { days: [7, 14, 30].includes(+c.days) ? +c.days : 14, loc: c.loc !== false };
    case 'dep': return { stop: normStop(c.stop), modes: normCats(c.modes), walk: intIn(c.walk, 0, 60, 0), n: [4, 6, 8, 10].includes(+c.n) ? +c.n : 6, lines: strIn(c.lines, 60), dir: strIn(c.dir, 60) };
    case 'bday': return { n: [4, 6, 8, 12].includes(+c.n) ? +c.n : 6, cal: c.cal !== false };
    case 'waste': return { remind: c.remind !== false, at: validHm(c.at) ? c.at : '18:00' };
    case 'fuel': return normFuel(c);
    case 'tasks': return { projects: normProjects(c.projects) };
    case 'progress': return { bars: normBars(c.bars) };
    case 'weather': return { hours: c.hours !== false, radar: c.radar !== false, compact: c.compact !== false };
    case 'planet': {
      const P = c.place && typeof c.place === 'object' ? c.place : null;
      if (P && P.how === 'fixed' && Number.isFinite(+P.lat) && Number.isFinite(+P.lon) && Math.abs(+P.lat) <= 90 && Math.abs(+P.lon) <= 180) return { place: { how: 'fixed', name: strIn(P.name, 60) || 'Eigener Ort', lat: +P.lat, lon: +P.lon } };
      return { place: P && (P.how === 'home' || P.how === 'work') ? { how: P.how } : null };
    }
    case 'commute': return { compact: c.compact !== false, mode: c.mode === 'pt' ? 'pt' : 'car' };
    case 'links': return { items: normLinks(c.items) };
    case 'notes': return { text: typeof c.text === 'string' ? c.text.slice(0, NOTE_MAX) : '', plain: !!c.plain };
    default: return {};
  }
}

/* Umzug vom alten Format: Die bisherige Ansicht wird zur Seite „Übersicht“, dazu kommen „Arbeit“ und „Privat“. */
function fromV1(s) {
  const u = s.ui && typeof s.ui === 'object' ? s.ui : {};
  const projects = normProjects(u.projects);
  const widgets = {
    tasks: { type: 'tasks', cfg: { projects } },
    progress: { type: 'progress', cfg: { bars: Array.isArray(s.bars) ? s.bars : DEF_BARS() } },
    vacation: { type: 'vacation' },
    commute: { type: 'commute' },
    weather: { type: 'weather', cfg: { hours: u.wxHours !== false, radar: u.wxRadar !== false } },
    links: { type: 'links', cfg: { items: s.links } },
    notes: { type: 'notes', cfg: { text: s.notes } },
    'tasks-arbeit': { type: 'tasks', cfg: { projects: [projects[0]] } },
    'tasks-privat': { type: 'tasks', cfg: { projects: projects.length > 1 ? projects.slice(1) : ['Privat'] } },
    'notes-arbeit': { type: 'notes', title: 'Notizen Arbeit', cfg: { text: '' } }
  };
  const seen = new Set(), home = [];
  for (const w of Array.isArray(u.widgets) ? u.widgets : []) {
    if (!w || !TYPES[w.id] || seen.has(w.id)) continue;
    seen.add(w.id);
    if (w.on !== false) home.push({ w: w.id, s: +w.w || 1 });
  }
  for (const [id, sp] of DEF_WIDGETS_V1) if (!seen.has(id)) home.push({ w: id, s: sp });
  const items = list => list.map(([w, sp]) => ({ w, s: sp }));
  return {
    v: 2, edited: !!s.edited, vacation: s.vacation, ui: u, widgets,
    pages: [
      { id: 'home', name: 'Übersicht', tiles: true, items: home },
      { id: 'arbeit', name: 'Arbeit', tiles: true, items: items([['tasks-arbeit', 1], ['commute', 1], ['progress', 1], ['vacation', 1], ['notes-arbeit', 1], ['links', 1]]) },
      { id: 'privat', name: 'Privat', tiles: true, items: items([['tasks-privat', 1], ['weather', 2], ['notes', 1]]) }
    ],
    page: 'home', loc: s.loc, commute: s.commute,
    meta: { changedAt: s.edited ? new Date().toISOString() : null }
  };
}

function normUi(u) {
  const d = DEF_UI();
  if (!u || typeof u !== 'object') return d;
  const t = u.tiles && typeof u.tiles === 'object' ? u.tiles : {};
  const st = u.start && typeof u.start === 'object' ? u.start : {};
  const pid = x => String(x || '').slice(0, 24);
  const cds = (Array.isArray(u.countdowns) ? u.countdowns : []).filter(c => c && validYmd(c.date)).slice(0, 6)
    .map(c => ({ id: String(c.id || '').replace(/[^a-z0-9]/gi, '').slice(0, 16) || uid(), name: String(c.name || 'Countdown').slice(0, 30), date: c.date, time: validHm(c.time) ? c.time : '' }));
  return {
    greet: typeof u.greet === 'string' ? u.greet.slice(0, 40) : d.greet,
    theme: ['auto', 'light', 'dark'].includes(u.theme) ? u.theme : 'auto',
    dark: u.dark === 'oled' ? 'oled' : 'graphite',
    accent: ACCENT_KEYS().includes(u.accent) ? u.accent : 'amber',
    accentHex: okValidHex(u.accentHex) ? u.accentHex.toUpperCase() : d.accentHex,
    size: SIZES[u.size] ? u.size : 'm',
    density: DENSITY[u.density] ? u.density : 'normal',
    radius: Number.isFinite(+u.radius) ? Math.round(okClamp(+u.radius, 4, 28) / 2) * 2 : d.radius,
    seconds: u.seconds !== false,
    sky: u.sky !== false,
    region: REGIONS[u.region] ? u.region : 'HH',
    tiles: Object.fromEntries(Object.keys(TILES).map(k => [k, typeof t[k] === 'boolean' ? t[k] : TILE_ON[k]])),
    countdowns: cds,
    order: normOrder(u.order, cds),
    head: normHead(u.head),
    mirror: normMirror(u.mirror),
    // Dieses Gerät startet im MirrorOS (bleibt beim Sync auf dem Gerät)
    mosBoot: !!u.mosBoot,
    start: { mode: ['last', 'fixed', 'auto'].includes(st.mode) ? st.mode : 'last', page: pid(st.page), work: pid(st.work), free: pid(st.free) }
  };
}
/* Reihenfolge der Kacheln: bekannte Kacheln und vorhandene Countdowns, Fehlendes hinten dran */
function normOrder(list, cds) {
  const ok = new Set([...Object.keys(TILES), ...cds.map(c => 'cd:' + c.id)]), out = [];
  for (const k of Array.isArray(list) ? list : []) if (typeof k === 'string' && ok.has(k) && !out.includes(k)) out.push(k);
  for (const k of ok) if (!out.includes(k)) out.push(k);
  return out;
}
function normHead(h) {
  h = h && typeof h === 'object' ? h : {};
  const style = HEAD_STYLES[h.style] ? h.style : 'classic';
  return {
    style,
    size: Number.isFinite(+h.size) ? Math.round(okClamp(+h.size, 70, 140) / 5) * 5 : 100,
    weight: Number.isFinite(+h.weight) ? Math.round(okClamp(+h.weight, 200, 700) / 10) * 10 : HEAD_STYLES[style][1],
    date: h.date !== false, kw: h.kw !== false, greet: h.greet !== false
  };
}
/* Spiegel. v 2 gibt es seit 3.1 (Jetzt wichtig, Kurzzeilen, Wechselplatz, Morgen-Vorschau).
 * lines: null heißt „wie vorgeschlagen“ (siehe mLines), sonst [{ w: Widget-ID, m: off, fix oder rot }] in deiner Reihenfolge. */
function normMirror(m) {
  m = m && typeof m === 'object' ? m : {};
  let blocks = [];
  const seen = new Set();
  for (const b of Array.isArray(m.blocks) ? m.blocks : []) {
    if (!b || !MB[b.k] || seen.has(b.k)) continue;
    seen.add(b.k);
    blocks.push({ k: b.k, z: MZ[b.z] ? b.z : 'tl', on: b.on !== false });
  }
  const fresh = !blocks.length, up = !fresh && m.v !== 2;
  const preset = M_PRESETS[m.preset] ? m.preset : fresh ? 'classic' : '';
  // Ganz neu oder eine unveränderte Vorlage aus 3.0: die Vorlage in ihrer neuen Fassung
  if (fresh || (up && preset)) blocks = mPresetBlocks(preset);
  else {
    // Eigene Aufteilung: Fehlendes kommt hinter seinen Vorgänger aus „Klassisch“, „Jetzt wichtig“ vor die Hinweise.
    // Beim Umstieg auf 3.1 gleich eingeschaltet, Bausteine aus späteren Versionen ausgeschaltet.
    const cl = mPresetBlocks('classic');
    cl.forEach((b, i) => {
      if (seen.has(b.k)) return;
      const nb = { ...b, on: up && b.on }, notes = blocks.findIndex(y => y.k === 'notes');
      if (b.k === 'now' && notes >= 0) { blocks.splice(notes, 0, { ...nb, z: blocks[notes].z }); return; }
      // Hinter den Vorgänger und in seinen Bereich, denn in einer eigenen Aufteilung kann der Bereich aus „Klassisch“ leer sein
      const prev = cl.slice(0, i).reverse().find(x => blocks.some(y => y.k === x.k)), at = prev ? blocks.findIndex(y => y.k === prev.k) : -1;
      blocks.splice(at >= 0 ? at + 1 : blocks.length, 0, at >= 0 ? { ...nb, z: blocks[at].z } : nb);
    });
  }
  const lines = [], seenW = new Set();
  for (const x of Array.isArray(m.lines) ? m.lines : []) {
    if (!x || typeof x.w !== 'string' || !/^[a-z][a-z0-9-]{0,39}$/.test(x.w) || !ML_MODES[x.m] || seenW.has(x.w)) continue;
    seenW.add(x.w);
    lines.push({ w: x.w, m: x.m });
  }
  const d = m.dim && typeof m.dim === 'object' ? m.dim : {};
  return {
    v: 2,
    // Aufbau: dash zeigt eine Seite des Cockpits in schlicht (MirrorOS), blocks die frei verteilten Bausteine von früher
    layout: m.layout === 'blocks' ? 'blocks' : 'dash',
    page: typeof m.page === 'string' ? m.page.slice(0, 40) : '',
    preset,
    blocks,
    lines: Array.isArray(m.lines) ? lines.slice(0, 40) : null,
    wxh: m.wxh !== false,
    eve: validHm(m.eve) && m.eve >= '12:00' ? m.eve : '20:00',
    size: Number.isFinite(+m.size) ? Math.round(okClamp(+m.size, 70, 140) / 5) * 5 : 100,
    secs: !!m.secs,
    shift: m.shift !== false,
    dim: { on: !!d.on, from: validHm(d.from) ? d.from : '22:00', to: validHm(d.to) ? d.to : '06:00', lvl: Number.isFinite(+d.lvl) ? Math.round(okClamp(+d.lvl, 15, 80) / 5) * 5 : 40 }
  };
}
const isoOrNull = x => typeof x === 'string' && !Number.isNaN(Date.parse(x)) ? x : null;
function normalize(s) {
  if (!s || typeof s !== 'object') s = v1Defaults();
  if (!Array.isArray(s.pages)) s = fromV1(s);
  const d = v1Defaults();
  const v = s.vacation && typeof s.vacation === 'object' ? s.vacation : d.vacation;
  const widgets = {};
  if (s.widgets && typeof s.widgets === 'object') {
    for (const [id, w] of Object.entries(s.widgets)) {
      if (Object.keys(widgets).length >= 60) break;
      if (!/^[a-z][a-z0-9-]{0,39}$/.test(id) || !w || !TYPES[w.type]) continue;
      if (!TYPES[w.type].multi && id !== w.type) continue;
      widgets[id] = { type: w.type, title: typeof w.title === 'string' ? w.title.trim().slice(0, 30) : '', cfg: normCfg(w.type, w.cfg) };
    }
  }
  for (const [t, T] of Object.entries(TYPES)) if (!T.multi && !widgets[t]) widgets[t] = { type: t, title: '', cfg: normCfg(t) };
  const pages = [], pids = new Set();
  for (const p of s.pages) {
    if (!p || typeof p !== 'object' || pages.length >= 12) continue;
    let id = slug(p.id).slice(0, 24) || 'p' + uid();
    while (pids.has(id)) id = 'p' + uid();
    pids.add(id);
    const seen = new Set(), items = [];
    for (const it of Array.isArray(p.items) ? p.items : []) {
      if (!it || !widgets[it.w] || seen.has(it.w)) continue;
      seen.add(it.w);
      items.push({ w: it.w, s: [1, 2, 3].includes(+it.s) ? +it.s : 1 });
    }
    pages.push({ id, name: String(p.name || '').trim().slice(0, 24) || 'Seite', tiles: p.tiles !== false, smart: !!p.smart, items });
  }
  if (!pages.length) pages.push({ id: 'home', name: 'Übersicht', tiles: true, items: [] });
  const m = s.meta && typeof s.meta === 'object' ? s.meta : {};
  return {
    v: 2,
    edited: !!s.edited,
    vacation: {
      allowance: Number.isFinite(+v.allowance) ? +v.allowance : d.vacation.allowance,
      carry: Number.isFinite(+v.carry) ? +v.carry : 0,
      // Für welches Jahr Anspruch und Resturlaub gelten. Ältere Stände kennen das Feld noch nicht, die stammen aus 2026 (seit 3.15).
      year: Number.isInteger(+v.year) && +v.year >= 2000 && +v.year <= 2200 ? +v.year : 2026,
      allowanceExample: v.allowanceExample !== undefined ? !!v.allowanceExample : d.vacation.allowanceExample,
      halfXmas: v.halfXmas !== false,
      entries: Array.isArray(v.entries)
        ? v.entries.filter(e => e && validYmd(e.from) && validYmd(e.to)).map(e => normVacPlace({ ...e, id: String(e.id || uid()), label: String(e.label || ''), half: !!e.half && e.from === e.to }))
        : d.vacation.entries
    },
    ui: normUi(s.ui),
    pages,
    page: pages.some(p => p.id === s.page) ? s.page : pages[0].id,
    widgets,
    loc: s.loc && s.loc.mode === 'fixed' && Number.isFinite(+s.loc.lat) && Number.isFinite(+s.loc.lon) ? { mode: 'fixed', name: String(s.loc.name || 'Ort'), lat: +s.loc.lat, lon: +s.loc.lon } : { mode: 'auto' },
    commute: { home: normPlace(s.commute && s.commute.home), work: normPlace(s.commute && s.commute.work), via: normVia(s.commute && s.commute.via) },
    flex: { days: normFlexDays(s.flex && s.flex.days), cfg: flexCfgKeep(s) },
    pomo: { log: normPomoLog(s.pomo && s.pomo.log) },
    bdays: normBdays(s.bdays),
    waste: normWaste(s.waste),
    tv: normTv(s.tv),
    meta: { since: isoOrNull(m.since) || new Date().toISOString(), backupAt: isoOrNull(m.backupAt), changedAt: isoOrNull(m.changedAt), snooze: isoOrNull(m.snooze), seen: typeof m.seen === 'string' ? m.seen.slice(0, 10) : '' }
  };
}
/* Ausgangslage für neue Nutzer und „Alles zurücksetzen“: die Seiten Heute, Arbeit und Privat (planFresh steht in 48-ordnen.js) */
const DEFAULTS = () => planFresh(normalize(null));

/* Speichern im Browser. Vor dem ersten Umzug aufs neue Format wird der alte Stand extra abgelegt. */
const LS_KEY = 'jere-cockpit-v1', GEO_KEY = 'jere-cockpit-geo', LS_OLD = 'jere-cockpit-v1-vor-seiten';
let lsOk = true;
function lsGet(k) { try { const r = localStorage.getItem(k); return r ? JSON.parse(r) : null; } catch { lsOk = false; return null; } }
function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { lsOk = false; } }
function loadState() {
  const raw = lsGet(LS_KEY);
  const next = normalize(raw);
  if (raw && typeof raw === 'object' && !Array.isArray(raw.pages)) {
    if (!lsGet(LS_OLD)) lsSet(LS_OLD, raw);
    lsSet(LS_KEY, next);
  }
  return next;
}
let state = loadState();

const SYNC_TXT = {
  local: 'Gespeichert in diesem Browser.',
  none: 'Dieser Browser speichert hier nichts, zum Beispiel im privaten Fenster. Änderungen sind nach dem Neuladen weg.',
  cloud: 'Gespeichert in diesem Browser und in deiner Cloud.',
  cloudwait: 'Gespeichert in diesem Browser, der Abgleich mit der Cloud folgt gleich.',
  cloudbusy: 'Gleicht mit der Cloud ab …',
  clouderr: 'Der Abgleich mit der Cloud klappt gerade nicht. Deine Änderungen bleiben in diesem Browser.'
};
function setSync(m) { const el = $('#sync'); el.dataset.mode = m; el.textContent = SYNC_TXT[m]; }
/* Haken für den Abgleich zwischen Geräten (49-sync.js hängt sich hier ein): wird bei jedem Speichern gerufen und sagt, wie die Fußzeile heißen soll */
let syncHook = null, syncMode = () => 'local';
/* Jede Änderung: speichern, merken wann, alles neu zeichnen */
function commit() {
  state.edited = true;
  state.meta.changedAt = new Date().toISOString();
  lsSet(LS_KEY, state);
  if (syncHook) syncHook();
  renderAll();
  setSync(lsOk ? syncMode() : 'none');
}
/* Nur speichern, ohne als Änderung zu zählen (z. B. welche Seite offen ist) */
function persist() { lsSet(LS_KEY, state); if (syncHook) syncHook(); }

/* Toast mit Rückgängig */
let toastTimer = null, undoFn = null;
function toast(msg, undo, opt) {
  $('#toast-msg').textContent = msg;
  undoFn = undo || null;
  $('#toast-undo').hidden = !undo;
  $('#toast-undo').textContent = (opt && opt.label) || 'Rückgängig';
  $('#toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('#toast').hidden = true; undoFn = null; }, (opt && opt.ms) || 6000);
}
$('#toast-undo').addEventListener('click', () => { if (undoFn) undoFn(); undoFn = null; $('#toast').hidden = true; });
