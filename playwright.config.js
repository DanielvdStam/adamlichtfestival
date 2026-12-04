// @ts-check
// Devicetests voor de lichtfestivalsite. Draai met `npm test`.
// Toestellen: de meest gebruikte schermmaten in NL (iPhone, Samsung, Pixel, iPad, laptop/desktop)
// plus de twee schermen van de Motorola razr 60 van de eigenaar.
const { defineConfig, devices } = require('@playwright/test');

// Razr 60: paneel binnen 1080×2640, buiten 1056×1066. De CSS-viewports hieronder zijn
// SCHATTINGEN (devicePixelRatio 3, minus statusbalk en adresbalk van Chrome).
// Meet ze op de telefoon met meet.html en pas ze dan hier aan.
const razr = (width, height) => ({
  viewport: { width, height },
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true,
  userAgent: devices['Pixel 7'].userAgent,
  browserName: 'chromium',
});

// WebKit (Safari-engine) heeft systeembibliotheken nodig: `sudo npx playwright install-deps webkit`.
// Zet WEBKIT=1 zodra die er zijn; tot dan draaien de iPhone-maten in Chromium.
const ios = (name) => ({ ...devices[name], ...(process.env.WEBKIT ? {} : { browserName: 'chromium', defaultBrowserType: 'chromium' }) });

module.exports = defineConfig({
  testDir: 'tests',
  timeout: 30_000,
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
    { name: 'Razr 60 binnen', use: razr(360, 800) },
    { name: 'Razr 60 buiten', use: razr(352, 290) },
    { name: 'iPhone SE', use: ios('iPhone SE (3rd gen)') },
    { name: 'iPhone 15', use: ios('iPhone 15') },
    { name: 'iPhone 15 Pro Max', use: ios('iPhone 15 Pro Max') },
    { name: 'Samsung Galaxy S24', use: { ...devices['Pixel 7'], viewport: { width: 360, height: 780 } } },
    { name: 'Samsung Galaxy A-serie', use: { ...devices['Pixel 7'], viewport: { width: 384, height: 832 } } },
    { name: 'Pixel 7', use: devices['Pixel 7'] },
    { name: 'iPad Mini', use: ios('iPad Mini') },
    { name: 'Laptop 1366', use: { ...devices['Desktop Chrome'], viewport: { width: 1366, height: 768 } } },
    { name: 'Desktop 1920', use: { ...devices['Desktop Chrome'], viewport: { width: 1920, height: 1080 } } },
  ],
});
