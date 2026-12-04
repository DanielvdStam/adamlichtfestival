// @ts-check
// UX-basischecks per toestel (zie playwright.config.js voor de lijst).
// Elke test maakt ook een schermafbeelding in test-results/, zodat de UX-review per toestel kan meekijken.
const { test, expect } = require('@playwright/test');

const MIN_TAP = 40; // px; Apple adviseert 44, Material 48. Onder 40 is echt te klein.

/** Laadt de site schoon en verzamelt JS-fouten. Kaarttegels van internet tellen niet mee. */
async function open(page) {
  const fouten = [];
  page.on('pageerror', (e) => fouten.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/tile|openstreetmap|Failed to load resource/i.test(m.text())) fouten.push(m.text()); });
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.locator('#lmap.leaflet-container')).toBeVisible();
  await expect(page.locator('#arts .art').first()).toBeVisible();
  return fouten;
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
    const sel = '#chips button, .zoom button, #filters button, #arts .art, .placebar button';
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
  await page.locator('#arts .art').first().click();
  const sheet = page.locator('#sheet');
  await expect(sheet).toHaveClass(/open/);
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
