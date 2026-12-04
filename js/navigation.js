/* Navigatielogica voor de wandelmodus. Pure functies: geen DOM, geen kaart, geen netwerk. */

export const NAV = {
  // Afwijking: pas als je verder dan deze afstand van de route bent (plus een deel van de GPS-onnauwkeurigheid)…
  offBaseM: 35,
  offMaxM: 70,
  // …bij minstens zoveel opeenvolgende metingen, over minstens zoveel tijd…
  offFixes: 3,
  offMinMs: 10000,
  // …en nooit vaker herberekenen dan dit.
  recalcGapMs: 30000,
  // Metingen die onnauwkeuriger zijn dan dit tellen niet mee voor afwijking of aankomst.
  badAccuracyM: 60,
  // Aankomst bij een kunstwerk.
  arriveM: 30,
  arriveMaxM: 45,
};

export function hav(a, b) {
  const r = Math.PI / 180, dla = (b[0] - a[0]) * r, dlo = (b[1] - a[1]) * r;
  const h = Math.sin(dla / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dlo / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

export const lineLen = (shape) => shape.reduce((s, p, i) => (i ? s + hav(shape[i - 1], p) : 0), 0);

/** Projecteer een punt op een lijn. Geeft de kortste afstand tot de lijn en hoe ver langs de lijn dat punt ligt. */
export function project(pt, shape) {
  const k = Math.cos((pt[0] * Math.PI) / 180), M = 111320;
  const xy = (p) => [(p[1] - pt[1]) * M * k, (p[0] - pt[0]) * M];
  let best = { d: Infinity, seg: 0, t: 0, along: 0, p: shape[0] }, acc = 0;
  for (let i = 0; i < shape.length - 1; i++) {
    const a = xy(shape[i]), b = xy(shape[i + 1]), dx = b[0] - a[0], dy = b[1] - a[1];
    const L2 = dx * dx + dy * dy, segLen = Math.sqrt(L2);
    let t = L2 ? -(a[0] * dx + a[1] * dy) / L2 : 0;
    t = Math.max(0, Math.min(1, t));
    const px = a[0] + t * dx, py = a[1] + t * dy, d = Math.hypot(px, py);
    if (d < best.d) best = { d, seg: i, t, along: acc + t * segLen, p: [shape[i][0] + t * (shape[i + 1][0] - shape[i][0]), shape[i][1] + t * (shape[i + 1][1] - shape[i][1])] };
    acc += segLen;
  }
  return best;
}

/** Splits een etappe op de geprojecteerde positie in een gelopen en een nog te lopen deel. */
export function splitAt(shape, pr) {
  const done = [...shape.slice(0, pr.seg + 1), pr.p];
  const rest = [pr.p, ...shape.slice(pr.seg + 1)];
  return { done, rest };
}

/** De instructie die nu geldt en de afstand tot de volgende instructie. */
export function currentManeuver(leg, pr) {
  const man = leg.man || [];
  let idx = 0;
  for (let i = 0; i < man.length; i++) if (man[i].i <= pr.seg) idx = i;
  const next = man[idx + 1];
  let toNext = null;
  if (next) {
    let d = 0;
    // afstand van projectiepunt tot het beginpunt van de volgende instructie
    for (let i = pr.seg; i < next.i && i < leg.shape.length - 1; i++) d += hav(i === pr.seg ? pr.p : leg.shape[i], leg.shape[i + 1]);
    toNext = d;
  }
  return { now: man[idx], next, toNext };
}

/** Straal waarbinnen je "bij" een kunstwerk bent, afhankelijk van de GPS-nauwkeurigheid. */
export const arriveRadius = (acc) => Math.min(NAV.arriveMaxM, Math.max(NAV.arriveM, (acc || 0) * 0.6));

/** Drempel voor afwijking van de route, afhankelijk van de GPS-nauwkeurigheid. */
export const offRadius = (acc) => Math.min(NAV.offMaxM, NAV.offBaseM + (acc || 0) * 0.5);

/**
 * Verwerk één GPS-meting. Houdt een kleine toestand bij (tracker) en beslist of er herberekend moet worden.
 * @returns {{status:'onnauwkeurig'|'op-route'|'afwijkend'|'herbereken', pr, arrived:boolean}}
 */
export function step(tracker, fix, leg, stopPos, now = Date.now()) {
  const acc = fix.acc ?? 0;
  if (acc > NAV.badAccuracyM) return { status: 'onnauwkeurig', pr: null, arrived: false };
  const pr = project(fix.p, leg.shape);
  const arrived = stopPos ? hav(fix.p, stopPos) <= arriveRadius(acc) : false;
  if (pr.d <= offRadius(acc) || arrived) {
    tracker.off = 0; tracker.offSince = null;
    return { status: 'op-route', pr, arrived };
  }
  tracker.off = (tracker.off || 0) + 1;
  if (tracker.offSince == null) tracker.offSince = now;
  const lang = tracker.off >= NAV.offFixes && now - tracker.offSince >= NAV.offMinMs;
  const magWeer = tracker.lastRecalc == null || now - tracker.lastRecalc >= NAV.recalcGapMs;
  if (lang && magWeer) {
    tracker.lastRecalc = now; tracker.off = 0; tracker.offSince = null;
    return { status: 'herbereken', pr, arrived: false };
  }
  return { status: 'afwijkend', pr, arrived: false };
}

export const fmtDist = (m) => (m < 950 ? Math.round(m / 10) * 10 + ' m' : (m / 1000).toFixed(1).replace('.', ',') + ' km');
export const fmtMin = (s) => { const m = Math.max(1, Math.round(s / 60)); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' u ' + String(m % 60).padStart(2, '0'); };
