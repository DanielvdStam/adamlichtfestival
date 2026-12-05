// Maakt screenshots van de app op de standaardbreedtes. Gebruik: node tools/screenshots.mjs <map> [pad]
import { chromium } from 'playwright';
const dir = process.argv[2] || 'design/screenshots/na', path = process.argv[3] || '/';
const sizes = [[320, 640], [390, 844], [430, 932], [768, 1024], [1440, 900]];
const b = await chromium.launch();
for (const [w, h] of sizes) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, isMobile: w < 768, hasTouch: w < 768 });
  const p = await ctx.newPage();
  await p.goto('http://localhost:8080' + path); await p.waitForLoadState('networkidle').catch(() => {}); await p.waitForTimeout(800);
  await p.screenshot({ path: `${dir}/${w}.png` });
  await ctx.close();
}
await b.close();
console.log('klaar', dir);
