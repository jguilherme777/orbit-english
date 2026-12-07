/* Um único requestAnimationFrame para Lenis, cena, Pomodoro e métricas. */

const tasks = new Set();
let running = false;
let last = 0;
let fps = 60;
let frames = 0;
let fpsWindow = 0;
let visible = !document.hidden;

export const metrics = {
  fps: 60,
  scroll: 0,
  scrollY: 0,
  velocity: 0,
  curve: 0,
  section: 'visao-geral',
  sectionIndex: 0,
  progress: 0,
  pixelRatio: 1,
  quality: 'off',
  warp: 0,
  webgl: 'off',
  lang: 'pt-BR',
  motion: 'on',
};

export function addTask(fn) {
  tasks.add(fn);
  return () => tasks.delete(fn);
}

export function removeTask(fn) {
  tasks.delete(fn);
}

export function getFps() {
  return fps;
}

export function isVisible() {
  return visible;
}

function frame(now) {
  const delta = last ? Math.min(0.1, (now - last) / 1000) : 0.016;
  last = now;

  if (!document.hidden) {
    visible = true;
    for (const task of tasks) {
      try {
        task(now / 1000, delta, now);
      } catch (error) {
        // Uma falha em um módulo não deve congelar o loop inteiro.
        if (location.search.includes('debug')) console.warn('[orbit] loop task', error);
      }
    }
    frames += 1;
    fpsWindow += delta;
    if (fpsWindow >= 0.5) {
      fps = Math.round(frames / fpsWindow);
      metrics.fps = fps;
      frames = 0;
      fpsWindow = 0;
    }
  } else {
    visible = false;
    last = now;
  }

  requestAnimationFrame(frame);
}

export function startLoop() {
  if (running) return;
  running = true;
  requestAnimationFrame(frame);
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) last = 0;
});
