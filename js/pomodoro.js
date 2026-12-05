/* Pomodoro: timer por Date.now, alarme Web Audio, mini timer arrastável e PiP. */

import { $, clamp, formatClock, isEditable, todayKey } from './util.js';
import { state, save, addStudy, dayRecord } from './state.js';
import { t, tn, fmtNumber } from './i18n.js';
import { toast } from './ui.js';
import { addTask } from './loop.js';

const TIMER_KEY = 'orbit-timer';
const POS_KEY = 'orbit-mini-corner';
const BASE_TITLE = 'Orbit English — seu inglês em movimento';

let timer = {
  mode: 'focus',
  running: false,
  endAt: 0,
  remaining: 25 * 60,
  cycle: 1,
  started: false,
};
let lastClock = '';
let audioContext = null;
let audioUnlocked = false;
let pipWindow = null;
let miniDismissed = false;
let miniCorner = 'br';
let dragging = null;
let builtLang = '';
let message = '';

function focusSettings() {
  return state.settings.pomodoro || { focus: 25, short: 5, long: 15 };
}

function durationFor(mode) {
  const settings = focusSettings();
  if (mode === 'short') return Math.max(1, Number(settings.short) || 5) * 60;
  if (mode === 'long') return Math.max(1, Number(settings.long) || 15) * 60;
  return Math.max(1, Number(settings.focus) || 25) * 60;
}

function loadTimer() {
  try {
    const saved = JSON.parse(localStorage.getItem(TIMER_KEY) || 'null');
    if (!saved || typeof saved !== 'object') return;
    if (!['focus', 'short', 'long'].includes(saved.mode)) return;
    timer.mode = saved.mode;
    timer.cycle = clamp(Number(saved.cycle) || 1, 1, 99);
    timer.remaining = clamp(Number(saved.remaining) || durationFor(saved.mode), 0, 7200);
    timer.running = Boolean(saved.running);
    timer.endAt = Number(saved.endAt) || 0;
    timer.started = Boolean(saved.started);
    if (timer.running) {
      const left = (timer.endAt - Date.now()) / 1000;
      if (left <= 0) {
        timer.running = false;
        timer.remaining = durationFor(timer.mode);
        timer.endAt = 0;
      } else {
        timer.remaining = left;
      }
    }
  } catch {
    /* estado corrompido: mantém os padrões */
  }
}

function saveTimer() {
  try {
    localStorage.setItem(TIMER_KEY, JSON.stringify({
      mode: timer.mode,
      running: timer.running,
      endAt: timer.endAt,
      remaining: timer.remaining,
      cycle: timer.cycle,
      started: timer.started,
    }));
  } catch {
    /* armazenamento indisponível */
  }
}

function ensureAudio() {
  if (audioContext) {
    if (audioContext.state === 'suspended') audioContext.resume().catch(() => {});
    return audioContext;
  }
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  try {
    audioContext = new Ctx();
  } catch {
    audioContext = null;
  }
  return audioContext;
}

function unlockAudio() {
  if (audioUnlocked) return;
  const ctx = ensureAudio();
  if (!ctx) return;
  audioUnlocked = true;
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  window.removeEventListener('pointerdown', unlockAudio);
  window.removeEventListener('keydown', unlockAudio);
}

export function playAlarm() {
  if (!state.settings.sound) return;
  const ctx = ensureAudio();
  if (!ctx) return;
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  const volume = clamp(Number(state.settings.volume) || 0, 0, 1) * 0.22;
  if (volume <= 0) return;
  const now = ctx.currentTime + 0.03;
  const notes = [880, 1108.73, 1318.51, 1760];
  notes.forEach((frequency, index) => {
    const start = now + index * 0.16;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 1.15);
    gain.connect(ctx.destination);
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(frequency, start);
    osc.connect(gain);
    osc.start(start);
    osc.stop(start + 1.2);
    const harmonic = ctx.createOscillator();
    harmonic.type = 'triangle';
    harmonic.frequency.setValueAtTime(frequency * 2, start);
    const hGain = ctx.createGain();
    hGain.gain.setValueAtTime(volume * 0.12, start);
    hGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.8);
    harmonic.connect(hGain);
    hGain.connect(ctx.destination);
    harmonic.start(start);
    harmonic.stop(start + 0.9);
  });
}

