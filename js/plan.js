/* Plano de estudo: 31 semanas, blocos diários, diário de prática e timer. */

import { $, clamp, daysBetween, parseDayKey, todayKey } from './util.js';
import { state, save } from './state.js';
import { t, tn, fmtDate, locale } from './i18n.js';
import { toast } from './ui.js';
import { startMinutes } from './pomodoro.js';

const TOPICS = [
  'Rotina e apresentação pessoal',
  'Trabalho, tecnologia e projetos',
  'Opiniões, filosofia e ideias',
  'Planos, hábitos e desenvolvimento pessoal',
  'Concordar e reagir',
  'Perguntas e curiosidade',
  'Small talk e amizades',
  'Agenda e compromissos',
  'Viagem e Nova York',
  'Metas e prazos',
  'Carreira em tecnologia',
  'Arrependimentos e lições',
  'Decisões e consequências',
  'Tecnologia: e se…?',
  'Notícias e o que disseram',
  'Contar conversas',
  'Entrevistas e reuniões',
  'Revisão da fase 2 e conversa livre',
  'Ênfase e opinião forte',
  'Tecnologia e inovação',
  'Cultura americana e rua',
  'Discurso formal',
  'Escrita formal e e-mails',
  'Debates e argumentos',
  'Descrever pessoas e lugares',
  'Descrever produtos e experiências',
  'Erros comuns I',
  'Erros comuns II',
  'Revisão: conversas informais',
  'Revisão: conversas formais',
  'Simulação final e checkpoint',
];

const DAY_TASKS = [
  [1, 2, 4],
  [1, 3, 6],
  [1, 2, 7],
  [2, 3, 5],
  [1, 4, 6],
  [2, 5, 7],
  [3, 4, 7],
];
const TASK_MINUTES = 20;

let week = 0;
let day = 0;
let draft = '';
let built = false;

function initialWeek() {
  if (state.journey.start) {
    const diff = daysBetween(parseDayKey(state.journey.start), new Date());
    return clamp(Math.floor(Math.max(0, diff) / 7), 0, TOPICS.length - 1);
  }
  return 0;
}

function initialDay() {
  return (new Date().getDay() + 6) % 7;
}

function dayKey(index = day, weekIndex = week) {
  return `${weekIndex}-${index}`;
}

function taskKey(index) {
  return `${week}-${day}-${index}`;
}

function isDayDone(index = day, weekIndex = week) {
  return Boolean(state.plan[`${weekIndex}-${index}`]);
}

function weekdayLabels() {
  const base = new Date(2024, 0, 1);
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(base);
    date.setDate(base.getDate() + index);
    return fmtDate(date, { weekday: 'short' }).replace('.', '');
  });
}

function el(tag, className = '', text = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function icon(name, className = 'mini-ico') {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', className);
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `#i-${name}`);
  svg.append(use);
  return svg;
}

function tasksForDay(index = day) {
  return DAY_TASKS[index].map((taskNumber) => ({
    number: taskNumber,
    text: t(`plan.task.${taskNumber}`),
    key: taskKey(taskNumber),
    done: Boolean(state.planTasks?.[taskKey(taskNumber)]),
  }));
}

