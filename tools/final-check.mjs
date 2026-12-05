import { chromium } from 'playwright-core';

const results = { reducedMotion: {}, offline: {}, keyboard: {} };
const browser = await chromium.launch({ channel: 'msedge', headless: true });

// Reduced motion on mobile
{
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    locale: 'pt-BR',
    colorScheme: 'dark',
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto('http://localhost:8080/', { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(4000);
  results.reducedMotion = await page.evaluate(() => ({
    overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
    canvasOpacity: getComputedStyle(document.querySelector('#orbit-canvas') || document.body).opacity,
    canvasReady: document.querySelector('#orbit-canvas')?.classList.contains('ready') ?? false,
    intro: !!document.querySelector('#reviewStage .review-intro'),
    webgl: !!document.querySelector('canvas')?.getContext('webgl2') || !!document.querySelector('canvas')?.getContext('webgl'),
    motionClass: document.documentElement.className,
  }));
  results.reducedMotion.errors = errors;
  await context.close();
}

// Offline reload with service worker
{
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'pt-BR', colorScheme: 'dark' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('http://localhost:8080/', { waitUntil: 'networkidle', timeout: 60000 });
  await page.evaluate(async () => { await navigator.serviceWorker?.ready; });
  await page.waitForTimeout(3000);
  results.offline.swReady = await page.evaluate(async () => !!(await navigator.serviceWorker?.getRegistration()));
  await context.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 60000 }).catch((error) => errors.push(error.message));
  await page.waitForTimeout(2500);
  results.offline = {
    ...results.offline,
    title: await page.title(),
    hero: (await page.textContent('h1').catch(() => ''))?.trim().slice(0, 60),
    shell: await page.evaluate(() => !!document.querySelector('main') && document.querySelectorAll('section').length),
    errors,
  };
  await context.close();
}

// Keyboard: skip link first tab + Enter on reveal button
{
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'pt-BR', colorScheme: 'dark' });
  const page = await context.newPage();
  await page.goto('http://localhost:8080/', { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(4000);
  await page.keyboard.press('Tab');
  results.keyboard.firstTab = await page.evaluate(() => {
    const el = document.activeElement;
    return { text: el?.textContent?.trim().slice(0, 40), href: el?.getAttribute('href'), visible: el?.offsetParent !== null };
  });
  await page.locator('#flashcards').scrollIntoViewIfNeeded();
  await page.click('#reviewStage .btn-row .primary');
  await page.waitForSelector('.card-actions .primary', { timeout: 10000 });
  await page.focus('.card-actions .primary');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(500);
  results.keyboard.revealedByEnter = await page.isVisible('.rating');
  await context.close();
}

console.log(JSON.stringify(results, null, 2));
await browser.close();