function notify(title, body) {
  if (!state.settings.notifications || !('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    const notification = new Notification(title, {
      body,
      icon: 'icons/icon-192.png',
      badge: 'icons/icon-192.png',
      tag: 'orbit-pomodoro',
      renotify: true,
    });
    notification.onclick = () => {
      window.focus();
      notification.close();
    };
  } catch {
    /* alguns navegadores bloqueiam notificações em segundo plano */
  }
}

function complete() {
  const finished = timer.mode;
  timer.running = false;
  timer.remaining = 0;
  timer.endAt = 0;
  playAlarm();

  if (finished === 'focus') {
    addStudy({ focus: 1 });
    const nextMode = timer.cycle % 4 === 0 ? 'long' : 'short';
    timer.cycle += 1;
    timer.mode = nextMode;
    timer.remaining = durationFor(nextMode);
    message = t('focus.complete.focus.text');
    notify(
      t('focus.notification.focus.title'),
      t('focus.notification.focus.body', { n: Math.round(durationFor(nextMode) / 60) }),
    );
    toast(t('focus.done'));
  } else {
    timer.mode = 'focus';
    timer.remaining = durationFor('focus');
    message = t(`focus.complete.${finished}.text`);
    notify(t('focus.notification.break.title'), t('focus.notification.break.body'));
    toast(t('focus.complete.short.title'));
  }
  saveTimer();
  updateDisplays(true);
  renderPomodoro();
  window.dispatchEvent(new CustomEvent('orbit:pomodoro', { detail: { completed: finished } }));
}

export function startTimer() {
  if (timer.running) return;
  if (timer.remaining <= 0) timer.remaining = durationFor(timer.mode);
  timer.endAt = Date.now() + timer.remaining * 1000;
  timer.running = true;
  timer.started = true;
  miniDismissed = false;
  message = '';
  saveTimer();
  updateDisplays(true);
  renderPomodoro();
  updateMini();
}

export function startMinutes(minutes) {
  const value = clamp(Number(minutes) || 25, 1, 120);
  if (timer.running && !window.confirm(t('focus.resetConfirm'))) return false;
  timer.mode = 'focus';
  timer.remaining = value * 60;
  timer.endAt = Date.now() + timer.remaining * 1000;
  timer.running = true;
  timer.started = true;
  timer.cycle = 1;
  miniDismissed = false;
  message = '';
  saveTimer();
  updateDisplays(true);
  renderPomodoro();
  updateMini();
  window.orbitScroll?.to('pomodoro');
  return true;
}

export function pauseTimer() {
  if (!timer.running) return;
  timer.remaining = Math.max(0, (timer.endAt - Date.now()) / 1000);
  timer.running = false;
  timer.endAt = 0;
  saveTimer();
  updateDisplays(true);
  renderPomodoro();
  updateMini();
}

export function toggleTimer() {
  if (timer.running) pauseTimer();
  else startTimer();
}

function resetTimer() {
  if (timer.running && !window.confirm(t('focus.resetConfirm'))) return;
  timer.running = false;
  timer.endAt = 0;
  timer.remaining = durationFor(timer.mode);
  timer.started = false;
  message = '';
  saveTimer();
  updateDisplays(true);
  renderPomodoro();
  updateMini();
}

function skipTimer() {
  timer.running = false;
  timer.endAt = 0;
  if (timer.mode === 'focus') {
    const next = timer.cycle % 4 === 0 ? 'long' : 'short';
    timer.cycle += 1;
    timer.mode = next;
  } else {
    timer.mode = 'focus';
  }
  timer.remaining = durationFor(timer.mode);
  message = '';
  saveTimer();
  updateDisplays(true);
  renderPomodoro();
  updateMini();
}

function setMode(mode) {
  if (!['focus', 'short', 'long'].includes(mode) || mode === timer.mode) return;
  if (timer.running && !window.confirm(t('focus.resetConfirm'))) return;
  timer.mode = mode;
  timer.running = false;
  timer.endAt = 0;
  timer.remaining = durationFor(mode);
  timer.started = false;
  message = '';
  saveTimer();
  updateDisplays(true);
  renderPomodoro();
  updateMini();
}

function secondsLeft() {
  if (timer.running) return Math.max(0, (timer.endAt - Date.now()) / 1000);
  return Math.max(0, timer.remaining);
}

function updateDisplays(force = false) {
  const clock = formatClock(secondsLeft());
  if (!force && clock === lastClock) return;
  lastClock = clock;
  const time = $('#focusTime');
  if (time) time.textContent = clock;
  const mini = $('#miniTime');
  if (mini) mini.textContent = clock;
  updateTitle(clock);
  updatePiP(clock);
}