function buildPlan() {
  const root = $('#plan');
  if (!root) return;
  built = true;
  root.replaceChildren();

  const layout = el('div', 'content-grid plan-layout');
  const main = el('div', 'panel box plan-main');

  const label = el('div', 'panel-label');
  const labelText = el('span', '', t('plan.weekOf', { n: week + 1, total: TOPICS.length }));
  label.append(labelText, el('span', '', `${isDayDone() ? t('plan.completed') : t('plan.notStarted')}`));
  main.append(label);

  const controls = el('div', 'controls');
  const weekLabel = el('label');
  weekLabel.append(el('span', '', t('plan.topic')));
  const select = el('select');
  select.id = 'planWeek';
  select.dataset.lenisPrevent = '';
  select.setAttribute('aria-label', t('plan.topic'));
  TOPICS.forEach((topic, index) => {
    const option = el('option', '', `${t('plan.week', { n: index + 1 })} · ${topic}`);
    option.value = String(index);
    select.append(option);
  });
  select.value = String(week);
  select.addEventListener('change', () => {
    week = clamp(Number(select.value) || 0, 0, TOPICS.length - 1);
    renderPlan();
  });
  weekLabel.append(select);
  controls.append(weekLabel);
  main.append(controls);

  const topic = el('h2', 'plan-topic', TOPICS[week]);
  main.append(topic);

  const days = el('div', 'plan-days');
  const labels = weekdayLabels();
  for (let index = 0; index < 7; index += 1) {
    const button = el('button', '', labels[index]);
    button.type = 'button';
    button.dataset.day = String(index);
    button.setAttribute('aria-label', `${labels[index]} · ${t('plan.week', { n: week + 1 })}`);
    button.setAttribute('aria-pressed', String(index === day));
    if (index === day) button.classList.add('selected');
    if (isDayDone(index)) button.classList.add('done-day');
    const today = new Date();
    const todayWeek = initialWeek();
    if (index === (today.getDay() + 6) % 7 && week === todayWeek) button.classList.add('today');
    button.addEventListener('click', () => {
      day = index;
      renderPlan();
    });
    days.append(button);
  }
  main.append(days);

  const heading = el('h3', 'plan-day-title', `${labels[day]} · ${t('plan.minutes', { n: 60 })}`);
  main.append(heading);

  const tasks = tasksForDay();
  const taskList = el('div', 'plan-task-list');
  tasks.forEach((task) => {
    const row = el('div', `task${task.done ? ' is-done' : ''}`);
    const check = el('button', 'task-check');
    check.type = 'button';
    check.setAttribute('role', 'checkbox');
    check.setAttribute('aria-checked', String(task.done));
    check.setAttribute('aria-label', task.text);
    if (task.done) check.append(icon('check'));
    check.addEventListener('click', () => {
      state.planTasks = state.planTasks || {};
      state.planTasks[task.key] = !state.planTasks[task.key];
      save();
      renderPlan();
    });
    const copy = el('span', 'task-copy', task.text);
    const timer = el('button', 'round-button');
    timer.type = 'button';
    timer.setAttribute('aria-label', t('plan.timer', { n: TASK_MINUTES }));
    timer.title = t('plan.timer', { n: TASK_MINUTES });
    timer.append(icon('clock'));
    timer.addEventListener('click', () => {
      startMinutes(TASK_MINUTES);
      toast(t('plan.timer', { n: TASK_MINUTES }));
    });
    row.append(check, el('b', '', t('plan.minutes', { n: TASK_MINUTES })), copy, timer);
    taskList.append(row);
  });
  main.append(taskList);

  const doneTasks = tasks.filter((task) => task.done).length;
  const meta = el('p', 'muted plan-meta', t('plan.tasksDone', { done: doneTasks, total: tasks.length }));
  main.append(meta);

  const progress = el('div', 'progress-line');
  const fill = el('i');
  fill.style.width = `${(doneTasks / tasks.length) * 100}%`;
  progress.append(fill);
  main.append(progress);

  const row = el('div', 'btn-row');
  const mark = el('button', isDayDone() ? 'secondary' : 'primary');
  mark.type = 'button';
  mark.id = 'planMark';
  mark.append(el('span', '', isDayDone() ? t('plan.markUndone') : t('plan.markDone')), icon(isDayDone() ? 'reset' : 'check', 'btn-ico'));
  mark.addEventListener('click', () => {
    const key = dayKey();
    state.plan[key] = !state.plan[key];
    save();
    toast(state.plan[key] ? t('plan.dayDone') : t('plan.dayUndone'));
    window.dispatchEvent(new CustomEvent('orbit:plan', { detail: { week, day, done: state.plan[key] } }));
    renderPlan();
  });
  row.append(mark);
  main.append(row);

  const side = el('div', 'plan-side');
  const tip = el('div', 'panel box plan-tip');
  tip.append(el('div', 'panel-label', t('plan.tip.title')));
  tip.append(el('h3', '', t('plan.tip.short')));
  tip.append(el('p', 'muted', t('plan.tip.text')));
  side.append(tip);

  const journal = el('div', 'panel box plan-journal');
  journal.append(el('div', 'panel-label', t('plan.journal.title')));
  const area = el('textarea');
  area.id = 'planJournal';
  area.rows = 4;
  area.maxLength = 3000;
  area.placeholder = t('plan.journal.placeholder');
  area.setAttribute('aria-label', t('plan.journal.placeholder'));
  area.dataset.lenisPrevent = '';
  area.value = draft;
  area.addEventListener('input', () => { draft = area.value; });
  journal.append(area);
  const saveButton = el('button', 'primary compact');
  saveButton.type = 'button';
  saveButton.append(icon('plus'), el('span', '', t('plan.journal.save')));
  saveButton.addEventListener('click', () => {
    const text = area.value.trim();
    if (!text) {
      toast(t('plan.journal.empty'));
      area.focus();
      return;
    }
    state.journal.push({ id: `j-${Date.now().toString(36)}`, ts: Date.now(), text: text.slice(0, 3000), week, day });
    draft = '';
    save();
    toast(t('plan.journal.saved'));
    renderPlan();
  });
  journal.append(saveButton);

  const entries = el('div', 'recordings plan-entries');
  entries.dataset.lenisPrevent = '';
  const recent = [...state.journal].sort((a, b) => (b.ts || 0) - (a.ts || 0)).slice(0, 8);
  if (!recent.length) {
    entries.append(el('p', 'muted', t('plan.journal.empty')));
  } else {
    for (const entry of recent) {
      const item = el('div', 'recording');
      const head = el('div', 'recording-head');
      head.append(el('small', '', fmtDate(entry.ts, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })));
      const remove = el('button', 'text-link');
      remove.type = 'button';
      remove.textContent = t('plan.journal.delete');
      remove.addEventListener('click', () => {
        const index = state.journal.findIndex((value) => value.id === entry.id || value.ts === entry.ts);
        if (index !== -1) state.journal.splice(index, 1);
        save();
        toast(t('plan.journal.deleted'));
        renderPlan();
      });
      head.append(remove);
      item.append(head, el('p', '', entry.text));
      const words = String(entry.text || '').trim().split(/\s+/).filter(Boolean).length;
      item.append(el('small', 'muted', tn('plan.journal.words', words)));
      entries.append(item);
    }
  }
  journal.append(entries);
  side.append(journal);

  layout.append(main, side);
  root.append(layout);
}

export function renderPlan() {
  if (!built) buildPlan();
  else buildPlan();
}

export function initPlan() {
  week = initialWeek();
  day = initialDay();
  renderPlan();
  window.addEventListener('orbit:lang', () => {
    built = false;
    renderPlan();
  });
  window.addEventListener('orbit:refresh', () => {
    built = false;
    renderPlan();
  });
  window.addEventListener('orbit:day', () => {
    week = initialWeek();
    day = initialDay();
    renderPlan();
  });
}
