/* Tradutor, dicionário, datasets de expressões e tooltip de seleção. */

import { $, debounce, isEditable, motionOff, copyText, clamp } from './util.js';
import { state, save } from './state.js';
import { t, tn, getLang, langName, detectTextLanguage } from './i18n.js';
import { createCard, speak } from './srs.js';
import { toast } from './ui.js';

const MAX_CHARS = 5000;
const LANGS = ['auto', 'en', 'pt-BR', 'es', 'fr', 'de', 'uk', 'it', 'ja', 'zh-CN', 'ru', 'ar', 'hi'];
const DATASETS = { phrasal: 'phrasal-verbs', idioms: 'idioms', usuk: 'us-uk' };
const dataCache = new Map();
const dictCache = new Map();

const ui = {
  tab: 'translate',
  source: 'en',
  target: defaultTarget(),
  text: '',
  output: '',
  provider: '',
  status: '',
  detected: '',
  loading: false,
  dictWord: '',
  dict: null,
  dictError: '',
  dictLoading: false,
  dictAccent: 'us',
  exprTab: 'phrasal',
  exprQuery: '',
  exprLimit: 30,
};

let builtLang = '';
let translateSeq = 0;
let dictSeq = 0;
let refs = {};
let exprRefs = {};
let tooltipText = '';

