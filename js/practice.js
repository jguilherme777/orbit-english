/* Prática ativa: pergunta do dia, gravação de voz e escrita livre. */

import { $, clamp, isEditable } from './util.js';
import { state, save } from './state.js';
import { t, tn, fmtDate } from './i18n.js';
import { speak } from './srs.js';
import { toast } from './ui.js';

const PROMPTS = [
  'What did you learn today that you want to remember?',
  'Describe a small win from this week. Why did it matter?',
  'What is one habit that makes your English practice easier?',
  'Tell me about a place you would like to visit and why.',
  'What is something you used to find difficult but now enjoy?',
  'How would you explain your job or studies to a new friend?',
  'What is a decision you made recently? What happened next?',
  'Describe a person who inspires you in three sentences.',
  'What would you do with one extra hour every day?',
  'Talk about a film, series or book that stayed with you.',
  'What is a phrase in English you wish you could use more naturally?',
  'If you could have dinner with anyone, who would it be and why?',
  'What does a perfect ordinary day look like for you?',
  'Tell me about a mistake that taught you something useful.',
  'What are you looking forward to in the next three months?',
];

const MAX_RECORDING = 120;
let promptIndex = Math.floor(Date.now() / 86_400_000) % PROMPTS.length;
let recorder = null;
let stream = null;
let chunks = [];
let recordingTimer = 0;
let recordingStarted = 0;
let recordings = [];
let draft = '';
let builtLang = '';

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

function currentPrompt() {
  return PROMPTS[promptIndex % PROMPTS.length];
}

function wordCount(text) {
  return String(text || '').trim().split(/\s+/).filter(Boolean).length;
}

function stopStream() {
  stream?.getTracks().forEach((track) => track.stop());
  stream = null;
}

function stopRecording() {
  if (recorder && recorder.state === 'recording') recorder.stop();
}

