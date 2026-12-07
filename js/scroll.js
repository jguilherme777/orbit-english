/* Lenis, scrollspy, progresso, portal de navegação e revelações.
   Regra: leituras de layout só no resize/refresh; no frame, apenas
   posição já calculada pelo Lenis, damping e escrita de transform. */

import Lenis from '../vendor/lenis.mjs';
import { addTask, metrics } from './loop.js';
import { $, $$, clamp, motionOff } from './util.js';
import { t } from './i18n.js';

const PLANET_COLORS = {
  'visao-geral': '#5fb7ff',
  flashcards: '#ff8a5c',
  plano: '#ffc98a',
  pomodoro: '#b8b3ad',
  'fala-escrita': '#ffe0a0',
  tradutor: '#9ff4ff',
  biblioteca: '#ffe2a8',
  configuracoes: '#7aa8ff',
};

let lenis = null;
let sections = [];
let navButtons = [];
let railLinks = [];
let stops = [];
let limit = 1;
let activeId = 'visao-geral';
let activeIndex = 0;
let progress = 0;
let curve = 0;
let native = false;
let lastY = 0;
let velocity = 0;
let lastProgress = -1;
let navToken = 0;
let scrollToken = 0;
let observer = null;
let resizeObserver = null;
let resizeTimer = 0;
let revealObserver = null;
let reduceMedia = null;
let nativeScrollHandler = null;

const easeInOut = (value) => (value < 0.5
  ? 2 * value * value
  : 1 - Math.pow(-2 * value + 2, 2) / 2);

function sectionTop(element) {
  return element.getBoundingClientRect().top + window.scrollY;
}

function measureLimit() {
  limit = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
  return limit;
}

export function refreshStops() {
  sections = $$('main .page');
  measureLimit();
  stops = sections.map((section) => clamp(sectionTop(section) / limit, 0, 1));
  computeState(0.016);
  if (!sections.some((section) => section.id === activeId) && sections[0]) {
    setActive(sections[0].id, 0);
  }
}

function computeCurve(p) {
  if (!stops.length) return 0;
  if (p <= stops[0]) return 0;
  if (p >= stops[stops.length - 1]) return stops.length - 1;
  for (let i = 0; i < stops.length - 1; i += 1) {
    if (p >= stops[i] && p <= stops[i + 1]) {
      const span = Math.max(0.0001, stops[i + 1] - stops[i]);
      return i + clamp((p - stops[i]) / span, 0, 1);
    }
  }
  return 0;
}

function computeState(delta = 0.016) {
  const y = lenis && !native ? lenis.scroll : window.scrollY;
  progress = clamp(y / limit, 0, 1);
  curve = computeCurve(progress);
  const dy = y - lastY;
  lastY = y;
  if (delta > 0) {
    const targetVelocity = dy / delta;
    velocity += (targetVelocity - velocity) * (1 - Math.exp(-9 * delta));
  }
  metrics.scroll = progress * 100;
  metrics.progress = progress * 100;
  metrics.scrollY = y;
  metrics.curve = curve;
  metrics.velocity = velocity;
  return { progress, curve, y };
}

export function getScrollState() {
  return {
    progress,
    u: stops.length > 1 ? curve / (stops.length - 1) : 0,
    curve,
    velocity,
    y: lenis && !native ? lenis.scroll : window.scrollY,
    activeId,
    sectionIndex: activeIndex,
    stops: [...stops],
    ids: sections.map((section) => section.id),
  };
}

function updateProgressBar() {
  if (Math.abs(progress - lastProgress) < 0.0004) return;
  lastProgress = progress;
  const bar = document.querySelector('#scrollProgress');
  if (bar) bar.style.transform = `scaleX(${progress.toFixed(4)})`;
}

