/* Flashcards: sessão de revisão, biblioteca, CRUD, áudio e import/export TSV. */

import { $, debounce, download, isEditable, motionOff, stripHtml, todayKey } from './util.js';
import { t, tn, getLang } from './i18n.js';
import { state } from './state.js';
import {
  allCards, availableCount, availableNew, cardAudio, cardBack, cardFront, cardStatus,
  createCard, deleteCard, dueCards, exportCards, importCards, intervalText, MAX_NEW, newCards,
  parseTsv, rateCard, speak, stats, typeLabel, updateCard,
} from './srs.js';
import { celebrate, toast } from './ui.js';

const PAGE_SIZE = 30;
let session = { active: false, queue: [], index: 0, reviewed: 0, revealed: false };
let built = false;
let builtLang = '';
let query = '';
let unitFilter = 'all';
let typeFilter = 'all';
let limit = PAGE_SIZE;
let editingId = null;
let lastTrigger = null;

function element(tag, className = '', text = '') {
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
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.setAttribute('aria-label', label);
  button.title = label;
  button.append(icon(name));
  return button;
}

function buildSkeleton() {
  const root = $('#review');
  if (!root) return;
  root.replaceChildren();
  const stage = element('div', 'panel box review-stage');
  stage.id = 'reviewStage';
  const library = element('div', 'panel box library-panel');
  library.id = 'libraryPanel';

  const label = element('div', 'panel-label');
  const labelText = element('span', '', t('cards.library.title'));
  label.append(labelText);
  const toolbar = element('div', 'library-toolbar');

  const searchWrap = element('label', 'search-field');
  searchWrap.append(icon('search'));
  const search = element('input');
  search.type = 'search';
  search.id = 'cardSearch';
  search.placeholder = t('cards.library.search');
  search.setAttribute('aria-label', t('cards.library.search'));
  search.dataset.lenisPrevent = '';
  search.value = query;
  searchWrap.append(search);

  const unitSelect = element('select');
  unitSelect.id = 'unitFilter';
  unitSelect.setAttribute('aria-label', t('cards.library.filterUnit'));
  const typeSelect = element('select');
  typeSelect.id = 'typeFilter';
  typeSelect.setAttribute('aria-label', t('cards.library.filterType'));

  const newButton = element('button', 'primary compact');
  newButton.type = 'button';
  newButton.id = 'newCard';
  newButton.append(icon('plus'), element('span', '', t('cards.library.add')));
  const importButton = element('button', 'secondary compact');
  importButton.type = 'button';
  importButton.id = 'importCards';
  importButton.append(icon('upload'), element('span', '', t('cards.library.import')));
  const exportButton = element('button', 'secondary compact');
  exportButton.type = 'button';
  exportButton.id = 'exportCards';
  exportButton.append(icon('download'), element('span', '', t('cards.library.export')));
  const file = element('input');
  file.type = 'file';
  file.id = 'importFile';
  file.accept = '.tsv,text/tab-separated-values,text/plain';
  file.hidden = true;

  toolbar.append(searchWrap, unitSelect, typeSelect, newButton, importButton, exportButton, file);

  const help = element('p', 'hint import-help', t('cards.library.importHelp'));
  help.hidden = true;

  const meta = element('div', 'library-meta');
  const count = element('span');
  count.id = 'libraryCount';
  const showing = element('span');
  showing.id = 'libraryShowing';
  meta.append(count, showing);

  const list = element('div', 'library-list');
  list.id = 'libraryList';
  const more = element('button', 'secondary library-more');
  more.type = 'button';
  more.id = 'libraryMore';
  more.textContent = t('cards.library.more');

  library.append(label, toolbar, help, meta, list, more);
  root.append(stage, library);

  unitSelect.replaceChildren();
  const allUnits = element('option', '', t('cards.library.allUnits'));
  allUnits.value = 'all';
  unitSelect.append(allUnits);
  const unitNames = [
    'Modal verbs', 'Rather, either, neither, whether', 'Verb tenses', 'Prepositions & articles',
    'Gerunds, infinitives & conditionals', 'Phrasal verbs & collocations', 'Connectors & chunks', 'Pronunciation & fluency',
  ];
  unitNames.forEach((name, index) => {
    const option = element('option', '', `${index + 1} · ${name}`);
    option.value = String(index + 1);
    unitSelect.append(option);
  });
  const customOption = element('option', '', t('cards.library.custom'));
  customOption.value = 'custom';
  unitSelect.append(customOption);
  unitSelect.value = unitFilter;

  typeSelect.replaceChildren();
  const allTypes = element('option', '', t('cards.library.allTypes'));
  allTypes.value = 'all';
  typeSelect.append(allTypes);
  for (const type of ['chunks', 'cloze', 'contrast', 'production', 'listening', 'custom']) {
    const option = element('option', '', t(`cards.type.${type}`) || type);
    option.value = type;
    typeSelect.append(option);
  }
  typeSelect.value = typeFilter;

  search.addEventListener('input', debounce(() => {
    query = search.value;
    limit = PAGE_SIZE;
    renderLibrary();
  }, 160));
  unitSelect.addEventListener('change', () => { unitFilter = unitSelect.value; limit = PAGE_SIZE; renderLibrary(); });
  typeSelect.addEventListener('change', () => { typeFilter = typeSelect.value; limit = PAGE_SIZE; renderLibrary(); });
  newButton.addEventListener('click', (event) => openCardModal(null, event.currentTarget));
  importButton.addEventListener('click', () => {
    help.hidden = !help.hidden;
    if (!help.hidden) file.click();
  });
  file.addEventListener('change', async () => {
    const selected = file.files?.[0];
    if (!selected) return;
    try {
      const text = await selected.text();
      const rows = parseTsv(text);
      if (!rows.length) throw new Error('empty');
      const countImported = importCards(rows);
      toast(t('cards.library.imported', { n: countImported }));
      limit = PAGE_SIZE;
      renderLibrary();
      renderReviewStage();
    } catch {
      toast(t('cards.library.importError'));
    }
    file.value = '';
  });
  exportButton.addEventListener('click', () => {
    const cards = allCards();
    if (!cards.length) {
      toast(t('cards.library.exportEmpty'));
      return;
    }
    download('orbit-english-cards.tsv', exportCards(), 'text/tab-separated-values');
    toast(t('toast.exported'));
  });
  more.addEventListener('click', () => {
    limit += PAGE_SIZE;
    renderLibrary();
  });

  built = true;
  builtLang = getLang();
}

