// @ts-check
// Devicetests voor de lichtfestivalsite. Draai met `npm test`.
// Toestellen: de meest gebruikte schermmaten in NL (iPhone, Samsung, Pixel, iPad, laptop/desktop)
// plus de twee schermen van de Motorola razr 60 Ultra van de eigenaar.
const { defineConfig, devices } = require('@playwright/test');

// Motorola razr 60 Ultra van de eigenaar, GEMETEN op 4 dec. 2026 via adb in Chrome 158
// (innerWidth/innerHeight met adresbalk zichtbaar). Binnen: paneel 1224×2992, DPR 3,275.
// Buiten: paneel 1080×1272, DPR 2,25; de camera-uitsparing valt buiten Chromes viewport.
const RAZR_UA = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Mobile Safari/537.36';
const razr = (width, height, deviceScaleFactor) => ({
  viewport: { width, height },
  deviceScaleFactor,
  isMobile: true,
  hasTouch: true,
  userAgent: RAZR_UA,
  browserName: 'chromium',
});

// WebKit (Safari-engine) heeft systeembibliotheken nodig: `sudo npx playwright install-deps webkit`.
// Zet WEBKIT=1 zodra die er zijn; tot dan draaien de iPhone-maten in Chromium.
const ios = (name) => ({ ...devices[name], ...(process.env.WEBKIT ? {} : { browserName: 'chromium', defaultBrowserType: 'chromium' }) });

module.exports = defineConfig({
  testDir: 'tests',
  timeout: 30_000,
  fullyParallel: true,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://localhost:8080',
    screenshot: 'off',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'python3 -m http.server 8080',
    url: 'http://localhost:8080',
    reuseExistingServer: true,
  },
  projects: [
    // Logica zonder browser (één keer).
    { name: 'logica', testMatch: /logica\.spec\.mjs/ },
    // UX-basischecks op alle toestellen; wandelstromen (GPS, routering) op drie representatieve maten.
    ...[
      ['Razr 60 Ultra binnen', razr(373, 794, 3.275), true],
      ['Razr 60 Ultra buiten', razr(480, 354, 2.25)],
      ['Smal 320', { ...devices['iPhone SE'], viewport: { width: 320, height: 568 }, browserName: process.env.WEBKIT ? 'webkit' : 'chromium', defaultBrowserType: process.env.WEBKIT ? 'webkit' : 'chromium' }],
      ['iPhone SE', ios('iPhone SE (3rd gen)')],
      ['iPhone 14 (390)', ios('iPhone 14'), true],
      ['iPhone 15', ios('iPhone 15')],
      ['iPhone 15 Pro Max (430)', ios('iPhone 15 Pro Max')],
      ['Samsung Galaxy S24', { ...devices['Pixel 7'], viewport: { width: 360, height: 780 } }],
      ['Samsung Galaxy A-serie', { ...devices['Pixel 7'], viewport: { width: 384, height: 832 } }],
      ['Pixel 7', devices['Pixel 7']],
      ['iPad Mini (768)', ios('iPad Mini')],
      ['Laptop 1366', { ...devices['Desktop Chrome'], viewport: { width: 1366, height: 768 } }],
      ['Desktop 1440', { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } }, true],
      ['Desktop 1920', { ...devices['Desktop Chrome'], viewport: { width: 1920, height: 1080 } }],
    ].map(([name, use, flows]) => ({ name, use, testMatch: flows ? /(ux\.spec\.js|wandel\.spec\.mjs)$/ : /ux\.spec\.js$/ })),
  ],
});
