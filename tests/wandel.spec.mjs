// Wandelstromen met gesimuleerde GPS en een nep-routeringsdienst (geen echte netwerkaanvragen).
import { test, expect } from '@playwright/test';
import { GEO } from '../js/geodata.js';
import { mockRouting, blockTiles, setGps, errors } from './helpers.mjs';

const CS = GEO.visit.cs;
const NAAST_ROUTE = [52.3745, 4.8930]; // ± 600 m ten westen van de eerste etappe

async function setup({ context, page, gps = CS, acc = 10, perm = true, fail, seed }) {
  await blockTiles(context);
  const calls = await mockRouting(context, { fail });
  if (perm) { await context.grantPermissions(['geolocation']); await setGps(context, gps, acc); }
  if (seed) await context.addInitScript((s) => { if (!sessionStorage.getItem('seeded')) { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, JSON.stringify(v)); sessionStorage.setItem('seeded', '1'); } }, seed);
  const err = errors(page);
  await page.goto('/');
  await expect(page.locator('#lmap.leaflet-container')).toBeVisible();
  return { calls, err };
}
const tabBtn = (page, n) => page.locator(`.tab[data-tab=${n}]`);
const hud = (page) => page.locator('#hudtop');
const openPlanner = async (page) => { await page.locator('.chip[data-id=Z]').click(); await expect(page.locator('#planner')).toBeVisible(); };
const useLoc = (page) => page.getByRole('button', { name: 'Gebruik mijn locatie' }).click();
const proposal = (page) => page.locator('#propcard');
const startProposal = (page) => page.getByRole('button', { name: 'Start deze wandeling' }).click();
const routeCalls = (calls) => calls.filter((c) => c.ep === 'route');
const undoOverlap = (page) => page.evaluate(() => {
  const u = document.getElementById('undo').getBoundingClientRect();
  return [...document.querySelectorAll('#hudbot button')].filter((x) => { const r = x.getBoundingClientRect(); return r.width && r.left < u.right && u.left < r.right && r.top < u.bottom && u.top < r.bottom; }).map((x) => x.textContent.trim());
});

test('starten vanaf het vaste vertrekpunt: geen netwerk nodig, geen Google Maps', async ({ context, page }) => {
  const { calls, err } = await setup({ context, page });
  await expect(page.locator('a[href*="google.com/maps"]')).toHaveCount(0);
  await page.getByRole('button', { name: /^Start wandeling/ }).click();
  await expect(tabBtn(page, 'wandel')).toHaveAttribute('aria-current', 'page');
  await expect(hud(page)).toContainText('Little Light, Big Hope');
  await expect(hud(page)).toContainText('0 van 19');
  await expect(page.locator('#hudbot .instr')).toBeVisible();
  expect(calls.length, 'vaste route hoort vooraf berekend te zijn').toBe(0);
  await expect(page.locator('a[href*="google.com/maps"]')).toHaveCount(0);
  expect(err).toEqual([]);
});

test('vaste route vanaf jouw locatie: pas na een tik, afgerond, begint bij het dichtstbijzijnde werk', async ({ context, page }) => {
  const { calls, err } = await setup({ context, page, gps: [52.36345678, 4.90123456] });
  await page.waitForTimeout(500);
  expect(calls, 'zonder tik geen aanvraag met je locatie').toHaveLength(0);
  await expect(page.locator('#vanaf')).toContainText('Centraal Station');
  await expect(page.locator('#vanaf')).toContainText('FOSSGIS');
  const kmVoor = await page.locator('.chip[data-id=A] .muted').innerText();
  await useLoc(page);
  await expect(page.locator('#vanaf')).toContainText('Jouw locatie');
  const mx = calls.find((c) => c.ep === 'sources_to_targets');
  expect(mx.body.sources[0]).toMatchObject({ lat: 52.3635, lon: 4.9012 }); // 4 decimalen
  await expect(page.locator('.chip[data-id=A] .muted')).not.toHaveText(kmVoor);
  await page.locator('.chip[data-id=A]').click();
  // het werk dat het dichtst bij je ligt, komt eerst; alle 19 doen mee
  await expect(page.locator('#route .stats')).toContainText('19');
  await page.getByRole('button', { name: /^Start wandeling/ }).click();
  await expect(hud(page)).toContainText('0 van 19');
  const w = await page.evaluate(() => window.__alf.walk);
  expect(w.stops).toHaveLength(19);
  expect(w.start.n).toBe('Jouw locatie');
  const route = calls.filter((c) => c.ep === 'route');
  expect(route).toHaveLength(1);
  expect(route[0].body.locations[0]).toMatchObject({ lat: 52.3635, lon: 4.9012 });
  expect(err).toEqual([]);
});