function updateTitle(clock) {
  if (timer.running) {
    document.title = `${clock} · ${t(`focus.mode.${timer.mode}`)} — Orbit English`;
  } else {
    document.title = BASE_TITLE;
  }
}

function updatePiP(clock) {
  if (!pipWindow || pipWindow.closed) return;
  const time = pipWindow.document.querySelector('#pipTime');
  if (time) time.textContent = clock;
  const mode = pipWindow.document.querySelector('#pipMode');
  if (mode) mode.textContent = t(`focus.mode.${timer.mode}`);
  const button = pipWindow.document.querySelector('#pipToggle');
  if (button) {
    button.textContent = timer.running ? t('common.pause') : t('common.start');
    button.setAttribute('aria-label', timer.running ? t('common.pause') : t('common.start'));
  }
  const ring = pipWindow.document.querySelector('#pipBar');
  if (ring) {
    const total = durationFor(timer.mode);
    ring.style.width = `${clamp((1 - secondsLeft() / Math.max(1, total)) * 100, 0, 100)}%`;
  }
}

function focusStreak() {
  let count = 0;
  const cursor = new Date();
  const day = (date) => todayKey(date);
  const hasFocus = (key) => (Number(state.days[key]?.focus) || 0) > 0;
  if (!hasFocus(day(cursor))) cursor.setDate(cursor.getDate() - 1);
  let guard = 0;
  while (hasFocus(day(cursor)) && guard < 400) {
    count += 1;
    cursor.setDate(cursor.getDate() - 1);
    guard += 1;
  }
  return count;
}

function focusStats() {
  const today = Number(dayRecord(todayKey()).focus) || 0;
  const totalSessions = Object.values(state.days).reduce((sum, record) => sum + (Number(record.focus) || 0), 0);
  const totalMinutes = totalSessions * (Number(focusSettings().focus) || 25);
  return { today, totalMinutes, streak: focusStreak() };
}