function renderReviewStage() {
  const stage = $('#reviewStage');
  if (!stage) return;
  stage.replaceChildren();
  const heading = element('div', 'review-head');
  const copy = element('div');
  copy.append(
    element('span', 'eyebrow', t('cards.review.title')),
    element('h2', '', session.active ? t('cards.review.progress', {
      current: Math.min(session.index + 1, session.queue.length),
      total: session.queue.length,
    }) : t('cards.review.title')),
  );
  heading.append(copy);
  const numbers = stats();
  const newInfo = element('span', 'review-new', t('cards.review.newCards', { used: newInfoUsed(), max: MAX_NEW }));
  heading.append(newInfo);
  stage.append(heading);

  const statsLine = element('p', 'muted review-stats', t('cards.review.stats', {
    due: numbers.due,
    learning: numbers.learning,
    mastered: numbers.mastered,
  }));
  stage.append(statsLine);

  if (!session.active) {
    renderIntro(stage, numbers);
    return;
  }
  if (session.index >= session.queue.length) {
    renderDone(stage);
    return;
  }
  renderCard(stage, session.queue[session.index]);
}

function newInfoUsed() {
  return Number(state.newDays?.[todayKey()]) || 0;
}

function renderIntro(stage, numbers) {
  const available = availableCount();
  const intro = element('div', 'review-intro');
  const title = element('h3', '', available > 0 ? t('cards.review.subtitle', { n: available }) : t('cards.review.none.title'));
  const text = element('p', 'muted', available > 0 ? t('cards.review.answerHidden') : t('cards.review.none.text'));
  intro.append(title, text);
  const row = element('div', 'btn-row');
  if (available > 0) {
    const start = element('button', 'primary');
    start.type = 'button';
    start.append(element('span', '', t('cards.review.start')), icon('arrow-up-right', 'btn-ico'));
    start.addEventListener('click', startSession);
    row.append(start);
  }
  const libraryButton = element('button', 'secondary');
  libraryButton.type = 'button';
  libraryButton.append(element('span', '', t('cards.review.none.cta')), icon('arrow-right', 'btn-ico'));
  libraryButton.addEventListener('click', () => {
    document.querySelector('#libraryPanel')?.scrollIntoView({ behavior: motionOff() ? 'auto' : 'smooth', block: 'start' });
  });
  row.append(libraryButton);
  intro.append(row);
  if (numbers.total === 0) {
    intro.append(element('p', 'muted', t('empty.generic')));
  }
  stage.append(intro);
}

