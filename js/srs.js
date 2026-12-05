/* Repetição espaçada inspirada no SM-2, CRUD de cards e conteúdo dos cartões. */

import { CARDS } from './cards-data.js';
import { state, save, addStudy } from './state.js';
import { todayKey, esc, normalizeText, stripHtml } from './util.js';
import { t, getLang } from './i18n.js';

export const MIN = 60_000;
export const DAY = 86_400_000;
export const MAX_NEW = 10;

export function allCards() {
  return [...CARDS, ...(Array.isArray(state.custom) ? state.custom : [])];
}

export function findCard(id) {
  return allCards().find((card) => card.id === id) || null;
}

export function dueCards() {
  const now = Date.now();
  return allCards()
    .filter((card) => state.srs[card.id] && Number(state.srs[card.id].due) <= now)
    .sort((a, b) => state.srs[a.id].due - state.srs[b.id].due);
}

export function newCards() {
  return allCards().filter((card) => !state.srs[card.id]);
}

export function availableNew() {
  return Math.max(0, MAX_NEW - (Number(state.newDays[todayKey()]) || 0));
}

export function availableCount() {
  return dueCards().length + Math.min(newCards().length, availableNew());
}

export function nextCard() {
  return dueCards()[0] || (availableNew() > 0 ? newCards()[0] : null);
}

export function schedule(old, grade, now = Date.now()) {
  const s = old ? { ...old } : { phase: 'learning', step: 0, ease: 2.5, interval: 0, reps: 0, lapses: 0 };
  s.ease = Number.isFinite(s.ease) ? s.ease : 2.5;
  s.interval = Number.isFinite(s.interval) ? s.interval : 0;

  if (s.phase === 'learning') {
    if (grade === 'again') {
      s.step = 0;
      s.due = now + MIN;
    } else if (grade === 'hard') {
      s.due = now + 6 * MIN;
    } else if (grade === 'good' && (s.step || 0) < 1) {
      s.step = 1;
      s.due = now + 10 * MIN;
    } else {
      s.phase = 'review';
      s.interval = grade === 'easy' ? 4 : 1;
      s.due = now + s.interval * DAY;
      s.reps += 1;
    }
  } else if (grade === 'again') {
    s.phase = 'learning';
    s.step = 0;
    s.lapses = (s.lapses || 0) + 1;
    s.ease = Math.max(1.3, s.ease - 0.2);
    s.due = now + MIN;
  } else {
    if (grade === 'hard') {
      s.ease = Math.max(1.3, s.ease - 0.15);
      s.interval = Math.max(1, Math.ceil(s.interval * 1.2));
    } else if (grade === 'good') {
      s.interval = Math.max(s.interval + 1, Math.round(s.interval * s.ease));
    } else {
      s.ease = Math.min(3, s.ease + 0.15);
      s.interval = Math.max(s.interval + 1, Math.round(s.interval * s.ease * 1.3));
    }
    s.due = now + s.interval * DAY;
    s.reps = (s.reps || 0) + 1;
  }
  s.lastGrade = grade;
  s.lastReviewed = now;
  return s;
}

export function rateCard(card, grade) {
  const isNew = !state.srs[card.id];
  state.srs[card.id] = schedule(state.srs[card.id], grade);
  if (isNew) state.newDays[todayKey()] = (Number(state.newDays[todayKey()]) || 0) + 1;
  const result = addStudy({ cards: 1 });
  window.dispatchEvent(new CustomEvent('orbit:review', { detail: { card, grade, ...result } }));
  return result;
}

export function cardStatus(card) {
  const record = state.srs[card.id];
  if (!record) return 'new';
  if (record.phase === 'learning') return 'learning';
  if ((record.interval || 0) >= 21) return 'mastered';
  return 'review';
}

export function stats() {
  const cards = allCards();
  let learning = 0;
  let mastered = 0;
  for (const card of cards) {
    const status = cardStatus(card);
    if (status === 'learning') learning += 1;
    if (status === 'mastered') mastered += 1;
  }
  return {
    total: cards.length,
    due: dueCards().length,
    newAvailable: Math.min(newCards().length, availableNew()),
    learning,
    mastered,
    available: availableCount(),
  };
}

export function intervalText(record, now = Date.now()) {
  if (!record?.due) return '';
  const minutes = Math.max(1, Math.round((record.due - now) / MIN));
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 1440) return `${Math.round(minutes / 60)} h`;
  return `${Math.round(minutes / 1440)} d`;
}

