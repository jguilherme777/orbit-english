/* Estado persistido, versionado e migrado do Orbit English v5. */

import { addDays, parseDayKey, safeJsonParse, todayKey } from './util.js';

export const STORE_KEY = 'orbit-english-v3';
export const LEGACY_KEYS = ['orbit-english-v1', 'eng-plan-v1', 'eng-v3', 'eng-gram', 'eng-light'];

const DEFAULTS = {
  version: 3,
  srs: {},
  newDays: {},
  history: {},
  plan: {},
  planTasks: {},
  journal: [],
  writings: [],
  custom: [],
  days: {},
  journey: { start: null, days: 90 },
  settings: {
    lang: null,
    theme: null,
    lite: false,
    goal: { type: 'either', cards: 10, focus: 1 },
    sound: true,
    volume: 0.5,
    notifications: false,
    pomodoro: { focus: 25, short: 5, long: 15 },
  },
  translator: { cache: {}, history: [] },
};

const isObject = (value) => value && typeof value === 'object' && !Array.isArray(value);

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function merge(base, extra) {
  if (!isObject(extra)) return clone(base);
  const out = clone(base);
  for (const [key, value] of Object.entries(extra)) {
    if (isObject(value) && isObject(out[key])) out[key] = merge(out[key], value);
    else if (value !== undefined) out[key] = clone(value);
  }
  return out;
}

function readRaw() {
  const current = safeJsonParse(localStorage.getItem(STORE_KEY), null);
  if (current && typeof current === 'object') return current;
  const legacy = safeJsonParse(localStorage.getItem('orbit-english-v1'), null);
  if (legacy && typeof legacy === 'object') return legacy;
  return null;
}

function migrate(raw) {
  const state = merge(DEFAULTS, raw || {});
  state.version = 3;

  if (!isObject(state.srs)) state.srs = {};
  if (!isObject(state.newDays)) state.newDays = {};
  if (!isObject(state.history)) state.history = {};
  if (!isObject(state.plan)) state.plan = {};
  if (!isObject(state.planTasks)) state.planTasks = {};
  if (!isObject(state.days)) state.days = {};
  if (!isObject(state.translator)) state.translator = { cache: {}, history: [] };
  if (!isObject(state.translator.cache)) state.translator.cache = {};
  if (!Array.isArray(state.translator.history)) state.translator.history = [];
  if (!Array.isArray(state.journal)) state.journal = [];
  if (!Array.isArray(state.writings)) state.writings = [];
  if (!Array.isArray(state.custom)) state.custom = [];
  if (!isObject(state.journey)) state.journey = { start: null, days: 90 };
  if (!Number.isFinite(state.journey.days) || state.journey.days < 7) state.journey.days = 90;

  // v5 guardava apenas datas de atividade. Convertemos para dias com meta cumprida.
  if (!raw?.days && raw?.history && isObject(raw.history)) {
    const target = Math.max(1, state.settings.goal.cards || 10);
    for (const key of Object.keys(raw.history)) {
      if (!state.days[key]) state.days[key] = { cards: target, focus: 0, migrated: true };
    }
    const keys = Object.keys(state.days).sort();
    if (keys.length && !state.journey.start) state.journey.start = keys[0];
  }

  // Garante que dias existentes tenham contadores numéricos.
  for (const record of Object.values(state.days)) {
    if (!isObject(record)) continue;
    record.cards = Number(record.cards) || 0;
    record.focus = Number(record.focus) || 0;
  }

  return state;
}

export const state = migrate(readRaw());

export function save() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(state));
    window.dispatchEvent(new CustomEvent('orbit:state', { detail: state }));
    return true;
  } catch {
    window.dispatchEvent(new CustomEvent('orbit:save-error'));
    return false;
  }
}

export function dayRecord(key = todayKey(), create = false) {
  if (!state.days[key] && create) state.days[key] = { cards: 0, focus: 0 };
  return state.days[key] || { cards: 0, focus: 0 };
}

export function goalConfig() {
  return state.settings.goal || { type: 'either', cards: 10, focus: 1 };
}