function setActive(id, index) {
  if (!id) return;
  const changed = id !== activeId;
  activeId = id;
  activeIndex = index;
  metrics.section = id;
  metrics.sectionIndex = index;
  navButtons.forEach((button) => {
    const on = button.dataset.page === id || button.dataset.go === id;
    button.classList.toggle('active', on);
    if (on) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  railLinks.forEach((link) => {
    const on = link.getAttribute('href') === `#${id}`;
    link.classList.toggle('active', on);
    if (on) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  });
  const crumb = document.querySelector('#crumb');
  if (crumb) {
    const key = `nav.${id === 'visao-geral' ? 'overview' : id === 'flashcards' ? 'cards' : id === 'plano' ? 'plan' : id === 'pomodoro' ? 'focus' : id === 'fala-escrita' ? 'practice' : id === 'tradutor' ? 'translate' : id === 'biblioteca' ? 'library' : 'settings'}`;
    crumb.textContent = t(key);
    crumb.dataset.i18n = key;
  }
  if (changed) {
    window.dispatchEvent(new CustomEvent('orbit:section', { detail: { id, index } }));
    if (location.hash !== `#${id}` && history.replaceState) {
      history.replaceState(null, '', `#${id}`);
    }
  }
}

function setupSpy() {
  observer?.disconnect();
  if (!('IntersectionObserver' in window)) {
    // Fallback antigo: só navegadores sem IO; o listener é passivo e
    // atualiza no máximo uma vez por evento de scroll.
    const fallback = () => {
      const marker = window.innerHeight * 0.5;
      let index = 0;
      for (let i = 0; i < sections.length; i += 1) {
        const rect = sections[i].getBoundingClientRect();
        if (rect.top <= marker && rect.bottom > marker) { index = i; break; }
        if (rect.top <= marker) index = i;
      }
      setActive(sections[index]?.id, index);
    };
    window.addEventListener('scroll', fallback, { passive: true });
    fallback();
    return;
  }
  observer = new IntersectionObserver((entries) => {
    const visible = entries.filter((entry) => entry.isIntersecting);
    if (!visible.length) return;
    let best = visible[0];
    let bestDistance = Infinity;
    for (const entry of visible) {
      const rect = entry.boundingClientRect;
      const distance = Math.abs((rect.top + rect.height / 2) - window.innerHeight / 2);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = entry;
      }
    }
    const index = sections.indexOf(best.target);
    setActive(best.target.id, index);
  }, { rootMargin: '-45% 0px -45% 0px', threshold: 0 });
  sections.forEach((section) => observer.observe(section));
  const initial = sections.find((section) => section.id === location.hash.slice(1)) || sections[0];
  if (initial) setActive(initial.id, sections.indexOf(initial));
}

function tick(now, delta) {
  if (lenis && !native) lenis.raf(now * 1000);
  computeState(delta);
  updateProgressBar();
}

function clearNavListeners(cleanup) {
  cleanup?.();
}

export function scrollToId(id, { immediate = false, duration = 1.6, offset = -78 } = {}) {
  const target = document.getElementById(id);
  if (!target) return;
  const noMotion = motionOff();
  if (lenis && !native && !noMotion && !immediate) {
    scrollToken += 1;
    const token = scrollToken;
    let done = false;
    const cleanup = () => {
      if (done) return;
      done = true;
      window.removeEventListener('wheel', cancel);
      window.removeEventListener('touchstart', cancel);
      window.removeEventListener('keydown', cancel);
    };
    const cancel = () => {
      if (token !== scrollToken) return;
      scrollToken += 1;
      try { lenis?.scrollTo(lenis.scroll, { immediate: true, force: true }); } catch { /* ignore */ }
      cleanup();
    };
    // content-visibility pode ajustar a altura de seções já percorridas.
    // Ao chegar, corrige alguns pixels sem deixar o destino fora de lugar.
    const settle = () => {
      if (token !== scrollToken) return;
      if (!lenis) { cleanup(); return; }
      const current = lenis.scroll ?? window.scrollY;
      const finalTop = Math.max(0, target.getBoundingClientRect().top + current + offset);
      if (Math.abs(current - finalTop) > 4) {
        lenis.scrollTo(finalTop, {
          duration: 0.32,
          easing: easeInOut,
          force: true,
          onComplete: () => { if (token === scrollToken) cleanup(); },
        });
        return;
      }
      cleanup();
    };
    window.addEventListener('wheel', cancel, { passive: true });
    window.addEventListener('touchstart', cancel, { passive: true });
    window.addEventListener('keydown', cancel);
    window.dispatchEvent(new CustomEvent('orbit:warp', {
      detail: { intensity: 1, duration: Math.round(duration * 1000) },
    }));
    lenis.scrollTo(target, {
      offset,
      duration,
      easing: easeInOut,
      lock: false,
      force: true,
      onComplete: settle,
    });
    return;
  }
  const top = Math.max(0, sectionTop(target) + offset);
  window.scrollTo({ top, behavior: immediate || noMotion ? 'auto' : 'smooth' });
}

function focusSection(id) {
  const section = document.getElementById(id);
  if (!section) return;
  if (!section.hasAttribute('tabindex')) section.setAttribute('tabindex', '-1');
  section.focus({ preventScroll: true });
}

function runPortal(origin, id) {
  const portal = document.querySelector('#portal');
  if (!portal) {
    scrollToId(id);
    return;
  }
  const token = ++navToken;
  const rect = origin?.getBoundingClientRect();
  const x = rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
  const y = rect ? rect.top + rect.height / 2 : window.innerHeight / 2;
  const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y)) + 40;
  portal.style.setProperty('--portal-color', PLANET_COLORS[id] || 'var(--accent)');
  portal.hidden = false;
  portal.style.clipPath = `circle(0px at ${x}px ${y}px)`;
  portal.style.opacity = '1';
  origin?.classList.add('is-launching');
  const enter = portal.animate(
    [{ clipPath: `circle(0px at ${x}px ${y}px)` }, { clipPath: `circle(${radius}px at ${x}px ${y}px)` }],
    { duration: 460, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'forwards' },
  );

  const cleanup = () => {
    window.removeEventListener('wheel', cancel);
    window.removeEventListener('touchstart', cancel);
    window.removeEventListener('keydown', cancel);
    origin?.classList.remove('is-launching');
  };
  const cancel = (event) => {
    if (event.type === 'keydown' && ['Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) return;
    navToken += 1;
    enter.cancel();
    portal.getAnimations().forEach((animation) => animation.cancel());
    portal.hidden = true;
    portal.style.opacity = '';
    cleanup();
  };
  window.addEventListener('wheel', cancel, { passive: true });
  window.addEventListener('touchstart', cancel, { passive: true });
  window.addEventListener('keydown', cancel);

  window.setTimeout(() => {
    if (token !== navToken) return;
    scrollToId(id, { duration: 1.6 });
  }, 120);

  window.setTimeout(() => {
    if (token !== navToken) return;
    const exit = portal.animate(
      [{ opacity: '1' }, { opacity: '0' }],
      { duration: 420, easing: 'ease-out', fill: 'forwards' },
    );
    exit.finished.then(() => {
      if (token !== navToken) return;
      portal.hidden = true;
      portal.style.opacity = '';
      cleanup();
    }, () => {});
  }, 1260);

  window.setTimeout(() => {
    if (token !== navToken) return;
    focusSection(id);
    cleanup();
  }, 1780);
}

export function navigateTo(id, origin = null) {
  const target = document.getElementById(id);
  if (!target) return;
  if (motionOff()) {
    scrollToId(id, { immediate: true });
    focusSection(id);
    setActive(id, sections.findIndex((section) => section.id === id));
    return;
  }
  if (origin) runPortal(origin, id);
  else {
    scrollToId(id);
    window.setTimeout(() => focusSection(id), 1700);
  }
}

function setupNav() {
  navButtons = $$('.nav-item[data-page], .brand[data-go]');
  railLinks = $$('.progress-rail a');
  document.addEventListener('click', (event) => {
    const trigger = event.target.closest('[data-go]');
    if (trigger) {
      const id = trigger.dataset.go;
      if (!document.getElementById(id)) return;
      event.preventDefault();
      // O portal circular é reservado ao CTA principal; menus rolam direto.
      navigateTo(id, trigger.matches('[data-portal]') ? trigger : null);
      return;
    }
    const anchor = event.target.closest('.progress-rail a[href^="#"]');
    if (anchor) {
      event.preventDefault();
      const id = anchor.getAttribute('href').slice(1);
      navigateTo(id, anchor);
    }
  });
}

function setupReveal() {
  const targets = $$('.page-intro, .page-heading-copy');
  const supportsScrollTimeline = typeof CSS !== 'undefined'
    && CSS.supports
    && CSS.supports('animation-timeline: view()');
  if (motionOff() || supportsScrollTimeline) {
    targets.forEach((element) => element.classList.add('in-view'));
    return;
  }
  if (!('IntersectionObserver' in window)) {
    targets.forEach((element) => element.classList.add('in-view'));
    return;
  }
  revealObserver?.disconnect();
  revealObserver = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add('in-view');
        revealObserver.unobserve(entry.target);
      }
    });
  }, { threshold: 0.18, rootMargin: '0px 0px -8% 0px' });
  targets.forEach((element) => revealObserver.observe(element));
}

