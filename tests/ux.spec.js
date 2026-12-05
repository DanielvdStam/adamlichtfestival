// @ts-check
// UX-basischecks per toestel (zie playwright.config.js voor de lijst).
// Elke test maakt ook een schermafbeelding in test-results/, zodat de UX-review per toestel kan meekijken.
const { test, expect } = require('@playwright/test');

const MIN_TAP = 40; // px; Apple adviseert 44, Material 48. Onder 40 is echt te klein.

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');

/** Laadt de site schoon en verzamelt JS-fouten. Kaarttegels worden lokaal beantwoord (snel en geen belasting van OSM). */
async function open(page) {
  const fouten = [];
  page.on('pageerror', (e) => fouten.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/tile|openstreetmap|Failed to load resource/i.test(m.text())) fouten.push(m.text()); });
  await page.route('https://tile.openstreetmap.org/**', (r) => r.fulfill({ status: 200, contentType: 'image/png', body: PNG }));
  await page.route('https://valhalla1.openstreetmap.de/**', (r) => r.abort());
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.locator('#lmap.leaflet-container')).toBeVisible();
  await expect(page.locator('#route h2')).toBeVisible();
  return fouten;
}

/** Opent het eerste kunstwerk via de lijst van de gekozen route. */
async function openArt(page) {
  await page.locator('#route summary', { hasText: 'kunstwerken op deze route' }).click();
  await page.locator('#route .vb').first().click();
  await expect(page.locator('#sheet')).toHaveClass(/open/);
}

/** Vangt ook het verborgen geval: overflow-x:clip verbergt de scrollbalk, maar Chrome op Android
 *  zoomt dan de hele pagina uit (innerWidth wordt groter dan het scherm). */
async function geenHorizontaalScrollen(page) {
  const scherm = page.viewportSize().width;
  const { sw, iw } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
  expect(sw, `pagina is ${sw}px breed op een scherm van ${scherm}px`).toBeLessThanOrEqual(scherm);
  expect(iw, `pagina is uitgezoomd: ${iw}px inhoud op een scherm van ${scherm}px (iets is te breed)`).toBeLessThanOrEqual(scherm);
}

test('startpagina: geen fouten, geen horizontaal scrollen, kaart bruikbaar', async ({ page }, info) => {
  const fouten = await open(page);
  await geenHorizontaalScrollen(page);

  const kaart = await page.locator('#lmap').boundingBox();
  expect(kaart?.height ?? 0, 'kaart is te laag om te gebruiken').toBeGreaterThanOrEqual(Math.min(240, page.viewportSize().height * 0.6));

  await page.screenshot({ path: info.outputPath('start.png') });
  await page.screenshot({ path: info.outputPath('start-volledig.png'), fullPage: true });
  expect(fouten).toEqual([]);
});

test('knoppen zijn groot genoeg om met een vinger te raken', async ({ page }) => {
  await open(page);
  const teKlein = await page.evaluate((min) => {
    const sel = '#chips button, .zoom button, .tab, #route .seg span, #route button, #planopen, .placebar button';
    return [...document.querySelectorAll(sel)]
      .filter((el) => el.offsetParent !== null)
      .map((el) => ({ el: (el.id ? '#' + el.id : el.className) + ' ' + (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 20), ...el.getBoundingClientRect().toJSON() }))
      .filter((r) => r.width < min || r.height < min)
      .map((r) => `${r.el} (${Math.round(r.width)}×${Math.round(r.height)})`);
  }, MIN_TAP);
  expect(teKlein, 'te kleine tikdoelen').toEqual([]);
});

test('kunstwerk openen: paneel past op het scherm en sluit weer', async ({ page }, info) => {
  const fouten = await open(page);
  await openArt(page);
  const sheet = page.locator('#sheet');
  await page.waitForTimeout(400); // animatie
  await geenHorizontaalScrollen(page);

  const box = await sheet.boundingBox();
  const vp = page.viewportSize();
  expect(box && box.x >= 0 && box.x + box.width <= vp.width + 1, 'paneel valt buiten het scherm').toBeTruthy();
  await expect(page.locator('#sh-title'), 'titel van het kunstwerk niet zichtbaar').toBeInViewport();

  await page.screenshot({ path: info.outputPath('kunstwerk.png') });
  // Echt tikken op de sluitknop: Playwright faalt als er iets anders bovenop ligt.
  await page.locator('#sheet .x').click({ timeout: 3000 });
  await expect(sheet).not.toHaveClass(/open/);
  expect(fouten).toEqual([]);
});

