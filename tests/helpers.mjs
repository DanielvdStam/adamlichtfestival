// Gedeelde testhulpmiddelen: nep-routeringsdienst (Valhalla-formaat), lege kaarttegels en GPS-hulpjes.
import { hav } from '../js/navigation.js';

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'Content-Type, X-Client-Id', 'access-control-allow-methods': 'GET, POST, OPTIONS' };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');

export function encode(points, precision = 6) {
  const f = 10 ** precision; let out = '', pl = 0, pn = 0;
  const e = (v) => { v = v < 0 ? ~(v << 1) : v << 1; let s = ''; while (v >= 0x20) { s += String.fromCharCode((0x20 | (v & 0x1f)) + 63); v >>= 5; } return s + String.fromCharCode(v + 63); };
  for (const [la, lo] of points) { const a = Math.round(la * f), b = Math.round(lo * f); out += e(a - pl) + e(b - pn); pl = a; pn = b; }
  return out;
}

/** Nep-Valhalla. opts.fail: 'net' | 'limiet' | 'geen-route'. Geeft een lijst van alle aanvragen terug. */
export async function mockRouting(ctx, opts = {}) {
  const calls = [];
  await ctx.route('https://valhalla1.openstreetmap.de/**', async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const ep = new URL(req.url()).pathname.slice(1), body = JSON.parse(req.postData() || '{}');
    calls.push({ ep, body, headers: req.headers() });
    const fail = typeof opts.fail === 'function' ? opts.fail(ep, calls.length) : opts.fail;
    if (fail === 'net') return route.abort('failed');
    if (fail === 'limiet') return route.fulfill({ status: 429, headers: CORS, body: '{}' });
    if (fail === 'geen-route') return route.fulfill({ status: 400, headers: CORS, contentType: 'application/json', body: JSON.stringify({ error_code: 442, error: 'No path could be found for input' }) });
    const P = (l) => [l.lat, l.lon];
    if (ep === 'route') {
      const L = body.locations.map(P);
      const legs = L.slice(1).map((b, k) => {
        const a = L[k], pts = [0, 0.25, 0.5, 0.75, 1].map((t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
        const km = (hav(a, b) * 1.2) / 1000;
        return { shape: encode(pts), summary: { length: km, time: (km * 1000) / 1.3 },
          maneuvers: [
            { instruction: 'Loop richting het kunstwerk.', begin_shape_index: 0, length: km / 2 },
            { instruction: 'Sla rechtsaf.', begin_shape_index: 2, length: km / 2 },
            { instruction: 'Je bent aangekomen.', begin_shape_index: 4, length: 0 },
          ] };
      });
      const km = legs.reduce((s, l) => s + l.summary.length, 0);
      return route.fulfill({ status: 200, headers: CORS, contentType: 'application/json', body: JSON.stringify({ trip: { legs, summary: { length: km, time: (km * 1000) / 1.3 } } }) });
    }
    if (ep === 'sources_to_targets') {
      const rows = body.sources.map((s, i) => body.targets.map((t, j) => { const km = (hav(P(s), P(t)) * 1.3) / 1000; return { from_index: i, to_index: j, distance: km, time: (km * 1000) / 1.3 }; }));
      return route.fulfill({ status: 200, headers: CORS, contentType: 'application/json', body: JSON.stringify({ sources_to_targets: rows }) });
    }
    return route.fulfill({ status: 404, headers: CORS, body: '{}' });
  });
  return calls;
}

/** Lege tegels: snel, offline en geen belasting van de OSM-tegelservers. */
export async function blockTiles(ctx) {
  await ctx.route('https://tile.openstreetmap.org/**', (r) => r.fulfill({ status: 200, contentType: 'image/png', body: PNG }));
}

export async function setGps(ctx, p, acc = 10) { await ctx.setGeolocation({ latitude: p[0], longitude: p[1], accuracy: acc }); }

/** Verzamelt JS-fouten (kaarttegels tellen niet mee). */
export function errors(page) {
  const out = [];
  page.on('pageerror', (e) => out.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/tile|openstreetmap|Failed to load resource/i.test(m.text())) out.push(m.text()); });
  return out;
}