function defaultTarget() {
  const lang = getLang();
  return lang === 'en' ? 'pt-BR' : lang;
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

function iconButton(name, label, className = 'icon-btn') {
  const button = el('button', className);
  button.type = 'button';
  button.setAttribute('aria-label', label);
  button.title = label;
  button.append(icon(name));
  return button;
}

function languageOptions(select, includeAuto = true, value = 'en') {
  select.replaceChildren();
  const list = includeAuto ? LANGS : LANGS.filter((lang) => lang !== 'auto');
  for (const code of list) {
    const option = el('option');
    option.value = code;
    option.textContent = code === 'auto' ? t('translator.auto') : langName(code);
    select.append(option);
  }
  select.value = value;
}

function plainRemote(value) {
  return String(value || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function decodeEntities(value) {
  const area = document.createElement('textarea');
  area.innerHTML = String(value || '');
  return area.value;
}

function cacheKey(source, target, text) {
  return `${source}|${target}|${text}`;
}

function pruneCache() {
  const cache = state.translator.cache;
  const entries = Object.entries(cache);
  if (entries.length <= 200) return;
  entries.sort((a, b) => (b[1].at || 0) - (a[1].at || 0));
  state.translator.cache = Object.fromEntries(entries.slice(0, 200));
}

function remember(text, translation, source, target) {
  state.translator.history = [
    { text, translation, source, target, at: Date.now() },
    ...(state.translator.history || []).filter((item) => !(item.text === text && item.source === source && item.target === target)),
  ].slice(0, 30);
  save();
}

function chromeLang(code) {
  if (code === 'pt-BR') return 'pt';
  if (code === 'zh-CN') return 'zh';
  return String(code).split('-')[0];
}

async function viaChrome(text, source, target) {
  const api = globalThis.Translator;
  if (!api?.create) return null;
  const sourceLanguage = chromeLang(source);
  const targetLanguage = chromeLang(target);
  if (sourceLanguage === targetLanguage) return null;
  try {
    if (api.availability) {
      const status = await api.availability({ sourceLanguage, targetLanguage });
      if (status === 'unavailable') return null;
    }
    const translator = await api.create({ sourceLanguage, targetLanguage });
    const result = await translator.translate(text);
    return result ? { text: result, provider: 'chrome' } : null;
  } catch {
    return null;
  }
}

async function viaMyMemory(text, source, target) {
  try {
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text.slice(0, 500))}&langpair=${encodeURIComponent(source)}|${encodeURIComponent(target)}`;
    const response = await fetch(url, { signal: AbortSignal.timeout?.(12_000) });
    if (!response.ok) return null;
    const data = await response.json();
    const translated = data?.responseData?.translatedText;
    if (!translated || data?.responseStatus !== 200) return null;
    if (/MYMEMORY WARNING|QUERY LENGTH LIMIT/i.test(translated)) return null;
    return { text: decodeEntities(translated), provider: 'mymemory' };
  } catch {
    return null;
  }
}

async function viaLibre(text, source, target) {
  const endpoints = [
    'https://libretranslate.de/translate',
    'https://translate.terraprint.co/translate',
    'https://lt.vern.cc/translate',
  ];
  for (const endpoint of endpoints) {
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          q: text.slice(0, 4000),
          source: chromeLang(source),
          target: chromeLang(target),
          format: 'text',
        }),
        signal: AbortSignal.timeout?.(12_000),
      });
      if (!response.ok) continue;
      const data = await response.json();
      if (data?.translatedText) return { text: data.translatedText, provider: 'libretranslate' };
    } catch {
      /* tenta o próximo endpoint */
    }
  }
  return null;
}

function updateStatus() {
  if (!refs.status) return;
  let text = '';
  let type = '';
  if (ui.loading) {
    text = t('translator.status.translating');
    type = 'loading';
  } else if (ui.status === 'done') {
    text = t('translator.status.done', { provider: t(`translator.provider.${ui.provider}`) });
    if (ui.detected) text += ` · ${t('translator.status.auto', { lang: langName(ui.detected) })}`;
  } else if (ui.status === 'cached') {
    text = t('translator.status.cached');
  } else if (ui.status === 'offline') {
    text = t('translator.status.offline');
    type = 'error';
  } else if (ui.status === 'error') {
    text = t('translator.status.error');
    type = 'error';
  } else if (ui.status === 'same') {
    text = t('translator.status.same');
    type = 'error';
  } else if (ui.status === 'tooLong') {
    text = t('translator.status.tooLong');
    type = 'error';
  } else if (ui.status === 'empty') {
    text = t('translator.status.empty');
  }
  refs.status.textContent = text;
  refs.status.className = `tr-status${type ? ` ${type}` : ''}`;
  refs.status.hidden = !text;
  if (refs.provider) {
    refs.provider.textContent = ui.provider ? t(`translator.provider.${ui.provider}`) : '';
    refs.provider.hidden = !ui.provider;
  }
  if (refs.output) {
    const showPlaceholder = !ui.output;
    refs.output.textContent = showPlaceholder ? t('translator.outputPlaceholder') : ui.output;
    refs.output.classList.toggle('empty', showPlaceholder);
  }
  if (refs.count) refs.count.textContent = t('translator.charCount', { n: ui.text.length, max: MAX_CHARS });
  if (refs.translate) {
    refs.translate.disabled = ui.loading;
    refs.translate.classList.toggle('loading', ui.loading);
  }
  if (refs.sourceCount) refs.sourceCount.textContent = t('translator.charCount', { n: ui.text.length, max: MAX_CHARS });
}

function applyResult(result, { cached = false } = {}) {
  ui.output = result.text;
  ui.provider = result.provider;
  ui.status = cached ? 'cached' : 'done';
  ui.loading = false;
  const source = ui.source === 'auto' ? (ui.detected || detectTextLanguage(ui.text)) : ui.source;
  const key = cacheKey(source, ui.target, ui.text);
  state.translator.cache[key] = { text: result.text, provider: result.provider, at: Date.now() };
  pruneCache();
  remember(ui.text, result.text, source, ui.target);
  updateStatus();
  renderHistory();
}

async function translateNow(force = false) {
  const text = ui.text.trim();
  if (!text) {
    ui.status = 'empty';
    ui.loading = false;
    updateStatus();
    return;
  }
  if (text.length > MAX_CHARS) {
    ui.status = 'tooLong';
    updateStatus();
    return;
  }
  let source = ui.source;
  let target = ui.target;
  ui.detected = '';
  if (source === 'auto') {
    source = detectTextLanguage(text);
    ui.detected = source;
  }
  if (source === target) {
    ui.status = 'same';
    ui.loading = false;
    updateStatus();
    return;
  }
  const key = cacheKey(source, target, text);
  const cached = state.translator.cache[key];
  if (!force && cached && Date.now() - (cached.at || 0) < 30 * 86_400_000) {
    applyResult({ text: cached.text, provider: cached.provider || 'cache' }, { cached: true });
    return;
  }
  if (!navigator.onLine) {
    if (cached) {
      applyResult({ text: cached.text, provider: cached.provider || 'cache' }, { cached: true });
      ui.status = 'offline';
      updateStatus();
    } else {
      ui.status = 'offline';
      ui.loading = false;
      updateStatus();
    }
    return;
  }

  const seq = ++translateSeq;
  ui.loading = true;
  ui.status = 'translating';
  updateStatus();

  let result = await viaChrome(text, source, target);
  if (seq !== translateSeq) return;
  if (!result) result = await viaMyMemory(text, source, target);
  if (seq !== translateSeq) return;
  if (!result) result = await viaLibre(text, source, target);
  if (seq !== translateSeq) return;

  if (!result) {
    ui.loading = false;
    ui.status = 'error';
    updateStatus();
    return;
  }
  applyResult(result);
}

const debouncedTranslate = debounce(() => translateNow(), 400);

function renderHistory() {
  const host = refs.history;
  if (!host) return;
  host.replaceChildren();
  const history = state.translator.history || [];
  if (!history.length) {
    host.append(el('p', 'muted', t('translator.history.empty')));
    return;
  }
  history.forEach((item) => {
    const button = el('button', 'history-item');
    button.type = 'button';
    button.title = t('translator.history.reuse');
    const from = el('b', '', item.text.replace(/\s+/g, ' ').slice(0, 48));
    const to = el('span', '', item.translation.replace(/\s+/g, ' ').slice(0, 64));
    button.append(from, to);
    button.addEventListener('click', () => {
      ui.text = item.text;
      ui.source = item.source;
      ui.target = item.target;
      ui.output = item.translation;
      ui.provider = 'cache';
      ui.status = 'cached';
      ui.tab = 'translate';
      renderTranslator();
      translateNow(true);
    });
    host.append(button);
  });
}

function buildTranslate(host) {
  const bar = el('div', 'translator-bar panel');
  const fromLabel = el('label', 'tr-lang');
  fromLabel.append(el('span', '', t('translator.from')));
  const sourceSelect = el('select');
  sourceSelect.id = 'trSourceLang';
  sourceSelect.dataset.lenisPrevent = '';
  languageOptions(sourceSelect, true, ui.source);
  fromLabel.append(sourceSelect);

  const swap = el('button', 'swap-btn');
  swap.type = 'button';
  swap.setAttribute('aria-label', t('a11y.swapLanguages'));
  swap.title = t('translator.swap');
  swap.append(icon('swap'));
  swap.addEventListener('click', () => {
    const previous = ui.source === 'auto' ? (ui.detected || 'en') : ui.source;
    ui.source = ui.target;
    ui.target = previous;
    ui.output = '';
    ui.provider = '';
    ui.status = '';
    renderTranslator();
    translateNow(true);
  });

  const toLabel = el('label', 'tr-lang');
  toLabel.append(el('span', '', t('translator.to')));
  const targetSelect = el('select');
  targetSelect.id = 'trTargetLang';
  targetSelect.dataset.lenisPrevent = '';
  languageOptions(targetSelect, false, ui.target);
  toLabel.append(targetSelect);

  const translate = el('button', 'primary compact tr-go');
  translate.type = 'button';
  translate.append(icon('translate'), el('span', '', t('translator.translate')));
  translate.addEventListener('click', () => {
    debouncedTranslate.cancel();
    translateNow(true);
  });

  bar.append(fromLabel, swap, toLabel, translate);
  host.append(bar);

  const grid = el('div', 'translator-grid');
  const sourcePanel = el('div', 'panel translator-panel');
  const sourceHead = el('div', 'panel-label');
  sourceHead.append(el('span', '', t('translator.from')), el('span', '', ''));
  sourceHead.lastElementChild.id = 'trSourceCount';
  const textarea = el('textarea', 'tr-textarea');
  textarea.id = 'trSource';
  textarea.maxLength = MAX_CHARS;
  textarea.placeholder = t('translator.placeholder');
  textarea.dataset.lenisPrevent = '';
  textarea.value = ui.text;
  textarea.setAttribute('aria-label', t('translator.placeholder'));
  const sourceActions = el('div', 'tr-actions');
  const clear = iconButton('close', t('a11y.clearText'), 'icon-btn text');
  clear.append(el('span', '', t('translator.clear')));
  clear.addEventListener('click', () => {
    ui.text = '';
    ui.output = '';
    ui.provider = '';
    ui.status = '';
    ui.loading = false;
    textarea.value = '';
    updateStatus();
    textarea.focus();
  });
  const listenSource = iconButton('volume', t('a11y.listenTranslation'), 'icon-btn text');
  listenSource.append(el('span', '', t('common.listen')));
  listenSource.addEventListener('click', () => {
    const lang = ui.source === 'auto' ? detectTextLanguage(ui.text) : ui.source;
    if (ui.text) speak(ui.text, { lang: speechLang(lang) });
  });
  sourceActions.append(clear, listenSource);
  sourcePanel.append(sourceHead, textarea, sourceActions);

  const outputPanel = el('div', 'panel translator-panel');
  const outputHead = el('div', 'panel-label');
  const outputTitle = el('span', '', t('translator.to'));
  const provider = el('span', 'provider-badge');
  provider.hidden = true;
  outputHead.append(outputTitle, provider);
  const output = el('div', 'tr-output empty');
  output.id = 'trOutput';
  output.setAttribute('aria-live', 'polite');
  output.textContent = ui.output || t('translator.outputPlaceholder');
  const outputActions = el('div', 'tr-actions');
  const copy = iconButton('copy', t('a11y.copyTranslation'), 'icon-btn text');
  copy.append(el('span', '', t('translator.copy')));
  copy.addEventListener('click', async () => {
    if (!ui.output) return;
    const ok = await copyText(ui.output);
    toast(ok ? t('toast.copied') : t('toast.copyError'));
  });
  const listenOutput = iconButton('volume', t('a11y.listenTranslation'), 'icon-btn text');
  listenOutput.append(el('span', '', t('translator.listen')));
  listenOutput.addEventListener('click', () => {
    if (ui.output) speak(ui.output, { lang: speechLang(ui.target) });
  });
  outputActions.append(copy, listenOutput);
  outputPanel.append(outputHead, output, outputActions);

  grid.append(sourcePanel, outputPanel);

  const status = el('p', 'tr-status');
  status.id = 'trStatus';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');

  const privacy = el('div', 'privacy-note');
  privacy.append(icon('info'), el('span', '', t('translator.privacy')));

  const historyPanel = el('div', 'panel box translator-history');
  const historyHead = el('div', 'panel-label');
  historyHead.append(el('span', '', t('translator.history')));
  const clearHistory = el('button', 'text-link');
  clearHistory.type = 'button';
  clearHistory.textContent = t('translator.history.clear');
  clearHistory.addEventListener('click', () => {
    state.translator.history = [];
    save();
    renderHistory();
  });
  historyHead.append(clearHistory);
  const historyList = el('div', 'history-list');
  historyList.id = 'trHistory';
  historyList.dataset.lenisPrevent = '';
  historyPanel.append(historyHead, historyList);

  host.append(grid, status, privacy, historyPanel);

  refs = { sourceSelect, targetSelect, translate, textarea, output, provider, status, history: historyList, count: sourceHead.lastElementChild, sourceCount: sourceHead.lastElementChild };
  sourceSelect.addEventListener('change', () => {
    ui.source = sourceSelect.value;
    ui.output = '';
    ui.provider = '';
    ui.status = '';
    translateNow(true);
  });
  targetSelect.addEventListener('change', () => {
    ui.target = targetSelect.value;
    ui.output = '';
    ui.provider = '';
    ui.status = '';
    translateNow(true);
  });
  textarea.addEventListener('input', () => {
    ui.text = textarea.value;
    updateStatus();
    debouncedTranslate();
  });
  textarea.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      debouncedTranslate.cancel();
      translateNow(true);
    }
  });
  renderHistory();
  updateStatus();
}

function speechLang(code) {
  const map = {
    'pt-BR': 'pt-BR', en: 'en-US', es: 'es-ES', fr: 'fr-FR', de: 'de-DE', uk: 'uk-UA',
    it: 'it-IT', ja: 'ja-JP', 'zh-CN': 'zh-CN', ru: 'ru-RU', ar: 'ar-SA', hi: 'hi-IN',
  };
  return map[code] || code;
}

function buildDictionary(host) {
  const panel = el('div', 'panel box dictionary');
  const form = el('form', 'dict-search');
  form.setAttribute('role', 'search');
  const input = el('input');
  input.type = 'search';
  input.id = 'dictSearch';
  input.placeholder = t('translator.dict.placeholder');
  input.setAttribute('aria-label', t('a11y.dictSearch'));
  input.value = ui.dictWord;
  input.dataset.lenisPrevent = '';
  const submit = el('button', 'primary compact');
  submit.type = 'submit';
  submit.append(icon('search'), el('span', '', t('translator.dict.search')));
  form.append(input, submit);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    lookupWord(input.value);
  });
  const result = el('div', 'dict-result');
  result.id = 'dictResult';
  panel.append(form, result);
  host.append(panel);
  renderDictionary();
  if (!ui.dictWord) window.setTimeout(() => input.focus({ preventScroll: true }), 80);
}

function renderDictionary() {
  const host = $('#dictResult');
  if (!host) return;
  host.replaceChildren();
  if (ui.dictLoading) {
    host.append(el('p', 'muted dict-empty', t('translator.dict.loading')));
    return;
  }
  if (ui.dictError) {
    const error = el('div', 'dict-empty');
    error.append(el('p', 'muted', t('translator.dict.error')));
    const retry = el('button', 'secondary compact');
    retry.type = 'button';
    retry.textContent = t('common.retry');
    retry.addEventListener('click', () => lookupWord(ui.dictWord));
    error.append(retry);
    host.append(error);
    return;
  }
  if (!ui.dict) {
    host.append(el('p', 'muted dict-empty', t('translator.dict.empty')));
    return;
  }
  const dict = ui.dict;
  const head = el('div', 'dict-head');
  const word = el('div', 'dict-word');
  word.append(el('h2', '', dict.word));
  const accent = el('div', 'dict-tabs');
  for (const value of ['us', 'uk']) {
    const button = el('button', `dict-accent${ui.dictAccent === value ? ' active' : ''}`);
    button.type = 'button';
    button.textContent = t(`translator.dict.${value}`);
    button.setAttribute('aria-pressed', String(ui.dictAccent === value));
    button.addEventListener('click', () => {
      ui.dictAccent = value;
      renderDictionary();
    });
    accent.append(button);
  }
  const phonetic = el('span', 'dict-phonetic', (ui.dictAccent === 'us' ? dict.usIPA : dict.ukIPA) || dict.phonetic || '');
  word.append(phonetic, accent);
  const audioButton = iconButton('volume', t('a11y.audio'));
  audioButton.addEventListener('click', () => playDictAudio());
  head.append(word, audioButton);
  host.append(head);

  if (dict.source) {
    host.append(el('p', 'dict-source', t('translator.dict.source')));
  }

  for (const meaning of dict.meanings) {
    const entry = el('div', 'dict-entry');
    entry.append(el('h4', '', meaning.pos || ''));
    const list = el('ol');
    for (const definition of meaning.definitions) {
      const item = el('li');
      item.append(el('span', '', definition.definition));
      if (definition.example) item.append(el('em', '', ` — ${definition.example}`));
      list.append(item);
    }
    entry.append(list);
    host.append(entry);
  }

  if (dict.synonyms.length) {
    const syn = el('div', 'dict-syn');
    syn.append(el('b', 'dict-syn-title', t('translator.dict.synonyms')));
    dict.synonyms.slice(0, 12).forEach((synonym) => {
      const button = el('button', '', synonym);
      button.type = 'button';
      button.addEventListener('click', () => {
        const input = $('#dictSearch');
        if (input) input.value = synonym;
        lookupWord(synonym);
      });
      syn.append(button);
    });
    host.append(syn);
  }

  const actions = el('div', 'dict-actions');
  const add = el('button', 'primary compact');
  add.type = 'button';
  add.append(icon('plus'), el('span', '', t('translator.dict.addCard')));
  add.addEventListener('click', () => {
    const first = dict.meanings[0]?.definitions?.[0];
    if (!first) return;
    const result = createCard({
      front: dict.word,
      back: first.definition,
      example: first.example || '',
      tags: 'dictionary',
    });
    toast(result.ok ? t('translator.dict.added') : t('cards.library.duplicate'));
  });
  const translateWord = el('button', 'secondary compact');
  translateWord.type = 'button';
  translateWord.textContent = t('translator.translate');
  translateWord.addEventListener('click', () => {
    ui.tab = 'translate';
    ui.text = dict.word;
    ui.source = 'en';
    ui.target = defaultTarget();
    ui.output = '';
    ui.provider = '';
    ui.status = '';
    renderTranslator();
    translateNow(true);
  });
  actions.append(add, translateWord);
  host.append(actions);
}

function playDictAudio() {
  const dict = ui.dict;
  if (!dict) return;
  const audioUrl = ui.dictAccent === 'us' ? dict.usAudio : dict.ukAudio;
  if (audioUrl) {
    const audio = new Audio(audioUrl);
    audio.play().catch(() => speak(dict.word, { lang: ui.dictAccent === 'us' ? 'en-US' : 'en-GB' }));
    return;
  }
  speak(dict.word, { lang: ui.dictAccent === 'us' ? 'en-US' : 'en-GB' });
}

async function lookupWord(raw) {
  const word = String(raw || '').trim().toLowerCase();
  if (!word) return;
  if (!/^[a-z][a-z' -]{0,60}$/i.test(word)) {
    ui.dictWord = word;
    ui.dict = null;
    ui.dictError = 'notfound';
    renderDictionary();
    return;
  }
  ui.dictWord = word;
  if (dictCache.has(word)) {
    ui.dict = dictCache.get(word);
    ui.dictError = '';
    ui.dictLoading = false;
    renderDictionary();
    return;
  }
  const seq = ++dictSeq;
  ui.dictLoading = true;
  ui.dictError = '';
  ui.dict = null;
  renderDictionary();
  let data = null;
  try {
    const response = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`, {
      signal: AbortSignal.timeout?.(12_000),
    });
    if (response.ok) data = await response.json();
  } catch {
    data = null;
  }
  if (seq !== dictSeq) return;

  let synonyms = [];
  try {
    const synResponse = await fetch(`https://api.datamuse.com/words?rel_syn=${encodeURIComponent(word)}&max=10`, {
      signal: AbortSignal.timeout?.(8_000),
    });
    if (synResponse.ok) {
      const synData = await synResponse.json();
      synonyms = synData.map((item) => item.word).filter(Boolean);
    }
  } catch {
    /* sinônimos são opcionais */
  }
  if (seq !== dictSeq) return;

  if (data) {
    ui.dict = parseDictionary(data, word, synonyms);
    ui.dictLoading = false;
    dictCache.set(word, ui.dict);
    renderDictionary();
    return;
  }

  try {
    const response = await fetch(`https://en.wiktionary.org/api/rest_v1/page/definition/${encodeURIComponent(word)}`, {
      signal: AbortSignal.timeout?.(12_000),
    });
    if (response.ok) {
      const wiktionary = await response.json();
      const entries = wiktionary?.en || [];
      const meanings = entries.map((entry) => ({
        pos: entry.partOfSpeech || '',
        definitions: (entry.definitions || []).slice(0, 4).map((definition) => ({
          definition: plainRemote(definition.definition),
          example: '',
        })),
      })).filter((meaning) => meaning.definitions.length);
      if (meanings.length) {
        ui.dict = { word, phonetic: '', usIPA: '', ukIPA: '', usAudio: '', ukAudio: '', meanings, synonyms, source: 'wiktionary' };
        ui.dictLoading = false;
        dictCache.set(word, ui.dict);
        renderDictionary();
        return;
      }
    }
  } catch {
    /* sem fallback */
  }
  if (seq !== dictSeq) return;
  ui.dictLoading = false;
  ui.dictError = 'notfound';
  renderDictionary();
}