function renderDone(stage) {
  const done = element('div', 'review-done');
  done.append(
    element('h3', '', t('cards.review.sessionDone.title')),
    element('p', 'muted', t('cards.review.sessionDone.text', { n: session.reviewed })),
  );
  const row = element('div', 'btn-row');
  const again = element('button', 'primary');
  again.type = 'button';
  again.append(element('span', '', t('cards.review.sessionDone.again')), icon('reset', 'btn-ico'));
  again.addEventListener('click', startSession);
  const libraryButton = element('button', 'secondary');
  libraryButton.type = 'button';
  libraryButton.textContent = t('cards.review.none.cta');
  libraryButton.addEventListener('click', () => {
    document.querySelector('#libraryPanel')?.scrollIntoView({ behavior: motionOff() ? 'auto' : 'smooth', block: 'start' });
  });
  row.append(again, libraryButton);
  done.append(row);
  stage.append(done);
  if (!stage.dataset.celebrated) {
    stage.dataset.celebrated = '1';
    celebrate(stage);
    toast(t('toast.sessionDone'));
  }
}

function startSession() {
  const due = dueCards();
  const fresh = newCards().slice(0, availableNew());
  const queue = [...due, ...fresh];
  if (!queue.length) {
    session = { active: false, queue: [], index: 0, reviewed: 0, revealed: false };
    renderReviewStage();
    return;
  }
  session = { active: true, queue, index: 0, reviewed: 0, revealed: false };
  renderReviewStage();
  const stage = $('#reviewStage');
  if (stage) stage.dataset.celebrated = '';
  window.setTimeout(() => stage?.scrollIntoView({ behavior: motionOff() ? 'auto' : 'smooth', block: 'center' }), 40);
}