test('route kiezen werkt', async ({ page }) => {
  const fouten = await open(page);
  const chips = page.locator('#chips .chip');
  await chips.nth(1).click();
  await expect(page.locator('#route')).not.toBeEmpty();
  await geenHorizontaalScrollen(page);
  expect(fouten).toEqual([]);
});

test('kaart laat altijd een strook vrij om de pagina te scrollen', async ({ page }) => {
  await open(page);
  test.skip(page.viewportSize().width >= 900, 'op desktop staat de kaart naast het zijpaneel');
  const { kaart, vh } = await page.evaluate(() => ({ kaart: document.getElementById('map').getBoundingClientRect().height, vh: innerHeight }));
  // Wie met de vinger over de kaart veegt, verschuift de kaart. Er moet dus scherm over zijn om de pagina te pakken.
  expect(vh - kaart, `kaart is ${Math.round(kaart)}px hoog op een scherm van ${vh}px`).toBeGreaterThanOrEqual(96);
});

test('kunstwerkpaneel: belangrijkste knoppen zonder scrollen in beeld', async ({ page }) => {
  await open(page);
  await openArt(page);
  await page.waitForTimeout(400);
  await expect(page.locator('#sheet [data-act="seen"]'), '"Markeer als gezien" valt buiten het paneel').toBeInViewport({ ratio: 1 });
  const { onder, sheetOnder } = await page.evaluate(() => ({
    onder: document.querySelector('#sheet [data-act="seen"]').getBoundingClientRect().bottom,
    sheetOnder: document.getElementById('sheet').getBoundingClientRect().bottom,
  }));
  expect(onder, '"Markeer als gezien" staat onder de rand van het paneel').toBeLessThanOrEqual(sheetOnder);
});

test('kaartknoppen hebben even grote iconen', async ({ page }) => {
  await open(page);
  const maten = await page.evaluate(() => [...document.querySelectorAll('.zoom button')].map((b) => {
    const r = document.createRange(); r.selectNodeContents(b); const box = (b.querySelector('svg') || r).getBoundingClientRect();
    return { id: b.id, h: Math.round(Math.max(box.width, box.height)) };
  }));
  const grootste = Math.max(...maten.map((m) => m.h));
  for (const m of maten) expect(m.h, `icoon van #${m.id} is ${m.h}px, de grootste is ${grootste}px`).toBeGreaterThanOrEqual(grootste * 0.75);
});

test('pin van het geopende kunstwerk blijft zichtbaar boven het paneel', async ({ page }) => {
  await open(page);
  await openArt(page);
  await page.waitForTimeout(1200); // paneel-animatie, scrollen en kaartanimatie
  const r = await page.evaluate(() => {
    const pin = document.querySelector('.pin .sel')?.getBoundingClientRect();
    if (!pin) return { fout: 'geen geselecteerde pin' };
    const x = pin.left + pin.width / 2, y = pin.top + pin.height / 2;
    const bovenop = document.elementFromPoint(x, y);
    return { x: Math.round(x), y: Math.round(y), vh: innerHeight, zichtbaar: !!bovenop?.closest('.pin') };
  });
  expect(r.fout).toBeUndefined();
  expect(r.zichtbaar, `pin op (${r.x}, ${r.y}) ligt onder iets anders of buiten beeld (scherm ${r.vh}px hoog)`).toBe(true);
});

test('logboek: lijst, voortgang en filters', async ({ page }, info) => {
  const fouten = await open(page);
  await page.locator('.tab[data-tab=logboek]').click();
  await expect(page.locator('#arts .art')).toHaveCount(20); // 19 werken + "toevoegen"
  await expect(page.locator('#progtxt')).toHaveText('0 van 19 gezien');
  await geenHorizontaalScrollen(page);
  await page.screenshot({ path: info.outputPath('logboek.png') });
  expect(fouten).toEqual([]);
});

