/// <reference types="vite/client" />
import privacy from '../PRIVACY.md?raw';
import type { UpdateInfo } from './updateState';
import './about.css';

export type InformationPage = 'about' | 'whats-new' | 'check-updates' | 'help-getting-started' | 'help-shortcuts' | 'privacy' | 'settings';
export type Entry = readonly [string, string];
export type Guide = {
  description: string;
  tutorials: Entry[];
  shortcuts: () => Entry[];
  shortcutTip: string;
  current: Partial<Record<'New' | 'Improved' | 'Fixed', string[]>>;
  history: { version: string; title: string; items: string[] }[];
};
export type Product = Guide & {
  appName: '7TXT' | 'Yedit';
  icon: string;
  installedVersion: string;
  settings?: () => HTMLElement;
  references?: { title: string; entries: Entry[] }[];
};

export function edition(info: UpdateInfo | null, native: boolean) {
  if (!native) return 'Browser preview';
  switch (info?.channel) {
    case 'github': return 'Direct download';
    case 'store': return 'Microsoft Store';
    case 'macStore': return 'Mac App Store';
    case 'sideloaded': return 'Sideloaded package';
    case 'unsupported': return 'Desktop edition';
    default: return 'Edition unavailable';
  }
}

export function updateLabel(info: UpdateInfo | null, native: boolean) {
  if (!native || info?.channel === 'unsupported') return null;
  if (info?.channel === 'macStore') return info.releasesUrl ? 'Open Mac App Store' : null;
  return 'Check for Updates…';
}

export function informationCommands(app: string, update: string | null) {
  const items: { id: InformationPage; label: string }[] = [
    { id: 'help-getting-started', label: 'Help & tutorials' },
    { id: 'help-shortcuts', label: 'Keyboard Shortcuts' },
    { id: 'whats-new', label: 'What’s New' },
  ];
  if (update) items.push({ id: 'check-updates', label: update });
  items.push({ id: 'about', label: 'About ' + app });
  return items;
}

const paths = {
  New: 'M10 3l2.5 7L20 12l-7.5 2.5L10 22l-2.5-7.5L1 12l6.5-2z M19 2v6m-3-3h6',
  Improved: 'M3 17l6-6 4 4 8-10 M14 5h7v7',
  Fixed: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M8 12l3 3 5-6',
  update: 'M21 10a9 9 0 0 0-15-5L3 8m0-6v6h6 M3 14a9 9 0 0 0 15 5l3-3m0 6v-6h-6',
  star: 'M12 2l3 6.5 7 1-5 5 1.2 7L12 18l-6.2 3.5 1.2-7-5-5 7-1z',
  next: 'M9 5l7 7-7 7',
  external: 'M5 19L19 5 M7 5h12v12',
  copy: 'M9 9h12v12H9z M5 15H3V3h12v2',
  close: 'M6 6l12 12M18 6L6 18',
};
export function element<K extends keyof HTMLElementTagNameMap>(tag: K, classes = '', text = '') {
  const node = document.createElement(tag);
  node.className = classes;
  if (text) node.textContent = text;
  return node;
}
function glyph(name: keyof typeof paths) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(svg.namespaceURI, 'path');
  path.setAttribute('d', paths[name]);
  svg.append(path);
  return svg;
}
export function button(label: string, run: () => void, classes = '') {
  const node = element('button', classes, label);
  node.type = 'button';
  node.onclick = run;
  return node;
}

function row(icon: 'New' | 'update' | 'star', title: string, hint: string, run: () => void, external = false) {
  const node = button('', run, 'info-row');
  const mark = element('span', 'info-mark mark-' + icon);
  mark.append(glyph(icon));
  const label = element('span');
  label.append(element('strong', '', title), element('small', '', hint));
  node.append(mark, label, glyph(external ? 'external' : 'next'));
  return node;
}

function bullets(items: string[]) {
  const list = element('ul');
  for (const text of items) list.append(element('li', '', text));
  return list;
}

function entries(items: Entry[], shortcuts = false) {
  const list = element('dl', 'info-list');
  for (const [label, value] of items) {
    const item = element('div');
    const detail = element('dd');
    detail.append(shortcuts ? element('kbd', '', value) : value);
    item.append(element('dt', '', label), detail);
    list.append(item);
  }
  return list;
}