function parseDictionary(data, word, extraSynonyms) {
  const entries = Array.isArray(data) ? data : [];
  const phonetics = entries.flatMap((entry) => entry.phonetics || []);
  const findAudio = (accent) => phonetics.find((item) => (
    item.audio && (item.audio.includes(`-${accent}.`) || item.audio.includes(`_${accent}_`) || item.audio.includes(`${accent}.mp3`))
  ))?.audio || '';
  const findIPA = (accent) => phonetics.find((item) => (
    item.text && item.audio && (item.audio.includes(`-${accent}.`) || item.audio.includes(`_${accent}_`))
  ))?.text || '';
  const usIPA = findIPA('us') || entries[0]?.phonetic || '';
  const ukIPA = findIPA('uk');
  const meanings = [];
  const synonyms = new Set(extraSynonyms);
  for (const entry of entries) {
    for (const meaning of entry.meanings || []) {
      meanings.push({
        pos: meaning.partOfSpeech || '',
        definitions: (meaning.definitions || []).slice(0, 4).map((definition) => ({
          definition: plainRemote(definition.definition),
          example: plainRemote(definition.example || ''),
        })),
      });
      (meaning.synonyms || []).forEach((synonym) => synonyms.add(synonym));
    }
  }
  return {
    word,
    phonetic: entries[0]?.phonetic || '',
    usIPA,
    ukIPA,
    usAudio: findAudio('us'),
    ukAudio: findAudio('uk'),
    meanings: meanings.filter((meaning) => meaning.definitions.length),
    synonyms: [...synonyms].filter(Boolean).slice(0, 14),
    source: 'freedictionary',
  };
}

