/* Tema claro/escuro com View Transitions API e fallback por transição CSS. */

import { state, save } from './state.js';
import { motionOff } from './util.js';
import { setMetaTheme } from './ui.js';

const media = window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : null;

export function systemTheme() {
  return media?.matches ? 'light' : 'dark';
}

export function resolvedTheme() {
  const mode = state.settings.theme;
  if (mode === 'light' || mode === 'dark') return mode;
  return systemTheme();
}

function commit(actual, mode) {
  document.documentElement.dataset.theme = actual;
  state.settings.theme = mode;
  try { localStorage.setItem('orbit-theme', actual); } catch { /* ignore */ }
  save();
  setMetaTheme(actual === 'light' ? '#f4f3fb' : '#0b0d16');
  window.dispatchEvent(new CustomEvent('orbit:theme', { detail: { theme: actual, mode } }));
}

function fallback(actual, mode) {
  document.documentElement.classList.add('theme-fade');
  commit(actual, mode);
  window.setTimeout(() => document.documentElement.classList.remove('theme-fade'), 420);
}

export function applyTheme(mode, { animate = false, origin = null } = {}) {
  const actual = mode === 'light' || mode === 'dark' ? mode : systemTheme();
  const current = document.documentElement.dataset.theme || systemTheme();
  if (actual === current && state.settings.theme === mode) {
    setMetaTheme(actual === 'light' ? '#f4f3fb' : '#0b0d16');
    return;
  }
  if (!animate || motionOff() || !document.startViewTransition || actual === current) {
    if (animate) fallback(actual, mode);
    else commit(actual, mode);
    return;
  }

  const x = origin?.x ?? window.innerWidth / 2;
  const y = origin?.y ?? 0;
  document.documentElement.style.setProperty('--vt-x', `${x}px`);
  document.documentElement.style.setProperty('--vt-y', `${y}px`);
  document.documentElement.classList.add('theme-vt');
  const transition = document.startViewTransition(() => commit(actual, mode));
  const done = () => document.documentElement.classList.remove('theme-vt');
  transition.finished.then(done, done);
}

export function toggleTheme(origin) {
  const next = resolvedTheme() === 'dark' ? 'light' : 'dark';
  applyTheme(next, { animate: true, origin });
}

export function initTheme() {
  const mode = state.settings.theme;
  const actual = mode === 'light' || mode === 'dark' ? mode : systemTheme();
  document.documentElement.dataset.theme = actual;
  setMetaTheme(actual === 'light' ? '#f4f3fb' : '#0b0d16');

  const toggle = document.querySelector('#theme-toggle');
  toggle?.addEventListener('click', (event) => {
    const rect = toggle.getBoundingClientRect();
    toggleTheme({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
    event.preventDefault();
  });

  media?.addEventListener?.('change', () => {
    if (state.settings.theme !== 'light' && state.settings.theme !== 'dark') {
      commit(systemTheme(), state.settings.theme || 'system');
    }
  });

  window.addEventListener('orbit:refresh', () => {
    const next = resolvedTheme();
    if (document.documentElement.dataset.theme !== next) commit(next, state.settings.theme);
  });
}
