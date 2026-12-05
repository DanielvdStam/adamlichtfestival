/* Lichtfestival wandelgids: Ontdek, Wandel en Logboek.
   Werkt volledig in de browser. Gegevens blijven op het apparaat (zie storage.js en walk-state.js). */
/* global ART, R, POI, INFO, ORPHANS, SRC */
import { GEO } from './geodata.js';
import * as routing from './routing.js';
import { plan, PACES, kmhToMps } from './route-optimizer.js';
import { NAV, hav, lineLen, splitAt, currentManeuver, step, fmtDist, fmtMin } from './navigation.js';
import * as WS from './walk-state.js';
import { createGeo } from './geolocation.js';
import { bestVariant, nearestM } from './fixed-routes.js';
import { createMap, drawPOI, pinIcon, createMe } from './map.js';
import { store, initAccount } from './storage.js';
import { $, esc, icon, announce, offerUndo, initUndo } from './ui.js';

/* ======================================================================
   Basis
   ====================================================================== */
const S = () => store.S;
const save = () => store.save();
const all = () => ART.concat(S().custom.map((c) => ({ ...c, custom: true, l: 'Door jou toegevoegd', p: null })));
const byId = (id) => all().find((a) => a.id === id);
const noOf = (id) => all().findIndex((a) => a.id === id) + 1;
const posOf = (a) => S().pos[a.id] || a.p || null;
/** Kijkplek: waar je naartoe loopt. Een zelf verplaatst werk gebruikt jouw plek; anders het punt op het looppad. */
const visitOf = (id) => S().pos[id] || GEO.visit[id] || byId(id)?.p || null;
const poi = (id) => POI.find((p) => p.id === id);
const phUrl = (v) => (v.startsWith('data:') ? v : '/_blob/' + v);
const ph1 = (id) => (S().photos[id] || [])[0];

const PREF_KEY = 'alf15-prefs';
const prefs = (() => { try { return { pace: 'normaal', dwell: 300, ...JSON.parse(localStorage.getItem(PREF_KEY)) }; } catch { return { pace: 'normaal', dwell: 300 }; } })();
const savePrefs = () => { try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch {} };
const speed = (pace = prefs.pace) => kmhToMps(PACES[pace]?.kmh || 4.5);

let tts = ('speechSynthesis' in window) ? {
  speak: (t) => new Promise((res, rej) => { const u = new SpeechSynthesisUtterance(t); u.lang = 'nl-NL'; u.onend = res; u.onerror = rej; speechSynthesis.cancel(); speechSynthesis.speak(u); }),
  stop: () => speechSynthesis.cancel(),
} : null;
let assets = null, uploading = 0;

/* ======================================================================
   Kaart
   ====================================================================== */
const mapEl = $('map');
const { map, layers } = createMap('lmap', mapEl);
const me = createMe(layers.me);
drawPOI(layers.poi, POI, INFO);
let placing = null; // { kind:'art'|'start'|'end', id?, done:(latlng)=>void }

map.on('click', (e) => {
  if (!placing) return;
  const p = [+e.latlng.lat.toFixed(5), +e.latlng.lng.toFixed(5)], pl = placing;
  placing = null; mapEl.classList.remove('placing');
  pl.done(p);
});
function startPlacing(text, pl) {
  placing = pl; $('placetxt').textContent = text; mapEl.classList.add('placing');
  if (innerWidth < 900) mapEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
}
$('placecancel').onclick = () => { const pl = placing; placing = null; mapEl.classList.remove('placing'); pl && pl.cancel && pl.cancel(); };
$('zin').onclick = () => map.zoomIn();
$('zout').onclick = () => map.zoomOut();
$('zreset').onclick = () => fitCurrent();

routing.setFixedPoints([...Object.values(GEO.visit), ...POI.map((p) => p.p)]);
const routeGeo = (id, rev) => GEO.routes[id + (rev ? '-terug' : '')];
const legsLine = (legs) => legs.flatMap((l) => l.shape);

function fitCurrent() {
  if (tab === 'wandel' && walk && walk.legs.length) return map.fitBounds(L.latLngBounds(legsLine(walk.legs.slice(walk.i))), { padding: [40, 40] });
  if (proposal) return map.fitBounds(L.latLngBounds(legsLine(proposal.legs)), { padding: [30, 30] });
  const r = R.find((x) => x.id === cur), o = origin();
  const g = routeGeo(r ? r.id : 'A');
  const pts = legsLine(g.legs); if (r && o.kind === 'gps') pts.push(o.p);
  map.fitBounds(L.latLngBounds(pts), { padding: [24, 24] });
}

/** Centreer p in het deel van de kaart dat zichtbaar is (boven het kunstwerkpaneel op telefoons). */
let reCenter = null;
function centerOn(p, again) {
  const z = Math.max(map.getZoom(), 16), sh = $('sheet'), m = mapEl.getBoundingClientRect(); let dy = 0, dx = 0;
  if (sh.classList.contains('open') && innerWidth < 900) {
    const top = Math.max(m.top, 0), bot = Math.min(m.bottom, innerHeight - sh.offsetHeight);
    if (bot > top + 40) dy = (top + bot) / 2 - (m.top + m.height / 2);
  } else if (sh.classList.contains('open')) {
    // Desktop: het paneel staat rechts over de kaart.
    const left = m.left, right = Math.min(m.right, sh.getBoundingClientRect().left);
    if (right > left + 80) dx = (left + right) / 2 - (m.left + m.width / 2);
  }
  map.setView(map.unproject(map.project(p, z).subtract([dx, dy]), z), z, { animate: true });
  if (!again) {
    clearTimeout(reCenter && reCenter.t);
    const go = () => { if (!reCenter) return; const q = reCenter.p; clearTimeout(reCenter.t); reCenter = null; removeEventListener('scrollend', go); if (openId) centerOn(q, true); };
    reCenter = { p, t: setTimeout(go, 800) }; addEventListener('scrollend', go, { once: true });
  }
}

/* Pins: in Ontdek gedimd als ze niet op de gekozen route liggen, in Wandel als ze niet in je wandeling zitten. */
function drawPins() {
  layers.pin.clearLayers();
  const A = all(), r = R.find((x) => x.id === cur);
  const inWalk = tab === 'wandel' && walk ? new Set(walk.stops) : null;
  const nextIdStop = walk && WS.nextId(walk);
  const inProp = proposal ? new Set(proposal.stops) : null;
  A.forEach((a, i) => {
    const p = posOf(a); if (!p) return;
    const seen = !!S().seen[a.id];
    const off = inWalk ? !inWalk.has(a.id) : inProp ? !inProp.has(a.id) : r && !r.via.includes(a.id) && !a.custom;
    const color = seen ? '#3c5a5e' : '#ff5c8a';
    const next = !!inWalk && a.id === nextIdStop;
    L.marker(p, { icon: pinIcon({ label: seen ? '✓' : i + 1, color, sel: a.id === openId, seen, next, off: off && !next, photo: ph1(a.id) && phUrl(ph1(a.id)) }),
      title: (i + 1) + '. ' + a.t + (seen ? ' (gezien)' : ''), alt: a.t, riseOnHover: true, zIndexOffset: a.id === openId || next ? 1000 : off ? -500 : 0 })
      .on('click', (e) => { if (placing) return map.fire('click', { latlng: e.latlng }); openSheet(a.id); })
      .addTo(layers.pin);
  });
}

/* Festivalroutes op de kaart: de echte looproutes, de gekozen route het felst. */
function drawRoutes() {
  layers.route.clearLayers();
  if (tab === 'wandel' && walk) return;
  const dim = !!proposal;
  const sel = R.find((r) => r.id === cur), order = [...R.filter((r) => r !== sel), ...(sel ? [sel] : [])];
  for (const r of order) {
    const on = r === sel && !dim, line = legsLine(routeGeo(r.id).legs);
    L.polyline(line, { color: r.c, weight: on ? 9 : 3, opacity: on ? 0.28 : 0.18, interactive: false, lineCap: 'round', lineJoin: 'round' }).addTo(layers.route);
    if (on) L.polyline(line, { color: r.c, weight: 3.5, opacity: 1, dashArray: '10 8', className: 'glow', interactive: false, lineCap: 'round', lineJoin: 'round' }).addTo(layers.route);
  }
  // Aanloop vanaf "Vanaf" naar het eerste werk: stippellijn (de echte looproute volgt bij de start).
  if (sel && !dim) {
    const o = origin(), b = variantFor(sel, o);
    if (b && b.connM > 30) L.polyline([o.p, visitOf(b.stops[0])], { color: '#e8f1ef', weight: 2.5, opacity: 0.9, dashArray: '2 7', interactive: false, lineCap: 'round' }).addTo(layers.route);
    if (o.kind === 'gps') L.circleMarker(o.p, { radius: 8, color: '#0c1416', weight: 3, fillColor: '#63e6d9', fillOpacity: 1, interactive: false }).addTo(layers.route);
  }
}

/* ======================================================================
   Tabs
   ====================================================================== */
