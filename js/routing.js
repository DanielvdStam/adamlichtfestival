/* Routing-adapter. Dit is de enige plek die weet met welke routeringsdienst de app praat.
   De rest van de app ziet alleen het neutrale formaat hieronder, zodat de provider vervangbaar is
   (eigen Valhalla-server, OSRM met voetgangersprofiel, openrouteservice …). Zie design/ROUTING.md.

   Route:  { legs:[{ shape:[[lat,lon],…], m, s, man:[{ t:'instructie', i:beginIndexInShape, m }] }], m, s }
   Matrix: { m:[[meters]], s:[[seconden]] }   (null = geen route tussen die punten)
   Fouten: RoutingError met kind 'onbereikbaar' | 'limiet' | 'geen-route' | 'afgebroken'           */

export const PROVIDER = {
  naam: 'Valhalla (openbare server van FOSSGIS e.V.)',
  url: 'https://valhalla1.openstreetmap.de',
  // Gevraagd door het Valhalla-project voor apps die de openbare server gebruiken.
  clientId: 'alf15-wandelgids',
  attributie: 'Looproutes: <a href="https://valhalla.github.io/valhalla/">Valhalla</a> via <a href="https://www.fossgis.de/">FOSSGIS e.V.</a>',
  // Maximaal één aanvraag per seconde (gebruiksvoorwaarden FOSSGIS-routeringsservers).
  minGapMs: 1100,
};

export class RoutingError extends Error {
  constructor(kind, msg) { super(msg || kind); this.kind = kind; }
}

