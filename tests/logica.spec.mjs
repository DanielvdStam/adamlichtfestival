// Logica zonder browser: routeoptimalisatie, navigatie (afwijking, aankomst) en wandelstatus.
import { test, expect } from '@playwright/test';
import { plan, pathLen, improve, kmhToMps } from '../js/route-optimizer.js';
import { NAV, project, step, hav, currentManeuver, arriveRadius } from '../js/navigation.js';
import * as WS from '../js/walk-state.js';
import { GEO } from '../js/geodata.js';
import { decodePolyline, outgoing, setFixedPoints } from '../js/routing.js';
import { encode } from './helpers.mjs';

const idx = Object.fromEntries(GEO.ids.map((id, i) => [id, i]));
const dist = (a, b) => GEO.matrix.m[idx[a]][idx[b]];
const ARTS = GEO.ids.filter((id) => !['cs', 'wl', 'wp', 'nm'].includes(id));
const v = kmhToMps(4.5);

test.describe('routeoptimalisatie', () => {
  test('zonder tijdslimiet: alle werken, korter dan de festivalvolgorde of gelijk', () => {
    const r = plan({ dist, start: 'cs', end: 'cs', cands: ARTS, speed: v, dwell: 300, budget: null });
    expect(r.stops.sort()).toEqual([...ARTS].sort());
    const festival = pathLen(dist, 'cs', ['hope', 'burman', 'frag', 'shadow', 'unbound', 'leap', 'waterfall', 'nieto', 'less', 'm2', 'fluid', 'matisse', 'books', 'egg', 'invisible', 'darth', 'wirwar', 'air', 'liquid'], 'cs');
    expect(r.walkM).toBeLessThanOrEqual(festival + 1);
  });

  test('30 en 90 minuten: blijft binnen de tijd, met meer tijd meer werken', () => {
    const r30 = plan({ dist, start: 'cs', end: null, cands: ARTS, speed: v, dwell: 300, budget: 30 * 60 });
    const r90 = plan({ dist, start: 'cs', end: null, cands: ARTS, speed: v, dwell: 300, budget: 90 * 60 });
    expect(r30.totalS).toBeLessThanOrEqual(30 * 60);
    expect(r90.totalS).toBeLessThanOrEqual(90 * 60);
    expect(r30.stops.length).toBeGreaterThan(0);
    expect(r90.stops.length).toBeGreaterThan(r30.stops.length);
    expect(r30.left.length + r30.stops.length).toBe(ARTS.length);
  });

  test('met eindpunt: de tijd naar het eindpunt telt mee', () => {
    const r = plan({ dist, start: 'cs', end: 'cs', cands: ARTS, speed: v, dwell: 120, budget: 45 * 60 });
    expect(r.totalS).toBeLessThanOrEqual(45 * 60);
    expect(r.walkM).toBe(Math.round(pathLen(dist, 'cs', r.stops, 'cs')));
  });

  test('te weinig tijd: geen stops', () => {
    const r = plan({ dist, start: 'cs', end: null, cands: ['nieto'], speed: v, dwell: 600, budget: 5 * 60 });
    expect(r.stops).toEqual([]);
    expect(r.left).toEqual(['nieto']);
  });

  test('onbereikbare werken vallen af en worden gemeld', () => {
    const D = (a, b) => (a === 'x' || b === 'x' ? null : dist(a, b));
    const r = plan({ dist: D, start: 'cs', end: null, cands: ['hope', 'x'], speed: v, dwell: 60, budget: null });
    expect(r.stops).toEqual(['hope']);
    expect(r.unreachable).toEqual(['x']);
  });

  test('2-opt/or-opt maakt een slechte volgorde korter', () => {
    const bad = ['liquid', 'shadow', 'air', 'frag', 'darth', 'hope'];
    const better = improve(dist, 'cs', bad, 'cs');
    expect(pathLen(dist, 'cs', better, 'cs')).toBeLessThan(pathLen(dist, 'cs', bad, 'cs'));
  });
});

