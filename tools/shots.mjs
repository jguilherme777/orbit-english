import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';

mkdirSync('screenshots', { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const problems = [];

async function capture(label, viewport, sections) {
  const context = await browser.newContext({
    viewport,
    locale: 'pt-BR',
    colorScheme: 'dark',
    deviceScaleFactor: 1,
    permissions: ['microphone'],
  });
  const page = await context.newPage();
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(`[${label}] console: ${message.text()}`);
  });
  page.on('pageerror', (error) => problems.push(`[${label}] pageerror: ${error.message}`));
  page.on('requestfailed', (request) => {
    const failure = request.failure()?.errorText || '';
    if (!failure.includes('ERR_ABORTED')) problems.push(`[${label}] failed: ${request.url()} ${failure}`);
  });
  await page.goto('http://127.0.0.1:8080/', { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(2600);
  await page.screenshot({ path: `screenshots/${label}-overview.png` });

  for (const [id, name] of sections) {
    await page.evaluate((section) => window.orbitScroll.to(section), id);
    await page.waitForTimeout(2300);
    await page.screenshot({ path: `screenshots/${label}-${name}.png` });
    const overflow = await page.evaluate(() => {
      const bad = [];
      document.querySelectorAll('main *').forEach((element) => {
        const rect = element.getBoundingClientRect();
        if (rect.width > 0 && (rect.left < -2 || rect.right > document.documentElement.clientWidth + 2)) {
          const style = getComputedStyle(element);
          if (style.position !== 'fixed' && style.overflow !== 'hidden' && !element.closest('.scene-layer')) {
            bad.push(`${element.tagName.toLowerCase()}.${[...element.classList].slice(0, 2).join('.')} left=${Math.round(rect.left)} right=${Math.round(rect.right)}`);
          }
        }
      });
      return [...new Set(bad)].slice(0, 8);
    });
    if (overflow.length) problems.push(`[${label}/${name}] overflow: ${overflow.join(' | ')}`);
  }
  await context.close();
}

await capture('desktop', { width: 1440, height: 900 }, [
  ['flashcards', 'flashcards'],
  ['plano', 'plan'],
  ['pomodoro', 'pomodoro'],
  ['fala-escrita', 'practice'],
  ['tradutor', 'translator'],
  ['biblioteca', 'library'],
  ['configuracoes', 'settings'],
]);

await capture('mobile', { width: 390, height: 844 }, [
  ['flashcards', 'flashcards'],
  ['pomodoro', 'pomodoro'],
  ['tradutor', 'translator'],
  ['biblioteca', 'library'],
]);

await browser.close();
console.log(problems.length ? problems.join('\n') : 'NO PROBLEMS');