let tab = 'ontdek';
function setTab(t, { focus = false } = {}) {
  tab = t; document.body.dataset.tab = t;
  document.querySelectorAll('.tab').forEach((b) => { if (b.dataset.tab === t) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  for (const id of ['ontdek', 'wandel', 'logboek']) $('p-' + id).hidden = id !== t;
  try { history.replaceState(null, '', '#' + t); } catch {}
  requestAnimationFrame(() => map.invalidateSize());
  if (t === 'wandel') { renderWalk(); if (walk && walk.status === 'actief' && !geo.on) geo.granted().then((g) => g && geo.start()); }
  if (t !== 'wandel' && walk == null && geo.on && !locOn) geo.stop();
  drawRoutes(); drawWalkLayer(); drawPins();
  if (t === 'wandel' && walk) setTimeout(() => { if (follow && geo.last) followTo(geo.last.p); else fitCurrent(); }, 60);
  if (t === 'ontdek') setTimeout(fitCurrent, 60);
  if (focus) $('h-' + t)?.focus?.();
  scrollTo({ top: 0 });
}
document.querySelector('.tabs').addEventListener('click', (e) => { const b = e.target.closest('.tab'); if (b) setTab(b.dataset.tab); });

/* ======================================================================
   GPS
   ====================================================================== */
let locOn = false, follow = true, gpsStatus = 'uit', navInfo = null, arrivedFor = null;
const geo = createGeo({
  onFix(fix) {
    me.show(fix);
    if (walk && walk.status === 'actief') navigate(fix);
    if (tab === 'wandel' && follow) followTo(fix.p);
  },
  onStatus(s) {
    gpsStatus = s;
    $('loc').setAttribute('aria-pressed', String(s === 'actief' || s === 'zoeken'));
    if (s === 'uit' || s === 'geweigerd') me.hide();
    if (tab === 'wandel') renderWalk();
    if (s === 'geweigerd' && locOn) { locOn = false; flash('Geen toestemming voor je locatie. Je kunt de app ook zonder GPS gebruiken.'); }
  },
});
/** Volg-mij: zet je positie midden in het stuk kaart dat tussen de wandelkaartjes zichtbaar is. */
function followTo(p) {
  const z = Math.max(map.getZoom(), 17), m = mapEl.getBoundingClientRect();
  let dy = 0;
  if (innerWidth < 900 && tab === 'wandel') {
    const t = $('hudtop').getBoundingClientRect(), b = $('hudbot').getBoundingClientRect();
    const top = t.height ? t.bottom : m.top, bot = b.height ? b.top : m.bottom;
    if (bot > top + 40) dy = (top + bot) / 2 - (m.top + m.height / 2);
  }
  map.setView(map.unproject(map.project(p, z).subtract([0, dy]), z), z, { animate: true });
}
map.on('dragstart', () => { if (tab === 'wandel' && follow) { follow = false; renderWalk(); } });
$('loc').onclick = () => {
  if (tab === 'wandel' && walk) { follow = true; if (!geo.on) geo.start(); if (geo.last) followTo(geo.last.p); renderWalk(); return; }
  if (geo.on) { locOn = false; geo.stop(); return; }
  locOn = true; geo.start();
  geo.once(12000).then((f) => map.setView(f.p, Math.max(map.getZoom(), 16))).catch(() => {});
};
function flash(text) { announce(text); const el = $('undo'); $('undotxt').textContent = text; $('undobtn').hidden = true; el.hidden = false; clearTimeout(flash.t); flash.t = setTimeout(() => { el.hidden = true; $('undobtn').hidden = false; }, 5000); }

/* ======================================================================
   ONTDEK: vanaf waar, en welke route (zie design/DESIGN.md, "Ontdek: vast of zelf kiezen")
   Vaste routes hebben geen instellingen en rekenen vanaf "Vanaf". Alleen "Zelf kiezen" heeft instellingen.
   ====================================================================== */
const ZELF = 'Z';
const IDX = Object.fromEntries(GEO.ids.map((id, i) => [id, i]));
const FAR_M = 3000; // verder dan dit van het dichtstbijzijnde werk: afstanden vanaf Centraal Station
let cur = (() => { try { return localStorage.getItem('alf-route') || 'A'; } catch { return 'A'; } })();
if (cur !== ZELF && !R.some((r) => r.id === cur)) cur = 'A';

const msg = (el, html, kind = '') => { if ($(el)) $(el).innerHTML = html ? `<p class="msg ${kind}" role="status">${html}</p>` : ''; };
const GPS_FOUT = {
  1: 'Geen toestemming voor je locatie. Kies een ander startpunt, of sta locatie toe in je browserinstellingen.',
  2: 'Je locatie is nu niet te bepalen. Kies een ander startpunt.',
  3: 'Het duurt te lang om je locatie te vinden. Probeer het buiten nog eens, of kies een ander startpunt.',
};
const VANAF_FOUT = {
  1: 'Geen toestemming voor je locatie. De afstanden blijven vanaf Centraal Station. Je kunt locatie toestaan in je browserinstellingen.',
  2: 'Je locatie is nu niet te bepalen. De afstanden blijven vanaf Centraal Station.',
  3: 'Het duurt te lang om je locatie te vinden. Probeer het buiten nog eens.',
};
const ROUTE_FOUT = {
  onbereikbaar: 'De routeringsdienst is nu niet bereikbaar.',
  limiet: 'De routeringsdienst krijgt even te veel aanvragen. Probeer het over een minuut opnieuw.',
  'geen-route': 'Er is geen looproute gevonden tussen deze punten.',
};

/** Rechte lijnen als noodoplossing. Wordt overal duidelijk als schematisch aangeduid. */
const straightLegs = (pts) => pts.slice(1).map((p, k) => ({ shape: [pts[k], p], m: Math.round(hav(pts[k], p)), s: Math.round(hav(pts[k], p) / 1.25), man: [], schematic: true }));
async function routeOrStraight(pts) {
  try { return { legs: (await routing.route(pts)).legs, err: null }; }
  catch (e) { return { legs: straightLegs(pts), err: e.kind || 'onbereikbaar' }; }
}
const cloneLegs = (legs) => legs.map((l) => ({ ...l, shape: l.shape.map((p) => [...p]), man: (l.man || []).map((x) => ({ ...x })) }));

/* ---------- Vanaf: jouw locatie alleen na een tik (of als je dat zelf liet onthouden) ---------- */
let here = null, locBusy = false, locMsg = null, remember = !!prefs.loc;

/** Het vertrekpunt voor alle vaste routes. conn(id) = wandelafstand naar werk of station id. */
function origin() {
  if (here && (!here.far || here.force)) return { kind: 'gps', p: here.p, n: 'Jouw locatie', conn: (id) => here.row[id] ?? null };
  return { kind: 'poi', node: 'cs', p: GEO.visit.cs, n: 'Centraal Station', conn: (id) => GEO.matrix.m[IDX.cs][IDX[id]] };
}

async function useLocation() {
  if (locBusy) return;
  locBusy = true; locMsg = null; renderVanaf();
  try {
    let fix;
    try { fix = await geo.once(15000); }
    catch (err) {
      locMsg = ['bad', VANAF_FOUT[err.code] || VANAF_FOUT[2]];
      if (err.code === 1 && prefs.loc) { delete prefs.loc; remember = false; savePrefs(); }
      return;
    }
    // Eén aanvraag: van jou naar alle werken en stations. Daaruit volgen alle routeknoppen.
    const row = {}; let schatting = false;
    try { const mx = await routing.matrix([fix.p], GEO.ids.map((id) => GEO.visit[id])); GEO.ids.forEach((id, j) => { row[id] = mx.m[0][j]; }); }
    catch { schatting = true; GEO.ids.forEach((id) => { row[id] = Math.round(hav(fix.p, GEO.visit[id]) * 1.3); }); }
    const nearM = nearestM(Object.fromEntries(ART.map((a) => [a.id, row[a.id]])));
    here = { p: fix.p, acc: fix.acc, at: Date.now(), row, schatting, nearM, far: nearM == null || nearM > FAR_M, force: here?.force || false };
    if (remember) { prefs.loc = true; savePrefs(); }
    announce(here.far && !here.force ? 'Je bent ver van het festival. Afstanden blijven vanaf Centraal Station.' : 'Afstanden bijgewerkt vanaf jouw locatie.');
  } finally {
    locBusy = false; refreshOntdek();
  }
}
function stopLocation() {
  here = null; locMsg = null; remember = false; delete prefs.loc; savePrefs();
  if (geo.on && !locOn && !walk) geo.stop();
  announce('Locatie wordt niet meer gebruikt. Afstanden vanaf Centraal Station.');
  refreshOntdek();
}
const hhmm = (t) => new Date(t).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });

function renderVanaf() {
  const o = origin();
  const priv = 'Je locatie gaat naar de routedienst van FOSSGIS e.V. om looproutes te berekenen, afgerond op ± 10 m. Deze app bewaart geen locatie. <a href="#privacy" data-privacy>Privacy</a>';
  let h;
  if (locBusy) h = `<p class="vrow"><b>Vanaf</b><span>Je locatie wordt gezocht…</span></p>`;
  else if (here && o.kind === 'gps') {
    h = `<p class="vrow"><b>Vanaf</b><span>Jouw locatie · ± ${fmtDist(here.nearM)} van het dichtstbijzijnde werk${here.schatting ? ' (hemelsbreed geschat)' : ''}</span></p>
      <div class="row"><button class="btn" type="button" data-loc="use">${icon('herbereken', 18)} Ververs <span class="muted">(${hhmm(here.at)})</span></button><button class="btn ghost" type="button" data-loc="stop">Stop met locatie</button></div>`;
  } else if (here && here.far) {
    h = `<p class="vrow"><b>Vanaf</b><span>Centraal Station</span></p>
      <p class="small">Je bent ± ${fmtDist(here.nearM ?? hav(here.p, GEO.visit.cs))} van het festival. Daarom zijn de afstanden vanaf Centraal Station.</p>
      <div class="row"><button class="btn" type="button" data-loc="force">Toch vanaf mijn locatie</button><button class="btn ghost" type="button" data-loc="stop">Stop met locatie</button></div>`;
  } else {
    h = `<p class="vrow"><b>Vanaf</b><span>Centraal Station</span></p>
      <button class="btn wide" type="button" data-loc="use">${icon('loop', 18)} Gebruik mijn locatie</button>
      <p class="small">${priv}</p>
      <label class="check small"><input type="checkbox" id="locremember" ${remember ? 'checked' : ''}> Onthoud op dit apparaat</label>`;
  }
  if (locMsg) h += `<p class="msg ${locMsg[0]}" role="status">${esc(locMsg[1])}</p>`;
  $('vanaf').innerHTML = h;
}
$('vanaf').addEventListener('click', (e) => {
  const b = e.target.closest('[data-loc]'); if (!b) return;
  if (b.dataset.loc === 'use') useLocation();
  else if (b.dataset.loc === 'stop') stopLocation();
  else if (b.dataset.loc === 'force') { here.force = true; refreshOntdek(); }
});
$('vanaf').addEventListener('change', (e) => {
  if (e.target.id !== 'locremember') return;
  remember = e.target.checked;
  if (!remember && prefs.loc) { delete prefs.loc; savePrefs(); }
});
document.addEventListener('click', (e) => {
  const a = e.target.closest('[data-privacy]'); if (!a) return;
  e.preventDefault();
  const d = $('privacy'); d.open = true; d.closest('details.more').open = true;
  d.scrollIntoView({ behavior: 'smooth', block: 'start' }); d.querySelector('summary').focus({ preventScroll: true });
});

/* ---------- Vaste routes vanaf "Vanaf" ---------- */
const variantFor = (r, o = origin()) => bestVariant({ via: r.via, heen: routeGeo(r.id), terug: routeGeo(r.id, true), loop: r.from === r.to, conn: o.conn });
function nearestStation(id) {
  return POI.map((p) => ({ n: p.n, m: GEO.matrix.m[IDX[id]][IDX[p.id]] })).filter((x) => x.m != null).sort((a, b) => a.m - b.m)[0] || null;
}

