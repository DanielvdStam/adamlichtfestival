/* Routeoptimalisatie voor de persoonlijke route. Pure functies, geen DOM en geen netwerk.

   Het probleem is een "orienteering problem": kies binnen een tijdsbudget zoveel mogelijk kunstwerken
   en bepaal een korte volgorde, met een vast begin en eventueel een vast eind. Dat is NP-moeilijk,
   dus dit is een heuristiek die in de praktijk een goede, maar NIET gegarandeerd de kortste route geeft:
     1. zonder tijdslimiet: alle kandidaten, beginvolgorde via nearest neighbour;
        met tijds- of afstandslimiet: herhaald goedkoopste invoegen (meeste werken per extra minuut) zolang het past;
     2. daarna 2-opt en or-opt (één stop verplaatsen) tot er geen verbetering meer is.
   Afstanden komen uit een wandelmatrix over het voetpadennetwerk, niet hemelsbreed.          */

/**
 * @param {object} o
 * @param {(a:number,b:number)=>number|null} o.dist  wandelafstand in meters tussen twee knopen (null = onbereikbaar)
 * @param {number} o.start                           beginknoop
 * @param {number|null} o.end                        eindknoop, of null voor een open eind (eindigt bij de laatste stop)
 * @param {number[]} o.cands                         kandidaat-kunstwerken (knopen)
 * @param {number} o.speed                           wandeltempo in m/s
 * @param {number} o.dwell                           kijktijd per kunstwerk in seconden
 * @param {number|null} o.budget                     beschikbare tijd in seconden, of null voor geen limiet
 * @param {number|null} [o.maxM]                    maximale wandelafstand in meters, of null voor geen limiet
 * @param {(n:number)=>number} [o.weight]            waarde van een stop (standaard 1)
 * @returns {{stops:number[], walkM:number, walkS:number, totalS:number, left:number[], unreachable:number[]}}
 */
export function plan({ dist, start, end = null, cands, speed, dwell, budget = null, maxM = null, weight = () => 1 }) {
  const D = (a, b) => (a === b ? 0 : dist(a, b));
  const ok = (a, b) => D(a, b) != null;
  // Onbereikbare kandidaten (geen pad vanaf start of naar eind) vallen meteen af.
  const unreachable = cands.filter((c) => !ok(start, c) || (end != null && !ok(c, end)));
  let pool = cands.filter((c) => !unreachable.includes(c));

  const cost = (stops) => pathLen(D, start, stops, end);
  const time = (stops) => cost(stops) / speed + stops.length * dwell;

  let stops;
  if (budget == null && maxM == null) {
    stops = nearestNeighbour(D, start, pool);
  } else {
    stops = [];
    for (;;) {
      let best = null;
      for (const c of pool) {
        if (stops.includes(c)) continue;
        for (let k = 0; k <= stops.length; k++) {
          const trial = [...stops.slice(0, k), c, ...stops.slice(k)];
          const t = time(trial);
          if (!isFinite(t) || (budget != null && t > budget) || (maxM != null && cost(trial) > maxM)) continue;
          const extra = t - time(stops);
          const score = weight(c) / Math.max(extra, 1);
          if (!best || score > best.score || (score === best.score && extra < best.extra)) best = { trial, score, extra };
        }
      }
      if (!best) break;
      stops = improve(D, start, best.trial, end);
    }
  }
  stops = improve(D, start, stops, end);
  const walkM = cost(stops);
  return {
    stops,
    walkM: Math.round(walkM),
    walkS: Math.round(walkM / speed),
    totalS: Math.round(time(stops)),
    left: pool.filter((c) => !stops.includes(c)),
    unreachable,
  };
}

export function pathLen(D, start, stops, end) {
  let s = 0, prev = start;
  for (const n of stops) { const d = D(prev, n); if (d == null) return Infinity; s += d; prev = n; }
  if (end != null) { const d = D(prev, end); if (d == null) return Infinity; s += d; }
  return s;
}

function nearestNeighbour(D, start, pool) {
  const left = [...pool], out = [];
  let cur = start;
  while (left.length) {
    let bi = 0;
    for (let i = 1; i < left.length; i++) if ((D(cur, left[i]) ?? Infinity) < (D(cur, left[bi]) ?? Infinity)) bi = i;
    cur = left.splice(bi, 1)[0];
    out.push(cur);
  }
  return out;
}

/** 2-opt (segment omdraaien) en or-opt (één stop verplaatsen) tot er niets meer te winnen valt. */
export function improve(D, start, stops, end) {
  let best = [...stops], bestLen = pathLen(D, start, best, end), better = true, rounds = 0;
  while (better && rounds++ < 50) {
    better = false;
    for (let i = 0; i < best.length - 1; i++) {
      for (let j = i + 1; j < best.length; j++) {
        const t = [...best.slice(0, i), ...best.slice(i, j + 1).reverse(), ...best.slice(j + 1)];
        const l = pathLen(D, start, t, end);
        if (l < bestLen - 0.5) { best = t; bestLen = l; better = true; }
      }
    }
    for (let i = 0; i < best.length; i++) {
      for (let j = 0; j <= best.length - 1; j++) {
        if (i === j) continue;
        const t = [...best]; const [x] = t.splice(i, 1); t.splice(j, 0, x);
        const l = pathLen(D, start, t, end);
        if (l < bestLen - 0.5) { best = t; bestLen = l; better = true; }
      }
    }
  }
  return best;
}

/** Wandeltempo's: instelbare schattingen, geen gemeten snelheid. */
export const PACES = { rustig: { kmh: 3, n: 'Rustig' }, normaal: { kmh: 4.5, n: 'Normaal' }, stevig: { kmh: 5.5, n: 'Stevig' } };
export const kmhToMps = (kmh) => kmh / 3.6;