function updateRecordingState() {
  const status = $('#practiceStatus');
  if (!status) return;
  if (recorder?.state === 'recording') {
    const seconds = Math.min(MAX_RECORDING, Math.floor((Date.now() - recordingStarted) / 1000));
    status.textContent = `${t('practice.recording')} ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  } else {
    status.textContent = '';
  }
  const button = $('#practiceRecord');
  if (button) {
    const recording = recorder?.state === 'recording';
    button.classList.toggle('is-recording', recording);
    button.replaceChildren(
      icon(recording ? 'pause' : 'mic'),
      el('span', '', recording ? t('practice.stop') : t('practice.record')),
    );
    button.setAttribute('aria-label', recording ? t('a11y.stop') : t('a11y.record'));
  }
}

async function startRecording() {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
    toast(t('practice.unsupported'));
    return;
  }
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    chunks = [];
    const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((type) => MediaRecorder.isTypeSupported?.(type)) || '';
    recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    recorder.ondataavailable = (event) => {
      if (event.data?.size) chunks.push(event.data);
    };
    recorder.onstop = () => {
      const duration = Math.max(1, Math.round((Date.now() - recordingStarted) / 1000));
      const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
      const url = URL.createObjectURL(blob);
      recordings.unshift({ id: `r-${Date.now().toString(36)}`, url, blob, ts: Date.now(), duration });
      recordings = recordings.slice(0, 8);
      recorder = null;
      stopStream();
      window.clearInterval(recordingTimer);
      recordingTimer = 0;
      renderPractice();
      toast(t('practice.recording'));
    };
    recordingStarted = Date.now();
    recorder.start();
    window.clearInterval(recordingTimer);
    recordingTimer = window.setInterval(() => {
      updateRecordingState();
      if (Date.now() - recordingStarted >= MAX_RECORDING * 1000) stopRecording();
    }, 250);
    updateRecordingState();
  } catch {
    stopStream();
    toast(t('practice.micDenied'));
  }
}

function deleteRecording(id) {
  const index = recordings.findIndex((item) => item.id === id);
  if (index === -1) return;
  URL.revokeObjectURL(recordings[index].url);
  recordings.splice(index, 1);
  renderPractice();
  toast(t('practice.deleted'));
}

function saveWriting() {
  const area = $('#practiceWriting');
  const text = area?.value.trim() || '';
  if (!text) {
    toast(t('practice.writing.empty'));
    area?.focus();
    return;
  }
  state.writings.push({
    id: `w-${Date.now().toString(36)}`,
    ts: Date.now(),
    text: text.slice(0, 4000),
    prompt: currentPrompt(),
  });
  draft = '';
  save();
  toast(t('practice.writing.saved'));
  renderPractice();
}

function deleteWriting(id) {
  const index = state.writings.findIndex((item) => item.id === id);
  if (index === -1) return;
  state.writings.splice(index, 1);
  save();
  toast(t('practice.writing.deleted'));
  renderPractice();
}

function buildPractice() {
  const root = $('#practice');
  if (!root) return;
  root.replaceChildren();
  builtLang = document.documentElement.lang || 'pt-BR';

  const layout = el('div', 'content-grid practice-layout');
  const main = el('div', 'practice-main');

  const speaking = el('div', 'panel box practice-speaking');
  const head = el('div', 'panel-label');
  head.append(el('span', '', t('practice.prompt.title')));
  const next = el('button', 'text-link');
  next.type = 'button';
  next.append(el('span', '', t('practice.prompt.next')), icon('arrow-right'));
  next.addEventListener('click', () => {
    promptIndex = (promptIndex + 1) % PROMPTS.length;
    renderPractice();
  });
  head.append(next);
  speaking.append(head);
  speaking.append(el('div', 'question practice-question', currentPrompt()));
  speaking.append(el('p', 'muted', t('practice.subtitle')));

  const row = el('div', 'btn-row');
  const record = el('button', 'primary');
  record.type = 'button';
  record.id = 'practiceRecord';
  record.addEventListener('click', () => {
    if (recorder?.state === 'recording') stopRecording();
    else startRecording();
  });
  const listen = el('button', 'secondary');
  listen.type = 'button';
  listen.append(icon('volume'), el('span', '', t('common.listen')));
  listen.addEventListener('click', () => speak(currentPrompt(), { lang: 'en-US', rate: 0.92 }));
  row.append(record, listen);
  speaking.append(row);
  const status = el('p', 'recording-status');
  status.id = 'practiceStatus';
  status.setAttribute('aria-live', 'polite');
  speaking.append(status);
  speaking.append(el('p', 'hint', t('practice.recordingLimit')));

  const recordingList = el('div', 'recordings');
  recordingList.dataset.lenisPrevent = '';
  if (!recordings.length) {
    recordingList.append(el('p', 'muted', t('practice.empty')));
  } else {
    for (const item of recordings) {
      const box = el('div', 'recording');
      const meta = el('div', 'recording-head');
      meta.append(el('small', '', fmtDate(item.ts, { hour: '2-digit', minute: '2-digit' })));
      const remove = el('button', 'text-link');
      remove.type = 'button';
      remove.textContent = t('practice.delete');
      remove.addEventListener('click', () => deleteRecording(item.id));
      meta.append(remove);
      const audio = el('audio');
      audio.controls = true;
      audio.preload = 'metadata';
      audio.src = item.url;
      audio.setAttribute('aria-label', t('a11y.playRecording'));
      box.append(meta, audio);
      recordingList.append(box);
    }
  }
  speaking.append(el('h2', 'practice-subtitle', t('practice.recordings')), recordingList);
  main.append(speaking);

  const writing = el('div', 'panel box practice-writing');
  writing.append(el('div', 'panel-label', t('practice.writing.title')));
  const area = el('textarea');
  area.id = 'practiceWriting';
  area.rows = 6;
  area.maxLength = 4000;
  area.placeholder = t('practice.writing.placeholder');
  area.setAttribute('aria-label', t('practice.writing.placeholder'));
  area.dataset.lenisPrevent = '';
  area.value = draft;
  area.addEventListener('input', () => { draft = area.value; });
  writing.append(area);
  const saveRow = el('div', 'btn-row');
  const saveButton = el('button', 'primary compact');
  saveButton.type = 'button';
  saveButton.append(icon('check'), el('span', '', t('practice.writing.save')));
  saveButton.addEventListener('click', saveWriting);
  saveRow.append(saveButton);
  writing.append(saveRow);

  const entries = el('div', 'recordings practice-writings');
  entries.dataset.lenisPrevent = '';
  const recent = [...state.writings].sort((a, b) => (b.ts || 0) - (a.ts || 0)).slice(0, 8);
  if (!recent.length) {
    entries.append(el('p', 'muted', t('practice.writing.empty')));
  } else {
    for (const entry of recent) {
      const box = el('div', 'recording');
      const meta = el('div', 'recording-head');
      meta.append(el('small', '', fmtDate(entry.ts || Date.now(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })));
      const remove = el('button', 'text-link');
      remove.type = 'button';
      remove.textContent = t('practice.writing.delete');
      remove.addEventListener('click', () => deleteWriting(entry.id));
      meta.append(remove);
      box.append(meta, el('p', '', entry.text));
      box.append(el('small', 'muted', tn('practice.words', wordCount(entry.text))));
      entries.append(box);
    }
  }
  writing.append(entries);
  main.append(writing);

  const side = el('div', 'panel box practice-tip');
  side.append(el('div', 'panel-label', t('practice.eyebrow')));
  side.append(el('h3', '', t('practice.title1') + ' ' + t('practice.title2')));
  side.append(el('p', 'muted', t('practice.tip')));
  side.append(el('div', 'practice-tip-art'));
  side.lastElementChild.innerHTML = '<svg aria-hidden="true"><use href="#i-mic"/></svg><svg aria-hidden="true"><use href="#i-pen"/></svg>';

  layout.append(main, side);
  root.append(layout);
  updateRecordingState();
}

export function renderPractice() {
  buildPractice();
}

export function initPractice() {
  renderPractice();
  window.addEventListener('orbit:lang', () => {
    builtLang = '';
    renderPractice();
  });
  window.addEventListener('orbit:refresh', renderPractice);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) updateRecordingState();
  });
  window.addEventListener('beforeunload', () => {
    for (const item of recordings) URL.revokeObjectURL(item.url);
    stopStream();
  });
}