function buildPomodoro() {
  const root = $('#focus');
  if (!root) return;
  builtLang = '';
  root.replaceChildren();

  const layout = document.createElement('div');
  layout.className = 'focus-layout';

  const main = document.createElement('div');
  main.className = 'panel box focus-main';

  const tabs = document.createElement('div');
  tabs.className = 'timer-modes';
  tabs.setAttribute('role', 'tablist');
  for (const mode of ['focus', 'short', 'long']) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `mode-tab${timer.mode === mode ? ' active' : ''}`;
    button.dataset.mode = mode;
    button.textContent = t(`focus.mode.${mode}`);
    button.setAttribute('role', 'tab');
    button.setAttribute('aria-selected', String(timer.mode === mode));
    button.addEventListener('click', () => setMode(mode));
    tabs.append(button);
  }
  main.append(tabs);

  const time = document.createElement('div');
  time.id = 'focusTime';
  time.className = 'time-display';
  time.textContent = formatClock(secondsLeft());
  time.setAttribute('role', 'timer');
  time.setAttribute('aria-live', 'off');
  main.append(time);

  const cycle = document.createElement('p');
  cycle.className = 'focus-cycle';
  cycle.id = 'focusCycle';
  main.append(cycle);

  const controls = document.createElement('div');
  controls.className = 'btn-row focus-controls';
  const start = document.createElement('button');
  start.type = 'button';
  start.className = 'primary focus-start';
  start.id = 'focusStart';
  start.addEventListener('click', toggleTimer);
  controls.append(start);
  const reset = document.createElement('button');
  reset.type = 'button';
  reset.className = 'secondary';
  reset.textContent = t('focus.reset');
  reset.addEventListener('click', resetTimer);
  const skip = document.createElement('button');
  skip.type = 'button';
  skip.className = 'secondary';
  skip.textContent = t('focus.skip');
  skip.addEventListener('click', skipTimer);
  controls.append(reset, skip);
  main.append(controls);

  const messageElement = document.createElement('p');
  messageElement.id = 'focusMessage';
  messageElement.className = 'focus-message';
  messageElement.setAttribute('aria-live', 'polite');
  main.append(messageElement);

  const hint = document.createElement('p');
  hint.className = 'keyboard-hint';
  hint.textContent = t('focus.startHint');
  main.append(hint);

  const side = document.createElement('div');
  side.className = 'focus-side';

  const statsPanel = document.createElement('div');
  statsPanel.className = 'panel box focus-stats';
  const statsLabel = document.createElement('div');
  statsLabel.className = 'panel-label';
  statsLabel.textContent = t('focus.today');
  statsPanel.append(statsLabel);
  const statsGrid = document.createElement('div');
  statsGrid.className = 'focus-stat-grid';
  for (const [id, label] of [['focusToday', 'focus.sessions'], ['focusTotal', 'focus.totalFocus'], ['focusStreak', 'focus.streak']]) {
    const item = document.createElement('div');
    item.className = 'focus-stat';
    const value = document.createElement('b');
    value.id = id;
    const caption = document.createElement('small');
    caption.textContent = label === 'focus.sessions' ? '' : t(label, { n: 0 });
    item.append(value, caption);
    statsGrid.append(item);
  }
  statsPanel.append(statsGrid);
  side.append(statsPanel);

  const settingsPanel = document.createElement('div');
  settingsPanel.className = 'panel box focus-settings';
  const settingsLabel = document.createElement('div');
  settingsLabel.className = 'panel-label';
  settingsLabel.textContent = t('focus.duration');
  settingsPanel.append(settingsLabel);
  const durations = document.createElement('div');
  durations.className = 'duration-grid';
  const durationInputs = {};
  for (const [key, label] of [['focus', 'focus.focusMin'], ['short', 'focus.shortMin'], ['long', 'focus.longMin']]) {
    const field = document.createElement('label');
    const span = document.createElement('span');
    span.textContent = t(label);
    const input = document.createElement('input');
    input.type = 'number';
    input.min = '1';
    input.max = '120';
    input.step = '1';
    input.value = String(focusSettings()[key] || (key === 'focus' ? 25 : key === 'short' ? 5 : 15));
    input.id = `duration-${key}`;
    input.dataset.lenisPrevent = '';
    durationInputs[key] = input;
    field.append(span, input);
    durations.append(field);
  }
  settingsPanel.append(durations);
  const saveDurations = document.createElement('button');
  saveDurations.type = 'button';
  saveDurations.className = 'secondary compact';
  saveDurations.textContent = t('common.save');
  saveDurations.addEventListener('click', () => {
    const next = {
      focus: clamp(Number(durationInputs.focus.value) || 25, 1, 120),
      short: clamp(Number(durationInputs.short.value) || 5, 1, 120),
      long: clamp(Number(durationInputs.long.value) || 15, 1, 120),
    };
    state.settings.pomodoro = next;
    save();
    if (!timer.running && !timer.started) timer.remaining = durationFor(timer.mode);
    message = t('focus.settingsSaved');
    saveTimer();
    updateDisplays(true);
    renderPomodoro();
    toast(t('focus.settingsSaved'));
  });
  settingsPanel.append(saveDurations);

  const soundRow = document.createElement('div');
  soundRow.className = 'settings-row compact-row';
  const soundCopy = document.createElement('div');
  soundCopy.append(
    Object.assign(document.createElement('b'), { textContent: t('focus.sound') }),
    Object.assign(document.createElement('p'), { textContent: t('focus.volume') }),
  );
  const soundControls = document.createElement('div');
  soundControls.className = 'sound-controls';
  const soundToggle = document.createElement('button');
  soundToggle.type = 'button';
  soundToggle.className = 'switch';
  soundToggle.setAttribute('role', 'switch');
  soundToggle.setAttribute('aria-checked', String(Boolean(state.settings.sound)));
  soundToggle.setAttribute('aria-label', t('focus.sound'));
  soundToggle.addEventListener('click', () => {
    state.settings.sound = !state.settings.sound;
    save();
    if (state.settings.sound) unlockAudio();
    soundToggle.setAttribute('aria-checked', String(Boolean(state.settings.sound)));
  });
  const volume = document.createElement('input');
  volume.type = 'range';
  volume.min = '0';
  volume.max = '100';
  volume.value = String(Math.round((Number(state.settings.volume) || 0.5) * 100));
  volume.setAttribute('aria-label', t('focus.volume'));
  volume.addEventListener('input', () => {
    state.settings.volume = Number(volume.value) / 100;
    save();
  });
  const test = document.createElement('button');
  test.type = 'button';
  test.className = 'secondary compact';
  test.textContent = t('focus.testSound');
  test.addEventListener('click', () => {
    unlockAudio();
    playAlarm();
  });
  soundControls.append(soundToggle, volume, test);
  soundRow.append(soundCopy, soundControls);
  settingsPanel.append(soundRow);

  const notifyRow = document.createElement('div');
  notifyRow.className = 'settings-row compact-row';
  const notifyCopy = document.createElement('div');
  notifyCopy.append(
    Object.assign(document.createElement('b'), { textContent: t('focus.notifications') }),
    Object.assign(document.createElement('p'), { textContent: t('focus.notificationsHint') }),
  );
  const notifyToggle = document.createElement('button');
  notifyToggle.type = 'button';
  notifyToggle.className = 'switch';
  notifyToggle.setAttribute('role', 'switch');
  notifyToggle.setAttribute('aria-checked', String(Boolean(state.settings.notifications)));
  notifyToggle.setAttribute('aria-label', t('focus.notifications'));
  notifyToggle.addEventListener('click', async () => {
    if (!('Notification' in window)) {
      toast(t('toast.notificationsDenied'));
      return;
    }
    if (!state.settings.notifications) {
      const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
      if (permission !== 'granted') {
        toast(t('toast.notificationsDenied'));
        return;
      }
      state.settings.notifications = true;
      toast(t('toast.notificationsOn'));
    } else {
      state.settings.notifications = false;
      toast(t('toast.notificationsOff'));
    }
    save();
    notifyToggle.setAttribute('aria-checked', String(Boolean(state.settings.notifications)));
  });
  notifyRow.append(notifyCopy, notifyToggle);
  settingsPanel.append(notifyRow);

  const pipRow = document.createElement('div');
  pipRow.className = 'settings-row compact-row';
  const pipCopy = document.createElement('div');
  pipCopy.append(
    Object.assign(document.createElement('b'), { textContent: t('focus.pip') }),
    Object.assign(document.createElement('p'), { textContent: t('focus.pipHint') }),
  );
  const pipButton = document.createElement('button');
  pipButton.type = 'button';
  pipButton.className = 'secondary compact';
  pipButton.textContent = t('a11y.expand');
  pipButton.addEventListener('click', openPiP);
  pipRow.append(pipCopy, pipButton);
  settingsPanel.append(pipRow);

  side.append(settingsPanel);
  layout.append(main, side);
  root.append(layout);
  builtLang = getLangSafe();
  updateFocusStats();
  updateDisplays(true);
}