test('locatie onthouden en weer stoppen', async ({ context, page }) => {
  const { calls } = await setup({ context, page, gps: GEO.visit.leap });
  await page.getByLabel('Onthoud op dit apparaat').check();
  await useLoc(page);
  await expect(page.locator('#vanaf')).toContainText('Jouw locatie');
  await page.reload();
  await expect(page.locator('#vanaf')).toContainText('Jouw locatie');
  await page.getByRole('button', { name: 'Stop met locatie' }).click();
  await expect(page.locator('#vanaf')).toContainText('Centraal Station');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('alf15-prefs')).loc)).toBeUndefined();
  const n = calls.length;
  await page.reload(); await page.waitForTimeout(800);
  await expect(page.locator('#vanaf')).toContainText('Centraal Station');
  expect(calls.length, 'na stoppen geen aanvraag meer bij openen').toBe(n);
  expect(JSON.stringify(await page.evaluate(() => ({ ...localStorage })))).not.toContain('52.36');
});

test('ver van het festival: afstanden vanaf Centraal Station, tenzij je dat zelf wilt', async ({ context, page }) => {
  await setup({ context, page, gps: [52.0907, 5.1214] }); // Utrecht
  const kmCS = await page.locator('.chip[data-id=A] .muted').innerText();
  await useLoc(page);
  await expect(page.locator('#vanaf')).toContainText('van het festival');
  await expect(page.locator('.chip[data-id=A] .muted')).toHaveText(kmCS);
  await page.getByRole('button', { name: 'Toch vanaf mijn locatie' }).click();
  await expect(page.locator('#vanaf')).toContainText('Jouw locatie');
});

test('zelf kiezen: grens op tijd, waarschuwing vooraf en "geen grens" geeft alle werken', async ({ context, page }) => {
  const { err } = await setup({ context, page });
  await openPlanner(page);
  await page.getByRole('radio', { name: 'Tijd', exact: true }).check();
  await page.getByRole('radio', { name: '30 min', exact: true }).check();
  await expect(page.locator('#pl-est')).toContainText('Past niet binnen 30 min');
  await page.getByRole('button', { name: 'Bereken mijn route' }).click();
  await expect(proposal(page)).toBeVisible();
  const n30 = await proposal(page).locator('.vial li').count();
  const t30 = await proposal(page).locator('.stats div').nth(2).innerText();
  expect(n30).toBeGreaterThan(0);
  expect(parseInt(t30.replace(/\D+/g, ' ').trim().split(' ')[0], 10)).toBeLessThanOrEqual(30);
  await page.getByRole('radio', { name: '1,5 uur', exact: true }).check();
  await page.getByRole('button', { name: 'Bereken mijn route' }).click();
  await expect(proposal(page).locator('.vial li')).not.toHaveCount(n30);
  expect(await proposal(page).locator('.vial li').count()).toBeGreaterThan(n30);
  // ingekort: bovenaan gemeld, met één knop naar alle werken
  await expect(proposal(page).locator('.msg.warn').first()).toContainText('Niet alles past binnen 1,5 uur');
  await expect(proposal(page).locator('.stats')).toContainText('van 19');
  await proposal(page).getByRole('button', { name: /Geen grens/ }).click();
  await expect(proposal(page).locator('.vial li')).toHaveCount(19);
  await expect(proposal(page).locator('.msg.warn')).toHaveCount(0);
  expect(err).toEqual([]);
});

test('zelf kiezen: grens op afstand', async ({ context, page }) => {
  await setup({ context, page });
  await openPlanner(page);
  await page.getByRole('radio', { name: 'Afstand', exact: true }).check();
  await page.getByRole('radio', { name: '2 km', exact: true }).check();
  await page.getByRole('button', { name: 'Bereken mijn route' }).click();
  await expect(proposal(page)).toContainText('Niet alles past binnen 2 km');
  const p = await page.evaluate(() => [...document.querySelectorAll('#propcard .vial li')].length);
  expect(p).toBeGreaterThan(0); expect(p).toBeLessThan(19);
});

test('vaste route "Alle 19" heeft altijd 19 werken, zonder instellingen', async ({ context, page }) => {
  await setup({ context, page });
  await page.locator('.chip[data-id=A]').click();
  await expect(page.locator('#route .stats')).toContainText('19');
  await expect(page.locator('#route input, #route select')).toHaveCount(0);
});