function renderCard(stage, card) {
  const progress = element('div', 'progress-line');
  const fill = element('i');
  fill.style.width = `${(session.index / Math.max(1, session.queue.length)) * 100}%`;
  progress.append(fill);
  stage.append(progress);

  const meta = element('div', 'card-meta');
  meta.append(
    element('span', 'pill', card.type === 'custom' ? t('cards.library.custom') : typeLabel(card)),
    element('span', 'pill alt', card.type === 'custom' ? t('cards.library.custom') : t('cards.review.unit', { n: card.unit })),
  );
  const status = cardStatus(card);
  meta.append(element('span', `status-badge ${status}`, status === 'new' ? t('cards.review.newBadge') : t(`cards.library.${status}Badge`)));
  stage.append(meta);

  const scene = element('div', 'flash-scene');
  const shell = element('div', `flash-shell${session.revealed ? ' is-flipped' : ''}`);
  shell.setAttribute('aria-live', 'polite');
  const front = element('div', 'flash-face flash-front');
  const frontContent = element('div', 'flash-content');
  frontContent.innerHTML = cardFront(card);
  front.append(frontContent);
  const back = element('div', 'flash-face flash-back');
  back.dataset.lenisPrevent = '';
  back.tabIndex = -1;
  const backContent = element('div', 'flash-content');
  backContent.innerHTML = cardBack(card, getLang());
  back.append(backContent);
  shell.append(front, back);
  scene.append(shell);
  stage.append(scene);

  const actions = element('div', 'card-actions');
  const audioText = cardAudio(card);
  if (audioText) {
    const listen = element('button', 'secondary compact');
    listen.type = 'button';
    listen.append(icon('volume'), element('span', '', t('common.listen')));
    listen.addEventListener('click', () => speak(audioText, { lang: 'en-US' }));
    actions.append(listen);
  }
  if (!session.revealed) {
    const reveal = element('button', 'primary');
    reveal.type = 'button';
    reveal.append(element('span', '', t('cards.review.showAnswer')), icon('arrow-right', 'btn-ico'));
    reveal.addEventListener('click', revealAnswer);
    actions.append(reveal);
  }
  const add = element('button', 'secondary compact');
  add.type = 'button';
  add.append(icon('plus'), element('span', '', t('cards.review.addCard')));
  add.addEventListener('click', (event) => openCardModal(null, event.currentTarget));
  actions.append(add);
  stage.append(actions);

  if (session.revealed) {
    const rating = element('div', 'rating');
    const grades = [
      ['again', t('cards.review.rating.again'), t('cards.review.rating.againHint')],
      ['hard', t('cards.review.rating.hard'), t('cards.review.rating.hardHint')],
      ['good', t('cards.review.rating.good'), t('cards.review.rating.goodHint')],
      ['easy', t('cards.review.rating.easy'), t('cards.review.rating.easyHint')],
    ];
    grades.forEach(([grade, label, hint], index) => {
      const button = element('button', `grade grade-${grade}`);
      button.type = 'button';
      button.append(element('span', '', label), element('small', '', hint));
      button.setAttribute('aria-label', `${label} — ${hint}`);
      button.addEventListener('click', () => rate(grade));
      button.dataset.grade = grade;
      if (index === 2) button.dataset.default = '1';
      rating.append(button);
    });
    stage.append(rating);
    const keyboard = element('p', 'keyboard-hint', t('cards.review.keyboard'));
    stage.append(keyboard);
  } else {
    const hint = element('p', 'keyboard-hint', t('cards.review.keyboard'));
    stage.append(hint);
  }
}

function revealAnswer() {
  if (!session.active || session.revealed) return;
  session.revealed = true;
  renderReviewStage();
  window.setTimeout(() => {
    const back = $('.flash-back');
    back?.focus?.({ preventScroll: true });
  }, 60);
}

function rate(grade) {
  if (!session.active || !session.revealed) return;
  const card = session.queue[session.index];
  if (!card) return;
  rateCard(card, grade);
  session.index += 1;
  session.reviewed += 1;
  session.revealed = false;
  renderReviewStage();
  renderLibrary();
}

function filteredCards() {
  const normalized = query.trim().toLowerCase();
  return allCards().filter((card) => {
    if (unitFilter === 'custom' && card.type !== 'custom') return false;
    if (unitFilter !== 'all' && unitFilter !== 'custom' && String(card.unit) !== unitFilter) return false;
    if (typeFilter !== 'all' && card.type !== typeFilter) return false;
    if (!normalized) return true;
    const haystack = [card.fields?.join(' '), card.id, typeLabel(card)].join(' ').toLowerCase();
    return haystack.includes(normalized);
  });
}