/* ---------- Polyline (precisie 6, zoals Valhalla die levert) ---------- */
export function decodePolyline(str, precision = 6) {
  const f = 10 ** precision, out = [];
  let i = 0, lat = 0, lon = 0;
  while (i < str.length) {
    for (const k of [0, 1]) {
      let b, shift = 0, res = 0;
      do { b = str.charCodeAt(i++) - 63; res |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
      const d = res & 1 ? ~(res >> 1) : res >> 1;
      if (k === 0) lat += d; else lon += d;
    }
    out.push([+(lat / f).toFixed(6), +(lon / f).toFixed(6)]);
  }
  return out;
}

/* ---------- Wachtrij: nooit vaker dan één aanvraag per seconde ---------- */
let chain = Promise.resolve(), last = 0;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function slot() {
  const p = chain.then(async () => {
    const gap = last + PROVIDER.minGapMs - Date.now();
    if (gap > 0) await wait(gap);
    last = Date.now();
  });
  chain = p.catch(() => {});
  return p;
}

const cache = new Map();
const CACHE_MAX = 40;

async function call(endpoint, body, { signal } = {}) {
  const key = endpoint + JSON.stringify(body);
  if (cache.has(key)) return cache.get(key);
  await slot();
  if (signal?.aborted) throw new RoutingError('afgebroken');
  let res;
  try {
    res = await fetch(`${PROVIDER.url}/${endpoint}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Client-Id': PROVIDER.clientId },
      body: JSON.stringify(body),
      signal,
    });
  } catch (e) {
    if (e?.name === 'AbortError') throw new RoutingError('afgebroken');
    throw new RoutingError('onbereikbaar', 'De routeringsdienst is niet bereikbaar.');
  }
  if (res.status === 429) throw new RoutingError('limiet', 'Te veel aanvragen bij de routeringsdienst.');
  const j = await res.json().catch(() => null);
  if (!res.ok) {
    // 170/171: geen pad in de buurt, 442/443: geen route gevonden
    if (j && [170, 171, 442, 443].includes(j.error_code)) throw new RoutingError('geen-route', j.error || 'Geen looproute gevonden.');
    throw new RoutingError('onbereikbaar', (j && j.error) || `HTTP ${res.status}`);
  }
  cache.set(key, j);
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
  return j;
}

/* Privacy: alleen bekende, vaste punten (kijkplekken, stations) gaan precies mee. Elk ander punt, zoals je
   GPS-locatie of een plek die je op de kaart tikt, wordt afgerond op 4 decimalen (± 10 m): genoeg voor een
   looproute, minder precies dan waar je staat. */
const fixed = new Set();
export function setFixedPoints(points) { fixed.clear(); for (const p of points) if (p) fixed.add(p[0].toFixed(6) + ',' + p[1].toFixed(6)); }
export const PRIVACY_DECIMALS = 4;
export function outgoing(p) {
  const exact = fixed.has(p[0].toFixed(6) + ',' + p[1].toFixed(6));
  const d = exact ? 6 : PRIVACY_DECIMALS;
  return [+p[0].toFixed(d), +p[1].toFixed(d)];
}
const loc = (p, type = 'break') => { const [lat, lon] = outgoing(p); return { lat, lon, type }; };

// De openbare server accepteert maximaal 10 punten per routeaanvraag.
export const ROUTE_MAX_POINTS = 10;

/** Looproute langs alle punten in deze volgorde. Elk punt behalve begin en eind is een stop (leg-grens).
 *  Langere reeksen worden opgeknipt in overlappende stukken; de etappes sluiten precies op elkaar aan. */
export async function route(points, opts = {}) {
  if (points.length < 2) throw new RoutingError('geen-route', 'Te weinig punten.');
  const parts = [];
  for (let i = 0; i < points.length - 1; i += ROUTE_MAX_POINTS - 1) parts.push(points.slice(i, i + ROUTE_MAX_POINTS));
  const res = [];
  for (const part of parts) res.push(await routePart(part, opts));
  return { m: res.reduce((a, r) => a + r.m, 0), s: res.reduce((a, r) => a + r.s, 0), legs: res.flatMap((r) => r.legs) };
}

async function routePart(points, opts) {
  const j = await call('route', {
    locations: points.map((p) => loc(p)),
    costing: 'pedestrian',
    directions_options: { units: 'kilometers', language: 'nl-NL' },
  }, opts);
  const trip = j.trip;
  return {
    m: Math.round(trip.summary.length * 1000),
    s: Math.round(trip.summary.time),
    legs: trip.legs.map((l) => ({
      shape: decodePolyline(l.shape),
      m: Math.round(l.summary.length * 1000),
      s: Math.round(l.summary.time),
      man: l.maneuvers.map((x) => ({ t: x.instruction, i: x.begin_shape_index, m: Math.round(x.length * 1000) })),
    })),
  };
}

/** Wandelafstand en -tijd van elk bronpunt naar elk doelpunt over het voetpadennetwerk. */
// De openbare server accepteert maximaal 100 cellen (bronnen × doelen) per aanvraag.
export const MATRIX_MAX_CELLS = 100;

export async function matrix(sources, targets, opts = {}) {
  const m = sources.map(() => targets.map(() => null)), s = sources.map(() => targets.map(() => null));
  const per = Math.max(1, Math.floor(MATRIX_MAX_CELLS / targets.length));
  for (let o = 0; o < sources.length; o += per) {
    const part = sources.slice(o, o + per);
    const j = await call('sources_to_targets', {
      sources: part.map((p) => loc(p)),
      targets: targets.map((p) => loc(p)),
      costing: 'pedestrian',
    }, opts);
    for (const row of j.sources_to_targets) for (const c of row) {
      if (c.distance != null) { m[o + c.from_index][c.to_index] = Math.round(c.distance * 1000); s[o + c.from_index][c.to_index] = Math.round(c.time); }
    }
  }
  return { m, s };
}

/** Dichtstbijzijnde punt op een looppad, per invoerpunt (of null). */
export async function snap(points, opts = {}) {
  const j = await call('locate', { locations: points.map((p) => loc(p)), costing: 'pedestrian', verbose: false }, opts);
  return j.map((r) => {
    const e = r.edges && r.edges[0];
    return e ? [+e.correlated_lat.toFixed(6), +e.correlated_lon.toFixed(6)] : null;
  });
}