test('route terug naar het vertrekpunt en route eindigend bij een metrostation', async ({ context, page }) => {
  await setup({ context, page });
  await openPlanner(page);
  await page.locator('#pl-end').selectOption('start');
  await page.getByRole('button', { name: 'Bereken mijn route' }).click();
  await expect(proposal(page)).toContainText('Eind: Centraal Station');
  await page.locator('#pl-end').selectOption('metro');
  await page.getByRole('button', { name: 'Bereken mijn route' }).click();
  await expect(proposal(page)).toContainText(/Eind: Metro/);
});

test('bezochte werken uitsluiten en zelf gekozen werken', async ({ context, page }) => {
  await setup({ context, page, seed: { 'alf15-state': { seen: { hope: 1, burman: 1 }, stars: {}, notes: {}, pos: {}, photos: {}, custom: [], ts: 1 } } });
  await openPlanner(page);
  await page.getByRole('button', { name: 'Bereken mijn route' }).click();
  await expect(proposal(page).locator('.vial li')).toHaveCount(17);
  await expect(proposal(page)).not.toContainText('Little Light');
  await page.getByRole('radio', { name: 'Zelf aanvinken', exact: true }).check();
  for (const t of ['The Leap', 'Het Ei', 'Liquid Reveries']) await page.locator('.picklist label', { hasText: t }).locator('input').check();
  await page.getByRole('button', { name: 'Bereken mijn route' }).click();
  await expect(proposal(page).locator('.vial li')).toHaveCount(3);
  for (const t of ['The Leap', 'Het Ei', 'Liquid Reveries']) await expect(proposal(page)).toContainText(t);
});

test('afwijken van de route en gecontroleerd herberekenen', async ({ context, page }) => {
  const { calls, err } = await setup({ context, page });
  await page.evaluate(() => { window.__alf.NAV.offMinMs = 0; window.__alf.NAV.recalcGapMs = 60000; });
  await page.getByRole('button', { name: /^Start wandeling/ }).click();
  await expect(hud(page)).toContainText('Little Light');
  for (let k = 0; k < 4; k++) { await setGps(context, [NAAST_ROUTE[0], NAAST_ROUTE[1] + k * 0.00001]); await page.waitForTimeout(350); }
  await expect(page.locator('#hudbot')).toContainText('Route aangepast');
  const r = routeCalls(calls);
  expect(r.length, 'precies één herberekening (één aanvraag), niet bij elke meting').toBe(1);
  expect(r[0].body.locations, 'alleen het stuk naar het volgende werk').toHaveLength(2);
  expect(r[0].body.locations[0].lat).toBeCloseTo(NAAST_ROUTE[0], 3);
  expect(r[0].headers['x-client-id']).toBe('alf15-wandelgids');
  // nog meer afwijkende metingen binnen de wachttijd: geen nieuwe aanvraag
  for (let k = 0; k < 4; k++) { await setGps(context, [52.3700, 4.8900 + k * 0.00001]); await page.waitForTimeout(300); }
  expect(routeCalls(calls).length).toBe(1);
  expect(err).toEqual([]);
});

test('onnauwkeurige GPS wordt gemeld en niet gebruikt', async ({ context, page }) => {
  await setup({ context, page });
  await page.getByRole('button', { name: /^Start wandeling/ }).click();
  await setGps(context, NAAST_ROUTE, 250);
  await expect(page.locator('#hudbot .gpsline')).toContainText('GPS onnauwkeurig');
});

test('geweigerde GPS-toestemming: duidelijke melding, app blijft bruikbaar', async ({ context, page }) => {
  const { err } = await setup({ context, page, perm: false });
  await useLoc(page);
  await expect(page.locator('#vanaf')).toContainText(/toestemming|niet te bepalen|te lang/);
  await expect(page.locator('#vanaf')).toContainText('Centraal Station');
  // zonder GPS kan de vaste route gewoon, vanaf Centraal Station
  await page.getByRole('button', { name: /^Start wandeling/ }).click();
  await expect(hud(page)).toContainText('Little Light');
  await expect(page.locator('#hudbot .gpsline')).toContainText(/toestemming|GPS/);
  // DD-102: zonder positie geen afslagen of "0 m", wel de afstand tot het werk
  await expect(page.locator('#hudbot .instr')).toContainText('Volg de roze lijn');
  await expect(page.locator('#hudbot .instr .d')).not.toHaveText(/^0 m$/);
  await expect(page.locator('#hudbot .instr-next')).toHaveCount(0);
  expect(err.filter((e) => !/Geolocation|permission/i.test(e))).toEqual([]);
});

