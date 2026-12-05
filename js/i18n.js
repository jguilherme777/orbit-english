/* Internacionalização: dicionários JSON, detecção, Intl e aplicação no DOM. */

import { state, save } from './state.js';
import { normalizeText } from './util.js';

export const LANGS = ['pt-BR', 'en', 'es', 'uk', 'fr', 'de'];
export const LANG_LABEL = { 'pt-BR': 'PT', en: 'EN', es: 'ES', uk: 'UK', fr: 'FR', de: 'DE' };
const FALLBACK = 'en';
const cache = new Map();
let current = 'pt-BR';
let dict = {};
let fallback = {};

const ALIASES = {
  pt: 'pt-BR', 'pt-br': 'pt-BR', 'pt-pt': 'pt-BR',
  en: 'en', 'en-us': 'en', 'en-gb': 'en',
  es: 'es', 'es-es': 'es', 'es-mx': 'es',
  uk: 'uk', 'uk-ua': 'uk',
  fr: 'fr', 'fr-fr': 'fr',
  de: 'de', 'de-de': 'de',
};

export function normalizeLang(tag) {
  if (!tag) return null;
  const clean = String(tag).toLowerCase();
  if (ALIASES[clean]) return ALIASES[clean];
  const base = clean.split('-')[0];
  return ALIASES[base] || null;
}

export function detectLanguage() {
  const saved = state.settings?.lang || localStorage.getItem('orbit-lang');
  const normalized = normalizeLang(saved);
  if (normalized) return normalized;
  const candidates = navigator.languages?.length ? navigator.languages : [navigator.language];
  for (const tag of candidates) {
    const lang = normalizeLang(tag);
    if (lang) return lang;
  }
  return 'pt-BR';
}

async function fetchDict(lang) {
  if (cache.has(lang)) return cache.get(lang);
  const response = await fetch(`i18n/${lang}.json`, { cache: 'no-cache' });
  if (!response.ok) throw new Error(`i18n ${lang}: ${response.status}`);
  const data = await response.json();
  cache.set(lang, data);
  return data;
}

export async function initI18n() {
  current = detectLanguage();
  try {
    [dict, fallback] = await Promise.all([
      current === FALLBACK ? fetchDict(FALLBACK) : fetchDict(current),
      current === FALLBACK ? Promise.resolve(null) : fetchDict(FALLBACK),
    ]);
    if (!fallback) fallback = dict;
  } catch {
    dict = {};
    fallback = {};
  }
  document.documentElement.lang = current;
  state.settings.lang = current;
  try { localStorage.setItem('orbit-lang', current); } catch { /* storage blocked */ }
  applyTranslations();
  updateLangUI();
  return current;
}

export function getLang() {
  return current;
}

export function locale() {
  return current;
}

export function t(key, vars) {
  let value = dict[key];
  if (value === undefined) value = fallback[key];
  if (value === undefined) return key;
  if (!vars) return value;
  return String(value).replace(/\{(\w+)\}/g, (match, name) => (
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : match
  ));
}

export function hasKey(key) {
  return dict[key] !== undefined || fallback[key] !== undefined;
}

export function tn(key, count, vars = {}) {
  let category = 'other';
  try {
    category = new Intl.PluralRules(current).select(count);
  } catch {
    category = count === 1 ? 'one' : 'other';
  }
  const candidates = [`${key}.${category}`, `${key}.other`, `${key}.one`];
  for (const candidate of candidates) {
    if (dict[candidate] !== undefined || fallback[candidate] !== undefined) {
      return t(candidate, { ...vars, n: count });
    }
  }
  return t(key, { ...vars, n: count });
}

export function fmtNumber(value, options = {}) {
  try {
    return new Intl.NumberFormat(current, options).format(value);
  } catch {
    return String(value);
  }
}

export function fmtDate(value, options = {}) {
  const date = value instanceof Date ? value : new Date(value);
  try {
    return new Intl.DateTimeFormat(current, options).format(date);
  } catch {
    return date.toLocaleDateString();
  }
}

export function fmtList(value, options = {}) {
  try {
    return new Intl.ListFormat(current, { type: 'conjunction', ...options }).format(value);
  } catch {
    return value.join(', ');
  }
}

export function langName(code) {
  try {
    return new Intl.DisplayNames([current], { type: 'language' }).of(code) || code;
  } catch {
    return code;
  }
}

