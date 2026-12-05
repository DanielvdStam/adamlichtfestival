/* Wandelstatus: wat er gelopen wordt, waar je bent in de route, en wat er bezocht of overgeslagen is.
   Staat los van het logboek (alf15-state), zodat bestaande gegevens onaangeroerd blijven.
   Er wordt GEEN GPS-geschiedenis bewaard: alleen de geplande route en je voortgang.

   walk = {
     v: 1,
     kind: 'vast' | 'eigen' | 'enkel',      vaste festivalroute, persoonlijke route of naar één kunstwerk
     routeId, dir: 'heen' | 'terug',        alleen bij 'vast'
     title,
     stops: [artId…],                       geordend
     i: index van de volgende stop in stops (stops.length = alles gehad)
     done: [artId…], skipped: [artId…],
     start: { p:[lat,lon], n:'naam' }, end: { p, n } | null,
     legs: [{ shape, m, s, man, schematic? }]   legs[k] loopt naar stops[k]; legs[stops.length] naar end
     pace: 'rustig'|'normaal'|'stevig', dwell: seconden per kunstwerk,
     status: 'actief' | 'gepauzeerd' | 'klaar',
     startedAt, updatedAt
   }                                                                                              */

export const WALK_KEY = 'alf15-walk';

export function load(storage = globalThis.localStorage) {
  try {
    const w = JSON.parse(storage.getItem(WALK_KEY));
    if (!w || w.v !== 1 || !Array.isArray(w.stops) || !Array.isArray(w.legs)) return null;
    return w;
  } catch { return null; }
}

export function save(w, storage = globalThis.localStorage) {
  if (!w) { try { storage.removeItem(WALK_KEY); } catch {} return true; }
  w.updatedAt = Date.now();
  try { storage.setItem(WALK_KEY, JSON.stringify(w)); return true; }
  catch {
    // Opslag vol (bijv. door foto's): bewaar de wandeling zonder routegeometrie; die wordt dan opnieuw berekend.
    try { storage.setItem(WALK_KEY, JSON.stringify({ ...w, legs: [], needsGeo: true })); } catch {}
    return false;
  }
}

export function create(o) {
  return {
    v: 1, kind: o.kind, routeId: o.routeId || null, dir: o.dir || 'heen', title: o.title,
    stops: [...o.stops], i: 0, done: [], skipped: [],
    start: o.start, end: o.end || null, legs: o.legs || [],
    pace: o.pace || 'normaal', dwell: o.dwell ?? 300,
    status: 'actief', startedAt: Date.now(), updatedAt: Date.now(),
  };
}

export const nextId = (w) => (w && w.i < w.stops.length ? w.stops[w.i] : null);
export const remaining = (w) => w.stops.slice(w.i);

/** Ga door naar de eerstvolgende stop die nog niet gehad is. */
function advance(w) {
  while (w.i < w.stops.length && (w.done.includes(w.stops[w.i]) || w.skipped.includes(w.stops[w.i]))) w.i++;
  if (w.i >= w.stops.length && !w.end) w.status = 'klaar';
  return w;
}

/** Markeer de volgende stop als bezocht. Geeft een undo-record terug. */
export function markDone(w, id = nextId(w)) {
  const undo = { i: w.i, done: [...w.done], skipped: [...w.skipped], status: w.status };
  if (id && !w.done.includes(id)) w.done.push(id);
  w.skipped = w.skipped.filter((x) => x !== id);
  advance(w);
  return undo;
}

export function skip(w, id = nextId(w)) {
  const undo = { i: w.i, done: [...w.done], skipped: [...w.skipped], status: w.status };
  if (id && !w.skipped.includes(id)) w.skipped.push(id);
  advance(w);
  return undo;
}

export function undo(w, u) {
  if (!u) return w;
  Object.assign(w, { i: u.i, done: u.done, skipped: u.skipped, status: u.status });
  return w;
}

/** Maak een andere stop de volgende. De volgorde van de rest blijft gelijk; de route vanaf hier moet opnieuw. */
export function setNext(w, id) {
  const j = w.stops.indexOf(id);
  if (j < 0 || j < w.i) {
    // eerder overgeslagen of al gehad: terugzetten op de volgende plek
    w.done = w.done.filter((x) => x !== id); w.skipped = w.skipped.filter((x) => x !== id);
    if (j >= 0) w.stops.splice(j, 1); else if (j < 0 && !id) return w;
    w.i = Math.min(w.i, w.stops.length);
    w.stops.splice(w.i, 0, id);
  } else {
    w.stops.splice(j, 1); w.stops.splice(w.i, 0, id);
  }
  w.status = 'actief';
  return w;
}

/** Na een herberekening vanaf de huidige plek: vervang de etappes vanaf de volgende stop. */
export function replaceLegsFrom(w, legs) {
  w.legs = [...w.legs.slice(0, w.i), ...legs];
  return w;
}