export function isGoalMet(key = todayKey()) {
  const record = state.days[key];
  if (record) {
    const goal = goalConfig();
    const cards = Number(record.cards) || 0;
    const focus = Number(record.focus) || 0;
    if (goal.type === 'cards') return cards >= Math.max(1, goal.cards);
    if (goal.type === 'focus') return focus >= Math.max(1, goal.focus);
    return cards >= Math.max(1, goal.cards) || focus >= Math.max(1, goal.focus);
  }
  // Compatibilidade: atividade legada conta como dia cumprido.
  return Boolean(state.history[key]);
}

export function addStudy({ cards = 0, focus = 0 } = {}) {
  const key = todayKey();
  const before = isGoalMet(key);
  const record = dayRecord(key, true);
  record.cards += cards;
  record.focus += focus;
  state.history[key] = true;
  const after = isGoalMet(key);
  if (after && !state.journey.start) state.journey.start = key;
  save();
  if (after && !before) {
    window.dispatchEvent(new CustomEvent('orbit:goal', { detail: { day: key } }));
  }
  return { met: after, justMet: after && !before };
}

export function streak() {
  let count = 0;
  const cursor = new Date();
  if (!isGoalMet(todayKey(cursor))) cursor.setDate(cursor.getDate() - 1);
  while (isGoalMet(todayKey(cursor))) {
    count += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return count;
}

export function journeyStats() {
  const total = Math.max(7, Number(state.journey.days) || 90);
  const start = state.journey.start;
  if (!start) return { start: null, met: 0, total, pct: 0, next: 7 };

  let met = 0;
  const cursor = parseDayKey(start);
  const end = new Date();
  end.setHours(23, 59, 59, 999);
  let guard = 0;
  while (cursor <= end && guard < 1000) {
    if (isGoalMet(todayKey(cursor))) met += 1;
    cursor.setDate(cursor.getDate() + 1);
    guard += 1;
  }
  const milestones = [7, 30, 60, total];
  const next = milestones.find((m) => met < m) || total;
  return { start, met, total, pct: Math.min(100, (met / total) * 100), next };
}

export function recentDays(count = 7) {
  const out = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const date = addDays(new Date(), -i);
    const key = todayKey(date);
    out.push({ key, date, met: isGoalMet(key), record: dayRecord(key) });
  }
  return out;
}

export function updateSettings(patch) {
  state.settings = merge(state.settings, patch);
  save();
}

export function updateGoal(patch) {
  state.settings.goal = { ...state.settings.goal, ...patch };
  save();
}

export function exportPayload() {
  const legacy = {};
  for (const key of LEGACY_KEYS) {
    const value = localStorage.getItem(key);
    if (value !== null) legacy[key] = value;
  }
  return {
    format: 'orbit-english',
    version: 3,
    exportedAt: new Date().toISOString(),
    state: clone(state),
    legacy,
  };
}

export function importPayload(data) {
  if (!data || data.format !== 'orbit-english') return false;
  if (![1, 2, 3].includes(data.version)) return false;
  if (!isObject(data.state) || !isObject(data.state.srs)) return false;
  if (!Array.isArray(data.state.custom) || !Array.isArray(data.state.journal)) return false;

  const next = migrate(data.state);
  for (const key of Object.keys(state)) delete state[key];
  Object.assign(state, next);

  if (isObject(data.legacy)) {
    for (const key of LEGACY_KEYS) {
      if (typeof data.legacy[key] === 'string') localStorage.setItem(key, data.legacy[key]);
    }
  }
  return save();
}

export function resetProgress() {
  state.srs = {};
  state.newDays = {};
  state.history = {};
  state.plan = {};
  state.planTasks = {};
  state.days = {};
  state.journey = { start: null, days: state.journey.days || 90 };
  return save();
}

export function resetEverything() {
  const lang = state.settings.lang;
  const theme = state.settings.theme;
  const fresh = migrate({ settings: { lang, theme } });
  for (const key of Object.keys(state)) delete state[key];
  Object.assign(state, fresh);
  return save();
}