function renderChips() {
  $('chips').innerHTML = R.map((r) => {
    const b = variantFor(r);
    return `<button class="chip" type="button" data-id="${r.id}" aria-pressed="${cur === r.id}"><i style="background:${r.c}"></i>${esc(r.n)} <span class="muted" style="font-weight:400">${b ? fmtDist(b.m) : '–'}</span></button>`;
  }).join('') + `<button class="chip" type="button" data-id="${ZELF}" aria-pressed="${cur === ZELF}">✎ Zelf kiezen</button>`;
}
$('chips').addEventListener('click', (e) => { const b = e.target.closest('.chip'); if (b) pick(b.dataset.id); });

function pick(id) {
  cur = id; try { localStorage.setItem('alf-route', id); } catch {}
  clearProposal(); renderChips(); renderRoute(); drawRoutes(); drawPins(); fitCurrent();
}
function refreshOntdek() { renderVanaf(); renderChips(); renderRoute(); drawRoutes(); drawPins(); fitCurrent(); }

function renderRoute() {
  if (cur === ZELF) return renderZelf();
  const r = R.find((x) => x.id === cur), o = origin(), b = variantFor(r, o);
  if (!b) { $('route').innerHTML = `<h2 style="color:${r.c}">${esc(r.n)}</h2><p class="msg bad">Vanaf ${esc(o.n)} is geen looproute naar deze route gevonden.</p>`; return; }
  const walkS = b.m / speed(), dwellS = b.stops.length * prefs.dwell;
  const first = b.stops[0], last = b.stops.at(-1), st = nearestStation(last);
  $('route').innerHTML = `<h2 style="color:${r.c}">${esc(r.n)}</h2>
  <p style="margin:6px 0 0">${esc(r.s)}</p>
  <div class="stats">
    <div><b>${fmtDist(b.m)}</b>looproute</div>
    <div><b>${fmtMin(walkS)}</b>lopen</div>
    <div><b>± ${fmtMin(walkS + dwellS)}</b>met kijken</div>
    <div><b>${b.stops.length}</b>kunstwerken</div>
  </div>
  <p class="small" style="margin-top:0">Vanaf ${o.kind === 'gps' ? 'jouw locatie' : esc(o.n)} eerst ${fmtDist(b.connM)} naar <b>${noOf(first)}. ${esc(byId(first).t)}</b>, dan ${r.from === r.to ? 'de festivalvolgorde rond' : 'langs de route'}${b.dir === 'terug' ? ' (andersom)' : ''}. Je eindigt bij ${noOf(last)}. ${esc(byId(last).t)}${st ? ` (${esc(st.n)} ± ${fmtDist(st.m)})` : ''}. Tijden bij tempo ${PACES[prefs.pace].n.toLowerCase()} en ${Math.round(prefs.dwell / 60)} min per werk.</p>
  <form class="startopts" id="startform"><button class="btn pri wide cta" type="submit">${icon('wandel')} Start wandeling</button></form>
  <div id="entrymsg"></div>
  <details class="more"><summary>De ${b.stops.length} kunstwerken op deze route, in loopvolgorde</summary>
    <ol class="vial">${b.stops.map((id) => `<li><button class="vb${S().seen[id] ? ' seen' : ''}" data-id="${id}" type="button"><b>${noOf(id)}</b>${esc(byId(id).t)}${S().seen[id] ? ' ✓' : ''}</button></li>`).join('')}</ol>
  </details>`;
}

async function startFixed() {
  const r = R.find((x) => x.id === cur), o = origin(), b = variantFor(r, o);
  if (!b) return;
  const first = b.stops[0], L = routeGeo(r.id, b.dir === 'terug').legs, fromPoi = b.dir === 'terug' ? r.to : r.from;
  let connLeg, note = '';
  // Vanaf het vertrekpunt van de route zelf ligt de aanloop al klaar: geen aanvraag nodig.
  if (o.kind === 'poi' && b.k === 0 && o.node === fromPoi) connLeg = cloneLegs([L[0]])[0];
  else {
    msg('entrymsg', 'Looproute naar het eerste werk wordt berekend…');
    const rr = await routeOrStraight([o.p, visitOf(first)]);
    connLeg = rr.legs[0]; msg('entrymsg', '');
    if (rr.err) note = ROUTE_FOUT[rr.err] + ' Het stuk naar het eerste werk is een schematische lijn.';
  }
  beginWalk(WS.create({ kind: 'vast', routeId: r.id, dir: b.dir, title: r.n, stops: b.stops, start: { p: o.p, n: o.n }, end: null, legs: [connLeg, ...cloneLegs(b.legs)], pace: prefs.pace, dwell: prefs.dwell }));
  if (note) { recalcState = { kind: 'bad', text: note }; renderWalk(); }
}
$('route').addEventListener('click', (e) => { const b = e.target.closest('.vb'); if (b) openSheet(b.dataset.id); });
$('route').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = e.target.querySelector('button[type=submit]'); btn.disabled = true;
  if (e.target.id === 'planner') {
    btn.textContent = 'Bezig…';
    try { await computePersonal(); } finally { if (btn.isConnected) { btn.disabled = false; btn.textContent = 'Bereken mijn route'; } }
  } else {
    try { await startFixed(); } finally { if (btn.isConnected) btn.disabled = false; }
  }
});

/* ======================================================================
   Routevoorstel (Zelf kiezen)
   ====================================================================== */
let proposal = null, proposalHost = null;
function clearProposal() { proposal = null; if (proposalHost) $(proposalHost).innerHTML = ''; proposalHost = null; drawWalkLayer(); drawRoutes(); }
function showProposal(p, host) {
  if (proposalHost && proposalHost !== host) $(proposalHost).innerHTML = '';
  proposal = p; proposalHost = host;
  const walkM = p.legs.reduce((a, l) => a + l.m, 0), walkS = walkM / speed(p.pace), totalS = walkS + p.stops.length * p.dwell;
  const schem = p.legs.some((l) => l.schematic), trimmed = p.trim && p.trim.total > p.stops.length;
  $(host).innerHTML = `<div class="card" style="margin-top:12px;border-color:var(--acc)" tabindex="-1" id="propcard">
    <h3 style="font-size:20px">Routevoorstel</h3>
    ${trimmed ? `<div class="msg warn" role="status"><p style="margin:0">Niet alles past binnen ${esc(p.trim.grens)}: <b>${p.stops.length} van de ${p.trim.total}</b> werken.${p.trim.allS ? ` Zonder grens: ± ${fmtMin(p.trim.allS)} · ${fmtDist(p.trim.allM)} lopen.` : ''}</p>
      <button class="btn" type="button" data-p="nolimit" style="margin-top:8px">Geen grens: neem alle ${p.trim.total} mee</button></div>` : ''}
    ${schem ? '<p><span class="schem">Deels schematisch</span> Rechte lijnen zijn géén looproute.</p>' : ''}
    <div class="stats"><div><b>${fmtDist(walkM)}</b>lopen</div><div><b>${fmtMin(walkS)}</b>looptijd</div><div><b>± ${fmtMin(totalS)}</b>met kijken</div><div><b>${p.stops.length}${trimmed ? ` van ${p.trim.total}` : ''}</b>werken</div></div>
    <p class="small" style="margin-top:0">Start: <b>${esc(p.start.n)}</b>${p.end ? ` · Eind: <b>${esc(p.end.n)}</b>` : ' · Geen vast eindpunt'}</p>
    ${p.note ? `<p class="msg warn">${esc(p.note)}</p>` : ''}
    <p class="small" style="margin-top:0">Volgorde berekend met een heuristiek: kort, maar niet gegarandeerd de kortst mogelijke.</p>
    <ol class="vial">${p.stops.map((id) => `<li><button class="vb${S().seen[id] ? ' seen' : ''}" data-id="${id}" type="button"><b>${noOf(id)}</b>${esc(byId(id).t)}${S().seen[id] ? ' ✓' : ''}</button></li>`).join('')}</ol>
    ${p.excluded?.length ? `<p class="small">Niet in deze route${p.excludedWhy ? ` (${esc(p.excludedWhy)})` : ''}: ${p.excluded.map((id) => `${noOf(id)}. ${esc(byId(id).t)}`).join(', ')}</p>` : ''}
    <div class="row" style="margin-top:12px">
      <button class="btn pri" type="button" data-p="go">${icon('wandel')} Start deze wandeling</button>
      <button class="btn ghost" type="button" data-p="cancel">Annuleer</button>
    </div></div>`;
  drawRoutes(); drawWalkLayer(); drawPins(); fitCurrent();
  $('propcard').focus({ preventScroll: true });
  $('propcard').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'nearest' });
}
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-p]'); if (!b || !proposal) return;
  if (b.dataset.p === 'cancel') clearProposal();
  else if (b.dataset.p === 'go') { const p = proposal; clearProposal(); beginWalk(WS.create(p)); }
  else if (b.dataset.p === 'nolimit') { plannerState.grens = 'geen'; renderPlanner(); b.disabled = true; b.textContent = 'Route wordt berekend…'; await computePersonal(); }
});
$('p-ontdek').addEventListener('click', (e) => { const b = e.target.closest('#proposal .vb'); if (b) openSheet(b.dataset.id); });

/* ======================================================================
   ONTDEK: Zelf kiezen (alle instellingen)
   ====================================================================== */
const plannerState = { start: 'vanaf', startArt: ART[0].id, startPt: null, grens: 'geen', tijd: '60', eigen: 75, km: '4', eigenKm: 5, werken: 'todo', fav: false, kies: new Set(), end: 'geen', endPt: null };
const seg = (name, opts, val, legend) => `<fieldset class="seg"><legend>${legend}</legend>${opts.map(([v, t]) => `<label><input type="radio" name="${name}" value="${v}" ${String(val) === String(v) ? 'checked' : ''}><span>${t}</span></label>`).join('')}</fieldset>`;

