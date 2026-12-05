/* Configurações: aparência, idioma, metas, dados, instalação e sobre. */

import { $, download } from './util.js';
import {
  state, save, updateGoal, exportPayload, importPayload, resetProgress, resetEverything,
} from './state.js';
import { t, setLanguage, LANGS } from './i18n.js';
import { applyTheme } from './theme.js';
import { toast, formatBytes } from './ui.js';

const NATIVE_NAMES = {
  'pt-BR': 'Português (BR)',
  en: 'English',
  es: 'Español',
  uk: 'Українська',
  fr: 'Français',
  de: 'Deutsch',
};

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

function panel(labelKey) {
  const node = el('section', 'panel box settings-panel');
  const head = el('div', 'panel-label');
  head.append(el('span', '', t(labelKey)));
  node.append(head);
  return node;
}

function row(titleKey, textKey, control) {
  const node = el('div', 'settings-row');
  const copy = el('div');
  copy.append(el('b', '', t(titleKey)));
  if (textKey) copy.append(el('p', '', t(textKey)));
  node.append(copy, control);
  return node;
}

function switchControl(checked, label, onChange) {
  const button = el('button', 'switch');
  button.type = 'button';
  button.setAttribute('role', 'switch');
  button.setAttribute('aria-checked', String(Boolean(checked)));
  button.setAttribute('aria-label', label);
  button.addEventListener('click', () => {
    const next = button.getAttribute('aria-checked') !== 'true';
    button.setAttribute('aria-checked', String(next));
    onChange(next);
  });
  return button;
}

function selectControl(options, value, label, onChange) {
  const select = el('select');
  select.setAttribute('aria-label', label);
  for (const [optionValue, optionLabel] of options) {
    const option = el('option', '', optionLabel);
    option.value = optionValue;
    select.append(option);
  }
  select.value = value;
  select.addEventListener('change', () => onChange(select.value));
  return select;
}

function storageSize() {
  try {
    return formatBytes(new Blob([JSON.stringify(state)]).size);
  } catch {
    return '0 B';
  }
}

function applyLite(enabled) {
  state.settings.lite = Boolean(enabled);
  document.documentElement.classList.toggle('lite', state.settings.lite);
  save();
  window.dispatchEvent(new CustomEvent('orbit:lite', { detail: { lite: state.settings.lite } }));
}

function exportBackup() {
  const payload = exportPayload();
  download('orbit-english-backup.json', JSON.stringify(payload, null, 2), 'application/json');
  toast(t('settings.exported'));
}

async function importBackup(file) {
  if (!file) return;
  try {
    const raw = await file.text();
    const data = JSON.parse(raw);
    if (!importPayload(data)) throw new Error('invalid');
    document.documentElement.classList.toggle('lite', Boolean(state.settings.lite));
    applyTheme(state.settings.theme || 'system');
    if (state.settings.lang) await setLanguage(state.settings.lang, { persist: false });
    window.dispatchEvent(new CustomEvent('orbit:refresh'));
    toast(t('settings.importSuccess'));
  } catch {
    toast(t('settings.importError'));
  }
}

function resetProgressWithConfirm() {
  if (!window.confirm(t('settings.resetProgressConfirm'))) return;
  resetProgress();
  window.dispatchEvent(new CustomEvent('orbit:day', { detail: { day: null } }));
  window.dispatchEvent(new CustomEvent('orbit:refresh'));
  toast(t('settings.resetDone'));
}

function resetAllWithConfirm() {
  if (!window.confirm(t('settings.resetAllConfirm'))) return;
  resetEverything();
  document.documentElement.classList.toggle('lite', Boolean(state.settings.lite));
  applyTheme(state.settings.theme || 'system');
  if (state.settings.lang) setLanguage(state.settings.lang, { persist: false });
  window.dispatchEvent(new CustomEvent('orbit:refresh'));
  toast(t('settings.resetDone'));
}

async function installApp() {
  const prompt = window.__orbitInstallPrompt;
  if (prompt) {
    prompt.prompt();
    try {
      const choice = await prompt.userChoice;
      if (choice?.outcome === 'accepted') toast(t('pwa.installed'));
    } catch {
      /* ignora cancelamento */
    }
    window.__orbitInstallPrompt = null;
    return;
  }
  if (window.matchMedia?.('(display-mode: standalone)').matches) {
    toast(t('settings.installed'));
    return;
  }
  toast(t('settings.installHint'));
}

