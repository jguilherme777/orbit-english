/* Visão geral: estatísticas, meta diária, jornada de 90 dias e celebração. */

import { $, clamp, motionOff, todayKey } from './util.js';
import { state, dayRecord, goalConfig, isGoalMet, journeyStats, streak, updateGoal } from './state.js';
import { t, fmtDate, getLang } from './i18n.js';
import { stats, availableCount } from './srs.js';
import { countUp, celebrate, toast } from './ui.js';
import { addTask } from './loop.js';

let lastDay = todayKey();
let dayTimer = 0;
let goalDialog = null;

function setText(id, value) {
  const element = document.getElementById(id);
  if (element) element.textContent = value;
}

function goalRatio(record, goal) {
  const cards = Number(record.cards) || 0;
  const focus = Number(record.focus) || 0;
  if (goal.type === 'cards') return { ratio: clamp(cards / Math.max(1, goal.cards), 0, 1), cards, focus };
  if (goal.type === 'focus') return { ratio: clamp(focus / Math.max(1, goal.focus), 0, 1), cards, focus };
  return {
    ratio: Math.max(clamp(cards / Math.max(1, goal.cards), 0, 1), clamp(focus / Math.max(1, goal.focus), 0, 1)),
    cards,
    focus,
  };
}

function goalLabel(record, goal) {
  if (goal.type === 'cards') return t('goal.count.cards', { done: record.cards || 0, target: goal.cards });
  if (goal.type === 'focus') return t('goal.count.focus', { done: record.focus || 0, target: goal.focus });
  return t('goal.count.either', { cards: record.cards || 0, focus: record.focus || 0 });
}

function goalText(goal) {
  if (goal.type === 'cards') return t('goal.text.cards', { n: goal.cards });
  if (goal.type === 'focus') return t('goal.text.focus', { n: goal.focus });
  return t('goal.text.either', { cards: goal.cards, focus: goal.focus });
}

export function updateOverview() {
  const numbers = stats();
  const available = availableCount();
  countUp($('#statDue'), available);
  countUp($('#statStreak'), streak());
  countUp($('#statTotal'), numbers.total);
  const sideDue = $('#sideDue');
  if (sideDue) sideDue.textContent = available > 0 ? String(available) : '';

  const date = new Date();
  const dateText = fmtDate(date, { weekday: 'long', day: 'numeric', month: 'long' });
  setText('today', dateText.charAt(0).toUpperCase() + dateText.slice(1));
  setText('year', String(date.getFullYear()));

  const journey = journeyStats();
  const pct = Math.round(journey.pct);
  const ring = $('#journeyRing');
  if (ring) {
    const circumference = 2 * Math.PI * 52;
    ring.style.strokeDasharray = String(circumference);
    ring.style.strokeDashoffset = String(circumference * (1 - Math.min(1, journey.met / journey.total)));
  }
  countUp($('#journeyDays'), journey.met);
  setText('journeyPct', `${pct}%`);
  const bar = $('#journeyBar');
  if (bar) bar.style.transform = `scaleX(${clamp(pct / 100, 0, 1)})`;

  let journeyTitle = 'journey.title.progress';
  let journeyText = 'journey.text.progress';
  if (journey.met === 0) {
    journeyTitle = 'journey.title.start';
    journeyText = 'journey.text.start';
  } else if (journey.met >= journey.total) {
    journeyTitle = 'journey.title.done';
    journeyText = 'journey.text.done';
  } else if (journey.total - journey.met <= 7) {
    journeyTitle = 'journey.title.almost';
    journeyText = 'journey.text.almost';
  }
  const title = $('#journeyTitle');
  if (title) {
    title.textContent = t(journeyTitle);
    title.dataset.i18n = journeyTitle;
  }
  const text = $('#journeyText');
  if (text) {
    text.textContent = t(journeyText);
    text.dataset.i18n = journeyText;
  }
  const days = $('#journeyDays');
  if (days) days.setAttribute('aria-label', t('journey.daysLabel', { n: journey.met, total: journey.total }));
  const circle = $('#journeyCircle');
  if (circle) circle.setAttribute('aria-label', t('journey.daysLabel', { n: journey.met, total: journey.total }));

  document.querySelectorAll('#milestones [data-at]').forEach((milestone) => {
    const at = Number(milestone.dataset.at);
    milestone.classList.toggle('done', journey.met >= at);
    milestone.title = t('journey.milestone', { n: at });
  });

  const goal = goalConfig();
  const record = dayRecord(todayKey());
  const met = isGoalMet();
  const { ratio } = goalRatio(record, goal);
  const percent = Math.round(ratio * 100);
  setText('goalPct', `${percent}%`);
  const goalBar = $('#goalBar');
  if (goalBar) goalBar.style.transform = `scaleX(${clamp(percent / 100, 0, 1)})`;
  setText('goalCount', goalLabel(record, goal));
  setText('goalHint', t('goal.hint'));
  const goalTextElement = $('#goalText');
  if (goalTextElement) goalTextElement.textContent = goalText(goal);

  let goalTitle = 'goal.title.start';
  if (met) goalTitle = 'goal.title.done';
  else if (ratio >= 0.66) goalTitle = 'goal.title.almost';
  else if (ratio > 0) goalTitle = 'goal.title.progress';
  const goalTitleElement = $('#goalTitle');
  if (goalTitleElement) {
    goalTitleElement.textContent = t(goalTitle);
    goalTitleElement.dataset.i18n = goalTitle;
  }

  const streakValue = streak();
  let motivation = 'motivation.start';
  if (met && streakValue >= 2) motivation = 'motivation.streak';
  else if (met) motivation = 'motivation.done';
  else if (ratio >= 0.66) motivation = 'motivation.almost';
  else if (ratio > 0) motivation = 'motivation.progress';
  const motivationElement = $('#motivation');
  if (motivationElement) motivationElement.textContent = t(motivation, { n: streakValue });
}