test('routeringsdienst onbereikbaar: geschatte afstanden, schematische lijnen, vaste route werkt', async ({ context, page }) => {
  await setup({ context, page, fail: 'net', gps: GEO.visit.leap });
  await useLoc(page);
  await expect(page.locator('#vanaf')).toContainText('geschat');
  await openPlanner(page);
  await page.getByRole('button', { name: 'Bereken mijn route' }).click();
  await expect(proposal(page)).toContainText('Deels schematisch');
  await expect(proposal(page)).toContainText('géén looproute');
  await page.locator('.chip[data-id=A]').click();
  await page.getByRole('button', { name: /^Start wandeling/ }).click();
  await expect(hud(page)).toContainText('0 van 19');
  await expect(page.locator('#hudbot')).toContainText('schematische lijn');
});

test('limiet bereikt bij herberekenen: vorige route blijft staan', async ({ context, page }) => {
  const { calls } = await setup({ context, page, fail: 'limiet' });
  await page.getByRole('button', { name: /^Start wandeling/ }).click();
  await page.locator('#hudbot [data-w=more]').click();
  await page.getByRole('button', { name: /Herbereken route/ }).click();
  await expect(page.locator('#hudbot')).toContainText('te veel aanvragen');
  await expect(page.locator('#hudbot')).toContainText('vorige route blijft staan');
  expect(calls.length).toBe(1);
});

test('gezien markeren, ongedaan maken en overslaan', async ({ context, page }) => {
  await setup({ context, page });
  await page.getByRole('button', { name: /^Start wandeling/ }).click();
  await setGps(context, GEO.visit.hope, 8);
  await expect(page.locator('#hudbot .arrive')).toContainText('Je bent bij 1. Little Light');
  await page.locator('#hudbot [data-w=seen]').click();
  await expect(hud(page)).toContainText('We Are Here');
  await expect(hud(page)).toContainText('1 van 19');
  // DD-103: de undo-balk ligt nergens over een knop van het onderste kaartje
  await expect(page.locator('#undo')).toBeVisible();
  expect(await undoOverlap(page)).toEqual([]);
  await page.getByRole('button', { name: 'Ongedaan maken' }).click();
  await expect(hud(page)).toContainText('Little Light');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('alf15-state')).seen.hope)).toBeUndefined();
  await page.locator('#hudbot [data-w=skip]').click();
  await expect(hud(page)).toContainText('We Are Here');
  await page.locator('#hudbot [data-w=more]').click();
  await expect(page.locator('#hudbot .stoplist')).toContainText('↷ 1. Little Light');
});

test('eigen werk verwijderen terwijl je erheen loopt: wandeling stopt netjes, ook na herladen', async ({ context, page }) => {
  const { err } = await setup({ context, page, seed: { 'alf15-state': { seen: {}, stars: {}, notes: {}, pos: { cx: [52.372, 4.905] }, photos: {}, custom: [{ id: 'cx', t: 'Mijn werk' }], ts: 1 } } });
  await tabBtn(page, 'logboek').click();
  await page.locator('#arts').getByText('Mijn werk').first().click();
  await page.locator('#sheet [data-act=nav]').click();
  await expect(hud(page)).toContainText('Mijn werk');
  await tabBtn(page, 'logboek').click();
  await page.locator('#arts').getByText('Mijn werk').first().click();
  await page.locator('#sheet [data-act=delete]').dispatchEvent('click');
  await tabBtn(page, 'wandel').click();
  await expect(page.locator('#walkempty')).toContainText('Nog geen wandeling');
  expect(await page.evaluate(() => localStorage.getItem('alf15-walk'))).toBeNull();
  await page.reload();
  await expect(page.locator('#lmap.leaflet-container')).toBeAttached();
  expect(err).toEqual([]);
});

test('opgeslagen wandeling met een onbekend werk wordt niet hervat', async ({ context, page }) => {
  const walk = { v: 1, kind: 'enkel', title: 'Naar weg', stops: ['bestaatniet'], i: 0, done: [], skipped: [], start: { p: CS, n: 'x' }, end: null, legs: [{ shape: [CS, CS], m: 0, s: 0, man: [] }], pace: 'normaal', dwell: 300, status: 'actief' };
  const { err } = await setup({ context, page, seed: { 'alf15-walk': walk } });
  await tabBtn(page, 'wandel').click();
  await expect(page.locator('#walkempty')).toContainText('Nog geen wandeling');
  expect(err).toEqual([]);
});

