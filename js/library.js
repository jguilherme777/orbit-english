/* Biblioteca: curadoria de conteúdo externo e atalhos para prática interna. */

import { $ } from './util.js';
import { t } from './i18n.js';

const GROUPS = [
  {
    title: 'library.podcasts.title',
    text: 'library.podcasts.text',
    icon: 'headphones',
    items: [
      { title: 'library.item.bbc.text', label: 'BBC Learning English', href: 'https://www.bbc.co.uk/learningenglish/', icon: 'volume', external: true },
      { title: 'library.item.ted.text', label: 'TED Talks', href: 'https://www.ted.com/talks', icon: 'spark', external: true },
      { title: 'library.item.spotify.text', label: 'Spotify · English podcasts', href: 'https://open.spotify.com/search/english%20learning%20podcast', icon: 'headphones', external: true },
    ],
  },
  {
    title: 'library.reading.title',
    text: 'library.reading.text',
    icon: 'book',
    items: [
      { title: 'library.item.news.text', label: 'News in Levels', href: 'https://www.newsinlevels.com/', icon: 'book', external: true },
      { title: 'library.item.simple.text', label: 'Simple English Wikipedia', href: 'https://simple.wikipedia.org/', icon: 'globe', external: true },
    ],
  },
  {
    title: 'library.video.title',
    text: 'library.video.text',
    icon: 'play',
    items: [
      { title: 'library.item.youtube.text', label: 'YouTube · English lessons', href: 'https://www.youtube.com/results?search_query=english+conversation+lesson', icon: 'play', external: true },
    ],
  },
  {
    title: 'library.practice.title',
    text: 'library.practice.text',
    icon: 'target',
    items: [
      { title: 'library.item.cards.text', label: 'Flashcards', go: 'flashcards', icon: 'cards' },
      { title: 'library.item.translator.text', label: 'Translator', go: 'tradutor', icon: 'translate' },
    ],
  },
];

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

function buildLink(item) {
  const external = Boolean(item.external);
  const node = document.createElement(external ? 'a' : 'button');
  node.className = 'library-link';
  if (external) {
    node.href = item.href;
    node.target = '_blank';
    node.rel = 'noopener noreferrer';
    node.setAttribute('aria-label', `${item.label} — ${t('library.external')}`);
    node.title = t('library.external');
  } else {
    node.type = 'button';
    node.dataset.go = item.go;
  }
  const title = el('b');
  title.append(el('span', '', item.label), icon(external ? 'external' : 'arrow-right'));
  node.append(title, el('small', '', t(item.title)));
  return node;
}

function buildLibrary() {
  const root = $('#library');
  if (!root) return;
  root.replaceChildren();

  const layout = el('div', 'content-grid library-layout');
  const grid = el('div', 'library-groups');
  for (const group of GROUPS) {
    const panel = el('div', 'panel box library-panel');
    const head = el('div', 'panel-label');
    head.append(el('span', '', t(group.title)), icon(group.icon));
    panel.append(head);
    panel.append(el('p', 'muted library-copy', t(group.text)));
    const links = el('div', 'library-grid');
    for (const item of group.items) links.append(buildLink(item));
    panel.append(links);
    grid.append(panel);
  }
  layout.append(grid);

  const side = el('div', 'library-side');
  const tip = el('div', 'panel box library-tip');
  tip.append(el('div', 'panel-label', t('library.practice.title')));
  tip.append(el('h2', '', t('library.tip')));
  tip.append(el('p', 'muted', t('library.footer')));
  side.append(tip);

  const method = el('div', 'panel box library-method');
  method.append(el('div', 'panel-label', t('library.eyebrow')));
  method.append(el('p', 'muted', t('settings.privacyText')));
  side.append(method);

  layout.append(side);
  root.append(layout);
}

export function renderLibrary() {
  buildLibrary();
}

export function initLibrary() {
  buildLibrary();
  window.addEventListener('orbit:lang', buildLibrary);
  window.addEventListener('orbit:refresh', buildLibrary);
}
