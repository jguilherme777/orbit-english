import { chromium } from 'playwright-core';

const browser = await chromium.launch({ channel: 'msedge', headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'pt-BR', colorScheme: 'dark' });
const page = await context.newPage();
await page.goto('http://localhost:8080/', { waitUntil: 'networkidle', timeout: 60000 });
await page.waitForTimeout(9000);
await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight * 0.5));
await page.waitForTimeout(1500);
await page.evaluate(() => window.scrollTo(0, 0));
await page.waitForTimeout(1200);
await page.addScriptTag({ url: 'http://localhost:8080/node_modules/axe-core/axe.min.js' });
await page.waitForFunction(() => window.axe && typeof window.axe.run === 'function', { timeout: 20000 });
const results = await page.evaluate(async () => {
  const axe = window.axe;
  return await axe.run(document, { resultTypes: ['violations'] });
});
console.log(JSON.stringify(results.violations, null, 2));
await browser.close();