type Actions = {
  show: (page: InformationPage) => void;
  close: () => void;
  open: (destination: 'support' | 'feedback') => void;
};
export function renderInformation(dialog: HTMLDialogElement, page: InformationPage, product: Product,
  info: UpdateInfo | null, native: boolean, actions: Actions) {
  const { appName, description } = product;
  const headings = {
    about: [appName, description], 'whats-new': ['What’s New', appName],
    'check-updates': [appName + ' updates', edition(info, native)],
    'help-getting-started': ['Help & tutorials', appName + ' · ' + description],
    'help-shortcuts': ['Keyboard Shortcuts', appName], settings: ['Settings', appName],
    privacy: ['Privacy', '7TXT and Yedit'],
  };
  const [title, subtitle] = headings[page];
  const version = (info?.installedVersion ?? product.installedVersion).split('.').slice(0, 3).join('.');
  const versionText = 'Version ' + version + (info?.build != null ? ' · Build ' + info.build : '');
  const apple = info?.channel === 'macStore';
  const direct = info?.channel === 'github';
  const feedback = direct ? 'Star on GitHub' : info?.channel === 'store' ? 'Rate on Microsoft Store'
    : apple && info.releasesUrl ? 'Rate on the Mac App Store' : null;
  const update = updateLabel(info, native);
  const { show, close, open } = actions;
  const body = element('div', 'info-body');
  const header = element('header', 'info-header');
  const icon = element('img');
  icon.src = product.icon;
  icon.alt = '';
  const identity = element('div');
  const heading = element('h2', '', title);
  heading.id = 'info-heading';
  identity.append(heading, element('p', '', subtitle));
  if (page === 'about') {
    const confirmation = element('span', 'info-copy-result');
    confirmation.setAttribute('role', 'status');
    let timer: number;
    const copy = button(versionText, async () => {
      try {
        await navigator.clipboard.writeText(appName + ' ' + versionText);
        confirmation.textContent = 'Copied';
      } catch { confirmation.textContent = 'Could not copy'; }
      window.clearTimeout(timer);
      timer = window.setTimeout(() => { confirmation.textContent = ''; }, 1600);
    }, 'info-copy');
    copy.setAttribute('aria-label', 'Copy version and build');
    copy.setAttribute('aria-description', appName + ' ' + versionText);
    copy.title = 'Copy ' + appName + ' ' + versionText;
    copy.append(glyph('copy'), confirmation);
    identity.append(copy);
  } else if (page === 'whats-new' || page === 'check-updates') {
    identity.append(element('span', 'info-version', 'Installed · ' + versionText));
  }
  const dismiss = button('', close, 'info-x');
  dismiss.append(glyph('close'));
  dismiss.setAttribute('aria-label', 'Close ' + (page === 'about' ? 'About ' : '') + title);
  dismiss.autofocus = true;
  header.append(dismiss, icon, identity);
  body.append(header);
  const content = element('div', 'info-content');
  const footer = element('footer', 'info-footer');
  const links = element('div', 'info-links');
  const addFeedback = (target: HTMLElement) => {
    if (feedback) target.append(row('star', feedback, direct ? 'Open the project page' : 'Share your experience', () => open('feedback'), true));
  };
  switch (page) {
    case 'about': {
      const rows = element('div', 'info-rows');
      rows.append(row('New', 'What’s New', 'Highlights of this version', () => show('whats-new')));
      const detail = apple ? 'Updates are managed by the App Store' : direct ? 'Check GitHub releases'
        : info?.channel === 'store' ? 'Check through Microsoft Store'
        : info?.channel === 'sideloaded' ? 'View Microsoft Store options' : 'Identify this installation';
      if (update) rows.append(row('update', update, detail, () => show('check-updates'), apple));
      else if (apple) rows.append(element('p', 'info-muted', detail));
      addFeedback(rows);
      content.append(rows, element('p', 'info-credit', 'Developed by Orhan Gökçöl'));
      if (native) links.append(button('Support', () => open('support')));
      else links.append(element('span', '', 'orhan.gokcol@hotmail.com'));
      links.append(button('Privacy', () => show('privacy')), button('Help & tutorials', () => show('help-getting-started')));
      content.append(links);
      footer.append(element('span', '', edition(info, native)));
      break;
    }
    case 'whats-new': {
      for (const group of ['New', 'Improved', 'Fixed'] as const) {
        const items = product.current[group];
        if (!items?.length) continue;
        const heading = element('h3', 'mark-' + group);
        heading.append(glyph(group), group);
        content.append(heading, bullets(items));
      }
      content.append(element('h3', '', 'Previous releases'));
      for (const release of product.history) {
        const details = element('details');
        details.append(element('summary', '', release.version + ' · ' + release.title), bullets(release.items));
        content.append(details);
      }
      addFeedback(content);
      break;
    }
    case 'help-getting-started': {
      const steps = element('ol', 'info-steps');
      for (const [title, text] of product.tutorials) {
        const step = element('li');
        step.append(element('strong', '', title), element('p', '', text));
        steps.append(step);
      }
      content.append(steps);
      for (const reference of product.references ?? []) {
        const details = element('details');
        details.append(element('summary', '', reference.title), entries(reference.entries));
        content.append(details);
      }
      links.append(button('Keyboard Shortcuts', () => show('help-shortcuts')), button('What’s New', () => show('whats-new')));
      content.prepend(links);
      break;
    }
    case 'help-shortcuts':
      content.append(element('p', 'info-muted', product.shortcutTip), entries(product.shortcuts(), true));
      break;
    case 'privacy':
      for (const part of privacy.trim().split(/\n\n+/).slice(1)) {
        content.append(element(part.startsWith('## ') ? 'h3' : 'p', '',
          part.replace(/^## /, '').replaceAll('**', '').replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_full, label, url) =>
            url.startsWith('mailto:') ? label : label + ' (' + url + ')').replaceAll('\n', ' ')));
      }
      break;
    case 'settings':
      if (product.settings) content.append(product.settings());
      break;
  }
  if (page !== 'about') {
    const help = page === 'help-shortcuts';
    footer.append(button(help ? 'Help & tutorials' : 'About ' + appName, () => show(help ? 'help-getting-started' : 'about'), 'info-back'));
  }
  const failure = element('p', 'info-link-error');
  failure.setAttribute('role', 'alert');
  footer.append(button('Close', close, 'info-done'));
  body.append(content, failure);
  dialog.dataset.page = page;
  dialog.replaceChildren(body, footer);
  return content;
}