function getLangSafe() {
  return document.documentElement.lang || 'pt-BR';
}

function updateFocusStats() {
  const data = focusStats();
  const today = $('#focusToday');
  if (today) today.textContent = fmtNumber(data.today);
  const total = $('#focusTotal');
  if (total) total.textContent = data.totalMinutes >= 60
    ? `${fmtNumber(Math.round(data.totalMinutes / 6) / 10)} h`
    : `${fmtNumber(data.totalMinutes)} min`;
  const streak = $('#focusStreak');
  if (streak) streak.textContent = fmtNumber(data.streak);
  const captions = document.querySelectorAll('.focus-stat small');
  if (captions[0]) captions[0].textContent = tn('focus.sessions', data.today);
  if (captions[1]) captions[1].textContent = t('focus.totalFocus', { n: data.totalMinutes });
  if (captions[2]) captions[2].textContent = t('focus.streak', { n: data.streak });
}

export function renderPomodoro() {
  if (!document.querySelector('#focus')) return;
  if (!document.querySelector('#focusTime') || builtLang !== getLangSafe()) {
    buildPomodoro();
  }
  const cycle = $('#focusCycle');
  if (cycle) cycle.textContent = `${t('focus.cycle', { n: timer.cycle })} · ${t('focus.next', { mode: t(`focus.mode.${timer.mode}`) })}`;
  const start = $('#focusStart');
  if (start) {
    start.replaceChildren();
    const label = document.createElement('span');
    label.textContent = timer.running ? t('focus.pause') : (timer.remaining < durationFor(timer.mode) ? t('focus.resume') : t('focus.start'));
    start.append(label);
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'btn-ico');
    svg.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    use.setAttribute('href', timer.running ? '#i-pause' : '#i-play');
    svg.append(use);
    start.append(svg);
    start.setAttribute('aria-label', timer.running ? t('focus.pause') : t('focus.start'));
  }
  const messageElement = $('#focusMessage');
  if (messageElement) messageElement.textContent = message || '';
  document.querySelectorAll('.mode-tab').forEach((tab) => {
    const active = tab.dataset.mode === timer.mode;
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-selected', String(active));
  });
  updateFocusStats();
  updateDisplays(true);
  updateMini();
}

