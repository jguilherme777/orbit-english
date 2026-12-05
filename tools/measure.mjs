import { chromium } from 'playwright-core';

const browser = await chromium.launch({ channel: 'msedge', headless: true });

async function measure(width, height, label) {
  const context = await browser.newContext({ viewport: { width, height }, locale: 'pt-BR', colorScheme: 'dark' });
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
  page.on('console', (message) => { if (message.type() === 'error') problems.push(`console: ${message.text()}`); });
  await page.goto('http://127.0.0.1:8080/', { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(3000);
  const data = await page.evaluate(() => {
    const h1 = document.querySelector('#visao-geral .page-heading h1');
    const rect = h1.getBoundingClientRect();
    const lines = [...h1.getClientRects()].map((r) => ({ text: r.textContent, width: r.width, height: r.height }));
    const em = h1.querySelector('em');
    const emRect = em.getBoundingClientRect();
    const full = em.textContent.trim();
    const all = [...h1.querySelectorAll('span, em, br')].map((node) => {
      const r = node.getBoundingClientRect();
      return { tag: node.tagName, text: node.textContent.trim().slice(0, 30), top: r.top, bottom: r.bottom, left: r.left, right: r.right };
    });
    const actions = [...document.querySelectorAll('.hero-actions .primary, .hero-actions .secondary')].map((b) => {
      const r = b.getBoundingClientRect();
      return { text: b.textContent.trim(), top: r.top, bottom: r.bottom };
    });
    const subtitle = document.querySelector('#visao-geral .page-heading p');
    const sub = subtitle.getBoundingClientRect();
    return {
      h1: { fontSize: getComputedStyle(h1).fontSize, height: rect.height, lineHeight: getComputedStyle(h1).lineHeight, width: rect.width },
      lines: lines.map((line) => ({ width: Math.round(line.width), height: Math.round(line.height) })),
      nodes: all,
      em: { full, width: Math.round(emRect.width), top: Math.round(emRect.top), left: Math.round(emRect.left), right: Math.round(emRect.right) },
      actions,
      subtitle: { top: Math.round(sub.top), bottom: Math.round(sub.bottom) },
      canvasOpacity: getComputedStyle(document.querySelector('#orbit-canvas')).opacity,
      webglOff: document.documentElement.classList.contains('webgl-off'),
      fps: document.querySelector('#debug')?.textContent,
      bodyScrollW: document.body.scrollWidth,
      bodyClientW: document.documentElement.clientWidth,
      scrollHeight: document.body.scrollHeight,
      scrollY: window.scrollY,
      overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    };
  });
  console.log(`=== ${label} (${width}x${height}) ===`);
  console.log(JSON.stringify(data, null, 2));
  if (data.overflowX) problems.push('horizontal overflow');
  if (data.webglOff) problems.push('webgl off');
  console.log('PROBLEMS:', problems.join(' | ') || 'none');
  await context.close();
}

await measure(1440, 900, 'desktop');
await measure(390, 844, 'mobile');
await browser.close();
