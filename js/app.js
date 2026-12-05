/* Lichtfestival wandelgids: Ontdek, Wandel en Logboek.
   Werkt volledig in de browser. Gegevens blijven op het apparaat (zie storage.js en walk-state.js). */
/* global ART, R, POI, INFO, ORPHANS, SRC */
import { GEO } from './geodata.js';
import * as routing from './routing.js';
import { plan, PACES, kmhToMps } from './route-optimizer.js';
import { NAV, hav, lineLen, splitAt, currentManeuver, step, fmtDist, fmtMin } from './navigation.js';
import * as WS from './walk-state.js';
import { createGeo } from './geolocation.js';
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
  const g = routeGeo(cur);
  if (g) map.fitBounds(L.latLngBounds(legsLine(g.legs)), { padding: [24, 24] });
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
  const order = [...R.filter((r) => r.id !== cur), R.find((r) => r.id === cur)];
  for (const r of order) {
    const on = r.id === cur && !dim, line = legsLine(routeGeo(r.id).legs);
    L.polyline(line, { color: r.c, weight: on ? 9 : 3, opacity: on ? 0.28 : 0.18, interactive: false, lineCap: 'round', lineJoin: 'round' }).addTo(layers.route);
    if (on) L.polyline(line, { color: r.c, weight: 3.5, opacity: 1, dashArray: '10 8', className: 'glow', interactive: false, lineCap: 'round', lineJoin: 'round' }).addTo(layers.route);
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
   ONTDEK: festivalroutes
   ====================================================================== */
let cur = (() => { try { return localStorage.getItem('alf-route') || 'A'; } catch { return 'A'; } })();
if (!R.some((r) => r.id === cur)) cur = 'A';
const entry = { mode: 'begin', k: 0, rev: false };
let startMoreOpen = false;

$('chips').innerHTML = R.map((r) => `<button class="chip" data-id="${r.id}" aria-pressed="false"><i style="background:${r.c}"></i>${esc(r.n)} <span class="muted" style="font-weight:400">${(routeGeo(r.id).m / 1000).toFixed(1).replace('.', ',')} km</span></button>`).join('');
$('chips').addEventListener('click', (e) => { const b = e.target.closest('.chip'); if (b) pick(b.dataset.id); });

function pick(id) {
  cur = id; try { localStorage.setItem('alf-route', id); } catch {}
  entry.k = 0; clearProposal(); renderRoute(); drawRoutes(); drawPins(); fitCurrent();
}

function renderRoute() {
  const r = R.find((x) => x.id === cur), ids = entry.rev ? [...r.via].reverse() : r.via, g = routeGeo(r.id, entry.rev);
  const from = poi(entry.rev ? r.to : r.from), to = poi(entry.rev ? r.from : r.to);
  const walkS = g.m / speed(), dwellS = ids.length * prefs.dwell;
  $('route').innerHTML = `<h2 style="color:${r.c}">${esc(r.n)}</h2>
  <p style="margin:6px 0 0">${esc(r.s)}</p>
  <div class="stats">
    <div><b>${fmtDist(g.m)}</b>looproute</div>
    <div><b>${fmtMin(walkS)}</b>lopen</div>
    <div><b>± ${fmtMin(walkS + dwellS)}</b>met kijken</div>
    <div><b>${ids.length}</b>kunstwerken</div>
  </div>
  <p class="small" style="margin-top:0">Van <b>${esc(from.n)}</b> naar <b>${esc(to.n)}</b> · tempo ${PACES[prefs.pace].n.toLowerCase()} (± ${String(PACES[prefs.pace].kmh).replace('.', ',')} km/u), ${Math.round(prefs.dwell / 60)} min per werk</p>
  <form class="startopts" id="startform">
    <button class="btn pri wide cta" type="submit">${icon('wandel')} Start wandeling${entry.mode === 'begin' && !entry.rev ? ` bij ${esc(from.n)}` : ''}</button>
    <details class="more" id="startmore" ${entry.mode !== 'begin' || entry.rev || startMoreOpen ? 'open' : ''}><summary>Andere startplek of richting</summary>
      <div class="startopts">
        <fieldset class="seg"><legend>Waar begin je?</legend>
          ${[['begin', 'Bij ' + from.n], ['gps', 'Vanaf mijn locatie'], ['werk', 'Bij een kunstwerk']].map(([v, t]) => `<label><input type="radio" name="mode" value="${v}" ${entry.mode === v ? 'checked' : ''}><span>${esc(t)}</span></label>`).join('')}
        </fieldset>
        ${entry.mode === 'werk' ? `<label class="vh" for="entryk">Instappen bij</label><select id="entryk">${ids.map((id, k) => `<option value="${k}" ${k === entry.k ? 'selected' : ''}>${noOf(id)}. ${esc(byId(id).t)}${S().seen[id] ? ' ✓' : ''}</option>`).join('')}</select>` : ''}
        ${entry.mode === 'gps' ? `<p class="notice">Je locatie wordt naar de routeringsdienst van FOSSGIS gestuurd om de aansluiting op de route te berekenen. Er wordt niets bewaard in deze app.</p>` : ''}
        <label class="check"><input type="checkbox" id="rev" ${entry.rev ? 'checked' : ''}> Andersom lopen</label>
      </div>
    </details>
  </form>
  <div id="entrymsg"></div>
  <details class="more"><summary>De ${ids.length} kunstwerken op deze route</summary>
    <ol class="vial">${ids.map((id) => `<li><button class="vb${S().seen[id] ? ' seen' : ''}" data-id="${id}"><b>${noOf(id)}</b>${esc(byId(id).t)}${S().seen[id] ? ' ✓' : ''}</button></li>`).join('')}</ol>
  </details>`;
  document.querySelectorAll('.chip').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.id === cur)));
}
$('route').addEventListener('change', (e) => {
  if (e.target.name === 'mode') { entry.mode = e.target.value; renderRoute(); $('route').querySelector(`input[value=${entry.mode}]`)?.focus(); }
  else if (e.target.id === 'entryk') entry.k = +e.target.value;
  else if (e.target.id === 'rev') { entry.rev = e.target.checked; entry.k = 0; renderRoute(); $('rev').focus(); }
});
$('route').addEventListener('click', (e) => { const b = e.target.closest('.vb'); if (b) openSheet(b.dataset.id); });
$('route').addEventListener('toggle', (e) => { if (e.target.id === 'startmore') startMoreOpen = e.target.open; }, true);
$('route').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = e.target.querySelector('button[type=submit]'); btn.disabled = true;
  try { await startFixed(); } finally { if (btn.isConnected) btn.disabled = false; }
});