export function cloze(text, reveal) {
  return esc(text).replace(/\{\{c\d+::(.*?)(?:::.*?)?\}\}/g, (match, word) => (
    reveal ? `<span class="cloze-answer">${word}</span>` : '<span class="cloze-answer cloze-hidden">[ … ]</span>'
  ));
}

function rich(text) {
  return esc(text)
    .replace(/&lt;br\s*\/?&gt;/gi, '<br>')
    .replace(/&lt;(\/?b)&gt;/gi, '<$1>');
}

function paragraph(text) {
  return esc(text).replace(/\n/g, '<br>');
}

export function cardFront(card) {
  const f = card.fields || [];
  switch (card.type) {
    case 'chunks': return `<p class="card-term">${esc(f[0])}</p>`;
    case 'cloze': return `<p class="card-term">${cloze(f[0], false)}</p>`;
    case 'contrast': return `<p class="card-term">${esc(f[0])}</p><p class="muted">${rich(f[1])}</p>`;
    case 'production': return `<p class="card-term">${esc(f[0])}</p>${f[1] ? `<p class="muted">${esc(f[1])}</p>` : ''}`;
    case 'listening': return `<p class="card-term">${esc(f[0])}</p><p class="muted">${esc(f[1])}</p>`;
    default: return `<p class="card-term">${paragraph(f[0])}</p>`;
  }
}

export function cardBack(card, lang = getLang()) {
  const f = card.fields || [];
  switch (card.type) {
    case 'chunks':
      return `<p>${esc(f[1])}</p><p class="card-example">“${esc(f[2])}”</p>${f[3] ? `<p class="card-example">“${esc(f[3])}”</p>` : ''}${f[4] ? `<div class="card-note">${esc(f[4])}</div>` : ''}`;
    case 'cloze':
      return `<p>${cloze(f[0], true)}</p>${f[1] ? `<div class="card-note">${esc(f[1])}</div>` : ''}`;
    case 'contrast':
      return `<p>${rich(f[2])}</p>`;
    case 'production':
      return `<p>${esc(f[2])}</p>${f[3] ? `<p class="card-example">${esc(f[3])}</p>` : ''}`;
    case 'listening':
      return `<p>${esc(f[2])}</p><p class="card-example">${esc(f[3])}</p>${f[4] ? `<div class="card-note">${esc(f[4])}</div>` : ''}`;
    default: {
      const base = f[1] || '';
      const translated = lang !== 'pt-BR' ? card.translations?.[lang] : '';
      return `<p>${paragraph(translated || base)}</p>${f[2] ? `<p class="card-example">${paragraph(f[2])}</p>` : ''}`;
    }
  }
}

export function cardAudio(card) {
  const f = card.fields || [];
  if (card.type === 'chunks') return f[0] || '';
  if (card.type === 'cloze') return f[2] || f[0] || '';
  if (card.type === 'production') return f[2] || '';
  if (card.type === 'listening') return f[3] || f[0] || '';
  if (card.type === 'custom') return f[0] || '';
  return '';
}

export function cardTags(card) {
  if (card.type === 'custom') {
    return String(card.fields?.[3] || '').split(',').map((tag) => tag.trim()).filter(Boolean);
  }
  return [t(`cards.type.${card.type}`), t('cards.review.unit', { n: card.unit })];
}

export function cardSearchText(card) {
  const f = card.fields || [];
  return normalizeText([f[0], f[1], f[2], f[3], f[4], card.id].filter(Boolean).join(' '));
}

export function typeLabel(card) {
  return t(`cards.type.${card.type}`) || card.type;
}