function applyMiniPosition(corner = miniCorner) {
  const mini = $('#miniTimer');
  if (!mini) return;
  miniCorner = corner;
  mini.dataset.corner = corner;
  mini.style.left = '';
  mini.style.top = '';
  mini.style.right = '';
  mini.style.bottom = '';
  if (corner === 'tl') { mini.style.left = '16px'; mini.style.top = '82px'; }
  if (corner === 'tr') { mini.style.right = '16px'; mini.style.top = '82px'; }
  if (corner === 'bl') { mini.style.left = '16px'; mini.style.bottom = '16px'; }
  if (corner === 'br') { mini.style.right = '16px'; mini.style.bottom = '16px'; }
  try { localStorage.setItem(POS_KEY, corner); } catch { /* ignore */ }
}

function nearestCorner(x, y) {
  const mini = $('#miniTimer');
  const width = mini?.offsetWidth || 220;
  const height = mini?.offsetHeight || 96;
  const cx = x + width / 2;
  const cy = y + height / 2;
  const vertical = cy < window.innerHeight / 2 ? 't' : 'b';
  const horizontal = cx < window.innerWidth / 2 ? 'l' : 'r';
  return `${vertical}${horizontal}`;
}

function updateMini() {
  const mini = $('#miniTimer');
  if (!mini) return;
  const shouldShow = timer.started && !miniDismissed && !(window.orbitScroll?.state?.activeId === 'pomodoro');
  mini.hidden = !shouldShow;
  if (!shouldShow) return;
  const time = $('#miniTime');
  if (time) time.textContent = formatClock(secondsLeft());
  const toggle = $('#miniToggle');
  if (toggle) {
    toggle.setAttribute('aria-label', timer.running ? t('focus.pause') : t('focus.resume'));
    const use = toggle.querySelector('use');
    if (use) use.setAttribute('href', timer.running ? '#i-pause' : '#i-play');
  }
}

function setupMini() {
  const mini = $('#miniTimer');
  if (!mini) return;
  try { miniCorner = localStorage.getItem(POS_KEY) || 'br'; } catch { miniCorner = 'br'; }
  applyMiniPosition(miniCorner);
  $('#miniToggle')?.addEventListener('click', toggleTimer);
  $('#miniExpand')?.addEventListener('click', () => {
    window.orbitScroll?.to('pomodoro');
    mini.hidden = true;
  });
  $('#miniClose')?.addEventListener('click', () => {
    miniDismissed = true;
    mini.hidden = true;
  });
  const grip = $('#miniGrip');
  if (!grip) return;
  grip.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    const rect = mini.getBoundingClientRect();
    dragging = { startX: event.clientX, startY: event.clientY, left: rect.left, top: rect.top };
    mini.classList.add('dragging');
    mini.style.left = `${rect.left}px`;
    mini.style.top = `${rect.top}px`;
    mini.style.right = '';
    mini.style.bottom = '';
    grip.setPointerCapture?.(event.pointerId);
    event.preventDefault();
  });
  grip.addEventListener('pointermove', (event) => {
    if (!dragging) return;
    const width = mini.offsetWidth;
    const height = mini.offsetHeight;
    const left = clamp(dragging.left + event.clientX - dragging.startX, 8, window.innerWidth - width - 8);
    const top = clamp(dragging.top + event.clientY - dragging.startY, 8, window.innerHeight - height - 8);
    mini.style.left = `${left}px`;
    mini.style.top = `${top}px`;
  });
  const endDrag = (event) => {
    if (!dragging) return;
    dragging = null;
    mini.classList.remove('dragging');
    const rect = mini.getBoundingClientRect();
    applyMiniPosition(nearestCorner(rect.left, rect.top));
  };
  grip.addEventListener('pointerup', endDrag);
  grip.addEventListener('pointercancel', endDrag);
  grip.addEventListener('keydown', (event) => {
    const corners = ['tl', 'tr', 'bl', 'br'];
    const index = corners.indexOf(miniCorner);
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      event.preventDefault();
      applyMiniPosition(corners[(index + 1) % 4]);
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      event.preventDefault();
      applyMiniPosition(corners[(index + 3) % 4]);
    } else if (event.key === 'Home') {
      event.preventDefault();
      applyMiniPosition('tl');
    } else if (event.key === 'End') {
      event.preventDefault();
      applyMiniPosition('br');
    }
  });
  window.addEventListener('resize', () => applyMiniPosition(miniCorner));
}

