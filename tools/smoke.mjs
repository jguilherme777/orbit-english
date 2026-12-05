import { chromium } from 'playwright-core';

const browser = await chromium.launch({ channel: 'msedge', headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const page = await context.newPage();
const logs = [];
page.on('console', (message) => {
  if (['error', 'warning'].includes(message.type())) logs.push(`[${message.type()}] ${message.text()}`);
});
page.on('pageerror', (error) => logs.push(`[pageerror] ${error.message}`));
page.on('requestfailed', (request) => logs.push(`[requestfailed] ${request.url()} ${request.failure()?.errorText}`));

await page.goto('http://localhost:8080/?debug', { waitUntil: 'networkidle', timeout: 60000 });
await page.waitForTimeout(5000);

const info = await page.evaluate(() => ({
  title: document.title,
  lang: document.documentElement.lang,
  theme: document.documentElement.dataset.theme,
  loader: Boolean(document.querySelector('#orbit-loader')),
  scene: document.documentElement.classList.contains('scene-ready'),
  canvas: (() => { const c = document.querySelector('#orbit-canvas'); return c ? { w: c.width, h: c.height, opacity: getComputedStyle(c).opacity } : null; })(),
  sections: [...document.querySelectorAll('main .page')].map((s) => s.id),
  mounts: ['review', 'plan', 'focus', 'practice', 'translator', 'library', 'settings'].map((id) => {
    const el = document.getElementById(id);
    return [id, el ? el.children.length : -1, el ? el.textContent.trim().slice(0, 60) : ''];
  }),
  debug: document.querySelector('#debug')?.textContent,
  due: document.querySelector('#statDue')?.textContent,
  bodyHeight: document.body.scrollHeight,
  webglOff: document.documentElement.classList.contains('webgl-off'),
  font: getComputedStyle(document.body).fontFamily,
  scrollY: window.scrollY,
}));
console.log(JSON.stringify(info, null, 2));
console.log('--- logs ---');
console.log(logs.join('\n') || '(none)');

await page.screenshot({ path: 'screenshots/desktop-overview.png' });
await browser.close();