function renderLibrary() {
  if (!built) buildSkeleton();
  const list = $('#libraryList');
  if (!list) return;
  const cards = filteredCards();
  const count = $('#libraryCount');
  if (count) count.textContent = tn('cards.library.count', cards.length);
  const showing = $('#libraryShowing');
  if (showing) {
    showing.textContent = cards.length > limit ? t('cards.library.showing', { shown: Math.min(limit, cards.length), total: cards.length }) : '';
  }
  const more = $('#libraryMore');
  if (more) more.hidden = cards.length <= limit;

  list.replaceChildren();
  if (!cards.length) {
    const empty = element('div', 'library-empty');
    empty.append(element('b', '', t('cards.library.empty.title')), element('p', 'muted', t('cards.library.empty.text')));
    list.append(empty);
    return;
  }

  cards.slice(0, limit).forEach((card) => {
    const row = element('div', 'library-card');
    const main = element('div', 'library-main');
    const title = element('b', '', stripHtml(cardFront(card)).replace(/\s+/g, ' ').slice(0, 160) || card.id);
    const backText = stripHtml(cardBack(card, getLang())).replace(/\s+/g, ' ').slice(0, 160);
    const sub = element('small', '', backText);
    const badges = element('div', 'library-badges');
    const status = cardStatus(card);
    badges.append(
      element('span', 'pill', card.type === 'custom' ? t('cards.library.custom') : typeLabel(card)),
      element('span', 'pill alt', card.type === 'custom' ? t('cards.library.custom') : t('cards.review.unit', { n: card.unit })),
      element('span', `status-badge ${status}`, status === 'new'
        ? t('cards.library.newBadge')
        : status === 'review'
          ? t('cards.library.dueBadge')
          : t(`cards.library.${status}Badge`)),
    );
    const interval = stateInterval(card);
    if (interval) badges.append(element('span', 'status-badge review', interval));
    main.append(title, sub, badges);

    const actions = element('div', 'library-actions');
    const audioText = cardAudio(card);
    if (audioText) {
      const listen = iconButton('volume', t('common.listen'));
      listen.addEventListener('click', () => speak(audioText, { lang: 'en-US' }));
      actions.append(listen);
    }
    if (card.type === 'custom') {
      const edit = iconButton('edit', t('cards.library.edit'));
      edit.addEventListener('click', (event) => openCardModal(card, event.currentTarget));
      const remove = iconButton('trash', t('cards.library.delete'));
      remove.addEventListener('click', () => {
        if (!window.confirm(t('cards.library.deleteConfirm'))) return;
        deleteCard(card.id);
        toast(t('cards.library.deleted'));
        renderLibrary();
        renderReviewStage();
      });
      actions.append(edit, remove);
    }
    row.append(main, actions);
    list.append(row);
  });
}

function stateInterval(card) {
  const record = state.srs?.[card.id];
  return record ? intervalText(record) : '';
}

function ensureTranslationField() {
  const form = $('#card-form');
  if (!form) return null;
  let field = $('#card-translation');
  if (field) return field;
  const error = $('#card-error');
  const label = element('label');
  label.id = 'card-translation-label';
  const span = element('span');
  span.id = 'card-translation-caption';
  const area = element('textarea');
  area.id = 'card-translation';
  area.rows = 2;
  area.maxLength = 2000;
  label.append(span, area);
  form.insertBefore(label, error);
  field = area;
  return field;
}

export function openCardModal(card = null, trigger = null) {
  const dialog = $('#card-modal');
  const form = $('#card-form');
  if (!dialog || !form) return;
  editingId = card?.id || null;
  lastTrigger = trigger || document.activeElement;
  const title = $('#modal-title');
  if (title) title.textContent = card ? t('cards.library.editTitle') : t('cards.library.newTitle');
  $('#card-front').value = card?.fields?.[0] || '';
  $('#card-back').value = card?.fields?.[1] || '';
  $('#card-example').value = card?.fields?.[2] || '';
  $('#card-tags').value = card?.fields?.[3] || '';
  const translation = ensureTranslationField();
  const lang = getLang();
  const translationLabel = $('#card-translation-label');
  const caption = $('#card-translation-caption');
  if (translation && translationLabel && caption) {
    const show = lang !== 'pt-BR';
    translationLabel.hidden = !show;
    if (show) {
      caption.textContent = t('cards.library.backTranslation', { lang: lang.toUpperCase() });
      translation.value = card?.translations?.[lang] || '';
    }
  }
  const error = $('#card-error');
  if (error) error.textContent = '';
  dialog.showModal();
  window.setTimeout(() => $('#card-front')?.focus(), 40);
}

