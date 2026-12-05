import { chromium } from 'playwright-core';

const browser = await chromium.launch({ channel: 'msedge', headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'pt-BR', colorScheme: 'dark' });
const page = await context.newPage();
const problems = [];
page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
page.on('console', (message) => { if (message.type() === 'error') problems.push(`console: ${message.text()}`); });

await page.goto('http://localhost:8080/?debug', { waitUntil: 'networkidle', timeout: 60000 });
await page.waitForTimeout(9000);

// Flashcards: começar revisão -> mostrar resposta -> rate
await page.waitForSelector('#reviewStage', { timeout: 8000 });
await page.waitForSelector('#reviewStage .review-intro', { timeout: 8000 });
await page.click('#reviewStage .btn-row .primary');
await page.waitForSelector('.flash-shell', { timeout: 8000 });
const stageVisible = await page.isVisible('.flash-shell');
if (!stageVisible) problems.push('review: card não apareceu');
await page.waitForSelector('.card-actions', { timeout: 8000 });
await page.click('.card-actions .primary');
await page.waitForTimeout(500);
const gradeVisible = await page.isVisible('[data-grade="good"]');
if (!gradeVisible) problems.push('review: botões de nota não apareceram');
if (gradeVisible) await page.click('[data-grade="good"]');
await page.waitForTimeout(900);
const toastShown = await page.isVisible('#toast.show');

// Pomodoro: start
await page.click('.nav-item[data-page="pomodoro"]');
await page.waitForTimeout(1500);
await page.click('#focusStart');
await page.waitForTimeout(3500);
const focusTime = await page.textContent('#focusTime');
const focusRunning = /^(2[4-9]|1[0-9]|0[1-9]):[0-5]?\d/.test((focusTime || '').trim());
if (!focusRunning) problems.push('pomodoro: timer não iniciou');

// Mini timer: oculto na seção de foco, visível fora dela
const miniHiddenOnFocus = !(await page.isVisible('#miniTimer'));
await page.click('.nav-item[data-page="tradutor"]');
await page.waitForSelector('#miniTimer:not([hidden])', { timeout: 6000 });
const miniVisible = await page.isVisible('#miniTimer');
const miniTime = (await page.textContent('#miniTime'))?.trim();
const miniLabelBefore = await page.getAttribute('#miniToggle', 'aria-label');
await page.click('#miniToggle');
await page.waitForTimeout(600);
const miniLabelAfter = await page.getAttribute('#miniToggle', 'aria-label');
const miniPaused = miniLabelAfter !== miniLabelBefore;
await page.click('#miniClose');
await page.waitForTimeout(400);
const miniClosed = !(await page.isVisible('#miniTimer'));
if (!miniHiddenOnFocus || !miniVisible || !miniPaused || !miniClosed) problems.push('mini timer: fluxo incompleto');

// Translator
await page.waitForTimeout(800);
await page.fill('#trSource', 'I am looking forward to the trip.');
await page.click('.tr-go');
await page.waitForTimeout(9000);
const trStatus = await page.textContent('#trStatus').catch(() => 'no-status');
const trOut = await page.textContent('#trOutput');
if (!trOut || !trOut.trim() || trOut.includes('looking forward')) problems.push('translator: saída vazia/inalterada');

// Dictionary
await page.click('.translator-tab:has-text("Dicionário")');
await page.waitForSelector('#dictSearch', { timeout: 8000 });
await page.fill('#dictSearch', 'run');
await page.click('.dict-search button');
await page.waitForTimeout(4000);
const dictResult = await page.isVisible('#dictResult');
if (!dictResult) problems.push('dictionary: resultado ausente');

// Language switch
await page.click('#langToggle');
await page.waitForTimeout(400);
await page.click('#langList [role="option"]:has-text("EN")').catch(async () => {
  await page.evaluate(() => {
    const items = [...document.querySelectorAll('#langList [role="option"], #langList button, #langList .lang-option, #langList li')];
    const target = items.find((item) => (item.textContent || '').toLowerCase().includes('english') || (item.textContent || '').trim().toLowerCase().startsWith('en'));
    if (target) target.click();
  });
});
await page.waitForTimeout(1500);
const langApplied = await page.evaluate(() => ({
  html: document.documentElement.lang,
  body: document.body.textContent.slice(0, 80),
}));
if (langApplied.html !== 'en') problems.push(`language: esperado en, obtido ${langApplied.html}`);

// Theme switch
await page.click('#theme-toggle');
await page.waitForTimeout(1200);
const themeAfter = await page.evaluate(() => document.documentElement.dataset.theme);
if (themeAfter !== 'light') problems.push(`theme: esperado light, obtido ${themeAfter}`);

// Scroll for progress bar
await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }));
await page.waitForTimeout(1500);
const progress = await page.evaluate(() => {
  const element = document.getElementById('scrollProgress');
  if (!element) return null;
  const match = /scaleX\(([^)]+)\)/.exec(element.style.transform || '');
  return { transform: element.style.transform, value: match ? Number.parseFloat(match[1]) : null };
});
if (!progress || !(progress.value > 0.5)) problems.push('progress: barra não avançou');

console.log(JSON.stringify({
  stageVisible, gradeVisible, toastShown, focusTime, focusRunning,
  miniHiddenOnFocus, miniVisible, miniTime, miniPaused, miniClosed,
  trStatus, trOut, dictResult, langApplied, themeAfter, progress,
}, null, 2));
console.log('PROBLEMS:', problems.join(' | ') || 'none');
await browser.close();