const msg = (el, html, kind = '') => { $(el).innerHTML = html ? `<p class="msg ${kind}" role="status">${html}</p>` : ''; };
const GPS_FOUT = {
  1: 'Geen toestemming voor je locatie. Kies een ander startpunt, of sta locatie toe in je browserinstellingen.',
  2: 'Je locatie is nu niet te bepalen. Kies een ander startpunt.',
  3: 'Het duurt te lang om je locatie te vinden. Probeer het buiten nog eens, of kies een ander startpunt.',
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

async function startFixed() {
  const r = R.find((x) => x.id === cur), ids = entry.rev ? [...r.via].reverse() : [...r.via], g = routeGeo(r.id, entry.rev);
  const from = poi(entry.rev ? r.to : r.from), to = poi(entry.rev ? r.from : r.to);
  const base = { kind: 'vast', routeId: r.id, dir: entry.rev ? 'terug' : 'heen', title: r.n + (entry.rev ? ' (andersom)' : ''), pace: prefs.pace, dwell: prefs.dwell, end: { p: GEO.visit[to.id], n: to.n } };
  msg('entrymsg', '');
  if (entry.mode === 'begin') return beginWalk(WS.create({ ...base, stops: ids, start: { p: GEO.visit[from.id], n: from.n }, legs: cloneLegs(g.legs) }));

  let k = entry.k, firstLeg, startPt, startN, note = '';
  if (entry.mode === 'gps') {
    msg('entrymsg', 'Je locatie wordt gezocht…');
    let fix;
    try { fix = await geo.once(15000); } catch (err) { return msg('entrymsg', GPS_FOUT[err.code] || GPS_FOUT[2], 'bad'); }
    if (fix.acc > 150) note = `Je locatie is nog onnauwkeurig (± ${Math.round(fix.acc)} m). De aansluiting kan iets afwijken.`;
    msg('entrymsg', 'Aansluiting op de route wordt berekend…');
    // Instappen bij het werk dat je over het voetpadennetwerk het snelst bereikt.
    let mx;
    try { mx = await routing.matrix([fix.p], ids.map(visitOf)); }
    catch (err) { return msg('entrymsg', (ROUTE_FOUT[err.kind] || ROUTE_FOUT.onbereikbaar) + ' Kies “Bij een kunstwerk” om zonder aansluiting te starten.', 'bad'); }
    const row = mx.m[0];
    k = row.reduce((b, d, j) => (d != null && (b < 0 || d < row[b]) ? j : b), -1);
    if (k < 0) return msg('entrymsg', 'Vanaf jouw plek is geen looproute naar deze festivalroute gevonden.', 'bad');
    const rr = await routeOrStraight([fix.p, visitOf(ids[k])]);
    firstLeg = rr.legs[0]; startPt = fix.p; startN = 'Jouw locatie';
    if (rr.err) note += ' Het eerste stuk is schematisch: ' + ROUTE_FOUT[rr.err];
  } else {
    const p = visitOf(ids[k]);
    firstLeg = { shape: [p, p], m: 0, s: 0, man: [] }; startPt = p; startN = byId(ids[k]).t;
  }
  const before = ids.slice(0, k);
  const legs = [firstLeg, ...cloneLegs(g.legs.slice(k + 1))];
  showProposal({
    ...base, stops: ids.slice(k), start: { p: startPt, n: startN }, legs,
    excluded: before, note,
    extend: before.length ? async () => {
      // Werken vóór het instappunt achteraan toevoegen, in festivalvolgorde.
      const tail = [visitOf(ids[ids.length - 1]), ...before.map(visitOf)];
      const rr = await routeOrStraight(tail);
      return { stops: [...ids.slice(k), ...before], legs: [firstLeg, ...cloneLegs(g.legs.slice(k + 1, g.legs.length - 1)), ...rr.legs], end: null, excluded: [], note: rr.err ? 'Het laatste stuk is schematisch: ' + ROUTE_FOUT[rr.err] : '' };
    } : null,
  }, 'entrymsg');
}

/* ======================================================================
   Routevoorstel (vaste route met instappunt, of persoonlijke route)
   ====================================================================== */
let proposal = null, proposalHost = null;
function clearProposal() { proposal = null; if (proposalHost) $(proposalHost).innerHTML = ''; proposalHost = null; drawWalkLayer(); drawRoutes(); }
function showProposal(p, host) {
  if (proposalHost && proposalHost !== host) $(proposalHost).innerHTML = '';
  proposal = p; proposalHost = host;
  const walkM = p.legs.reduce((a, l) => a + l.m, 0), walkS = walkM / speed(p.pace), totalS = walkS + p.stops.length * p.dwell;
  const schem = p.legs.some((l) => l.schematic);
  $(host).innerHTML = `<div class="card" style="margin-top:12px;border-color:var(--acc)" tabindex="-1" id="propcard">
    <h3 style="font-size:20px">Routevoorstel</h3>
    ${schem ? '<p><span class="schem">Deels schematisch</span> Rechte lijnen zijn géén looproute.</p>' : ''}
    <div class="stats"><div><b>${fmtDist(walkM)}</b>lopen</div><div><b>${fmtMin(walkS)}</b>looptijd</div><div><b>± ${fmtMin(totalS)}</b>met kijken</div><div><b>${p.stops.length}</b>werken</div></div>
    <p class="small" style="margin-top:0">Start: <b>${esc(p.start.n)}</b>${p.end ? ` · Eind: <b>${esc(p.end.n)}</b>` : ' · Geen vast eindpunt'}</p>
    ${p.note ? `<p class="msg warn">${esc(p.note)}</p>` : ''}
    ${p.kind === 'eigen' ? '<p class="small" style="margin-top:0">Volgorde berekend met een heuristiek: kort, maar niet gegarandeerd de kortst mogelijke.</p>' : ''}
    <ol class="vial">${p.stops.map((id) => `<li><button class="vb${S().seen[id] ? ' seen' : ''}" data-id="${id}" type="button"><b>${noOf(id)}</b>${esc(byId(id).t)}${S().seen[id] ? ' ✓' : ''}</button></li>`).join('')}</ol>
    ${p.excluded?.length ? `<details class="more"><summary>${p.excluded.length} ${p.excluded.length === 1 ? 'werk' : 'werken'} niet in deze route${p.excludedWhy ? ` (${esc(p.excludedWhy)})` : ''}</summary><p class="small" style="margin-top:0">Niet in deze route: ${p.excluded.map((id) => `${noOf(id)}. ${esc(byId(id).t)}`).join(', ')}</p></details>` : ''}
    <div class="row" style="margin-top:12px">
      <button class="btn pri" type="button" data-p="go">${icon('wandel')} Start deze wandeling</button>
      ${p.extend ? `<button class="btn" type="button" data-p="extend">Neem ook de ${p.excluded.length} overgeslagen werken mee</button>` : ''}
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
  else if (b.dataset.p === 'extend') { b.disabled = true; b.textContent = 'Route wordt berekend…'; const x = await proposal.extend(); showProposal({ ...proposal, ...x, extend: null }, proposalHost); }
});
$('p-ontdek').addEventListener('click', (e) => { const b = e.target.closest('#proposal .vb, #entrymsg .vb'); if (b) openSheet(b.dataset.id); });

/* ======================================================================
   ONTDEK: persoonlijke route
   ====================================================================== */
const plannerState = { start: 'cs', startArt: ART[0].id, startPt: null, tijd: '60', eigen: 75, werken: 'todo', fav: false, kies: new Set(), end: 'geen', endPt: null };
const seg = (name, opts, val, legend) => `<fieldset class="seg"><legend>${legend}</legend>${opts.map(([v, t]) => `<label><input type="radio" name="${name}" value="${v}" ${String(val) === String(v) ? 'checked' : ''}><span>${t}</span></label>`).join('')}</fieldset>`;
function renderPlanner() {
  const st = plannerState, dyn = st.start === 'gps' || st.start === 'kaart' || st.end === 'kaart';
  $('planner').innerHTML = `
    <div><label class="small" for="pl-start" style="display:block;margin:0 0 6px">Startpunt</label>
      <select id="pl-start" class="sel">${[['gps', 'Mijn huidige locatie'], ['kaart', st.startPt ? 'Gekozen plek op de kaart ✓' : 'Kies een plek op de kaart'], ...POI.map((p) => [p.id, p.n]), ['werk', 'Bij een kunstwerk']].map(([v, t]) => `<option value="${v}" ${st.start === v ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>
      ${st.start === 'werk' ? `<select id="pl-startart" class="sel" style="margin-top:6px" aria-label="Startkunstwerk">${ART.map((a) => `<option value="${a.id}" ${st.startArt === a.id ? 'selected' : ''}>${noOf(a.id)}. ${esc(a.t)}</option>`).join('')}</select>` : ''}
      ${st.start === 'kaart' ? `<button class="btn" type="button" id="pl-pickstart" style="margin-top:6px">${st.startPt ? 'Andere plek kiezen' : 'Tik op de kaart'}</button>` : ''}
    </div>
    ${seg('tijd', [['30', '30 min'], ['60', '1 uur'], ['90', '1,5 uur'], ['120', '2 uur'], ['eigen', 'Eigen tijd'], ['geen', 'Geen limiet']], st.tijd, 'Beschikbare tijd')}
    ${st.tijd === 'eigen' ? `<label class="check" style="min-height:0">Minuten <input type="number" id="pl-eigen" min="10" max="480" step="5" value="${st.eigen}"></label>` : ''}
    <div>${seg('werken', [['todo', 'Nog niet gezien'], ['all', 'Alle werken'], ['kies', 'Zelf kiezen']], st.werken, 'Welke kunstwerken')}
      <label class="check"><input type="checkbox" id="pl-fav" ${st.fav ? 'checked' : ''}> Ook favorieten opnieuw bekijken (★★★★ of meer)</label>
      ${st.werken === 'kies' ? `<div class="picklist" role="group" aria-label="Kies kunstwerken">${ART.map((a) => `<label class="check"><input type="checkbox" name="kies" value="${a.id}" ${st.kies.has(a.id) ? 'checked' : ''}> ${noOf(a.id)}. ${esc(a.t)}${S().seen[a.id] ? ' ✓' : ''}</label>`).join('')}</div>` : ''}
    </div>
    ${seg('pace', Object.entries(PACES).map(([k, v]) => [k, `${v.n} <span class="muted">&nbsp;± ${String(v.kmh).replace('.', ',')} km/u</span>`]), prefs.pace, 'Wandeltempo (schatting)')}
    ${seg('dwell', [['120', '2 min'], ['300', '5 min'], ['600', '10 min']], prefs.dwell, 'Kijktijd per kunstwerk')}
    <div><label class="small" for="pl-end" style="display:block;margin:0 0 6px">Eindpunt</label>
      <select id="pl-end" class="sel">${[['geen', 'Geen vast eindpunt'], ['start', 'Terug naar het startpunt'], ['cs', 'Centraal Station'], ['metro', 'Dichtstbijzijnde metrostation'], ['kaart', st.endPt ? 'Gekozen plek op de kaart ✓' : 'Kies een plek op de kaart']].map(([v, t]) => `<option value="${v}" ${st.end === v ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>
      ${st.end === 'kaart' ? `<button class="btn" type="button" id="pl-pickend" style="margin-top:6px">${st.endPt ? 'Andere plek kiezen' : 'Tik op de kaart'}</button>` : ''}
    </div>
    ${dyn ? '<p class="notice">Om de route te berekenen wordt je start- of eindpunt naar de routeringsdienst van FOSSGIS gestuurd. Deze app bewaart geen locatiegeschiedenis.</p>' : ''}
    <button class="btn pri wide" type="submit">Bereken mijn route</button>
    <div id="planmsg"></div>`;
  $('planner').querySelectorAll('select').forEach((s) => { s.style.cssText += 'min-height:44px;width:100%;border-radius:10px;border:1px solid var(--line-2);background:var(--bg);padding:6px 10px'; });
}
$('planopen').addEventListener('click', () => {
  const open = $('planner').hidden; $('planner').hidden = !open; $('planopen').setAttribute('aria-expanded', String(open));
  $('planopen').textContent = open ? 'Verberg instellingen' : 'Stel je route samen';
  if (open) { renderPlanner(); $('pl-start').focus(); }
});
$('planner').addEventListener('change', (e) => {
  const t = e.target, st = plannerState; let rerender = true;
  if (t.id === 'pl-start') st.start = t.value;
  else if (t.id === 'pl-startart') { st.startArt = t.value; rerender = false; }
  else if (t.name === 'tijd') st.tijd = t.value;
  else if (t.id === 'pl-eigen') { st.eigen = Math.max(10, Math.min(480, +t.value || 60)); rerender = false; }
  else if (t.name === 'werken') st.werken = t.value;
  else if (t.id === 'pl-fav') { st.fav = t.checked; rerender = false; }
  else if (t.name === 'kies') { t.checked ? st.kies.add(t.value) : st.kies.delete(t.value); rerender = false; }
  else if (t.name === 'pace') { prefs.pace = t.value; savePrefs(); renderRoute(); rerender = false; }
  else if (t.name === 'dwell') { prefs.dwell = +t.value; savePrefs(); renderRoute(); rerender = false; }
  else if (t.id === 'pl-end') st.end = t.value;
  if (rerender) { const id = t.id || null, nm = t.name, v = t.value; renderPlanner(); (id ? $(id) : $('planner').querySelector(`input[name=${nm}][value="${v}"]`))?.focus(); }
});
$('planner').addEventListener('click', (e) => {
  if (e.target.id === 'pl-pickstart') startPlacing('Tik op de kaart waar je begint', { done: (p) => { plannerState.startPt = p; renderPlanner(); drawPOI(layers.poi, POI, INFO, { start: p }); $('pl-start').focus(); } });
  if (e.target.id === 'pl-pickend') startPlacing('Tik op de kaart waar je wilt eindigen', { done: (p) => { plannerState.endPt = p; renderPlanner(); $('pl-end').focus(); } });
});
$('planner').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = e.target.querySelector('button[type=submit]'); btn.disabled = true; btn.textContent = 'Bezig…';
  try { await computePersonal(); } finally { if (btn.isConnected) { btn.disabled = false; btn.textContent = 'Bereken mijn route'; } }
});

async function computePersonal() {
  const st = plannerState, pm = (h, k) => msg('planmsg', h, k);
  pm('');
  // 1. Startpunt
  let start;
  if (st.start === 'gps') {
    pm('Je locatie wordt gezocht…');
    try { const f = await geo.once(15000); start = { p: f.p, n: 'Jouw locatie', dyn: true }; }
    catch (err) { return pm(GPS_FOUT[err.code] || GPS_FOUT[2], 'bad'); }
  } else if (st.start === 'kaart') {
    if (!st.startPt) return pm('Kies eerst een startplek op de kaart.', 'warn');
    start = { p: st.startPt, n: 'Gekozen startplek', dyn: true };
  } else if (st.start === 'werk') start = { p: GEO.visit[st.startArt], n: byId(st.startArt).t, node: st.startArt };
  else start = { p: GEO.visit[st.start], n: poi(st.start).n, node: st.start };

  // 2. Kandidaten
  let cands = ART.map((a) => a.id);
  if (st.werken === 'todo') cands = cands.filter((id) => !S().seen[id]);
  if (st.werken === 'kies') cands = cands.filter((id) => st.kies.has(id));
  if (st.fav) for (const a of ART) if (S().seen[a.id] && (S().stars[a.id] || 0) >= 4 && !cands.includes(a.id)) cands.push(a.id);
  if (start.node && cands.includes(start.node)) cands = [start.node, ...cands.filter((x) => x !== start.node)];
  if (!cands.length) return pm(st.werken === 'kies' ? 'Kies minstens één kunstwerk.' : 'Je hebt alle kunstwerken al gezien. Kies “Alle werken” of zet favorieten aan.', 'warn');

  // 3. Eindpunt
  let end = null;
  if (st.end === 'start') end = { ...start };
  else if (st.end === 'cs') end = { p: GEO.visit.cs, n: 'Centraal Station', node: 'cs' };
  else if (st.end === 'kaart') { if (!st.endPt) return pm('Kies eerst een eindplek op de kaart.', 'warn'); end = { p: st.endPt, n: 'Gekozen eindplek', dyn: true }; }

  // 4. Wandelafstanden: vooraf berekende matrix + alleen wat nodig is voor dynamische punten.
  pm('Wandelafstanden worden berekend…');
  const idx = Object.fromEntries(GEO.ids.map((id, i) => [id, i]));
  const dynRows = {};
  try {
    if (start.dyn) dynRows.S = (await routing.matrix([start.p], GEO.ids.map((id) => GEO.visit[id]))).m[0];
    if (end && end.dyn && !(st.end === 'start')) dynRows.E = (await routing.matrix([end.p], GEO.ids.map((id) => GEO.visit[id]))).m[0];
  } catch (err) { return pm((ROUTE_FOUT[err.kind] || ROUTE_FOUT.onbereikbaar) + ' Kies een vast startpunt (bijv. Centraal Station) om zonder routeringsdienst te plannen.', 'bad'); }
  const D = (a, b) => {
    if (a === b) return 0;
    if (a === 'S' || b === 'S') { const o = a === 'S' ? b : a; if (o === 'E') return st.end === 'start' ? 0 : hav(start.p, end.p) * 1.3; return dynRows.S[idx[o]]; }
    if (a === 'E' || b === 'E') { const o = a === 'E' ? b : a; return st.end === 'start' ? dynRows.S[idx[o]] : dynRows.E[idx[o]]; }
    return GEO.matrix.m[idx[a]][idx[b]];
  };
  const sNode = start.dyn ? 'S' : start.node;
  let eNode = end ? (end.dyn ? 'E' : end.node) : null;
  if (st.end === 'start' && !start.dyn) eNode = start.node;
  const budget = st.tijd === 'geen' ? null : (st.tijd === 'eigen' ? st.eigen : +st.tijd) * 60;
  const run = (endNode) => plan({ dist: D, start: sNode, end: endNode, cands, speed: speed(), dwell: prefs.dwell, budget, weight: (n) => (S().seen[n] ? 0.6 : 1) });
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
    const needS = nearest / speed() + prefs.dwell + (eNode ? 0 : 0);
    return pm(budget ? `Tijdslimiet ontoereikend: het dichtstbijzijnde werk is al ± ${fmtMin(nearest / speed())} lopen, plus ${Math.round(prefs.dwell / 60)} min kijken (samen ± ${fmtMin(needS)}). Kies meer tijd of een andere start.` : 'Geen route gevonden.', 'bad');
  }

  // 5. Looproute over het voetpadennetwerk voor de gekozen volgorde.
  pm('Looproute wordt berekend…');
  const pts = [start.p, ...res.stops.map((id) => GEO.visit[id]), ...(end ? [end.p] : [])];
  const rr = await routeOrStraight(pts);
  pm('');
  const excluded = [...res.left, ...res.unreachable];
  showProposal({
    kind: 'eigen', title: 'Mijn route', stops: res.stops, start: { p: start.p, n: start.n }, end: end ? { p: end.p, n: end.n } : null,
    legs: rr.legs, pace: prefs.pace, dwell: prefs.dwell,
    excluded, excludedWhy: res.unreachable.length ? 'niet bereikbaar te voet' : budget ? 'past niet in je tijd' : '',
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
  if (go) { setTab('ontdek'); if (go.dataset.go === 'plan' && $('planner').hidden) $('planopen').click(); return; }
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
  else if (act === 'planfrom') { closeSheet(); setTab('ontdek'); plannerState.werken = 'kies'; plannerState.kies = new Set([id]); plannerState.start = 'cs'; if ($('planner').hidden) $('planopen').click(); else renderPlanner(); }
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
renderRoute(); renderList(); renderResume(); drawRoutes(); drawPins();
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