async function loadDataset(tab) {
  const name = DATASETS[tab];
  if (!name) return [];
  if (dataCache.has(name)) return dataCache.get(name);
  const response = await fetch(`data/${name}.json`);
  if (!response.ok) throw new Error('dataset');
  const data = await response.json();
  dataCache.set(name, data);
  return data;
}

function buildExpressions(host) {
  const panel = el('div', 'panel box expressions');
  const tabs = el('div', 'expr-tabs');
  for (const [key, label] of [['phrasal', 'translator.datasets.phrasal'], ['idioms', 'translator.datasets.idioms'], ['usuk', 'translator.datasets.usuk']]) {
    const button = el('button', `expr-tab${ui.exprTab === key ? ' active' : ''}`);
    button.type = 'button';
    button.textContent = t(label);
    button.setAttribute('aria-pressed', String(ui.exprTab === key));
    button.addEventListener('click', () => {
      ui.exprTab = key;
      ui.exprLimit = 30;
      ui.exprQuery = '';
      buildExpressions(host.parentElement ? host : host);
      renderTranslator();
    });
    tabs.append(button);
  }
  const search = el('label', 'search-field expr-search');
  search.append(icon('search'));
  const input = el('input');
  input.type = 'search';
  input.placeholder = t('translator.datasets.searchPlaceholder');
  input.setAttribute('aria-label', t('translator.datasets.searchPlaceholder'));
  input.value = ui.exprQuery;
  input.dataset.lenisPrevent = '';
  search.append(input);
  const meta = el('div', 'library-meta');
  const count = el('span');
  count.id = 'exprCount';
  meta.append(count);
  const list = el('div', 'expression-list');
  list.id = 'expressionList';
  const more = el('button', 'secondary library-more');
  more.type = 'button';
  more.textContent = t('translator.datasets.showMore');
  more.addEventListener('click', () => {
    ui.exprLimit += 30;
    renderExpressionList();
  });
  panel.append(tabs, search, meta, list, more);
  host.append(panel);
  exprRefs = { list, count, more, input };
  input.addEventListener('input', debounce(() => {
    ui.exprQuery = input.value;
    ui.exprLimit = 30;
    renderExpressionList();
  }, 180));
  renderExpressionList();
}

