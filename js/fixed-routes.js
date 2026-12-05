/* Vaste festivalroutes vanaf een willekeurige plek. Pure functies: geen DOM, geen kaart, geen netwerk.

   Een vaste route ligt vast: welke werken en in welke volgorde. Alleen het beginpunt hangt af van waar je bent:
   - rondje (begin = eind): je begint bij het dichtstbijzijnde werk en loopt de festivalvolgorde rond;
     het stuk van het laatste naar het eerste werk gaat via het vertrekpunt van de route (CS of Waterlooplein);
   - route met begin en eind: je begint aan een van de twee uiteinden.
   Beide richtingen tellen mee; de kortste totale afstand (aanloop + route) wint, met een kleine voorkeur voor
   de festivalvolgorde.

   Etappes (legs) in GEO.routes: L[0] vertrekpunt → V[0], L[j] V[j-1] → V[j], L[n] V[n-1] → eindpunt.     */

/** Twee etappes achter elkaar als één etappe (instructie-indexen schuiven mee). */
export function joinLegs(a, b) {
  const off = a.shape.length - 1;
  return {
    shape: [...a.shape, ...b.shape.slice(1)],
    m: a.m + b.m,
    s: a.s + b.s,
    man: [...(a.man || []).filter((x) => x.t && !/aangekomen|bestemming|destination/i.test(x.t)), ...(b.man || []).map((x) => ({ ...x, i: x.i + off }))],
  };
}

/** Volgorde en etappes (zonder aanloop) vanaf werk k. Bij een rondje schuift de volgorde rond. */
export function rotate(V, L, k, loop) {
  const n = V.length;
  if (!loop || k === 0) return { stops: V.slice(k), legs: L.slice(k + 1, n) };
  return {
    stops: [...V.slice(k), ...V.slice(0, k)],
    legs: [...L.slice(k + 1, n), joinLegs(L[n], L[0]), ...L.slice(1, k)],
  };
}

/**
 * Beste variant van een vaste route vanaf een plek.
 * @param {object} o
 * @param {string[]} o.via            werken in festivalvolgorde
 * @param {{legs:object[]}} o.heen    etappes heen (GEO.routes[id])
 * @param {{legs:object[]}} o.terug   etappes terug (GEO.routes[id + '-terug'])
 * @param {boolean} o.loop            begin = eind
 * @param {(id:string)=>number|null} o.conn  wandelafstand (m) van jouw plek naar een werk, null = onbereikbaar
 * @param {number} [o.voorkeurHeen]   zoveel meter mag "heen" langer zijn en toch winnen (festivalvolgorde)
 * @returns {{dir:'heen'|'terug', k:number, stops:string[], legs:object[], connM:number, routeM:number, m:number}|null}
 */
export function bestVariant({ via, heen, terug, loop, conn, voorkeurHeen = 300 }) {
  const opts = [];
  for (const [dir, V, L] of [['heen', via, heen.legs], ['terug', [...via].reverse(), terug.legs]]) {
    // Rondje: begin bij het werk dat het dichtst bij je ligt (ook als een ander beginpunt in totaal iets
    // korter is: niemand wil eerst langs een werk lopen om een kilometer verderop te beginnen).
    let ks = [0];
    if (loop) {
      const d = V.map((id) => conn(id));
      const kMin = d.reduce((b, x, k) => (x != null && (b < 0 || x < d[b]) ? k : b), -1);
      ks = kMin < 0 ? [] : [kMin];
    }
    for (const k of ks) {
      const c = conn(V[k]);
      if (c == null) continue;
      const { stops, legs } = rotate(V, L, k, loop);
      const routeM = legs.reduce((a, l) => a + l.m, 0);
      opts.push({ dir, k, stops, legs, connM: c, routeM, m: c + routeM, score: c + routeM - (dir === 'heen' ? voorkeurHeen : 0) });
    }
  }
  if (!opts.length) return null;
  opts.sort((a, b) => a.score - b.score);
  const { score, ...best } = opts[0];
  return best;
}

/** Afstand van een punt tot het dichtstbijzijnde werk (meters, over het voetpad), of null. */
export function nearestM(row) {
  const v = Object.values(row).filter((x) => x != null);
  return v.length ? Math.min(...v) : null;
}