function renderZelf() {
  $('route').innerHTML = `<h2>Zelf kiezen</h2>
    <p class="muted" style="margin:6px 0 0">Stel alles zelf in: waar je begint, hoeveel tijd of afstand, welke werken en waar je eindigt. De app zoekt een korte volgorde.</p>
    <form class="planner" id="planner"></form>`;
  renderPlanner();
}
function limits(st = plannerState) {
  if (st.grens === 'tijd') { const min = st.tijd === 'eigen' ? st.eigen : +st.tijd; return { budget: min * 60, maxM: null, tekst: min < 60 ? `${min} min` : min % 30 ? fmtMin(min * 60) : `${String(min / 60).replace('.', ',')} uur` }; }
  if (st.grens === 'afstand') { const km = st.km === 'eigen' ? st.eigenKm : +st.km; return { budget: null, maxM: km * 1000, tekst: String(km).replace('.', ',') + ' km' }; }
  return { budget: null, maxM: null, tekst: '' };
}
/** Startpunt van Zelf kiezen. row(id) = wandelafstand naar id als die zonder aanvraag bekend is. */
function plannerStart(st = plannerState) {
  if (st.start === 'vanaf') { const o = origin(); return o.kind === 'gps' ? { p: o.p, n: o.n, row: o.conn } : { p: o.p, n: o.n, node: o.node }; }
  if (st.start === 'kaart') return st.startPt ? { p: st.startPt, n: 'Gekozen startplek', dyn: true } : null;
  if (st.start === 'werk') return { p: GEO.visit[st.startArt], n: byId(st.startArt).t, node: st.startArt };
  return { p: GEO.visit[st.start], n: poi(st.start).n, node: st.start };
}
function plannerCands(st = plannerState, start = null) {
  let cands = ART.map((a) => a.id);
  if (st.werken === 'todo') cands = cands.filter((id) => !S().seen[id]);
  if (st.werken === 'kies') cands = cands.filter((id) => st.kies.has(id));
  if (st.fav) for (const a of ART) if (S().seen[a.id] && (S().stars[a.id] || 0) >= 4 && !cands.includes(a.id)) cands.push(a.id);
  if (start?.node && cands.includes(start.node)) cands = [start.node, ...cands.filter((x) => x !== start.node)];
  return cands;
}
const planWith = (D, sNode, eNode, cands, lim) => plan({ dist: D, start: sNode, end: eNode, cands, speed: speed(), dwell: prefs.dwell, budget: lim.budget, maxM: lim.maxM, weight: (n) => (S().seen[n] ? 0.6 : 1) });

/** Wat kost je keuze? Zonder aanvragen: alleen als het startpunt vooraf bekend is. */
function estimate() {
  const el = $('pl-est'); if (!el) return;
  const st = plannerState, start = plannerStart(st), cands = plannerCands(st, start);
  if (!start || start.dyn) { el.innerHTML = cands.length ? `${cands.length} ${cands.length === 1 ? 'werk' : 'werken'}. De tijd volgt bij het berekenen.` : ''; return; }
  if (!cands.length) { el.innerHTML = ''; return; }
  const D = (a, b) => {
    if (a === b) return 0;
    if (a === 'S' || b === 'S') { const o = a === 'S' ? b : a; return start.row(o); }
    return GEO.matrix.m[IDX[a]][IDX[b]];
  };
  const sNode = start.node || 'S';
  const eNode = st.end === 'cs' ? 'cs' : st.end === 'start' ? sNode : null;
  const all = planWith(D, sNode, eNode, cands, { budget: null, maxM: null });
  const label = st.werken === 'all' && cands.length === ART.length ? `Alle ${cands.length} werken` : `${cands.length} ${cands.length === 1 ? 'werk' : 'werken'}`;
  let h = `${label}: ± ${fmtMin(all.totalS)} met kijken · ${fmtDist(all.walkM)} lopen.`;
  const lim = limits(st);
  if (lim.budget != null || lim.maxM != null) {
    const part = planWith(D, sNode, eNode, cands, lim);
    if (part.stops.length < all.stops.length) h = `<span class="warn-t">Past niet binnen ${esc(lim.tekst)}: je ziet er dan ± ${part.stops.length} van de ${all.stops.length}.</span> ${h} <button class="btn" type="button" id="pl-nolimit">Geen grens</button>`;
  }
  el.innerHTML = h;
}