async function renderExpressionList() {
  if (!exprRefs.list) return;
  exprRefs.list.replaceChildren();
  exprRefs.list.append(el('p', 'muted', t('common.loading')));
  let data;
  try {
    data = await loadDataset(ui.exprTab);
  } catch {
    exprRefs.list.replaceChildren(el('p', 'muted', t('translator.datasets.empty')));
    return;
  }
  const query = ui.exprQuery.trim().toLowerCase();
  const filtered = data.filter((item) => {
    if (!query) return true;
    return [item.term, item.def_en, item.pt, item.us, item.uk, item.note].filter(Boolean).join(' ').toLowerCase().includes(query);
  });
  if (exprRefs.count) exprRefs.count.textContent = t('translator.datasets.count', { n: filtered.length });
  exprRefs.list.replaceChildren();
  if (!filtered.length) {
    exprRefs.list.append(el('p', 'muted', t('translator.datasets.empty')));
    if (exprRefs.more) exprRefs.more.hidden = true;
    return;
  }
  filtered.slice(0, ui.exprLimit).forEach((item) => {
    exprRefs.list.append(expressionCard(item));
  });
  if (exprRefs.more) exprRefs.more.hidden = filtered.length <= ui.exprLimit;
}

function expressionCard(item) {
  const card = el('div', 'expression-card');
  const head = el('div', 'expression-head');
  if (ui.exprTab === 'usuk') {
    head.append(el('b', '', `${item.us} / ${item.uk}`));
    head.append(el('span', 'pill', t(`translator.datasets.type.${item.type}`)));
  } else {
    head.append(el('b', '', item.term));
    if (item.level) head.append(el('span', 'pill alt', item.level));
  }
  const add = iconButton('plus', t('translator.dict.addCard'), 'icon-btn');
  add.addEventListener('click', () => {
    const front = ui.exprTab === 'usuk' ? `${item.us} / ${item.uk}` : item.term;
    const back = ui.exprTab === 'usuk'
      ? `${t('translator.datasets.type.' + item.type)}: ${item.us} — ${item.uk}`
      : `${item.def_en} — ${item.pt}`;
    const result = createCard({
      front,
      back,
      example: item.example || '',
      tags: `${ui.exprTab}${item.level ? `, ${item.level}` : ''}`,
    });
    toast(result.ok ? t('translator.dict.added') : t('cards.library.duplicate'));
  });
  head.append(add);
  card.append(head);

  if (ui.exprTab === 'usuk') {
    const grid = el('div', 'usuk-grid');
    const us = el('div');
    us.append(el('small', '', t('translator.dict.us')), el('span', '', item.us));
    if (item.usIPA) us.append(el('em', '', item.usIPA));
    const uk = el('div');
    uk.append(el('small', '', t('translator.dict.uk')), el('span', '', item.uk));
    if (item.ukIPA) uk.append(el('em', '', item.ukIPA));
    grid.append(us, uk);
    card.append(grid);
    if (item.note) card.append(el('p', 'expression-note', item.note));
  } else {
    card.append(el('p', 'expression-def', item.def_en));
    card.append(el('p', 'expression-pt', item.pt));
    if (item.example) card.append(el('p', 'expression-example', `“${item.example}”`));
    if (item.note) card.append(el('p', 'expression-note', item.note));
  }
  return card;
}