test.describe('navigatie', () => {
  const leg = { shape: [[52.37, 4.90], [52.37, 4.905], [52.372, 4.905]], man: [{ t: 'Loop naar het oosten.', i: 0, m: 340 }, { t: 'Sla linksaf.', i: 1, m: 220 }, { t: 'Aangekomen.', i: 2, m: 0 }] };
  const stop = [52.372, 4.905];

  test('projectie en huidige instructie', () => {
    const pr = project([52.3701, 4.902], leg.shape);
    expect(pr.d).toBeLessThan(15);
    expect(pr.seg).toBe(0);
    const mv = currentManeuver(leg, pr);
    expect(mv.next.t).toBe('Sla linksaf.');
    expect(mv.toNext).toBeGreaterThan(150);
  });

  test('afwijking pas na meerdere metingen en minimale tijd; daarna niet direct opnieuw', () => {
    const t = {}, off = { p: [52.3685, 4.902], acc: 10 }; // ± 170 m naast de route
    expect(step(t, off, leg, stop, 0).status).toBe('afwijkend');
    expect(step(t, off, leg, stop, 3000).status).toBe('afwijkend');
    expect(step(t, off, leg, stop, 6000).status).toBe('afwijkend'); // 3 metingen, maar nog geen 10 s
    expect(step(t, off, leg, stop, 11000).status).toBe('herbereken');
    for (let k = 1; k <= 5; k++) expect(step(t, off, leg, stop, 11000 + k * 3000).status).toBe('afwijkend'); // binnen 30 s geen nieuwe
  });

  test('één uitschieter reset niet de hele route; terug op de route reset de teller', () => {
    const t = {};
    step(t, { p: [52.3685, 4.902], acc: 10 }, leg, stop, 0);
    step(t, { p: [52.3685, 4.902], acc: 10 }, leg, stop, 3000);
    expect(step(t, { p: [52.37, 4.9025], acc: 10 }, leg, stop, 6000).status).toBe('op-route');
    expect(t.off).toBe(0);
  });

  test('onnauwkeurige GPS telt niet mee', () => {
    expect(step({}, { p: [52.3685, 4.902], acc: 120 }, leg, stop, 0).status).toBe('onnauwkeurig');
  });

  test('aankomst binnen een straal die meegroeit met de onnauwkeurigheid (max 45 m)', () => {
    expect(arriveRadius(5)).toBe(NAV.arriveM);
    expect(arriveRadius(200)).toBe(NAV.arriveMaxM);
    expect(step({}, { p: [52.37215, 4.905], acc: 8 }, leg, stop, 0).arrived).toBe(true);
    expect(step({}, { p: [52.3712, 4.905], acc: 8 }, leg, stop, 0).arrived).toBe(false);
  });
});

test.describe('wandelstatus', () => {
  const mem = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };

  test('gezien, overslaan, ongedaan maken en volgende kiezen', () => {
    const w = WS.create({ kind: 'eigen', title: 't', stops: ['a', 'b', 'c', 'd'], start: { p: [0, 0], n: 's' } });
    const u1 = WS.markDone(w);
    expect(WS.nextId(w)).toBe('b');
    WS.undo(w, u1);
    expect(WS.nextId(w)).toBe('a'); expect(w.done).toEqual([]);
    WS.skip(w); expect(WS.nextId(w)).toBe('b'); expect(w.skipped).toEqual(['a']);
    WS.setNext(w, 'd'); expect(WS.nextId(w)).toBe('d'); expect(w.stops).toEqual(['a', 'd', 'b', 'c']);
    WS.setNext(w, 'a'); expect(WS.nextId(w)).toBe('a'); expect(w.skipped).toEqual([]);
  });

  test('klaar na de laatste stop; opslaan en laden', () => {
    const st = mem();
    const w = WS.create({ kind: 'eigen', title: 't', stops: ['a'], start: { p: [0, 0], n: 's' } });
    WS.markDone(w); expect(w.status).toBe('klaar');
    WS.save(w, st); expect(WS.load(st).status).toBe('klaar');
    WS.save(null, st); expect(WS.load(st)).toBe(null);
  });

  test('geen GPS-geschiedenis in de opgeslagen wandeling', () => {
    const st = mem();
    const w = WS.create({ kind: 'eigen', title: 't', stops: ['a'], start: { p: [52.37, 4.9], n: 'Jouw locatie' } });
    WS.save(w, st);
    expect(Object.keys(JSON.parse(st.getItem(WS.WALK_KEY))).sort()).toEqual(['dir', 'done', 'dwell', 'end', 'i', 'kind', 'legs', 'pace', 'routeId', 'skipped', 'startedAt', 'start', 'status', 'stops', 'title', 'updatedAt', 'v'].sort());
  });
});

test('polyline (precisie 6) heen en terug', () => {
  const pts = [[52.3785, 4.9008], [52.37278, 4.90798], [52.36525, 4.9021]];
  expect(decodePolyline(encode(pts))).toEqual(pts);
});

test('vooraf berekende gegevens zijn compleet en realistisch', () => {
  for (const id of ['A', 'B', 'C', 'D']) for (const r of [id, id + '-terug']) {
    const g = GEO.routes[r];
    expect(g.legs.length).toBeGreaterThan(2);
    for (const l of g.legs) { expect(l.shape.length).toBeGreaterThan(1); expect(l.man.length).toBeGreaterThan(0); }
  }
  for (const id of ARTS) expect(GEO.visit[id]).toHaveLength(2);
  // Matrix compleet: tussen alle vaste punten is een looproute.
  for (const row of GEO.matrix.m) for (const d of row) expect(d).not.toBeNull();
});

test('privacy: alleen vaste punten gaan precies naar de routedienst, de rest op 4 decimalen', () => {
  setFixedPoints([GEO.visit.cs]);
  expect(outgoing(GEO.visit.cs)).toEqual([+GEO.visit.cs[0].toFixed(6), +GEO.visit.cs[1].toFixed(6)]);
  expect(outgoing([52.3712345, 4.9012345])).toEqual([52.3712, 4.9012]);
});