test('herladen hervat de wandeling en behoudt foto\'s, sterren en notities', async ({ context, page }) => {
  const foto = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
  await setup({ context, page, seed: { 'alf15-state': { seen: {}, stars: { leap: 5 }, notes: { leap: 'Mooi bij nacht' }, pos: {}, photos: { leap: [foto] }, custom: [{ id: 'c1', t: 'Mijn vondst', a: '', d: '' }], ts: 5 } } });
  await page.getByRole('button', { name: /^Start wandeling/ }).click();
  await page.locator('#hudbot [data-w=seen]').click();
  await expect(hud(page)).toContainText('1 van 19');
  await page.reload();
  await expect(tabBtn(page, 'wandel')).toHaveAttribute('aria-current', 'page');
  await expect(hud(page)).toContainText('We Are Here');
  await expect(hud(page)).toContainText('1 van 19');
  const st = await page.evaluate(() => JSON.parse(localStorage.getItem('alf15-state')));
  expect(st.stars.leap).toBe(5); expect(st.notes.leap).toBe('Mooi bij nacht'); expect(st.photos.leap).toHaveLength(1); expect(st.custom[0].t).toBe('Mijn vondst'); expect(st.seen.hope).toBeTruthy();
  await tabBtn(page, 'logboek').click();
  await expect(page.locator('#arts')).toContainText('Mijn vondst');
  await page.locator('#arts .art', { hasText: 'The Leap' }).click();
  await expect(page.locator('#sheet textarea')).toHaveValue('Mooi bij nacht');
  await expect(page.locator('#sheet .gal img')).toHaveCount(1);
});

test('pauzeren en hervatten; wandeling beëindigen', async ({ context, page }) => {
  await setup({ context, page });
  await page.getByRole('button', { name: /^Start wandeling/ }).click();
  await page.locator('#hudbot [data-w=more]').click();
  await page.getByRole('button', { name: 'Pauzeer' }).click();
  await expect(hud(page)).toContainText('gepauzeerd');
  await expect(page.locator('#hudbot .gpsline')).toContainText('Gepauzeerd');
  await page.getByRole('button', { name: 'Hervat' }).click(); // menu blijft open
  await expect(hud(page)).not.toContainText('gepauzeerd');
  await page.getByRole('button', { name: 'Beëindig wandeling' }).click();
  await page.getByRole('button', { name: /Zeker weten/ }).click();
  await expect(page.locator('#walkempty')).toContainText('Nog geen wandeling');
  // DD-101: de lege staat is echt zichtbaar (niet onder de kaart) en de knoppen zijn aan te tikken
  for (const b of await page.locator('#walkempty button').all()) {
    await expect(b).toBeInViewport();
    expect(await b.evaluate((el) => { const r = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); })).toBe(true);
  }
  expect(await page.evaluate(() => localStorage.getItem('alf15-walk'))).toBeNull();
});

test('toetsenbord: tabs bedienen, paneel sluiten met Escape en focus terug', async ({ context, page }) => {
  await setup({ context, page });
  await tabBtn(page, 'logboek').focus();
  await page.keyboard.press('Enter');
  await expect(tabBtn(page, 'logboek')).toHaveAttribute('aria-current', 'page');
  const kaart = page.locator('#arts .art').first();
  await kaart.focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#sheet')).toHaveClass(/open/);
  await expect(page.locator('#sh-title')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('#sheet')).not.toHaveClass(/open/);
  await expect(kaart).toBeFocused();
});

test('minder beweging: geen animaties als dat is ingesteld', async ({ context, page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await setup({ context, page });
  const anim = await page.evaluate(() => getComputedStyle(document.querySelector('.glow')).animationName);
  expect(anim).toBe('none');
});

test('contrast van tekstkleuren voldoet aan WCAG AA', async ({ context, page }) => {
  await setup({ context, page });
  const res = await page.evaluate(() => {
    const css = getComputedStyle(document.documentElement), v = (n) => css.getPropertyValue(n).trim();
    const lum = (hex) => { const c = hex.replace('#', '').match(/../g).map((x) => parseInt(x, 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
    const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
    return { inkBg: ratio(v('--ink'), v('--bg')), mutBg: ratio(v('--mut'), v('--bg')), mutCard: ratio(v('--mut'), v('--card')), accInk: ratio(v('--acc'), v('--acc-ink')), dimBg: ratio(v('--dim'), v('--bg')) };
  });
  expect(res.inkBg).toBeGreaterThan(7);
  expect(res.mutBg).toBeGreaterThan(4.5);
  expect(res.mutCard).toBeGreaterThan(4.5);
  expect(res.accInk).toBeGreaterThan(4.5);
  expect(res.dimBg, '--dim alleen voor kleine bijzaken (bronvermelding)').toBeGreaterThan(3);
});