export function renderTranslator() {
  const root = $('#translator');
  if (!root) return;
  const lang = getLang();
  if (builtLang !== lang) builtLang = lang;
  root.replaceChildren();
  const shell = el('div', 'translator-shell');
  const tabs = el('div', 'translator-tabs');
  for (const [key, label] of [['translate', 'translator.tab.translate'], ['dictionary', 'translator.tab.dictionary'], ['expressions', 'translator.tab.expressions']]) {
    const button = el('button', `translator-tab${ui.tab === key ? ' active' : ''}`);
    button.type = 'button';
    button.textContent = t(label);
    button.setAttribute('aria-pressed', String(ui.tab === key));
    button.addEventListener('click', () => {
      ui.tab = key;
      renderTranslator();
    });
    tabs.append(button);
  }
  const host = el('div', 'translator-host');
  shell.append(tabs, host);
  root.append(shell);
  if (ui.tab === 'dictionary') buildDictionary(host);
  else if (ui.tab === 'expressions') buildExpressions(host);
  else buildTranslate(host);
}

export function translateSelection(text) {
  ui.tab = 'translate';
  ui.text = String(text || '').slice(0, MAX_CHARS);
  ui.source = 'auto';
  ui.target = defaultTarget();
  ui.output = '';
  ui.provider = '';
  ui.status = '';
  ui.detected = '';
  renderTranslator();
  window.orbitScroll?.to('tradutor');
  window.setTimeout(() => translateNow(true), motionOff() ? 80 : 900);
}

