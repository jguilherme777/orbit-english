/* Lenis, scrollspy, progresso, portal de navegação e revelações. */

import Lenis from '../vendor/lenis.mjs';
import { addTask, metrics } from './loop.js';
import { $, $$, clamp, motionOff, nextFrame } from './util.js';
import { t } from './i18n.js';

let lenis = null;
let sections = [];
let navButtons = [];
let railLinks = [];
let stops = [];
let activeId = 'visao-geral';
let activeIndex = 0;
let progress = 0;
let curveU = 0;
let native = false;
let lastSpy = 0;
let lastHash = '';
let navToken = 0;
let observer = null;
let resizeObserver = null;

const reduceMedia = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

function sectionTop(element) {
  return element.getBoundingClientRect().top + window.scrollY;
}

function scrollLimit() {
  return Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
}

export function refreshStops() {
  sections = $$('main .page');
  const limit = scrollLimit();
  stops = sections.map((section) => clamp(sectionTop(section) / limit, 0, 1));
  if (stops.length) stops[stops.length - 1] = Math.max(stops[stops.length - 1], Math.min(1, stops[stops.length - 1]));
  computeState();
}

function computeCurveU(p) {
  if (stops.length < 2) return 0;
  if (p <= stops[0]) return 0;
  if (p >= stops[stops.length - 1]) return 1;
  for (let i = 0; i < stops.length - 1; i += 1) {
    if (p >= stops[i] && p <= stops[i + 1]) {
      const span = Math.max(0.0001, stops[i + 1] - stops[i]);
      const local = clamp((p - stops[i]) / span, 0, 1);
      return (i + local) / (stops.length - 1);
    }
  }
  return 0;
}

function computeState() {
  const limit = scrollLimit();
  const y = lenis && !native ? lenis.scroll : window.scrollY;
  progress = clamp(y / limit, 0, 1);
  curveU = computeCurveU(progress);
  metrics.scroll = progress * 100;
  metrics.progress = progress * 100;
  return { progress, u: curveU, y };
}

export function getScrollState() {
  return {
    progress,
    u: curveU,
    activeId,
    sectionIndex: activeIndex,
    stops: [...stops],
    ids: sections.map((section) => section.id),
  };
}

function updateProgressBar() {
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

function spy() {
  const marker = window.innerHeight * 0.36;
  let index = 0;
  for (let i = 0; i < sections.length; i += 1) {
    const rect = sections[i].getBoundingClientRect();
    if (rect.top <= marker && rect.bottom > marker) {
      index = i;
      break;
    }
    if (rect.top <= marker) index = i;
  }
  setActive(sections[index]?.id, index);
}

function tick(now, delta) {
  if (lenis && !native) lenis.raf(now * 1000);
  computeState();
  updateProgressBar();
  if (now * 1000 - lastSpy > 100) {
    lastSpy = now * 1000;
    spy();
  }
  metrics.fps = metrics.fps || 60;
}

export function scrollToId(id, { immediate = false, duration = 1.4, offset = -78 } = {}) {
  const target = document.getElementById(id);
  if (!target) return;
  const noMotion = motionOff();
  if (lenis && !native && !noMotion && !immediate) {
    lenis.scrollTo(target, {
      offset,
      duration,
      easing: (value) => 1 - Math.pow(1 - value, 3.2),
      lock: false,
      force: true,
    });
  } else {
    const top = Math.max(0, sectionTop(target) + offset);
    window.scrollTo({ top, behavior: immediate || noMotion ? 'auto' : 'smooth' });
  }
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
  portal.hidden = false;
  portal.style.clipPath = `circle(0px at ${x}px ${y}px)`;
  portal.style.opacity = '1';
  const enter = portal.animate(
    [{ clipPath: `circle(0px at ${x}px ${y}px)` }, { clipPath: `circle(${radius}px at ${x}px ${y}px)` }],
    { duration: 460, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'forwards' },
  );

  const cancel = (event) => {
    if (event.type === 'keydown' && ['Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) return;
    navToken += 1;
    enter.cancel();
    portal.getAnimations().forEach((animation) => animation.cancel());
    portal.hidden = true;
    cleanup();
  };
  const cleanup = () => {
    window.removeEventListener('wheel', cancel);
    window.removeEventListener('touchstart', cancel);
    window.removeEventListener('keydown', cancel);
  };
  window.addEventListener('wheel', cancel, { passive: true });
  window.addEventListener('touchstart', cancel, { passive: true });
  window.addEventListener('keydown', cancel);

  window.setTimeout(() => {
    if (token !== navToken) return;
    scrollToId(id, { duration: 1.35 });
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
  }, 1050);

  window.setTimeout(() => {
    if (token !== navToken) return;
    focusSection(id);
    cleanup();
  }, 1650);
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
  else scrollToId(id);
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
      navigateTo(id, trigger);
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
  if (!('IntersectionObserver' in window) || motionOff()) {
    targets.forEach((element) => element.classList.add('in-view'));
    return;
  }
  observer?.disconnect();
  observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add('in-view');
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.18, rootMargin: '0px 0px -8% 0px' });
  targets.forEach((element) => observer.observe(element));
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
  } else {
    native = false;
    setupLenis();
  }
  refreshStops();
}

function setupResize() {
  let scheduled = false;
  const refresh = () => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      refreshStops();
      if (lenis) lenis.resize();
    });
  };
  window.addEventListener('resize', refresh);
  window.addEventListener('orientationchange', refresh);
  if ('ResizeObserver' in window) {
    resizeObserver = new ResizeObserver(refresh);
    resizeObserver.observe(document.querySelector('main'));
  }
  window.addEventListener('load', refresh);
  document.fonts?.ready?.then(refresh).catch(() => {});
}

function setupHash() {
  window.addEventListener('hashchange', () => {
    const id = location.hash.slice(1);
    if (id && id !== activeId && document.getElementById(id)) {
      scrollToId(id, { immediate: false, duration: 1.1 });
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
  refreshStops();
  setupNav();
  setupReveal();
  setupResize();
  setupHash();
  setupLenis();
  if (native) window.addEventListener('scroll', computeState, { passive: true });
  addTask(tick);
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
