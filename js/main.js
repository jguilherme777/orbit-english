/* Ponto de entrada: inicializa i18n, tema, navegação e todos os módulos. */

import { $, isLite, motionOff, nextFrame, prefersReducedMotion } from './util.js';
import { initI18n, setLanguage, t } from './i18n.js';
import { initTheme } from './theme.js';
import { initScroll } from './scroll.js';
import { initProgress } from './progress.js';
import { initCards } from './cards.js';
import { initPlan } from './plan.js';
import { initPomodoro } from './pomodoro.js';
import { initPractice } from './practice.js';
import { initTranslator } from './translator.js';
import { initLibrary } from './library.js';
import { initSettings } from './settings.js';
import { initDebug, toast } from './ui.js';
import { metrics, startLoop } from './loop.js';

let sceneModule = null;
let sceneLoading = false;

function setLoader(progress) {
  const bar = $('#loader-bar');
  if (bar) bar.style.transform = `scaleX(${progress})`;
}

function hideLoader() {
  const loader = $('#orbit-loader');
  if (!loader) return;
  setLoader(1);
  window.setTimeout(() => {
    loader.classList.add('is-done');
    window.setTimeout(() => loader.remove(), 600);
  }, 260);
}

function setupLanguageMenu() {
  const menu = $('#langMenu');
  const toggle = $('#langToggle');
  const list = $('#langList');
  if (!menu || !toggle) return;

  const close = () => {
    menu.classList.remove('open');
    toggle.setAttribute('aria-expanded', 'false');
  };
  const open = () => {
    menu.classList.add('open');
    toggle.setAttribute('aria-expanded', 'true');
    const selected = list?.querySelector('[aria-selected="true"]');
    window.setTimeout(() => selected?.focus({ preventScroll: true }), 30);
  };

  toggle.addEventListener('click', (event) => {
    event.stopPropagation();
    if (menu.classList.contains('open')) close();
    else open();
  });

  list?.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-lang]');
    if (!button) return;
    close();
    const ok = await setLanguage(button.dataset.lang);
    if (!ok) toast(t('error.network'));
  });

  document.addEventListener('click', (event) => {
    if (!event.target.closest('#langMenu')) close();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') close();
  });
  window.addEventListener('orbit:lang', close);
}

function setupMobileMenu() {
  const toggle = $('#menuToggle');
  const sidebar = $('#sidebar');
  if (!toggle || !sidebar) return;

  const setOpen = (open) => {
    document.body.classList.toggle('nav-open', open);
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? t('a11y.menuClose') : t('a11y.menu'));
  };

  toggle.addEventListener('click', () => setOpen(!document.body.classList.contains('nav-open')));
  sidebar.addEventListener('click', (event) => {
    if (event.target.closest('[data-go], a')) setOpen(false);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') setOpen(false);
  });
  window.addEventListener('resize', () => {
    if (window.innerWidth > 900) setOpen(false);
  });
}

function setupGlobalShortcuts() {
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      const lang = $('#langMenu');
      lang?.classList.remove('open');
      $('#langToggle')?.setAttribute('aria-expanded', 'false');
    }
  });
}

function loadScene() {
  if (sceneModule || sceneLoading || isLite()) return;
  sceneLoading = true;
  // Import dinâmico: Three.js não entra no caminho crítico da primeira pintura.
  import('./orbit3d.js')
    .then((module) => {
      sceneModule = module;
      sceneLoading = false;
      module.initScene({ reduced: prefersReducedMotion() });
    })
    .catch((error) => {
      sceneLoading = false;
      metrics.webgl = 'error';
      document.documentElement.classList.add('webgl-off');
      if (location.search.includes('debug')) console.warn('[orbit] scene', error);
    });
}

function setupScene() {
  const start = () => loadScene();
  // Espera o primeiro frame + idle: a cena nunca atrasa o conteúdo.
  requestAnimationFrame(() => {
    if ('requestIdleCallback' in window) {
      window.requestIdleCallback(start, { timeout: 1400 });
    } else {
      window.setTimeout(start, 700);
    }
  });
  window.addEventListener('orbit:lite', () => {
    if (isLite()) sceneModule?.destroyScene();
    else loadScene();
  });
  window.addEventListener('orbit:refresh', () => {
    if (sceneModule) sceneModule.refreshScene();
    else loadScene();
  });
  const media = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  media?.addEventListener?.('change', () => {
    if (sceneModule?.setReducedMotion) sceneModule.setReducedMotion(media.matches);
    else if (!isLite()) loadScene();
  });
}