function hideTooltip() {
  const tooltip = $('#selectionTooltip');
  if (tooltip) tooltip.hidden = true;
}

function showTooltip(text, rect) {
  const tooltip = $('#selectionTooltip');
  if (!tooltip) return;
  tooltipText = text;
  tooltip.textContent = t('translator.selection');
  tooltip.hidden = false;
  const width = tooltip.offsetWidth || 80;
  const height = tooltip.offsetHeight || 32;
  const left = clamp(rect.left + rect.width / 2 - width / 2, 8, window.innerWidth - width - 8);
  const top = clamp(rect.top - height - 10, 8, window.innerHeight - height - 8);
  tooltip.style.left = `${left}px`;
  tooltip.style.top = `${top}px`;
}

function initSelectionTooltip() {
  const tooltip = $('#selectionTooltip');
  if (!tooltip) return;
  tooltip.addEventListener('click', () => {
    if (tooltipText) translateSelection(tooltipText);
    hideTooltip();
  });
  const update = () => {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed) {
      hideTooltip();
      return;
    }
    const text = selection.toString().trim();
    if (text.length < 2 || text.length > 500) {
      hideTooltip();
      return;
    }
    const anchor = selection.anchorNode?.parentElement;
    if (anchor && (anchor.closest('input, textarea, [contenteditable="true"], #selectionTooltip'))) {
      hideTooltip();
      return;
    }
    const range = selection.getRangeAt(0);
    const rect = range.getBoundingClientRect();
    if (!rect.width && !rect.height) return;
    showTooltip(text, rect);
  };
  document.addEventListener('mouseup', () => window.setTimeout(update, 10));
  document.addEventListener('touchend', () => window.setTimeout(update, 30));
  document.addEventListener('mousedown', (event) => {
    if (!event.target.closest('#selectionTooltip')) hideTooltip();
  });
  document.addEventListener('scroll', hideTooltip, true);
  document.addEventListener('selectionchange', debounce(() => {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed) hideTooltip();
  }, 180));
  window.addEventListener('orbit:lang', () => {
    if (!tooltip.hidden) tooltip.textContent = t('translator.selection');
  });
}

export function initTranslator() {
  renderTranslator();
  initSelectionTooltip();
  window.addEventListener('orbit:lang', renderTranslator);
  window.addEventListener('orbit:refresh', renderTranslator);
  window.addEventListener('orbit:section', (event) => {
    if (event.detail.id === 'tradutor') renderTranslator();
  });
  window.addEventListener('online', () => {
    if (ui.status === 'offline') translateNow(true);
  });
}
