// Beperkte, echte integratietest tegen de routeringsdienst (4 aanvragen, met 1,1 s ertussen).
// Niet in de gewone testset: draai hem met de hand als je de provider wilt controleren.
//   node tools/integratietest.mjs
import { route, matrix, snap, PROVIDER } from '../js/routing.js';

const CS = [52.3785, 4.9008], HOPE = [52.37278, 4.90798], LEAP = [52.36525, 4.9021];
const ok = (c, m) => { console.log((c ? '✓ ' : '✗ ') + m); if (!c) process.exitCode = 1; };
console.log('Provider:', PROVIDER.naam, PROVIDER.url);

const r = await route([CS, HOPE]);
ok(r.legs.length === 1 && r.legs[0].shape.length > 5, `route CS → Little Light: ${r.m} m, ${r.legs[0].shape.length} punten`);
ok(r.m > 600 && r.m < 1500, 'afstand realistisch (600–1500 m)');
ok(/[a-z]/.test(r.legs[0].man[0].t) && r.legs[0].man.some((x) => /(links|rechts|rechtdoor|aangekomen|bestemming)/i.test(x.t)), `Nederlandse instructies: "${r.legs[0].man[0].t}"`);

const lang = await route([CS, HOPE, LEAP, HOPE, LEAP, HOPE, LEAP, HOPE, LEAP, HOPE, LEAP, CS]); // 12 punten → 2 stukken
ok(lang.legs.length === 11, `route met 12 punten opgeknipt en samengevoegd: ${lang.legs.length} etappes`);

const mx = await matrix([CS], [HOPE, LEAP]);
ok(mx.m[0].every((d) => d > 0), `matrix: ${mx.m[0].join(' m, ')} m`);

const sn = await snap([LEAP]);
ok(Array.isArray(sn[0]), `kijkplek The Leap: ${sn[0]}`);