function setupNativeScroll() {
  if (nativeScrollHandler) return;
  nativeScrollHandler = () => computeState(0.016);
  window.addEventListener('scroll', nativeScrollHandler, { passive: true });
}

function teardownNativeScroll() {
  if (!nativeScrollHandler) return;
  window.removeEventListener('scroll', nativeScrollHandler);
  nativeScrollHandler = null;
}

function setupLenis() {
  if (native || motionOff()) {
    destroyLenis();
    native = true;
    document.documentElement.classList.remove('lenis', 'lenis-smooth');
    return;
  }
  if (lenis) return;
  lenis = new Lenis({
    lerp: 0.08,
    duration: 1.2,
    smoothWheel: true,
    syncTouch: false,
    autoRaf: false,
    anchors: false,
    wheelMultiplier: 1,
    touchMultiplier: 1.4,
    // Modais, textareas e listas com scroll próprio não alimentam o Lenis.
    prevent: (node) => Boolean(node?.closest?.(
      '[data-lenis-prevent], textarea, .modal, .plan-entries, .recordings, '
      + '.practice-writings, .history-list, .flash-back',
    )),
  });
  native = false;
}

function destroyLenis() {
  if (!lenis) return;
  try { lenis.destroy(); } catch { /* ignore */ }
  lenis = null;
}