export function createCard({ front, back, example = '', tags = '', translations = null }, { silent = false } = {}) {
  const cleanFront = String(front || '').trim().slice(0, 500);
  const cleanBack = String(back || '').trim().slice(0, 2000);
  if (!cleanFront || !cleanBack) return { ok: false, error: 'required' };
  const duplicate = allCards().some((card) => normalizeText(card.fields?.[0]) === normalizeText(cleanFront));
  if (duplicate) return { ok: false, error: 'duplicate' };
  const card = {
    id: `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    unit: 0,
    type: 'custom',
    custom: true,
    fields: [cleanFront, cleanBack, String(example || '').trim().slice(0, 2000), String(tags || '').trim().slice(0, 500)],
    translations: translations && typeof translations === 'object' ? { ...translations } : {},
  };
  state.custom.push(card);
  if (!silent) {
    save();
    window.dispatchEvent(new CustomEvent('orbit:cards', { detail: { action: 'create', card } }));
  }
  return { ok: true, card };
}

export function updateCard(id, { front, back, example, tags, translations = null }) {
  const card = state.custom.find((item) => item.id === id);
  if (!card) return { ok: false, error: 'missing' };
  const cleanFront = String(front ?? card.fields[0]).trim().slice(0, 500);
  const cleanBack = String(back ?? card.fields[1]).trim().slice(0, 2000);
  if (!cleanFront || !cleanBack) return { ok: false, error: 'required' };
  const duplicate = allCards().some((item) => item.id !== id && normalizeText(item.fields?.[0]) === normalizeText(cleanFront));
  if (duplicate) return { ok: false, error: 'duplicate' };
  card.fields = [
    cleanFront,
    cleanBack,
    String(example ?? card.fields[2] ?? '').trim().slice(0, 2000),
    String(tags ?? card.fields[3] ?? '').trim().slice(0, 500),
  ];
  if (translations && typeof translations === 'object') {
    card.translations = { ...(card.translations || {}), ...translations };
  }
  save();
  window.dispatchEvent(new CustomEvent('orbit:cards', { detail: { action: 'update', card } }));
  return { ok: true, card };
}

export function deleteCard(id) {
  const index = state.custom.findIndex((card) => card.id === id);
  if (index === -1) return false;
  state.custom.splice(index, 1);
  delete state.srs[id];
  save();
  window.dispatchEvent(new CustomEvent('orbit:cards', { detail: { action: 'delete', id } }));
  return true;
}

export function importCards(rows) {
  let imported = 0;
  for (const row of rows) {
    const result = createCard(row, { silent: true });
    if (result.ok) imported += 1;
  }
  if (imported) {
    save();
    window.dispatchEvent(new CustomEvent('orbit:cards', { detail: { action: 'import', count: imported } }));
  }
  return imported;
}

export function exportCards() {
  const header = ['front', 'back', 'example', 'tags'].join('\t');
  const lines = allCards().map((card) => {
    const f = card.fields || [];
    if (card.type === 'custom') return [f[0], f[1], f[2], f[3]].map(cleanCell).join('\t');
    const front = stripHtml(cardFront(card));
    const back = stripHtml(cardBack(card, 'en'));
    const example = card.type === 'chunks' ? f[2] : card.type === 'listening' ? f[3] : '';
    const tags = `${t('cards.review.unit', { n: card.unit })} ${typeLabel(card)}`;
    return [front, back, example, tags].map(cleanCell).join('\t');
  });
  return [header, ...lines].join('\n');
}

function cleanCell(value) {
  return String(value ?? '').replace(/\t/g, ' ').replace(/\r?\n/g, ' ').trim();
}

export function parseTsv(text) {
  const lines = String(text || '').split(/\r?\n/).filter((line) => line.trim());
  if (!lines.length) return [];
  const rows = [];
  const start = /^front\t/i.test(lines[0]) ? 1 : 0;
  for (let i = start; i < lines.length; i += 1) {
    const cells = lines[i].split('\t');
    if (cells.length < 2) continue;
    const [front, back, example = '', tags = ''] = cells;
    if (!front.trim() || !back.trim()) continue;
    rows.push({ front: front.trim(), back: back.trim(), example: example.trim(), tags: tags.trim() });
  }
  return rows;
}

let voicesBound = false;
export function speak(text, { lang = 'en-US', rate = 0.9 } = {}) {
  if (!text || !('speechSynthesis' in window)) return false;
  const synth = window.speechSynthesis;
  const utterance = new SpeechSynthesisUtterance(String(text).slice(0, 600));
  utterance.lang = lang;
  utterance.rate = rate;
  utterance.pitch = 1;
  const pick = () => {
    const voices = synth.getVoices();
    const exact = voices.find((voice) => voice.lang.toLowerCase() === lang.toLowerCase());
    const base = voices.find((voice) => voice.lang.toLowerCase().startsWith(lang.split('-')[0].toLowerCase()));
    if (exact || base) utterance.voice = exact || base;
  };
  pick();
  if (!voicesBound) {
    voicesBound = true;
    synth.addEventListener?.('voiceschanged', pick, { once: true });
  }
  synth.cancel();
  synth.speak(utterance);
  return true;
}
