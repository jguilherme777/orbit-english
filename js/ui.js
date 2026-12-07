/* Feedback global: toasts, contagem animada, celebração e depuração. */

import { t } from './i18n.js';
import { motionOff } from './util.js';
import { addTask, metrics } from './loop.js';

let toastTimer = 0;
let toastAction = null;

export function toast(message, { duration = 3400, action = null, actionLabel = '' } = {}) {
  const element = document.querySelector('#toast');
  if (!element) return;
  element.replaceChildren();
  element.classList.remove('show');
  const text = document.createElement('span');
  text.textContent = message;
  element.append(text);
  if (action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'toast-action';
    button.textContent = actionLabel || t('pwa.reload');
    button.addEventListener('click', () => {
      action();
      element.classList.remove('show');
    });
    element.append(button);
    toastAction = button;
  }
  // Força o reinício da transição.
  void element.offsetWidth;
  element.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    element.classList.remove('show');
    toastAction = null;
  }, duration);
}

export function countUp(element, target, { duration = 800, formatter = null } = {}) {
  if (!element) return;
  const from = Number(element.dataset.value || 0);
  const to = Number(target) || 0;
  element.dataset.value = String(to);
  if (motionOff() || from === to) {
    element.textContent = formatter ? formatter(to) : String(to);
    return;
  }
  const start = performance.now();
  let stop = null;
  const step = (now) => {
    const progress = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - progress, 3);
    const value = Math.round(from + (to - from) * eased);
    element.textContent = formatter ? formatter(value) : String(value);
    if (progress >= 1) stop?.();
  };
  // Usa o mesmo ticker de scroll/cena; não abre outro rAF.
  stop = addTask((time, delta, now) => step(now));
}

export function celebrate(element) {
  if (!element || motionOff()) return;
  const rect = element.getBoundingClientRect();
  const colors = ['var(--accent)', 'var(--accent-2)', 'var(--gold)', 'var(--success)'];
  for (let i = 0; i < 18; i += 1) {
    const piece = document.createElement('i');
    piece.className = 'confetti';
    piece.style.left = `${rect.width * (0.15 + Math.random() * 0.7)}px`;
    piece.style.top = `${rect.height * 0.35}px`;
    piece.style.background = colors[i % colors.length];
    piece.style.setProperty('--dx', `${(Math.random() - 0.5) * 180}px`);
    piece.style.setProperty('--dy', `${-40 - Math.random() * 140}px`);
    piece.style.setProperty('--rot', `${(Math.random() - 0.5) * 540}deg`);
    element.appendChild(piece);
    window.setTimeout(() => piece.remove(), 1200);
  }
}

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`;
}

export function initDebug() {
  const enabled = new URLSearchParams(location.search).has('debug');
  const output = document.querySelector('#debug');
  if (!output) return;
  if (!enabled) {
    output.hidden = true;
    return;
  }
  output.hidden = false;
  let last = 0;
  const update = (now) => {
    if (now - last < 250) return;
    last = now;
    const sectionName = document.querySelector(`#${CSS.escape(metrics.section)} h1, #${CSS.escape(metrics.section)} .page-intro h1`);
    const sectionText = sectionName ? sectionName.textContent.trim().replace(/\s+/g, ' ').slice(0, 34) : metrics.section;
    output.textContent = [
      `${t('debug.title')} · Orbit English v6.1`,
      `${t('debug.fps')}: ${metrics.fps}`,
      `${t('debug.scroll')}: ${metrics.scroll.toFixed(1)}% · y=${Math.round(metrics.scrollY)}px`,
      `${t('debug.section')}: ${metrics.sectionIndex + 1} · ${sectionText}`,
      `progress: ${(metrics.curve + 1).toFixed(1)} · ${metrics.progress.toFixed(1)}%`,
      `pixel ratio: ${metrics.pixelRatio.toFixed(2)} · quality: ${metrics.quality}`,
      `warp: ${metrics.warp.toFixed(2)} · velocity: ${Math.round(metrics.velocity)}px/s`,
      `${t('debug.webgl')}: ${metrics.webgl}`,
      `${t('debug.lang')}: ${metrics.lang}`,
      `${t('debug.motion')}: ${metrics.motion}`,
    ].join('\n');
  };
  addTask((time) => update(time * 1000));
}

export function setMetaTheme(color) {
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', color);
}

export function announce(message) {
  const region = document.querySelector('#toast');
  if (!region) return;
  region.textContent = message;
}

export function debounceFrame(fn) {
  let scheduled = false;
  return (...args) => {
    if (scheduled) return;
    scheduled = true;
    window.setTimeout(() => {
      scheduled = false;
      fn(...args);
    }, 0);
  };
}