export function refreshScrollMode() {
  if (motionOff()) {
    destroyLenis();
    native = true;
    document.documentElement.classList.remove('lenis', 'lenis-smooth');
    setupNativeScroll();
  } else {
    native = false;
    teardownNativeScroll();
    setupLenis();
  }
  refreshStops();
}

function setupResize() {
  const refresh = () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      refreshStops();
      if (lenis) lenis.resize();
    }, 120);
  };
  window.addEventListener('resize', refresh, { passive: true });
  window.addEventListener('orientationchange', refresh, { passive: true });
  if ('ResizeObserver' in window) {
    resizeObserver = new ResizeObserver(refresh);
    resizeObserver.observe(document.querySelector('main'));
    // content-visibility muda a altura medida quando uma seção é pintada.
    $$('main .page').forEach((section) => resizeObserver.observe(section));
  }
  window.addEventListener('load', refresh);
  document.fonts?.ready?.then(refresh).catch(() => {});
}

function setupHash() {
  window.addEventListener('hashchange', () => {
    const id = location.hash.slice(1);
    if (id && id !== activeId && document.getElementById(id)) {
      scrollToId(id, { immediate: false, duration: 1.4 });
    }
  });
}

export function scrollToHash() {
  const id = location.hash.slice(1);
  if (id && document.getElementById(id)) {
    scrollToId(id, { immediate: true, offset: -70 });
    setActive(id, sections.findIndex((section) => section.id === id));
  }
}

export function initScroll() {
  reduceMedia = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  refreshStops();
  setupNav();
  setupSpy();
  setupReveal();
  setupResize();
  setupHash();
  setupLenis();
  addTask(tick);
  if (native) setupNativeScroll();
  reduceMedia?.addEventListener?.('change', refreshScrollMode);
  window.addEventListener('orbit:lite', refreshScrollMode);
  window.addEventListener('orbit:cards', () => window.setTimeout(refreshStops, 80));
  window.addEventListener('orbit:refresh', () => window.setTimeout(refreshStops, 80));
  window.addEventListener('orbit:lang', () => {
    const section = sections.find((item) => item.id === activeId);
    if (section) setActive(activeId, sections.indexOf(section));
  });
  window.orbitScroll = {
    to: navigateTo,
    refresh: refreshStops,
    get state() { return getScrollState(); },
  };
  return { navigateTo, refreshStops, getScrollState };
}