function buildGoalDialog() {
  if (goalDialog) return goalDialog;
  const dialog = document.createElement('dialog');
  dialog.id = 'goal-dialog';
  dialog.className = 'modal goal-modal';
  dialog.dataset.lenisPrevent = '';
  dialog.setAttribute('aria-labelledby', 'goal-dialog-title');
  const form = document.createElement('form');
  form.className = 'modal-panel';
  form.method = 'dialog';
  form.noValidate = true;

  const label = document.createElement('div');
  label.className = 'panel-label';
  const title = document.createElement('span');
  title.id = 'goal-dialog-title';
  title.textContent = t('goal.edit');
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'modal-close';
  close.setAttribute('aria-label', t('a11y.close'));
  close.innerHTML = '<svg aria-hidden="true"><use href="#i-close"/></svg>';
  close.addEventListener('click', () => dialog.close());
  label.append(title, close);

  const subtitle = document.createElement('p');
  subtitle.className = 'muted';
  subtitle.textContent = t('goal.text');

  const typeLabel = document.createElement('label');
  const typeSpan = document.createElement('span');
  typeSpan.textContent = t('goal.typeLabel');
  const typeSelect = document.createElement('select');
  typeSelect.id = 'goal-type';
  for (const value of ['either', 'cards', 'focus']) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = t(`goal.type.${value}`);
    typeSelect.append(option);
  }
  typeLabel.append(typeSpan, typeSelect);

  const cardsLabel = document.createElement('label');
  const cardsSpan = document.createElement('span');
  cardsSpan.textContent = t('goal.cardsLabel');
  const cardsInput = document.createElement('input');
  cardsInput.type = 'number';
  cardsInput.id = 'goal-cards';
  cardsInput.min = '1';
  cardsInput.max = '200';
  cardsInput.step = '1';
  cardsLabel.append(cardsSpan, cardsInput);

  const focusLabel = document.createElement('label');
  const focusSpan = document.createElement('span');
  focusSpan.textContent = t('goal.focusLabel');
  const focusInput = document.createElement('input');
  focusInput.type = 'number';
  focusInput.id = 'goal-focus';
  focusInput.min = '1';
  focusInput.max = '12';
  focusInput.step = '1';
  focusLabel.append(focusSpan, focusInput);

  const syncVisibility = () => {
    const type = typeSelect.value;
    cardsLabel.hidden = type === 'focus';
    focusLabel.hidden = type === 'cards';
  };
  typeSelect.addEventListener('change', syncVisibility);

  const error = document.createElement('p');
  error.className = 'modal-error';
  error.setAttribute('role', 'alert');

  const row = document.createElement('div');
  row.className = 'btn-row';
  const save = document.createElement('button');
  save.type = 'submit';
  save.className = 'primary';
  save.textContent = t('common.save');
  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.className = 'secondary';
  cancel.textContent = t('common.cancel');
  cancel.addEventListener('click', () => dialog.close());
  row.append(save, cancel);

  form.append(label, subtitle, typeLabel, cardsLabel, focusLabel, error, row);
  dialog.append(form);
  document.body.append(dialog);

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const goal = goalConfig();
    const type = typeSelect.value;
    const cards = clamp(Number(cardsInput.value) || goal.cards || 10, 1, 200);
    const focus = clamp(Number(focusInput.value) || goal.focus || 1, 1, 12);
    if (!['cards', 'focus', 'either'].includes(type)) {
      error.textContent = t('error.generic');
      return;
    }
    updateGoal({ type, cards, focus });
    dialog.close();
    updateOverview();
    toast(t('goal.saved'));
  });

  dialog.addEventListener('close', () => {
    error.textContent = '';
  });

  dialog.showGoal = () => {
    const goal = goalConfig();
    typeSelect.value = goal.type || 'either';
    cardsInput.value = String(goal.cards || 10);
    focusInput.value = String(goal.focus || 1);
    syncVisibility();
    error.textContent = '';
    dialog.showModal();
    window.setTimeout(() => typeSelect.focus(), 40);
  };

  goalDialog = dialog;
  return dialog;
}