function closeCardModal() {
  const dialog = $('#card-modal');
  dialog?.close();
  if (lastTrigger instanceof HTMLElement) lastTrigger.focus({ preventScroll: true });
}

function submitCard(event) {
  event.preventDefault();
  const front = $('#card-front').value;
  const back = $('#card-back').value;
  const example = $('#card-example').value;
  const tags = $('#card-tags').value;
  const error = $('#card-error');
  const translation = $('#card-translation');
  const lang = getLang();
  const translations = translation && !$('#card-translation-label')?.hidden ? { [lang]: translation.value.trim() } : null;
  const result = editingId
    ? updateCard(editingId, { front, back, example, tags, translations })
    : createCard({ front, back, example, tags, translations });
  if (!result.ok) {
    if (error) {
      error.textContent = result.error === 'duplicate'
        ? t('cards.library.duplicate')
        : result.error === 'required'
          ? t('cards.library.required')
          : t('error.generic');
    }
    return;
  }
  closeCardModal();
  toast(editingId ? t('cards.library.updated') : t('cards.library.added'));
  editingId = null;
  renderCards();
}

export function renderCards() {
  if (!built || builtLang !== getLang()) buildSkeleton();
  const search = $('#cardSearch');
  if (search && search.value !== query) search.value = query;
  renderReviewStage();
  renderLibrary();
}

export function initCards() {
  buildSkeleton();
  const dialog = $('#card-modal');
  const form = $('#card-form');
  form?.addEventListener('submit', submitCard);
  dialog?.querySelectorAll('[data-close]').forEach((button) => {
    button.addEventListener('click', closeCardModal);
  });
  dialog?.addEventListener('cancel', (event) => {
    event.preventDefault();
    closeCardModal();
  });
  dialog?.addEventListener('click', (event) => {
    if (event.target === dialog) closeCardModal();
  });

  document.addEventListener('keydown', (event) => {
    const section = document.querySelector('#flashcards');
    if (!section || document.querySelector('#reviewStage')?.closest('.page')?.id !== 'flashcards') return;
    if (!session.active || session.index >= session.queue.length) return;
    if (document.querySelector('dialog[open]')) return;
    if (isEditable(event.target)) return;
    if (event.target.closest?.('button, a, [role="button"]')) return;
    const current = window.orbitScroll?.state;
    if (current && current.activeId !== 'flashcards') return;
    if (event.code === 'Space') {
      event.preventDefault();
      if (!session.revealed) revealAnswer();
      return;
    }
    if (session.revealed && ['1', '2', '3', '4'].includes(event.key)) {
      event.preventDefault();
      rate({ 1: 'again', 2: 'hard', 3: 'good', 4: 'easy' }[event.key]);
    }
  });

  window.addEventListener('orbit:cards', () => {
    if (built) {
      renderReviewStage();
      renderLibrary();
    }
  });
  window.addEventListener('orbit:state', () => {
    if (!session.active) renderReviewStage();
  });
  window.addEventListener('orbit:day', () => {
    session = { active: false, queue: [], index: 0, reviewed: 0, revealed: false };
    renderReviewStage();
    renderLibrary();
  });
  window.addEventListener('orbit:refresh', renderCards);
  window.addEventListener('orbit:lang', () => {
    built = false;
    renderCards();
  });
  window.addEventListener('orbit:section', (event) => {
    if (event.detail.id === 'flashcards') renderCards();
  });
  // O init precisa pintar o review stage; antes isso dependia do refresh global.
  renderCards();
}