function renderPlanner() {
  const st = plannerState, f = $('planner'); if (!f) return;
  const o = origin(), dyn = st.start === 'kaart' || st.end === 'kaart';
  f.innerHTML = `
    <div><label class="small" for="pl-start" style="display:block;margin:0 0 6px">Vanaf</label>
      <select id="pl-start" class="sel">${[['vanaf', (o.kind === 'gps' ? 'Jouw locatie' : o.n) + ' (zoals bovenaan)'], ...POI.map((p) => [p.id, p.n]), ['werk', 'Bij een kunstwerk'], ['kaart', st.startPt ? 'Gekozen plek op de kaart ✓' : 'Kies een plek op de kaart']].map(([v, t]) => `<option value="${v}" ${st.start === v ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>
      ${st.start === 'werk' ? `<select id="pl-startart" class="sel" style="margin-top:6px" aria-label="Startkunstwerk">${ART.map((a) => `<option value="${a.id}" ${st.startArt === a.id ? 'selected' : ''}>${noOf(a.id)}. ${esc(a.t)}</option>`).join('')}</select>` : ''}
      ${st.start === 'kaart' ? `<button class="btn" type="button" id="pl-pickstart" style="margin-top:6px">${st.startPt ? 'Andere plek kiezen' : 'Tik op de kaart'}</button>` : ''}
    </div>
    <div>${seg('grens', [['geen', 'Geen grens'], ['tijd', 'Tijd'], ['afstand', 'Afstand']], st.grens, 'Grens')}
      ${st.grens === 'tijd' ? seg('tijd', [['30', '30 min'], ['60', '1 uur'], ['90', '1,5 uur'], ['120', '2 uur'], ['eigen', 'Eigen tijd']], st.tijd, 'Beschikbare tijd') : ''}
      ${st.grens === 'tijd' && st.tijd === 'eigen' ? `<label class="check" style="min-height:0">Minuten <input type="number" id="pl-eigen" min="10" max="480" step="5" value="${st.eigen}"></label>` : ''}
      ${st.grens === 'afstand' ? seg('km', [['2', '2 km'], ['4', '4 km'], ['6', '6 km'], ['8', '8 km'], ['eigen', 'Eigen afstand']], st.km, 'Maximale wandelafstand') : ''}
      ${st.grens === 'afstand' && st.km === 'eigen' ? `<label class="check" style="min-height:0">Kilometer <input type="number" id="pl-eigenkm" min="0.5" max="30" step="0.5" value="${st.eigenKm}"></label>` : ''}
    </div>
    <div>${seg('werken', [['todo', 'Nog niet gezien'], ['all', 'Alle werken'], ['kies', 'Zelf aanvinken']], st.werken, 'Welke kunstwerken')}
      <label class="check"><input type="checkbox" id="pl-fav" ${st.fav ? 'checked' : ''}> Ook favorieten opnieuw bekijken (★★★★ of meer)</label>
      ${st.werken === 'kies' ? `<div class="picklist" role="group" aria-label="Kies kunstwerken">${ART.map((a) => `<label class="check"><input type="checkbox" name="kies" value="${a.id}" ${st.kies.has(a.id) ? 'checked' : ''}> ${noOf(a.id)}. ${esc(a.t)}${S().seen[a.id] ? ' ✓' : ''}</label>`).join('')}</div>` : ''}
    </div>
    <p class="small est" id="pl-est" aria-live="polite"></p>
    <div><label class="small" for="pl-end" style="display:block;margin:0 0 6px">Eindpunt</label>
      <select id="pl-end" class="sel">${[['geen', 'Geen vast eindpunt'], ['start', 'Terug naar het startpunt'], ['cs', 'Centraal Station'], ['metro', 'Dichtstbijzijnde metrostation'], ['kaart', st.endPt ? 'Gekozen plek op de kaart ✓' : 'Kies een plek op de kaart']].map(([v, t]) => `<option value="${v}" ${st.end === v ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>
      ${st.end === 'kaart' ? `<button class="btn" type="button" id="pl-pickend" style="margin-top:6px">${st.endPt ? 'Andere plek kiezen' : 'Tik op de kaart'}</button>` : ''}
    </div>
    <details class="more"><summary>Tempo en kijktijd</summary>
      ${seg('pace', Object.entries(PACES).map(([k, v]) => [k, `${v.n} <span class="muted">&nbsp;± ${String(v.kmh).replace('.', ',')} km/u</span>`]), prefs.pace, 'Wandeltempo (schatting)')}
      ${seg('dwell', [['120', '2 min'], ['300', '5 min'], ['600', '10 min']], prefs.dwell, 'Kijktijd per kunstwerk')}
    </details>
    ${dyn ? '<p class="notice">Om de route te berekenen gaat de gekozen plek (afgerond op ± 10 m) naar de routeringsdienst van FOSSGIS. Deze app bewaart geen locatiegeschiedenis.</p>' : ''}
    <button class="btn pri wide" type="submit">Bereken mijn route</button>
    <div id="planmsg"></div>`;
  f.querySelectorAll('select').forEach((s) => { s.style.cssText += 'min-height:44px;width:100%;border-radius:10px;border:1px solid var(--line-2);background:var(--bg);padding:6px 10px'; });
  estimate();
}
$('route').addEventListener('change', (e) => {
  const t = e.target, st = plannerState; if (!t.closest('#planner')) return;
  let rerender = true;
  if (t.id === 'pl-start') st.start = t.value;
  else if (t.id === 'pl-startart') { st.startArt = t.value; rerender = false; }
  else if (t.name === 'grens') st.grens = t.value;
  else if (t.name === 'tijd') st.tijd = t.value;
  else if (t.id === 'pl-eigen') { st.eigen = Math.max(10, Math.min(480, +t.value || 60)); rerender = false; }
  else if (t.name === 'km') st.km = t.value;
  else if (t.id === 'pl-eigenkm') { st.eigenKm = Math.max(0.5, Math.min(30, +t.value || 5)); rerender = false; }
  else if (t.name === 'werken') st.werken = t.value;
  else if (t.id === 'pl-fav') { st.fav = t.checked; rerender = false; }
  else if (t.name === 'kies') { t.checked ? st.kies.add(t.value) : st.kies.delete(t.value); rerender = false; }
  else if (t.name === 'pace') { prefs.pace = t.value; savePrefs(); rerender = false; }
  else if (t.name === 'dwell') { prefs.dwell = +t.value; savePrefs(); rerender = false; }
  else if (t.id === 'pl-end') st.end = t.value;
  if (rerender) { const id = t.id || null, nm = t.name, v = t.value; renderPlanner(); (id ? $(id) : $('planner').querySelector(`input[name=${nm}][value="${v}"]`))?.focus(); }
  else estimate();
});
$('route').addEventListener('click', (e) => {
  if (!e.target.closest('#planner')) return;
  if (e.target.closest('#pl-nolimit')) { plannerState.grens = 'geen'; renderPlanner(); $('planner').querySelector('input[name=grens][value=geen]')?.focus(); return; }
  if (e.target.id === 'pl-pickstart') startPlacing('Tik op de kaart waar je begint', { done: (p) => { plannerState.startPt = p; renderPlanner(); drawPOI(layers.poi, POI, INFO, { start: p }); $('pl-start').focus(); } });
  if (e.target.id === 'pl-pickend') startPlacing('Tik op de kaart waar je wilt eindigen', { done: (p) => { plannerState.endPt = p; renderPlanner(); $('pl-end').focus(); } });
});

async function computePersonal() {
  const st = plannerState, pm = (h, k) => msg('planmsg', h, k);
  pm('');
  // 1. Startpunt
  const start = plannerStart(st);
  if (!start) return pm('Kies eerst een startplek op de kaart.', 'warn');

  // 2. Kandidaten
  const cands = plannerCands(st, start);
  if (!cands.length) return pm(st.werken === 'kies' ? 'Vink minstens één kunstwerk aan.' : 'Je hebt alle kunstwerken al gezien. Kies “Alle werken” of zet favorieten aan.', 'warn');

  // 3. Eindpunt
  let end = null;
  if (st.end === 'start') end = { ...start };
  else if (st.end === 'cs') end = { p: GEO.visit.cs, n: 'Centraal Station', node: 'cs' };
  else if (st.end === 'kaart') { if (!st.endPt) return pm('Kies eerst een eindplek op de kaart.', 'warn'); end = { p: st.endPt, n: 'Gekozen eindplek', dyn: true }; }

  // 4. Wandelafstanden: vooraf berekend, jouw locatie uit de aanvraag van "Vanaf", alleen kaartplekken vragen we op.
  pm('Wandelafstanden worden berekend…');
  const dynRows = {};
  try {
    if (start.dyn) dynRows.S = (await routing.matrix([start.p], GEO.ids.map((id) => GEO.visit[id]))).m[0];
    if (end && end.dyn && st.end !== 'start') dynRows.E = (await routing.matrix([end.p], GEO.ids.map((id) => GEO.visit[id]))).m[0];
  } catch (err) { return pm((ROUTE_FOUT[err.kind] || ROUTE_FOUT.onbereikbaar) + ' Kies een vast startpunt (bijv. Centraal Station) om zonder routeringsdienst te plannen.', 'bad'); }
  const rowS = (o) => (start.row ? start.row(o) : dynRows.S[IDX[o]]);
  const D = (a, b) => {
    if (a === b) return 0;
    if (a === 'S' || b === 'S') { const o = a === 'S' ? b : a; if (o === 'E') return st.end === 'start' ? 0 : hav(start.p, end.p) * 1.3; return rowS(o); }
    if (a === 'E' || b === 'E') { const o = a === 'E' ? b : a; return st.end === 'start' ? rowS(o) : dynRows.E[IDX[o]]; }
    return GEO.matrix.m[IDX[a]][IDX[b]];
  };
  const sNode = start.node || 'S';
  let eNode = end ? (end.dyn ? 'E' : end.node || (st.end === 'start' ? sNode : null)) : null;
  const lim = limits(st);
  const run = (endNode, l = lim) => planWith(D, sNode, endNode, cands, l);
  let res = run(eNode);
  if (st.end === 'metro') {
    // Dichtstbijzijnde metro bij het eind van de route, daarna opnieuw plannen met die metro als eindpunt.
    const last = res.stops[res.stops.length - 1] || sNode;
    const metros = POI.filter((p) => p.k === 'm').map((p) => p.id);
    const best = metros.reduce((b, m) => ((D(last, m) ?? Infinity) < (D(last, b) ?? Infinity) ? m : b), metros[0]);
    eNode = best; end = { p: GEO.visit[best], n: poi(best).n, node: best };
    res = run(eNode);
  }
  if (!res.stops.length) {
    const nearest = Math.min(...cands.map((c) => D(sNode, c)).filter((x) => x != null));
    if (lim.maxM != null) return pm(`Afstandsgrens te krap: het dichtstbijzijnde werk is al ± ${fmtDist(nearest)} lopen. Kies een grotere afstand of een andere start.`, 'bad');
    return pm(lim.budget != null ? `Tijdslimiet ontoereikend: het dichtstbijzijnde werk is al ± ${fmtMin(nearest / speed())} lopen, plus ${Math.round(prefs.dwell / 60)} min kijken. Kies meer tijd of een andere start.` : 'Geen route gevonden.', 'bad');
  }
  const all = lim.budget != null || lim.maxM != null ? run(eNode, { budget: null, maxM: null }) : null;

  // 5. Looproute over het voetpadennetwerk voor de gekozen volgorde.
  pm('Looproute wordt berekend…');
  const pts = [start.p, ...res.stops.map((id) => GEO.visit[id]), ...(end ? [end.p] : [])];
  const rr = await routeOrStraight(pts);
  pm('');
  const excluded = [...res.left, ...res.unreachable];
  showProposal({
    kind: 'eigen', title: 'Mijn route', stops: res.stops, start: { p: start.p, n: start.n }, end: end ? { p: end.p, n: end.n } : null,
    legs: rr.legs, pace: prefs.pace, dwell: prefs.dwell,
    excluded, excludedWhy: res.unreachable.length ? 'niet bereikbaar te voet' : lim.tekst ? 'past niet binnen je grens' : '',
    trim: all && res.left.length ? { total: res.stops.length + res.left.length, grens: lim.tekst, allS: all.totalS, allM: all.walkM } : null,
    note: rr.err ? 'De looproute kon niet worden berekend (' + ROUTE_FOUT[rr.err] + ') De lijnen zijn schematisch.' : '',
  }, 'proposal');
}

/* ======================================================================
   WANDEL
   ====================================================================== */
let walk = WS.load(), tracker = {}, recalcCtrl = null, recalcState = null, endArm = false, moreOpen = false;
// Een wandeling naar een werk dat niet meer bestaat (bijv. een verwijderd eigen werk) is niet te hervatten.
if (walk && walk.stops.some((x) => !byId(x))) { walk = null; WS.save(null); }
const nextId = () => walk && WS.nextId(walk);
const curLeg = () => walk && walk.legs[walk.i];
const persist = () => WS.save(walk);

function beginWalk(w) {
  walk = w; tracker = {}; navInfo = null; arrivedFor = null; follow = true; persist();
  $('walkdot').hidden = false; renderResume();
  setTab('wandel');
  geo.start();
  announce(`Wandeling gestart: ${w.title}. Eerste stop: ${byId(WS.nextId(w))?.t || ''}`);
}

function navigate(fix) {
  const leg = curLeg(), id = nextId();
  if (!leg || !id) return;
  const res = step(tracker, fix, leg, visitOf(id));
  navInfo = { ...res, acc: fix.acc };
  if (res.arrived && arrivedFor !== id) {
    arrivedFor = id;
    announce(`Je bent bij ${noOf(id)}. ${byId(id).t}`);
    try { navigator.vibrate && navigator.vibrate(60); } catch {}
  }
  if (res.status === 'herbereken') recalc('afwijking');
  scheduleRender();
}
let rq = 0;
function scheduleRender() { if (rq) return; rq = requestAnimationFrame(() => { rq = 0; if (tab === 'wandel') renderWalk(); drawWalkLayer(); }); }

/** Herbereken vanaf je huidige plek. Standaard alleen het stuk naar het volgende werk (één aanvraag);
 *  de rest van de route verandert niet. Bij een andere volgorde ('volledig') de hele resterende route. */
async function recalc(reason, { volledig = false } = {}) {
  if (!walk || !nextId()) return;
  volledig = volledig || !!walk.needsGeo || walk.legs.length < walk.stops.length;
  const from = geo.last?.p || (walk.i > 0 ? visitOf(walk.stops[walk.i - 1]) : walk.start.p);
  if (reason === 'handmatig' && !geo.last) recalcState = { kind: 'info', text: 'Zonder GPS wordt de route berekend vanaf je vorige stop.' };
  tracker.lastRecalc = Date.now();
  recalcCtrl?.abort(); recalcCtrl = new AbortController();
  recalcState = { kind: 'bezig', text: reason === 'afwijking' ? 'Je bent van de route af. Nieuwe route wordt berekend…' : 'Route wordt berekend…' };
  renderWalk();
  const pts = volledig ? [from, ...WS.remaining(walk).map(visitOf), ...(walk.end ? [walk.end.p] : [])] : [from, visitOf(nextId())];
  try {
    const r = await routing.route(pts, { signal: recalcCtrl.signal });
    WS.replaceLegsFrom(walk, volledig ? r.legs : [r.legs[0], ...walk.legs.slice(walk.i + 1)]); delete walk.needsGeo; persist(); tracker = { lastRecalc: tracker.lastRecalc }; navInfo = null;
    recalcState = { kind: 'ok', text: 'Route aangepast vanaf hier.' };
    setTimeout(() => { if (recalcState?.kind === 'ok') { recalcState = null; renderWalk(); } }, 4000);
  } catch (err) {
    if (err.kind === 'afgebroken') return;
    const keep = walk.legs[walk.i] && !walk.needsGeo;
    if (!keep) { const st = straightLegs(pts); WS.replaceLegsFrom(walk, volledig ? st : [st[0], ...walk.legs.slice(walk.i + 1)]); persist(); }
    recalcState = { kind: 'bad', text: (ROUTE_FOUT[err.kind] || ROUTE_FOUT.onbereikbaar) + (keep ? ' De vorige route blijft staan.' : ' Je ziet nu een schematische lijn.') };
  }
  renderWalk(); drawWalkLayer(); drawPins();
}

function remainingNumbers() {
  const sp = speed(walk.pace);
  let rem = 0;
  walk.legs.forEach((l, k) => {
    if (k < walk.i) return;
    if (k === walk.i && navInfo?.pr && !l.schematic) { const L = lineLen(l.shape) || 1; rem += l.m * Math.max(0, 1 - navInfo.pr.along / L); }
    else rem += l.m;
  });
  const toNext = (() => { const l = curLeg(); if (!l) return 0; if (navInfo?.pr) { const L = lineLen(l.shape) || 1; return l.m * Math.max(0, 1 - navInfo.pr.along / L); } return l.m; })();
  const stopsLeft = walk.stops.length - walk.i;
  return { rem, toNext, timeS: rem / sp + stopsLeft * walk.dwell };
}

function gpsLine() {
  const s = gpsStatus;
  if (walk.status === 'gepauzeerd') return ['', 'Gepauzeerd: GPS staat uit.'];
  if (s === 'zoeken') return ['warn', 'GPS zoeken…'];
  if (s === 'geweigerd') return ['bad', 'Geen toestemming voor GPS. Tik op “Gezien” bij elk werk.'];
  if (s === 'onbeschikbaar') return ['bad', 'GPS is op dit apparaat niet beschikbaar.'];
  if (s === 'uit') return ['', 'GPS staat uit.'];
  if (navInfo?.status === 'onnauwkeurig') return ['warn', `GPS onnauwkeurig (± ${Math.round(navInfo.acc)} m). Afwijking en aankomst worden even niet gecontroleerd.`];
  if (navInfo?.status === 'afwijkend') return ['warn', 'Je lijkt van de route af te gaan…'];
  return ['ok', `GPS actief${geo.last ? ` · ± ${Math.round(geo.last.acc)} m` : ''}${follow ? '' : ' · kaart volgt je niet'}`];
}

function renderResume() {
  $('resume').innerHTML = walk && walk.status !== 'klaar'
    ? `<div class="resume"><div><b>${walk.status === 'gepauzeerd' ? 'Gepauzeerd' : 'Je wandeling loopt'}</b><br><span class="small" style="margin:0">${esc(walk.title)} · ${walk.done.length + walk.skipped.length} van ${walk.stops.length}</span></div><button class="btn pri" type="button" id="goresume">Ga verder</button></div>` : '';
  $('walkdot').hidden = !(walk && walk.status !== 'klaar');
}
$('resume').addEventListener('click', (e) => { if (e.target.id === 'goresume') setTab('wandel'); });

function renderWalk() {
  const top = $('hudtop'), bot = $('hudbot'), empty = $('walkempty');
  if (!walk) {
    top.innerHTML = ''; bot.innerHTML = ''; top.hidden = bot.hidden = true;
    empty.innerHTML = `<div class="empty"><h2>Nog geen wandeling</h2><p class="muted">Kies een festivalroute of stel je eigen route samen. Tijdens het lopen zie je hier waar je bent, waar het volgende kunstwerk is en hoe je er komt.</p>
      <div class="row"><button class="btn pri" type="button" data-go="ontdek">Kies een festivalroute</button><button class="btn" type="button" data-go="plan">Mijn persoonlijke route</button></div></div>`;
    return;
  }
  empty.innerHTML = ''; top.hidden = bot.hidden = false;
  const id = nextId();
  if (walk.status === 'klaar' || !id) {
    if (walk.status !== 'klaar') { walk.status = 'klaar'; persist(); }
    geo.on && !locOn && geo.stop();
    top.innerHTML = `<div class="nx"><span class="num">${icon('check', 20)}</span><div><h2>Wandeling voltooid</h2><div class="meta">${esc(walk.title)}</div></div></div>`;
    bot.innerHTML = `<p style="margin:0">Je hebt <b>${walk.done.length}</b> ${walk.done.length === 1 ? 'werk' : 'werken'} gezien${walk.skipped.length ? ` en ${walk.skipped.length} overgeslagen` : ''}.</p>
      ${walk.end ? `<p class="small">De route eindigt bij ${esc(walk.end.n)}.</p>` : ''}
      ${walk.skipped.length ? `<p class="small">Overgeslagen: ${walk.skipped.map((x) => `${noOf(x)}. ${esc(byId(x).t)}`).join(', ')}</p>` : ''}
      <div class="row" style="margin-top:10px"><button class="btn pri" type="button" data-w="log">Naar je logboek</button><button class="btn" type="button" data-w="new">Nieuwe wandeling</button></div>`;
    renderResume();
    return;
  }
  const a = byId(id), n = remainingNumbers(), doneN = walk.done.length + walk.skipped.length, leg = curLeg();
  const pct = Math.round((doneN / walk.stops.length) * 100);
  top.innerHTML = `<div class="nx"><span class="num" aria-hidden="true">${noOf(id)}</span><div style="flex:1"><div class="meta">Volgende kunstwerk${walk.status === 'gepauzeerd' ? ' · gepauzeerd' : ''}</div><h2>${esc(a.t)}</h2>
    <div class="meta"><b style="color:var(--ink)">${fmtDist(n.toNext)}</b> · nog ${fmtDist(n.rem)} · <span title="inclusief kijktijd">± ${fmtMin(n.timeS)}</span></div></div></div>
    <div class="prog" role="progressbar" aria-label="Voortgang" aria-valuemin="0" aria-valuemax="${walk.stops.length}" aria-valuenow="${doneN}"><i style="width:${pct}%"></i></div>
    <div class="meta" style="margin-top:4px">${doneN} van ${walk.stops.length} · ${esc(walk.title)}</div>`;

  let instr;
  if (!leg || leg.schematic) instr = `<p class="msg warn" style="margin:0"><span class="schem">Schematisch</span> Er is geen looproute voor dit stuk. De lijn is hemelsbreed; loop zelf richting het kunstwerk.</p>`;
  else {
    // Afslagen alleen met een bekende positie: zonder GPS weten we niet waar je bent (DD-102).
    const pr = navInfo?.pr, d = (m) => (m < 10 ? 'Nu' : fmtDist(m));
    const mv = pr && currentManeuver(leg, pr);
    instr = !mv
      ? `<div class="instr"><span class="d">${fmtDist(n.toNext)}</span><span>Volg de roze lijn op de kaart naar het kunstwerk</span></div>`
      : mv.next && mv.toNext != null
        ? `<div class="instr"><span class="d">${d(mv.toNext)}</span><span>${esc(mv.next.t)}</span></div><p class="instr-next">Nu: ${esc(mv.now?.t || '')}</p>`
        : `<div class="instr"><span class="d">${d(n.toNext)}</span><span>${esc(mv.now?.t || 'Loop naar het kunstwerk')}</span></div>`;
  }
  const arrived = arrivedFor === id;
  const [gk, gt] = gpsLine();
  const others = WS.remaining(walk).slice(1);
  bot.innerHTML = `${arrived ? `<div class="arrive" role="status"><b>Je bent bij ${noOf(id)}. ${esc(a.t)}</b><span class="small" style="margin:0">Kijk rustig rond. Tik op “Gezien” als je het gezien hebt.</span></div>` : ''}
    ${recalcState ? `<p class="msg ${recalcState.kind === 'bad' ? 'bad' : recalcState.kind === 'ok' ? 'ok' : ''}" style="margin:0 0 8px" role="status">${esc(recalcState.text)}</p>` : ''}
    ${arrived ? '' : instr}
    <p class="gpsline ${gk}"><i></i>${esc(gt)}</p>
    <div class="acts">
      <button class="act" type="button" data-w="view">${icon('oog')}Bekijk</button>
      <button class="act" type="button" data-w="listen" ${tts ? '' : 'disabled'}>${icon('luister')}Luister</button>
      <button class="act pri" type="button" data-w="seen">${icon('check')}Gezien</button>
      <button class="act" type="button" data-w="skip">${icon('skip')}Sla over</button>
      <button class="act" type="button" data-w="more" aria-expanded="${moreOpen}" aria-controls="w-more">${icon('meer')}Meer</button>
    </div>
    <div class="morebox" id="w-more" ${moreOpen ? '' : 'hidden'}>
      <div class="row" style="margin-top:8px">
        <button class="btn" type="button" data-w="recalc">${icon('herbereken', 18)} Herbereken route</button>
        ${walk.status === 'gepauzeerd' ? `<button class="btn pri" type="button" data-w="resume">Hervat</button>` : `<button class="btn" type="button" data-w="pause">Pauzeer</button>`}
        <button class="btn del" type="button" data-w="end">${endArm ? 'Zeker weten? Tik nog eens' : 'Beëindig wandeling'}</button>
      </div>
      ${others.length || walk.skipped.length ? `<label class="small" for="w-next" style="display:block;margin:12px 0 4px">Ander kunstwerk als volgende</label>
      <select id="w-next" style="min-height:44px;width:100%;border-radius:10px;border:1px solid var(--line-2);background:var(--bg);padding:6px 10px">
        <option value="">Kies…</option>${[...others, ...walk.skipped].map((x) => `<option value="${x}">${noOf(x)}. ${esc(byId(x).t)}${walk.skipped.includes(x) ? ' (overgeslagen)' : ''}</option>`).join('')}</select>` : ''}
      <ol class="stoplist">${walk.stops.map((x, k) => `<li class="small" style="margin:0">${walk.done.includes(x) ? '✓' : walk.skipped.includes(x) ? '↷' : k === walk.i ? '→' : '·'} ${noOf(x)}. ${esc(byId(x).t)}</li>`).join('')}</ol>
    </div>
    <p class="attr">© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · routes <a href="https://valhalla.github.io/valhalla/">Valhalla</a>/<a href="https://www.fossgis.de/">FOSSGIS</a></p>`;
  $('loc').setAttribute('aria-label', follow ? 'Kaart volgt je locatie' : 'Volg mijn locatie');
  renderResume();
}

$('p-wandel').addEventListener('click', async (e) => {
  const go = e.target.closest('[data-go]');
  if (go) { setTab('ontdek'); if (go.dataset.go === 'plan') pick(ZELF); return; }
  const b = e.target.closest('[data-w]'); if (!b || !walk) return;
  const id = nextId(), act = b.dataset.w;
  if (act !== 'end') endArm = false;
  if (act === 'more') { moreOpen = !moreOpen; renderWalk(); $('hudbot').querySelector('[data-w=more]')?.focus(); return; }
  if (act === 'view') openSheet(id);
  else if (act === 'listen') speakArt(id, b);
  else if (act === 'seen') {
    const had = S().seen[id], u = WS.markDone(walk, id);
    if (!had) { S().seen[id] = Date.now(); save(); }
    arrivedFor = null; tracker = { lastRecalc: tracker.lastRecalc }; navInfo = null; persist(); renderAllLists();
    offerUndo(`${byId(id).t}: gezien`, () => { WS.undo(walk, u); if (!had) { delete S().seen[id]; save(); } persist(); renderAllLists(); renderWalk(); drawWalkLayer(); drawPins(); });
    announce(nextId() ? `Volgende: ${noOf(nextId())}. ${byId(nextId()).t}` : 'Laatste werk gezien.');
  } else if (act === 'skip') {
    const u = WS.skip(walk, id); arrivedFor = null; tracker = { lastRecalc: tracker.lastRecalc }; navInfo = null; persist();
    offerUndo(`${byId(id).t}: overgeslagen`, () => { WS.undo(walk, u); persist(); renderWalk(); drawWalkLayer(); drawPins(); });
    if (geo.last && nextId()) recalc('overslaan');
  } else if (act === 'recalc') recalc('handmatig');
  else if (act === 'pause') { walk.status = 'gepauzeerd'; persist(); geo.stop(); announce('Wandeling gepauzeerd'); }
  else if (act === 'resume') { walk.status = 'actief'; persist(); geo.start(); announce('Wandeling hervat'); }
  else if (act === 'end') {
    if (!endArm) { endArm = true; renderWalk(); return; }
    endArm = false; walk = null; WS.save(null); geo.stop(); recalcState = null; announce('Wandeling beëindigd'); renderResume();
  } else if (act === 'log') { setTab('logboek'); }
  else if (act === 'new') { walk = null; WS.save(null); setTab('ontdek'); return; }
  renderWalk(); drawWalkLayer(); drawPins();
});
$('p-wandel').addEventListener('change', async (e) => {
  if (e.target.id !== 'w-next' || !e.target.value) return;
  WS.setNext(walk, e.target.value); arrivedFor = null; tracker = { lastRecalc: tracker.lastRecalc }; navInfo = null; persist();
  await recalc('handmatig', { volledig: true });
});

/* Actieve wandeling op de kaart: gelopen deel grijs, naar het volgende werk fel, rest van de route rustiger. */
function drawWalkLayer() {
  layers.walk.clearLayers();
  const lines = [];
  if (tab === 'wandel' && walk) {
    walk.legs.forEach((l, k) => {
      const dash = l.schematic ? '2 8' : null;
      if (k < walk.i) lines.push([l.shape, { color: '#6f8784', weight: 4, opacity: 0.55, dashArray: dash }]);
      else if (k === walk.i && walk.status !== 'klaar') {
        if (navInfo?.pr && !l.schematic) { const { done, rest } = splitAt(l.shape, navInfo.pr); lines.push([done, { color: '#6f8784', weight: 4, opacity: 0.55 }]); lines.push([rest, { color: '#ff5c8a', weight: 7, opacity: 1 }]); }
        else lines.push([l.shape, { color: '#ff5c8a', weight: 7, opacity: 1, dashArray: dash }]);
      } else lines.push([l.shape, { color: '#ff5c8a', weight: 4, opacity: 0.45, dashArray: dash || '1 9' }]);
    });
  } else if (proposal) {
    for (const l of proposal.legs) lines.push([l.shape, { color: '#ff5c8a', weight: 5, opacity: 0.95, dashArray: l.schematic ? '2 8' : null }]);
  }
  for (const [shape, o] of lines) if (shape.length > 1) L.polyline(shape, { interactive: false, lineCap: 'round', lineJoin: 'round', ...o }).addTo(layers.walk);
  const sp = tab === 'wandel' && walk ? walk.start?.p : proposal?.start?.p, key = sp ? sp.join() : '';
  if (key !== drawWalkLayer.key) { drawWalkLayer.key = key; drawPOI(layers.poi, POI, INFO, sp ? { start: sp } : {}); }
}

/* ======================================================================
   LOGBOEK
   ====================================================================== */
let filt = 'all';
const status = (a) => (S().pos[a.id] ? (a.p ? 'Door jou verplaatst' : 'Door jou op de kaart gezet') : a.custom ? 'Eigen toevoeging, nog zonder plek' : 'Plek volgens de gratis routekaart van Mokum Tour');
function renderList() {
  const A = all(), seenN = A.filter((a) => S().seen[a.id]).length;
  $('progtxt').textContent = `${seenN} van ${A.length} gezien`; $('progbar').style.width = (A.length ? (seenN / A.length) * 100 : 0) + '%';
  const show = A.map((a, i) => ({ a, i })).filter(({ a }) => filt === 'all' || (filt === 'seen' && S().seen[a.id]) || (filt === 'todo' && !S().seen[a.id]) || (filt === 'nopos' && !posOf(a)));
  $('arts').innerHTML = show.map(({ a, i }) => {
    const p = posOf(a), st = S().stars[a.id] || 0, nt = S().notes[a.id], ph = ph1(a.id);
    return `<button class="art${p ? '' : ' nopos'}${S().seen[a.id] ? ' seen' : ''}" data-id="${esc(a.id)}">${ph ? `<img class="n" src="${esc(phUrl(ph))}" alt="" style="width:52px;height:52px;object-fit:cover;padding:0;border:2px solid var(--acc)">` : `<span class="n">${S().seen[a.id] ? '✓' : i + 1}</span>`}<h3>${ph ? `<span class="num">${i + 1}.</span>` : ''}${esc(a.t)}${ph && S().seen[a.id] ? ' ✓' : ''}</h3><p>${esc(a.a || 'Kunstenaar onbekend')}</p><p class="tag">${esc(p ? a.l : status(a))}${st ? ' · ' + '★'.repeat(st) : ''}${nt ? ' · notitie' : ''}</p></button>`;
  }).join('')
    + (filt === 'all' || filt === 'nopos' ? '<button class="art add" id="addart">+ Kunstwerk toevoegen</button>' : '')
    + (show.length ? '' : '<p class="small">Niets in deze selectie.</p>');
  document.querySelectorAll('#filters .btn').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.f === filt)));
}
function renderAllLists() { renderList(); renderRoute(); }
$('arts').addEventListener('click', (e) => {
  if (e.target.closest('#addart')) { const id = 'c' + Date.now().toString(36); S().custom.push({ id, t: 'Nieuw kunstwerk', a: '', d: '' }); save(); filt = 'all'; renderList(); openSheet(id, true); return; }
  const b = e.target.closest('.art'); if (b) openSheet(b.dataset.id);
});
$('filters').addEventListener('click', (e) => { const b = e.target.closest('[data-f]'); if (b) { filt = b.dataset.f; renderList(); } });
$('orph').textContent = ORPHANS + ' Kom je iets tegen dat hier niet staat? Voeg het toe en zet het op de kaart.';

