/* Gera ícones PNG e a imagem Open Graph usando o Edge headless. */
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const root = resolve('.');
const out = resolve(root, 'icons');
mkdirSync(out, { recursive: true });

const logo = `
<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <rect width="64" height="64" rx="19" fill="url(#g)"/>
  <g fill="none" stroke="#14122B" stroke-width="2.7">
    <ellipse cx="32" cy="32" rx="22" ry="11" transform="rotate(-35 32 32)"/>
    <circle cx="32" cy="32" r="10"/>
  </g>
  <circle cx="48" cy="21" r="4" fill="#4FD1FF"/>
  <path d="M32 26v12M26 32h12" stroke="#14122B" stroke-width="2"/>
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop stop-color="#A79BFF"/><stop offset="1" stop-color="#6C5BEA"/>
    </linearGradient>
  </defs>
</svg>`;

function iconHtml(size, maskable) {
  const scale = maskable ? 0.56 : 0.68;
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    html, body { margin: 0; width: ${size}px; height: ${size}px; overflow: hidden; }
    body {
      display: grid; place-items: center;
      background:
        radial-gradient(circle at 28% 18%, rgba(139,124,255,.55), transparent 52%),
        radial-gradient(circle at 82% 88%, rgba(79,209,255,.28), transparent 50%),
        #0b0d16;
    }
    .mark { width: ${Math.round(size * scale)}px; height: ${Math.round(size * scale)}px; filter: drop-shadow(0 18px 38px rgba(0,0,0,.35)); }
    .mark svg { width: 100%; height: 100%; display: block; }
  </style></head><body><div class="mark">${logo}</div></body></html>`;
}

function ogHtml() {
  const manrope = pathToFileURL(resolve(root, 'fonts/manrope-latin.woff2')).href;
  const unbounded = pathToFileURL(resolve(root, 'fonts/unbounded-latin.woff2')).href;
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    @font-face { font-family: 'Manrope'; src: url('${manrope}') format('woff2'); font-weight: 300 800; font-display: block; }
    @font-face { font-family: 'Unbounded'; src: url('${unbounded}') format('woff2'); font-weight: 300 900; font-display: block; }
    * { box-sizing: border-box; }
    html, body { margin: 0; width: 1200px; height: 630px; overflow: hidden; }
    body {
      position: relative; color: #eceafd; font-family: 'Manrope', system-ui, sans-serif;
      background:
        radial-gradient(circle at 78% 42%, rgba(255,155,47,.22), transparent 34%),
        radial-gradient(circle at 20% 12%, rgba(139,124,255,.35), transparent 44%),
        radial-gradient(circle at 88% 92%, rgba(79,209,255,.18), transparent 40%),
        linear-gradient(135deg, #0b0d16 0%, #101326 52%, #0b0d16 100%);
    }
    .stars { position: absolute; inset: 0; opacity: .7;
      background-image:
        radial-gradient(1.5px 1.5px at 8% 18%, #fff, transparent),
        radial-gradient(1px 1px at 22% 72%, rgba(255,255,255,.8), transparent),
        radial-gradient(1.5px 1.5px at 42% 12%, rgba(255,255,255,.75), transparent),
        radial-gradient(1px 1px at 58% 86%, rgba(255,255,255,.7), transparent),
        radial-gradient(1.5px 1.5px at 72% 24%, rgba(255,255,255,.8), transparent),
        radial-gradient(1px 1px at 88% 66%, rgba(255,255,255,.65), transparent),
        radial-gradient(1px 1px at 34% 46%, rgba(255,200,87,.8), transparent),
        radial-gradient(1.5px 1.5px at 64% 54%, rgba(79,209,255,.7), transparent);
    }
    .sun { position: absolute; right: 54px; top: 88px; width: 430px; height: 430px; border-radius: 50%;
      background: radial-gradient(circle at 42% 40%, #fff2c4 0%, #ffc45c 28%, #ff7a18 58%, rgba(255,80,0,.12) 74%, transparent 76%);
      box-shadow: 0 0 120px rgba(255,140,40,.38), 0 0 260px rgba(255,120,30,.18);
    }
    .orbit { position: absolute; right: -80px; top: 120px; width: 700px; height: 300px; border: 1px solid rgba(139,124,255,.35); border-radius: 50%; transform: rotate(-24deg); }
    .orbit::after { content: ""; position: absolute; right: 128px; top: 18px; width: 18px; height: 18px; border-radius: 50%; background: #4fd1ff; box-shadow: 0 0 24px rgba(79,209,255,.8); }
    .content { position: relative; z-index: 2; padding: 76px 72px; max-width: 760px; }
    .brand { display: flex; align-items: center; gap: 16px; font: 700 34px/1 'Unbounded', sans-serif; letter-spacing: -.05em; }
    .brand .dot { color: #8b7cff; }
    .mark { width: 58px; height: 58px; }
    .mark svg { width: 100%; height: 100%; }
    h1 { margin: 54px 0 16px; font: 600 64px/1.03 'Unbounded', sans-serif; letter-spacing: -.055em; }
    h1 em { color: #8b7cff; font-style: normal; }
    p { margin: 0; max-width: 570px; color: #b8b4d6; font-size: 23px; line-height: 1.5; }
    .tags { display: flex; flex-wrap: wrap; gap: 9px; margin-top: 30px; }
    .tags span { padding: 7px 12px; border: 1px solid rgba(139,124,255,.35); border-radius: 999px; color: #cfc9ff; font-size: 13px; font-weight: 700; letter-spacing: .04em; }
    .foot { position: absolute; left: 72px; bottom: 42px; z-index: 2; color: #8f8ab3; font-size: 12px; font-weight: 700; letter-spacing: .16em; text-transform: uppercase; }
  </style></head><body>
    <div class="stars"></div><div class="sun"></div><div class="orbit"></div>
    <div class="content">
      <div class="brand"><span class="mark">${logo}</span><span>orbit<span class="dot">.</span></span></div>
      <h1>Seu inglês<br><em>em movimento.</em></h1>
      <p>Flashcards, plano de estudo, Pomodoro, tradutor e dicionário em uma jornada pelo sistema solar.</p>
      <div class="tags"><span>Repetição espaçada</span><span>7 idiomas</span><span>100% local</span><span>Offline</span></div>
    </div>
    <div class="foot">orbit english · estude um pouco todos os dias</div>
  </body></html>`;
}

const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ deviceScaleFactor: 1 });

for (const [size, maskable] of [[512, false], [512, true], [192, false], [180, false]]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(iconHtml(size, maskable), { waitUntil: 'load' });
  const name = maskable ? 'icon-maskable-512.png' : `icon-${size}.png`;
  await page.screenshot({ path: resolve(out, name), omitBackground: false });
  console.log('icon', name);
}

await page.setViewportSize({ width: 1200, height: 630 });
await page.setContent(ogHtml(), { waitUntil: 'load' });
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(300);
await page.screenshot({ path: resolve(root, 'og-image.png') });
console.log('og-image.png');

await browser.close();