function ensureGoalButton() {
  if (document.querySelector('#goalEdit')) return;
  const routine = document.querySelector('.routine');
  if (!routine) return;
  const button = document.createElement('button');
  button.type = 'button';
  button.id = 'goalEdit';
  button.className = 'text-link goal-edit';
  button.innerHTML = `<span>${t('goal.edit')}</span><svg class="mini-ico" aria-hidden="true"><use href="#i-target"/></svg>`;
  button.addEventListener('click', () => buildGoalDialog().showGoal());
  routine.append(button);
}

export function initProgress() {
  updateOverview();
  ensureGoalButton();
  window.addEventListener('orbit:state', updateOverview);
  window.addEventListener('orbit:goal', () => {
    updateOverview();
    celebrate(document.querySelector('.routine'));
    toast(t('toast.goalMet'));
  });
  window.addEventListener('orbit:lang', () => {
    const button = document.querySelector('#goalEdit');
    if (button) button.innerHTML = `<span>${t('goal.edit')}</span><svg class="mini-ico" aria-hidden="true"><use href="#i-target"/></svg>`;
    updateOverview();
  });
  window.addEventListener('orbit:refresh', () => {
    updateOverview();
    ensureGoalButton();
  });
  addTask((time, delta) => {
    dayTimer += delta;
    if (dayTimer < 30) return;
    dayTimer = 0;
    const current = todayKey();
    if (current !== lastDay) {
      lastDay = current;
      updateOverview();
      window.dispatchEvent(new CustomEvent('orbit:day', { detail: { day: current } }));
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && todayKey() !== lastDay) {
      lastDay = todayKey();
      updateOverview();
      window.dispatchEvent(new CustomEvent('orbit:day', { detail: { day: lastDay } }));
    }
  });
}

export function initOverview() {
  initProgress();
}