async function openPiP() {
  if (!('documentPictureInPicture' in window)) {
    toast(t('focus.pipUnsupported'));
    return;
  }
  try {
    if (pipWindow && !pipWindow.closed) {
      pipWindow.focus();
      return;
    }
    const pip = await window.documentPictureInPicture.requestWindow({ width: 340, height: 220 });
    pipWindow = pip;
    const doc = pip.document;
    const style = doc.createElement('style');
    style.textContent = `
      :root { color-scheme: dark; }
      * { box-sizing: border-box; }
      body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #0b0d16; color: #eceafd; font-family: ui-sans-serif, system-ui, sans-serif; }
      .pip { width: 100%; padding: 22px; text-align: center; }
      .mode { color: #a3a0c2; font-size: 11px; letter-spacing: .16em; text-transform: uppercase; }
      .time { font: 600 54px/1.1 ui-monospace, Consolas, monospace; letter-spacing: -.04em; margin: 8px 0 12px; }
      .track { height: 3px; border-radius: 3px; background: rgba(139,124,255,.2); overflow: hidden; }
      .track i { display: block; height: 100%; width: 0; background: linear-gradient(90deg,#8b7cff,#4fd1ff); transition: width .25s linear; }
      button { margin-top: 16px; padding: 9px 18px; border: 1px solid #8b7cff; border-radius: 9px; background: #8b7cff; color: #0d0b1f; font: 700 12px ui-sans-serif, system-ui, sans-serif; cursor: pointer; }
    `;
    doc.head.append(style);
    doc.title = 'Orbit English — Pomodoro';
    const wrapper = doc.createElement('div');
    wrapper.className = 'pip';
    const mode = doc.createElement('div');
    mode.className = 'mode';
    mode.id = 'pipMode';
    const time = doc.createElement('div');
    time.className = 'time';
    time.id = 'pipTime';
    const track = doc.createElement('div');
    track.className = 'track';
    const bar = doc.createElement('i');
    bar.id = 'pipBar';
    track.append(bar);
    const button = doc.createElement('button');
    button.id = 'pipToggle';
    button.type = 'button';
    button.addEventListener('click', toggleTimer);
    wrapper.append(mode, time, track, button);
    doc.body.append(wrapper);
    updatePiP(formatClock(secondsLeft()));
    pip.addEventListener('pagehide', () => { pipWindow = null; });
  } catch {
    toast(t('toast.pipBlocked'));
  }
}

function tick() {
  if (timer.running) {
    const left = (timer.endAt - Date.now()) / 1000;
    if (left <= 0) {
      complete();
      return;
    }
    timer.remaining = left;
  }
  updateDisplays();
  updateMini();
}

export function initPomodoro() {
  loadTimer();
  if (!timer.remaining || timer.remaining <= 0) timer.remaining = durationFor(timer.mode);
  setupMini();
  renderPomodoro();
  updateDisplays(true);
  updateMini();
  window.addEventListener('pointerdown', unlockAudio, { once: false });
  window.addEventListener('keydown', unlockAudio, { once: false });

  document.addEventListener('keydown', (event) => {
    if (event.code !== 'Space') return;
    if (window.orbitScroll?.state?.activeId !== 'pomodoro') return;
    if (isEditable(event.target) || event.target.closest?.('button, a, [role="button"]')) return;
    if (document.querySelector('dialog[open]')) return;
    event.preventDefault();
    toggleTimer();
  });

  window.addEventListener('orbit:section', () => {
    renderPomodoro();
    updateMini();
  });
  window.addEventListener('orbit:lang', () => {
    builtLang = '';
    renderPomodoro();
    updateMini();
  });
  window.addEventListener('orbit:refresh', () => {
    builtLang = '';
    renderPomodoro();
    updateMini();
  });
  window.addEventListener('orbit:day', () => {
    updateFocusStats();
    renderPomodoro();
  });
  window.addEventListener('orbit:pomodoro', () => updateFocusStats());

  addTask(tick);
  setInterval(() => {
    if (!timer.running) updateTitle(formatClock(secondsLeft()));
  }, 30_000);
}