test('wandelmodus: kaart, kaartjes en knoppen passen zonder overlap', async ({ page }, info) => {
  const fouten = await open(page);
  await page.getByRole('button', { name: /^Start wandeling/ }).click();
  await expect(page.locator('#hudtop')).toContainText('Little Light');
  await page.waitForTimeout(500);
  await geenHorizontaalScrollen(page);
  const r = await page.evaluate(() => {
    const t = document.getElementById('hudtop').getBoundingClientRect(), b = document.getElementById('hudbot').getBoundingClientRect();
    const acts = [...document.querySelectorAll('#hudbot .act')].map((a) => a.getBoundingClientRect()).map((x) => Math.min(x.width, x.height));
    return { overlap: t.bottom > b.top, gap: b.top - t.bottom, minAct: Math.min(...acts), desktop: innerWidth >= 900 };
  });
  expect(r.overlap, 'bovenste en onderste kaartje overlappen').toBe(false);
  if (!r.desktop) expect(r.gap, 'te weinig kaart zichtbaar tussen de kaartjes').toBeGreaterThanOrEqual(60);
  expect(r.minAct, 'actieknop kleiner dan 44 px').toBeGreaterThanOrEqual(44);
  await expect(page.locator('#hudbot [data-w=seen]')).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: info.outputPath('wandel.png') });
  expect(fouten).toEqual([]);
});

test('persoonlijke route: instellingen passen en zijn te bedienen', async ({ page }, info) => {
  const fouten = await open(page);
  await page.locator('#planopen').click();
  await expect(page.locator('#planner')).toBeVisible();
  await geenHorizontaalScrollen(page);
  await page.locator('#planner').screenshot({ path: info.outputPath('planner.png') });
  expect(fouten).toEqual([]);
});

/** Cijferrij (.stats): geen getal mag buiten zijn vak lopen of over een ander getal heen vallen.
 *  Gevonden op de Razr 60 Ultra (373 px): vier kolommen in Syne passen daar niet naast elkaar. */
async function cijfersPassen(page, sel) {
  const r = await page.evaluate((sel) => {
    const box = document.querySelector(sel);
    const outer = box.parentElement.getBoundingClientRect();
    const cells = [...box.children].map((c) => ({ t: c.innerText.replace(/\n/g, ' '), r: c.getBoundingClientRect(), b: c.querySelector('b') }));
    const teBreed = cells.filter((c) => c.b.scrollWidth > c.b.clientWidth + 1 || c.b.getBoundingClientRect().right > c.r.right + 1).map((c) => c.t);
    const buiten = cells.filter((c) => c.r.left < outer.left - 1 || c.r.right > outer.right + 1).map((c) => c.t);
    const overlap = [];
    for (let i = 0; i < cells.length; i++) for (let j = i + 1; j < cells.length; j++) {
      const a = cells[i].r, b = cells[j].r;
      if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) overlap.push(`${cells[i].t} / ${cells[j].t}`);
    }
    return { teBreed, buiten, overlap };
  }, sel);
  expect(r.teBreed, `${sel}: getal loopt buiten zijn vak`).toEqual([]);
  expect(r.buiten, `${sel}: cijfer valt buiten de kaart`).toEqual([]);
  expect(r.overlap, `${sel}: cijfers overlappen`).toEqual([]);
}

test('cijferrij van route en routevoorstel past zonder overlap', async ({ page }, info) => {
  const fouten = await open(page);
  await page.evaluate(() => document.fonts.ready);
  await cijfersPassen(page, '#route .stats');
  await page.locator('#route .stats').screenshot({ path: info.outputPath('stats-route.png') });
  await page.locator('#planopen').click();
  await page.locator('#planner input[name=werken][value=all]').check();
  await page.locator('#planner input[name=tijd][value=geen]').check();
  await page.locator('#planner button[type=submit]').click();
  await expect(page.locator('#propcard .stats')).toBeVisible({ timeout: 20000 });
  await cijfersPassen(page, '#propcard .stats');
  await page.locator('#propcard .stats').screenshot({ path: info.outputPath('stats-voorstel.png') });
  expect(fouten).toEqual([]);
});

/** Privacy: bij het laden alleen verzoeken naar het eigen domein en de kaarttegels van OpenStreetMap. */
test('bij het laden geen verzoeken naar Google, een CDN of de routedienst', async ({ page }) => {
  const hosts = new Set();
  page.on('request', (r) => hosts.add(new URL(r.url()).host));
  await open(page);
  await page.evaluate(() => document.fonts.ready);
  const vreemd = [...hosts].filter((h) => h && !/^localhost(:\d+)?$/.test(h) && !/(^|\.)tile\.openstreetmap\.org$/.test(h));
  expect(vreemd).toEqual([]);
  expect(await page.evaluate(() => document.fonts.check('800 20px Syne') && document.fonts.check('400 16px Inter'))).toBe(true);
});
