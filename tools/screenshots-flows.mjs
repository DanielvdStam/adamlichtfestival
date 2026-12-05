// Screenshots van de belangrijkste schermen (wandelmodus, planner, routevoorstel, logboek, kunstwerk)
// op 390 en 1440 px, met gesimuleerde GPS. Gebruik: node tools/screenshots-flows.mjs <map>
import { chromium } from 'playwright';
const dir = process.argv[2] || 'design/screenshots/na';
const b = await chromium.launch();
for (const [w, h] of [[390, 844], [1440, 900]]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: w < 900, hasTouch: w < 900, geolocation: { latitude: 52.37590, longitude: 4.90360, accuracy: 12 }, permissions: ['geolocation'] });
  const p = await ctx.newPage();
  await p.goto('http://localhost:8080/'); await p.waitForLoadState('networkidle').catch(() => {});
  await p.locator('#planopen').click(); await p.waitForTimeout(300);
  await p.locator('#planner').screenshot({ path: `${dir}/${w}-planner.png` });
  await p.getByRole('radio', { name: '1 uur' }).check();
  await p.getByRole('button', { name: 'Bereken mijn route' }).click();
  await p.locator('#propcard').waitFor(); await p.waitForTimeout(1200);
  await p.screenshot({ path: `${dir}/${w}-voorstel.png` });
  await p.getByRole('button', { name: 'Start deze wandeling' }).click(); await p.waitForTimeout(1500);
  await p.screenshot({ path: `${dir}/${w}-wandel.png` });
  await p.locator('#hudbot [data-w=view]').click(); await p.waitForTimeout(800);
  await p.screenshot({ path: `${dir}/${w}-kunstwerk.png` });
  await p.keyboard.press('Escape');
  await p.locator('.tab[data-tab=logboek]').click(); await p.waitForTimeout(400);
  await p.screenshot({ path: `${dir}/${w}-logboek.png` });
  await ctx.close();
}
await b.close();
console.log('klaar', dir);