function setupPWA() {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    window.__orbitInstallPrompt = event;
  });
  window.addEventListener('appinstalled', () => {
    window.__orbitInstallPrompt = null;
    toast(t('pwa.installed'));
  });

  const updateOnline = () => {
    document.documentElement.classList.toggle('is-offline', !navigator.onLine);
    document.querySelector('.online-dot')?.classList.toggle('offline', !navigator.onLine);
  };
  window.addEventListener('online', () => {
    updateOnline();
    toast(t('pwa.online'));
  });
  window.addEventListener('offline', () => {
    updateOnline();
    toast(t('pwa.offline'));
  });
  updateOnline();

  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  navigator.serviceWorker.register('sw.js', { scope: './' }).then((registration) => {
    window.__orbitOfflineReady = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker.ready.then(() => {
      window.__orbitOfflineReady = true;
      window.dispatchEvent(new CustomEvent('orbit:pwa', { detail: { ready: true } }));
    }).catch(() => {});
    registration?.addEventListener?.('updatefound', () => {
      const worker = registration.installing;
      if (!worker) return;
      worker.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) {
          toast(t('pwa.update'), {
            duration: 8000,
            action: () => location.reload(),
            actionLabel: t('pwa.reload'),
          });
        }
      });
    });
  }).catch((error) => {
    if (location.search.includes('debug')) console.warn('[orbit] service worker', error);
  });
}

function updateMotionMetric() {
  metrics.motion = motionOff() ? 'off' : 'on';
  metrics.lang = document.documentElement.lang || 'pt-BR';
  document.documentElement.classList.toggle('motion-paused', motionOff());
}

async function boot() {
  setLoader(0.18);
  // O loader sai no primeiro frame; i18n, fontes e cena continuam em background.
  requestAnimationFrame(() => {
    setLoader(1);
    hideLoader();
  });

  let lang = document.documentElement.lang || 'pt-BR';
  try {
    lang = await initI18n();
  } catch {
    /* conteúdo base em pt-BR permanece */
  }
  metrics.lang = lang;
  setLoader(0.5);

  const bootSteps = [
    initTheme,
    initDebug,
    null,
    initScroll,
    null,
    initProgress,
    null,
    initCards,
    initPlan,
    null,
    initPomodoro,
    initPractice,
    initTranslator,
    null,
    initLibrary,
    initSettings,
    setupLanguageMenu,
    setupMobileMenu,
    setupGlobalShortcuts,
    setupPWA,
    null,
    setupScene,
    startLoop,
  ];
  for (const step of bootSteps) {
    if (!step) {
      await nextFrame();
      continue;
    }
    step();
  }
  updateMotionMetric();
  // Os módulos já se renderizaram no init; um refresh global aqui só
  // duplicaria o trabalho e criaria uma tarefa longa no primeiro paint.
  window.addEventListener('orbit:lite', updateMotionMetric);
  window.addEventListener('orbit:lang', () => {
    metrics.lang = document.documentElement.lang || 'pt-BR';
    document.querySelectorAll('[data-i18n-aria]').forEach((element) => {
      const value = t(element.dataset.i18nAria);
      if (value !== element.dataset.i18nAria) element.setAttribute('aria-label', value);
    });
  });
  window.addEventListener('orbit:theme', () => updateMotionMetric());
  setLoader(0.86);

  document.fonts?.ready?.then(() => {
    window.dispatchEvent(new CustomEvent('orbit:fonts'));
  }).catch(() => {});
  window.dispatchEvent(new CustomEvent('orbit:ready'));
}

window.addEventListener('error', (event) => {
  if (location.search.includes('debug')) console.warn('[orbit] error', event.error || event.message);
});
window.addEventListener('unhandledrejection', (event) => {
  if (location.search.includes('debug')) console.warn('[orbit] rejection', event.reason);
});

boot().catch((error) => {
  console.error('[orbit] boot', error);
  hideLoader();
});
