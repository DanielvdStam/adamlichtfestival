// Berekent eenmalig de vaste routegegevens vooraf en schrijft js/geodata.js.
// Zo doen bezoekers die een vaste festivalroute lopen geen enkele aanvraag bij de routeringsdienst.
//
//   node tools/precompute.mjs
//
// Ongeveer 10 aanvragen, met minstens 1,1 s ertussen (gebruiksvoorwaarden FOSSGIS).
// Opnieuw draaien als posities in js/data.js of de routes veranderen.
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { route, matrix, snap } from '../js/routing.js';

const require = createRequire(import.meta.url);
const { ART, POI, R } = require('../js/data.js');

const hav = (a, b) => { const r = Math.PI / 180, dla = (b[0] - a[0]) * r, dlo = (b[1] - a[1]) * r; const h = Math.sin(dla / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dlo / 2) ** 2; return 2 * 6371000 * Math.asin(Math.sqrt(h)); };
const r5 = (p) => [+p[0].toFixed(5), +p[1].toFixed(5)];
const slim = (rt) => ({ m: rt.m, s: rt.s, legs: rt.legs.map((l) => ({ m: l.m, s: l.s, shape: l.shape.map(r5), man: l.man })) });

// 1. Kijkplek (visitorPosition) per kunstwerk: het dichtstbijzijnde punt op een looppad.
const pts = [...ART.map((a) => a.p), ...POI.map((p) => p.p)];
console.log('kijkplekken bepalen…');
const snapped = await snap(pts);
const ids = [...ART.map((a) => a.id), ...POI.map((p) => p.id)];
const visit = {};
ids.forEach((id, i) => {
  const v = snapped[i] || pts[i];
  visit[id] = r5(v);
  const d = Math.round(hav(pts[i], v));
  if (d > 25) console.log(`  let op: ${id} ligt ${d} m van het dichtstbijzijnde looppad; controleer de kijkplek ter plaatse`);
});

// 2. Wandelmatrix tussen alle kunstwerken en vaste punten.
console.log('wandelmatrix berekenen…');
const vp = ids.map((id) => visit[id]);
const mx = await matrix(vp, vp);

// 3. Vaste routes, heen en terug (instructies zijn richtingsgebonden).
const routes = {};
for (const r of R) {
  const seq = [visit[r.from], ...r.via.map((id) => visit[id]), visit[r.to]];
  console.log(`route ${r.id} (${r.via.length} werken)…`);
  routes[r.id] = slim(await route(seq));
  routes[r.id + '-terug'] = slim(await route([...seq].reverse()));
}

const out = {
  gemaakt: new Date().toISOString().slice(0, 10),
  bron: 'Valhalla (pedestrian) via valhalla1.openstreetmap.de, kaartgegevens © OpenStreetMap-bijdragers',
  ids, visit, matrix: mx, routes,
};
writeFileSync(new URL('../js/geodata.js', import.meta.url),
  `/* GEGENEREERD door tools/precompute.mjs, niet met de hand bewerken. */\nexport const GEO=${JSON.stringify(out)};\n`);
console.log('klaar: js/geodata.js', Object.entries(routes).map(([k, v]) => `${k} ${(v.m / 1000).toFixed(2)} km`).join(', '));