function buildSettings() {
  const root = $('#settings');
  if (!root) return;
  root.replaceChildren();

  const layout = el('div', 'content-grid settings-layout');
  const main = el('div', 'settings-main');
  const side = el('div', 'settings-side');

  const appearance = panel('settings.appearance');
  const themeValue = state.settings.theme || 'system';
  appearance.append(row(
    'settings.theme',
    'settings.themeHint',
    selectControl([
      ['system', t('settings.theme.system')],
      ['light', t('settings.theme.light')],
      ['dark', t('settings.theme.dark')],
    ], themeValue, t('settings.theme'), (value) => {
      const rect = $('#theme-toggle')?.getBoundingClientRect();
      applyTheme(value, { animate: true, origin: rect ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : null });
      toast(t('settings.themeChanged'));
    }),
  ));

  appearance.append(row(
    'settings.language',
    'settings.languageHint',
    selectControl(
      LANGS.map((code) => [code, NATIVE_NAMES[code] || code]),
      state.settings.lang || document.documentElement.lang || 'pt-BR',
      t('settings.language'),
      async (value) => {
        const ok = await setLanguage(value);
        if (ok) toast(t('settings.saved'));
      },
    ),
  ));

  appearance.append(row(
    'settings.lite',
    'settings.liteHint',
    switchControl(Boolean(state.settings.lite), t('settings.lite'), (next) => {
      applyLite(next);
      toast(next ? t('settings.liteHint') : t('settings.saved'));
    }),
  ));

  const soundRow = row(
    'settings.sound',
    'settings.soundHint',
    switchControl(Boolean(state.settings.sound), t('settings.sound'), (next) => {
      state.settings.sound = next;
      save();
      toast(next ? t('settings.saved') : t('common.disabled'));
    }),
  );
  const volume = el('input');
  volume.type = 'range';
  volume.min = '0';
  volume.max = '100';
  volume.step = '1';
  volume.value = String(Math.round((Number(state.settings.volume) || 0.5) * 100));
  volume.setAttribute('aria-label', t('settings.volume'));
  volume.addEventListener('input', () => {
    state.settings.volume = Number(volume.value) / 100;
  });
  volume.addEventListener('change', () => {
    save();
    toast(t('settings.saved'));
  });
  const volumeWrap = el('div', 'range-wrap');
  volumeWrap.append(volume, el('span', 'range-value', `${volume.value}%`));
  volume.addEventListener('input', () => {
    volumeWrap.lastElementChild.textContent = `${volume.value}%`;
  });
  soundRow.append(volumeWrap);
  appearance.append(soundRow);

  appearance.append(row(
    'settings.notifications',
    'settings.notificationsHint',
    switchControl(Boolean(state.settings.notifications), t('settings.notifications'), async (next) => {
      if (!('Notification' in window)) {
        toast(t('toast.notificationsDenied'));
        return;
      }
      if (next) {
        const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
        if (permission !== 'granted') {
          toast(t('toast.notificationsDenied'));
          return;
        }
      }
      state.settings.notifications = next;
      save();
      toast(next ? t('toast.notificationsOn') : t('toast.notificationsOff'));
    }),
  ));
  main.append(appearance);

  const goal = panel('settings.goal');
  const goalConfig = state.settings.goal || { type: 'either', cards: 10, focus: 1 };
  const goalType = selectControl([
    ['either', t('goal.type.either')],
    ['cards', t('goal.type.cards')],
    ['focus', t('goal.type.focus')],
  ], goalConfig.type || 'either', t('settings.goalType'), () => {});
  const goalCards = el('input');
  goalCards.type = 'number';
  goalCards.min = '1';
  goalCards.max = '200';
  goalCards.step = '1';
  goalCards.value = String(goalConfig.cards || 10);
  goalCards.setAttribute('aria-label', t('settings.goalCards'));
  const goalFocus = el('input');
  goalFocus.type = 'number';
  goalFocus.min = '1';
  goalFocus.max = '12';
  goalFocus.step = '1';
  goalFocus.value = String(goalConfig.focus || 1);
  goalFocus.setAttribute('aria-label', t('settings.goalFocus'));

  const cardsRow = row('settings.goalCards', null, goalCards);
  const focusRow = row('settings.goalFocus', null, goalFocus);
  const syncGoalRows = () => {
    const type = goalType.value;
    cardsRow.hidden = type === 'focus';
    focusRow.hidden = type === 'cards';
  };
  goalType.addEventListener('change', syncGoalRows);
  syncGoalRows();
  goal.append(row('settings.goalType', null, goalType), cardsRow, focusRow);

  const goalSave = el('button', 'primary compact');
  goalSave.type = 'button';
  goalSave.textContent = t('common.save');
  goalSave.addEventListener('click', () => {
    updateGoal({
      type: ['either', 'cards', 'focus'].includes(goalType.value) ? goalType.value : 'either',
      cards: Math.max(1, Math.min(200, Number(goalCards.value) || 10)),
      focus: Math.max(1, Math.min(12, Number(goalFocus.value) || 1)),
    });
    toast(t('goal.saved'));
  });
  const goalRow = el('div', 'btn-row');
  goalRow.append(goalSave);
  goal.append(goalRow);
  main.append(goal);

  const data = panel('settings.data');
  const exportButton = el('button', 'primary compact');
  exportButton.type = 'button';
  exportButton.append(icon('download'), el('span', '', t('settings.export')));
  exportButton.addEventListener('click', exportBackup);
  const importLabel = el('label', 'secondary compact import-label');
  importLabel.append(icon('upload'), el('span', '', t('settings.import')));
  const importFile = el('input');
  importFile.type = 'file';
  importFile.accept = 'application/json,.json';
  importFile.hidden = true;
  importFile.addEventListener('change', async () => {
    await importBackup(importFile.files?.[0]);
    importFile.value = '';
  });
  importLabel.append(importFile);
  const dataRow = el('div', 'btn-row');
  dataRow.append(exportButton, importLabel);
  data.append(dataRow);
  data.append(row('settings.exportHint', null, el('span', 'muted', storageSize())));
  data.append(row('settings.storage', 'settings.storageHint', el('span', 'muted', t('settings.dataSize', { size: storageSize() }))));

  const resetRow = el('div', 'btn-row danger-row');
  const reset = el('button', 'secondary compact danger');
  reset.type = 'button';
  reset.textContent = t('settings.resetProgress');
  reset.addEventListener('click', resetProgressWithConfirm);
  const resetAll = el('button', 'secondary compact danger');
  resetAll.type = 'button';
  resetAll.textContent = t('settings.resetAll');
  resetAll.addEventListener('click', resetAllWithConfirm);
  resetRow.append(reset, resetAll);
  data.append(resetRow);
  main.append(data);

  const about = panel('settings.about');
  about.append(row('settings.version', null, el('span', 'muted', '6.0.0')));
  about.append(row('settings.method', 'settings.methodText', el('span', 'muted', 'SM-2')));
  about.append(row('settings.privacy', 'settings.privacyText', el('span', 'muted', '100% local')));
  about.append(row('settings.shortcuts', 'settings.shortcutsText', el('span', 'muted', 'Space · 1–4')));
  about.append(row('settings.credits', null, el('span', 'muted', 'Three.js · Lenis')));
  main.append(about);

  const install = panel('settings.install');
  install.append(el('p', 'muted', t('settings.installHint')));
  const installButton = el('button', 'primary compact');
  installButton.type = 'button';
  installButton.append(icon('download'), el('span', '', t('settings.install')));
  installButton.addEventListener('click', installApp);
  const installRow = el('div', 'btn-row');
  installRow.append(installButton);
  install.append(installRow);
  if (window.matchMedia?.('(display-mode: standalone)').matches) {
    install.append(el('p', 'hint', t('settings.installed')));
  } else if (window.__orbitOfflineReady) {
    install.append(el('p', 'hint', t('settings.offlineReady')));
  }
  side.append(install);

  const privacy = panel('settings.privacy');
  privacy.append(el('p', 'muted', t('settings.privacyText')));
  privacy.append(el('p', 'muted', t('settings.aboutText')));
  side.append(privacy);

  const shortcuts = panel('settings.shortcuts');
  shortcuts.append(el('p', 'muted', t('settings.shortcutsText')));
  side.append(shortcuts);

  layout.append(main, side);
  root.append(layout);
}

export function renderSettings() {
  buildSettings();
}

export function initSettings() {
  buildSettings();
  window.addEventListener('orbit:lang', buildSettings);
  window.addEventListener('orbit:refresh', buildSettings);
  window.addEventListener('orbit:theme', () => {
    const select = document.querySelector('.settings-panel select[aria-label="' + CSS.escape(t('settings.theme')) + '"]');
    if (select) select.value = state.settings.theme || 'system';
  });
  window.addEventListener('orbit:lite', () => {
    const switches = document.querySelectorAll('.settings-panel .switch');
    const lite = switches[0];
    if (lite) lite.setAttribute('aria-checked', String(Boolean(state.settings.lite)));
  });
}