export function applyTranslations(root = document) {
  root.querySelectorAll('[data-i18n]').forEach((element) => {
    const key = element.dataset.i18n;
    if (!key) return;
    const value = t(key);
    if (value !== key) element.textContent = value;
  });
  root.querySelectorAll('[data-i18n-aria]').forEach((element) => {
    const value = t(element.dataset.i18nAria);
    if (value !== element.dataset.i18nAria) element.setAttribute('aria-label', value);
  });
  root.querySelectorAll('[data-i18n-placeholder]').forEach((element) => {
    const value = t(element.dataset.i18nPlaceholder);
    if (value !== element.dataset.i18nPlaceholder) element.setAttribute('placeholder', value);
  });
  root.querySelectorAll('[data-i18n-title]').forEach((element) => {
    const value = t(element.dataset.i18nTitle);
    if (value !== element.dataset.i18nTitle) element.setAttribute('title', value);
  });
}

function updateLangUI() {
  const label = document.querySelector('#langCurrent');
  if (label) label.textContent = LANG_LABEL[current] || current.toUpperCase();
  document.querySelectorAll('.lang-list [data-lang]').forEach((button) => {
    button.setAttribute('aria-selected', String(button.dataset.lang === current));
  });
  document.querySelectorAll('[data-lang-select]').forEach((select) => {
    if (select.value !== current) select.value = current;
  });
}

export async function setLanguage(lang, { persist = true } = {}) {
  const normalized = normalizeLang(lang);
  if (!normalized) return false;
  if (normalized === current) {
    applyTranslations();
    updateLangUI();
    return true;
  }
  try {
    dict = await fetchDict(normalized);
    if (!fallback || normalized === FALLBACK) {
      fallback = normalized === FALLBACK ? dict : await fetchDict(FALLBACK);
    }
  } catch {
    return false;
  }
  current = normalized;
  document.documentElement.lang = current;
  if (persist) {
    state.settings.lang = current;
    try { localStorage.setItem('orbit-lang', current); } catch { /* ignore */ }
    save();
  }
  applyTranslations();
  updateLangUI();
  window.dispatchEvent(new CustomEvent('orbit:lang', { detail: { lang: current } }));
  return true;
}

export function translateCardBack(card) {
  if (!card) return '';
  const base = card.custom ? card.fields?.[1] : card.back || '';
  if (current === 'pt-BR') return base || '';
  return card.translations?.[current] || base || '';
}

export function detectTextLanguage(text) {
  const sample = normalizeText(text).slice(0, 400);
  if (!sample) return 'en';
  if (/[\u0400-\u04FF]/.test(sample)) return 'uk';
  if (/[\u0600-\u06FF]/.test(sample)) return 'ar';
  if (/[\u3040-\u30FF]/.test(sample)) return 'ja';
  if (/[\u4E00-\u9FFF]/.test(sample)) return 'zh-CN';
  if (/[\uAC00-\uD7AF]/.test(sample)) return 'ko';
  if (/[\u0900-\u097F]/.test(sample)) return 'hi';
  const words = sample.split(/\s+/);
  const markers = {
    'pt-BR': ['que', 'não', 'nao', 'você', 'voce', 'para', 'com', 'uma', 'isso', 'está', 'esta', 'muito', 'como', 'mas', 'também', 'tambem'],
    en: ['the', 'and', 'you', 'that', 'with', 'this', 'have', 'for', 'not', 'are', 'was', 'what', 'but', 'from'],
    es: ['que', 'los', 'las', 'una', 'para', 'con', 'pero', 'como', 'está', 'esta', 'muy', 'porque', 'también', 'tambien'],
    fr: ['les', 'des', 'une', 'pour', 'avec', 'mais', 'vous', 'nous', 'est', 'pas', 'dans', 'très', 'tres', 'aussi'],
    de: ['der', 'die', 'das', 'und', 'nicht', 'mit', 'für', 'fur', 'ist', 'auf', 'ein', 'eine', 'auch', 'aber'],
  };
  let best = 'en';
  let bestScore = -1;
  for (const [lang, list] of Object.entries(markers)) {
    const score = words.reduce((total, word) => total + (list.includes(word) ? 1 : 0), 0);
    if (score > bestScore) {
      best = lang;
      bestScore = score;
    }
  }
  return bestScore > 0 ? best : 'en';
}