/* ======================================================================
   Kunstwerkpaneel (bottom sheet op telefoon, zijpaneel op desktop)
   Volgorde: nummer en titel · kunstenaar en plek · navigeren, luisteren, gezien · beschrijving ·
             foto's · waardering · notities · bronnen en overige functies
   ====================================================================== */
let openId = null, opener = null, pickFor = null;
function openSheet(id, focusNote) {
  const A = all(), i = A.findIndex((a) => a.id === id); if (i < 0) return;
  const a = A[i], p = posOf(a), st = S().stars[a.id] || 0, seen = !!S().seen[a.id];
  if (!openId) opener = document.activeElement;
  openId = id;
  const isNext = walk && walk.status !== 'klaar' && nextId() === id;
  $('sheet').innerHTML = `<div class="grab" aria-hidden="true"></div>
  <div class="sh-top"><h3 id="sh-title" tabindex="-1"><span class="no">${i + 1}</span>${esc(a.t)}</h3><button class="x" type="button" data-act="close" aria-label="Sluiten">×</button></div>
  <p class="meta">${esc(a.a || 'Kunstenaar onbekend')}${a.custom ? '' : ' · ' + esc(a.l)}</p>
  <span class="badge">${esc(status(a))}</span>
  <div class="acts3">
    ${p ? `<button class="act" type="button" data-act="nav" ${isNext ? 'disabled' : ''}>${icon('wandel')}${isNext ? 'Je loopt erheen' : 'Loop hierheen'}</button>` : `<button class="act" type="button" data-act="place">${icon('loop')}Zet op kaart</button>`}
    <button class="act" type="button" data-act="speak" ${tts && (a.d || S().notes[a.id]) ? '' : 'disabled'}>${icon('luister')}Luister</button>
    <button class="act${seen ? ' pri' : ''}" type="button" data-act="seen" aria-pressed="${seen}">${icon('check')}${seen ? 'Gezien' : 'Markeer gezien'}</button>
  </div>
  <div id="navmsg"></div>
  ${a.d && !a.custom ? `<p class="desc">${esc(a.d)}</p>` : ''}
  <div class="gal">${(S().photos[a.id] || []).map((v, j) => `<div class="ph"><button class="ph" type="button" data-act="zoom" data-j="${j}" aria-label="Foto ${j + 1} groot bekijken" style="width:100%;height:100%"><img src="${esc(phUrl(v))}" alt="Foto van ${esc(a.t)}" loading="lazy"></button><button class="rm" type="button" data-act="rmph" data-j="${j}" aria-label="Verwijder foto">×</button></div>`).join('')}<button class="addph" type="button" data-act="addph">${uploading ? 'Bezig met uploaden…' : (S().photos[a.id] || []).length ? '+ Nog een foto' : '+ Foto toevoegen<br><span style="font-size:12px;font-weight:400">maak er een of kies uit je galerij</span>'}</button></div>
  <p class="upl">${assets ? '' : 'Foto’s worden zonder account klein op dit apparaat bewaard.'}</p>
  <div class="stars" role="group" aria-label="Jouw waardering">${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-star="${n}" class="${n <= st ? 'on' : ''}" aria-label="${n} van 5" aria-pressed="${n <= st}">★</button>`).join('')}<span>${st ? 'jouw waardering' : 'geef een waardering'}</span></div>
  ${a.custom ? `<label for="f-t">Titel</label><input id="f-t" value="${esc(a.t)}" maxlength="120"><label for="f-a">Kunstenaar</label><input id="f-a" value="${esc(a.a)}" maxlength="120">` : ''}
  <label for="f-n">${a.custom ? 'Beschrijving en notities' : 'Jouw notities'}</label>
  <textarea id="f-n" maxlength="1000" placeholder="Wat zag je, wat vond je ervan, beste fotoplek…">${esc(S().notes[a.id] || '')}</textarea>
  ${a.s ? `<p class="small">Bronnen: ${a.s.map((k) => `<a href="${esc(SRC[k][0])}" target="_blank" rel="noopener">${esc(SRC[k][1])}</a>`).join(' · ')}</p>` : ''}
  <details class="more"><summary>Meer opties</summary><div class="row">
    <a class="btn" href="https://www.google.com/search?tbm=isch&q=${encodeURIComponent('"' + a.t + '" Amsterdam Light Festival')}" target="_blank" rel="noopener">Foto’s van anderen online</a>
    ${p ? `<button class="btn" type="button" data-act="place">Verplaats op kaart</button>` : ''}
    ${S().pos[a.id] && a.p ? '<button class="btn" type="button" data-act="unplace">Oorspronkelijke plek</button>' : ''}
    ${a.custom ? '<button class="btn del" type="button" data-act="delete">Verwijder dit werk</button>' : ''}
  </div></details>
  <div class="nav"><button class="btn" type="button" data-act="prev">‹ Vorige</button><button class="btn" type="button" data-act="next">Volgende ›</button></div>`;
  $('sheet').classList.add('open');
  drawPins();
  if (p && (tab !== 'logboek' || innerWidth >= 900)) {
    // Op de telefoon in Ontdek: kaart in beeld halen zodat je ziet waar het werk staat.
    if (tab === 'ontdek' && innerWidth < 900) { const m = mapEl.getBoundingClientRect(); if (m.bottom < 80 || m.top > innerHeight * 0.4) mapEl.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); }
    centerOn(p);
  }
  setTimeout(() => { const f = focusNote ? ($('f-t') || $('f-n')) : $('sh-title'); f && f.focus({ preventScroll: true }); }, 50);
}
function closeSheet() {
  $('sheet').classList.remove('open'); openId = null; if (tts) try { tts.stop(); } catch {}
  drawPins();
  if (opener && opener.isConnected) opener.focus({ preventScroll: true }); opener = null;
}
function stepArt(d) { const A = all(), i = A.findIndex((a) => a.id === openId); openSheet(A[(i + d + A.length) % A.length].id); }

async function speakArt(id, b) {
  if (!tts) return;
  const a = byId(id), t = [a.t, a.a ? 'Van ' + a.a + '.' : '', a.custom ? '' : a.d, S().notes[id] ? 'Jouw notitie: ' + S().notes[id] : ''].filter(Boolean).join(' ');
  const label = b.lastChild;
  try { if (b.dataset.on) { tts.stop(); return; } b.dataset.on = 1; if (label?.nodeType === 3) label.textContent = 'Stop'; await tts.speak(t.slice(0, 2000), { language: 'nl' }); } catch {}
  if (b.isConnected) { delete b.dataset.on; if (label?.nodeType === 3) label.textContent = 'Luister'; }
}

async function navigateTo(id) {
  // Eén kunstwerk als wandeling, met een looproute vanaf je huidige locatie. Geen externe navigatieapp.
  msg('navmsg', 'Je locatie wordt gezocht…');
  let fix;
  try { fix = await geo.once(12000); }
  catch (err) {
    return msg('navmsg', `${GPS_FOUT[err.code] || GPS_FOUT[2]} <button class="btn" type="button" data-act="planfrom" style="margin-top:8px">Plan vanaf een vast startpunt</button>`, 'warn');
  }
  msg('navmsg', 'Looproute wordt berekend…');
  const rr = await routeOrStraight([fix.p, visitOf(id)]);
  msg('navmsg', '');
  closeSheet();
  beginWalk(WS.create({ kind: 'enkel', title: 'Naar ' + byId(id).t, stops: [id], start: { p: fix.p, n: 'Jouw locatie' }, legs: rr.legs, pace: prefs.pace, dwell: prefs.dwell }));
  if (rr.err) recalcState = { kind: 'bad', text: ROUTE_FOUT[rr.err] + ' Je ziet een schematische lijn.' };
}

$('sheet').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-act],[data-star]'); if (!b || !openId) return;
  const id = openId, act = b.dataset.act;
  if (b.dataset.star) { const n = +b.dataset.star; S().stars[id] = S().stars[id] === n ? 0 : n; if (!S().stars[id]) delete S().stars[id]; save(); renderList(); openSheet(id); $('sheet').querySelector(`[data-star="${n}"]`)?.focus(); return; }
  if (act === 'close') closeSheet();
  else if (act === 'nav') navigateTo(id);
  else if (act === 'planfrom') { closeSheet(); setTab('ontdek'); plannerState.werken = 'kies'; plannerState.kies = new Set([id]); plannerState.start = 'cs'; pick(ZELF); }
  else if (act === 'seen') {
    const was = S().seen[id];
    if (was) delete S().seen[id]; else S().seen[id] = Date.now();
    save(); renderAllLists();
    if (walk && nextId() === id && !was) { WS.markDone(walk, id); arrivedFor = null; persist(); renderWalk(); drawWalkLayer(); }
    openSheet(id); $('sheet').querySelector('[data-act=seen]')?.focus();
  } else if (act === 'place') {
    const a = byId(id); closeSheet(); if (tab === 'logboek' && innerWidth < 900) setTab('ontdek');
    startPlacing(`Tik op de kaart waar ‘${a.t}’ staat`, { done: (p) => { S().pos[id] = p; save(); renderList(); drawPins(); openSheet(id); }, cancel: () => openSheet(id) });
  } else if (act === 'unplace') { delete S().pos[id]; save(); renderList(); openSheet(id); }
  else if (act === 'addph') { pickFor = id; $('fileIn').click(); }
  else if (act === 'zoom') { $('lbimg').src = phUrl(S().photos[id][+b.dataset.j]); $('lb').classList.add('open'); }
  else if (act === 'rmph') {
    if (!b.dataset.arm) { b.dataset.arm = 1; b.textContent = 'Verwijder?'; return; }
    const j = +b.dataset.j, v = (S().photos[id] || [])[j]; if (v === undefined) return;
    S().photos[id].splice(j, 1); if (!S().photos[id].length) delete S().photos[id]; save();
    if (assets && !v.startsWith('data:')) try { assets.delete(v); } catch {}
    renderList(); openSheet(id);
  } else if (act === 'prev') stepArt(-1); else if (act === 'next') stepArt(1);
  else if (act === 'delete') {
    // Loop je naar dit werk? Dan stopt die wandeling: er is geen bestemming meer.
    if (walk && walk.stops.includes(id)) { walk = null; WS.save(null); geo.on && !locOn && geo.stop(); recalcState = null; renderWalk(); renderResume(); drawWalkLayer(); }
    S().custom = S().custom.filter((c) => c.id !== id); for (const k of ['seen', 'stars', 'notes', 'pos', 'photos']) delete S()[k][id]; save(); closeSheet(); renderList(); }
  else if (act === 'speak') speakArt(id, b);
});
let ntmr = 0;
$('sheet').addEventListener('input', (e) => {
  const id = openId; if (!id) return;
  if (e.target.id === 'f-n') { const v = e.target.value; if (v) S().notes[id] = v; else delete S().notes[id]; }
  else if (e.target.id === 'f-t' || e.target.id === 'f-a') { const c = S().custom.find((x) => x.id === id); if (c) { if (e.target.id === 'f-t') c.t = e.target.value || 'Eigen kunstwerk'; else c.a = e.target.value; } }
  clearTimeout(ntmr); ntmr = setTimeout(() => { save(); renderList(); }, 600);
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if ($('lb').classList.contains('open')) $('lb').classList.remove('open');
  else if (placing) $('placecancel').click();
  else if (openId) closeSheet();
});
$('lb').addEventListener('click', () => $('lb').classList.remove('open'));

/* Foto's: verkleind als data-URL op het apparaat (of als asset in je account). */
function shrink(file, max, q) { return new Promise((res, rej) => { const u = URL.createObjectURL(file), im = new Image(); im.onload = () => { const k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u); c.toBlob((b) => (b ? res(b) : rej(new Error('blob'))), 'image/jpeg', q); }; im.onerror = () => { URL.revokeObjectURL(u); rej(new Error('img')); }; im.src = u; }); }
const toData = (b) => new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); });
async function addPhotos(id, files) {
  uploading += files.length; if (openId === id) openSheet(id);
  for (const f of files) {
    try { let v; if (assets) { const b = await shrink(f, 1400, 0.82); v = (await assets.upload(b)).id; } else v = await toData(await shrink(f, 420, 0.72)); (S().photos[id] = S().photos[id] || []).push(v); save(); } catch {}
    uploading--;
  }
  renderList(); drawPins(); if (openId === id) openSheet(id);
}
$('fileIn').addEventListener('change', (e) => { const fs = [...e.target.files].filter((f) => f.type.startsWith('image/')); e.target.value = ''; if (pickFor && fs.length) addPhotos(pickFor, fs); });

/* ======================================================================
   Start
   ====================================================================== */
initUndo();
// Hoogte van het bovenste wandelkaartje als CSS-variabele, zodat de volg-mij-knop er net onder staat.
new ResizeObserver(() => document.body.style.setProperty('--ht', ($('hudtop').offsetHeight || 0) + 'px')).observe($('hudtop'));
// Hoogte van het onderste kaartje: de undo-balk staat erboven en niet over de knoppen (DD-103).
new ResizeObserver(() => document.body.style.setProperty('--hb', ($('hudbot').offsetHeight || 0) + 'px')).observe($('hudbot'));
renderVanaf(); renderChips(); renderRoute(); renderList(); renderResume(); drawRoutes(); drawPins();
// Eerder zelf "onthoud" aangevinkt en de browser geeft al toestemming: meteen vanaf jouw locatie.
if (prefs.loc) geo.granted().then((g) => { if (g) useLocation(); });
const startTab = (location.hash || '').slice(1);
setTab(['ontdek', 'wandel', 'logboek'].includes(startTab) ? startTab : (walk && walk.status === 'actief' ? 'wandel' : 'ontdek'));
// Hervatten na herladen: GPS alleen automatisch als er al toestemming is.
if (walk && walk.status === 'actief') {
  geo.granted().then((g) => { if (g) geo.start(); else renderWalk(); });
  if (walk.needsGeo || !walk.legs.length) recalc('herladen');
}
initAccount({
  onRemote: () => { renderAllLists(); drawPins(); if (openId && all().some((a) => a.id === openId)) openSheet(openId); },
  onSync: (t) => { $('sync').textContent = t; },
  onTts: (t) => { tts = t; },
  onAssets: (as) => { assets = as; },
});
// Voor tests en foutopsporing.
window.__alf = { get walk() { return walk; }, get tab() { return tab; }, map, GEO, NAV, PROVIDER: routing.PROVIDER };
