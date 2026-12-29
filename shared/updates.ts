import { rememberFocus } from './editorFocus';
import { button, element, informationCommands, renderInformation, updateLabel, type InformationPage, type Product } from './about';
import { normalizeUpdatePreferences, updateCheckDue, updateNoticeId, type UpdateInfo, type UpdatePreferences, type UpdateReport, type UpdatesApi } from './updateState';
import './updates.css';

type Options = Product & {
  canNotify: () => boolean;
  restoreFocus: () => void;
  onUpdateLabel?: (label: string | null) => void;
};

let activeDialog: HTMLDialogElement | null = null;
export function isUpdatesOpen() { return activeDialog?.open === true; }

/** One modal per window. Opening the guide or release notes never initiates a check. */
export function createUpdateController(api: UpdatesApi, options: Options) {
  const key = options.appName.toLowerCase() + ':updates:v1';
  let preferences = normalizeUpdatePreferences(null);
  let preferenceError = '';
  let info: UpdateInfo | null = null;
  let infoRequest: Promise<void> | null = null;
  let report: UpdateReport | null = null;
  let error = '';
  let checkedAt: number | null = null;
  let checking: Promise<void> | null = null;
  let dialog: HTMLDialogElement | null = null;
  let page: InformationPage | null = null;
  let notice: HTMLElement | null = null;
  let interval: ReturnType<typeof setInterval> | null = null;
  let disposed = false;
  let lastInteraction = Date.now();
  let deferredNotice = false;
  let restoreFocus: (() => void) | undefined;
  const shell = () => document.querySelector<HTMLElement>('.app-shell') ?? document.body;
  const message = (cause: unknown) => cause instanceof Error ? cause.message : String(cause || 'Please try again.');
  const commands = () => informationCommands(options.appName, updateLabel(info, api.native));
  const supported = () => info?.channel === 'github' || info?.channel === 'store';

  function loadPreferences() {
    try { preferences = normalizeUpdatePreferences(JSON.parse(localStorage.getItem(key) || '{}')); }
    catch { preferences = normalizeUpdatePreferences(null); preferenceError = 'Update preferences could not be read. Automatic checks are off.'; }
  }
  function savePreferences(next: UpdatePreferences) {
    try { localStorage.setItem(key, JSON.stringify(next)); preferences = next; preferenceError = ''; return true; }
    catch { preferenceError = 'Update preferences could not be saved. Automatic checks are off.'; preferences = { ...preferences, automatic: false }; return false; }
  }
  function loadInfo() {
    if (!api.native || disposed || info) return;
    if (!infoRequest) infoRequest = api.info().then((value) => {
      if (disposed) return;
      if (value?.appName !== options.appName) throw new Error('Could not identify this installation.');
      info = value;
      options.onUpdateLabel?.(updateLabel(info, true));
      if (page === 'about' || page === 'whats-new' || page === 'check-updates') render();
    }).catch((cause) => { if (!disposed) error = message(cause); })
      .finally(() => { infoRequest = null; });
    return infoRequest;
  }

  async function open(destination: 'releases' | 'download' | 'support' | 'feedback') {
    const failure = dialog?.querySelector<HTMLElement>('.info-link-error');
    if (failure) failure.textContent = '';
    try {
      if (destination === 'feedback' || destination === 'support') await api.support(destination);
      else await api.open(destination);
    } catch (cause) {
      if (disposed) return;
      if (!dialog) show('about');
      const alert = dialog?.querySelector<HTMLElement>('.info-link-error');
      if (alert) { alert.textContent = message(cause); alert.scrollIntoView({ block: 'nearest' }); }
    }
  }

  function updateControls(content: HTMLElement) {
    const status = element('section', 'editor-update-card');
    const headline = element('h3', 'editor-update-state');
    headline.setAttribute('role', 'status');
    const detail = element('p', 'editor-update-error');
    detail.setAttribute('role', 'alert');
    const notes = element('p', 'editor-update-notes');
    const download = button('Download ' + options.appName + ' update', () => void open('download'), 'editor-update-download');
    status.append(headline, detail, notes, download, element('small', 'editor-update-last-check'));
    content.append(status);
    if (supported()) {
      const option = element('label', 'editor-update-option');
      const input = element('input', 'editor-update-automatic');
      input.type = 'checkbox';
      input.onchange = () => {
        savePreferences({ ...preferences, automatic: input.checked });
        refreshStatus();
      };
      option.append(input, 'Check automatically once a day');
      content.append(option, element('p', 'info-muted', info?.channel === 'store'
        ? 'Checks use Microsoft Store services. Windows manages installation. Your files and paths stay on this device.'
        : 'Checks use public GitHub releases. Your files and paths stay on this device. Downloads open in your browser.'),
        element('p', 'editor-update-preference-error'));
    }
    const actions = element('div', 'editor-update-actions');
    if (supported() || !info) actions.append(button('Check again', () => void check(false), 'editor-update-check'));
    if (info?.releasesUrl) actions.append(button(info.channel === 'github' ? 'Browse GitHub releases'
      : info.channel === 'macStore' ? 'Open Mac App Store' : 'Open Microsoft Store', () => void open('releases')));
    content.append(actions);
  }
  function refreshStatus() {
    if (page !== 'check-updates' || !dialog) return;
    const control = <T extends HTMLElement>(selector: string) => dialog!.querySelector<T>(selector)!;
    const available = report?.available;
    const status = control('.editor-update-state');
    const sideloaded = info?.channel === 'sideloaded';
    status.dataset.state = checking ? 'checking' : error || sideloaded ? 'error' : available ? 'available' : report ? 'current' : 'idle';
    status.textContent = checking ? 'Checking for updates…' : error || sideloaded ? 'Unable to check for updates'
      : available ? available.title : report ? info?.channel === 'store' ? 'Microsoft Store has no update for this installation.' : 'You’re up to date.'
      : info?.channel === 'macStore' ? 'Updates are managed by the App Store.' : 'Check whenever you’re ready.';
    control('.editor-update-error').textContent = sideloaded ? 'This package is not eligible for Store updates. Open Microsoft Store to get the supported edition.' : error;
    control('.editor-update-notes').textContent = available?.notes ?? '';
    control('.editor-update-last-check').textContent = checkedAt ? 'Last checked ' + new Date(checkedAt).toLocaleString() : '';
    control('.editor-update-download').hidden = !available || info?.channel !== 'github';
    const retry = control<HTMLButtonElement>('.editor-update-check');
    if (retry) { retry.disabled = !!checking; retry.textContent = error ? 'Retry' : 'Check again'; }
    const automatic = control<HTMLInputElement>('.editor-update-automatic');
    if (automatic) {
      automatic.checked = preferences.automatic;
      control('.editor-update-preference-error').textContent = preferenceError;
    }
  }

  function render() {
    if (!dialog || !page) return;
    const content = renderInformation(dialog, page, options, info, api.native, { show, close, open });
    if (page === 'check-updates') { updateControls(content); refreshStatus(); }
    if (dialog.open) dialog.querySelector<HTMLElement>('.info-x')?.focus({ preventScroll: true });
  }
  function close() {
    if (!dialog) return;
    const closed = dialog;
    dialog = activeDialog = page = null;
    closed.close();
    closed.remove();
    if (!disposed) restoreFocus?.();
    restoreFocus = undefined;
  }
  function handleKeys(event: KeyboardEvent) {
    event.stopPropagation();
    if (event.key === 'Escape') { event.preventDefault(); close(); return; }
    if (event.key !== 'Tab' || !dialog) return;
    const controls = Array.from(dialog.querySelectorAll<HTMLElement>('button:not(:disabled),summary,input,select'))
      .filter(node => node.getClientRects().length);
    const first = controls[0], last = controls.at(-1);
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
  }
  function show(next: InformationPage, fromNotice = false) {
    if (page === next || disposed || (!dialog && (activeDialog || !options.canNotify() || document.querySelector('dialog[open]')))) return;
    if (next === 'check-updates') {
      if (!updateLabel(info, api.native)) return;
      if (info?.channel === 'macStore') { void open('releases'); return; }
      clearNotice();
    }
    if (!dialog) {
      restoreFocus = rememberFocus(options.restoreFocus);
      dialog = activeDialog = element('dialog', 'editor-info');
      dialog.setAttribute('aria-labelledby', 'info-heading');
      dialog.addEventListener('keydown', handleKeys);
      dialog.oncancel = (event) => { event.preventDefault(); close(); };
      shell().append(dialog);
    }
    page = next;
    render();
    if (!dialog.open) dialog.showModal();
    if (page === 'check-updates' && !fromNotice) void check(false);
  }

  async function check(background: boolean) {
    if (checking || disposed || !api.native || (info && !supported())) return checking;
    loadPreferences();
    if (background && !updateCheckDue(preferences, Date.now())) return;
    // Reserve the attempt before any asynchronous work, including metadata failures.
    if (!savePreferences({ ...preferences, lastAttempt: Date.now() }) && background) return;
    error = ''; report = null; checkedAt = null;
    clearNotice();
    checking = (async () => {
      await loadInfo();
      if (disposed || !supported()) return;
      const result = await api.check();
      if (disposed) return;
      if (result?.info?.appName !== options.appName || result.info.channel !== info?.channel ||
        (result.available !== null && !result.available?.id)) throw new Error('The update service returned an invalid response.');
      report = result;
      checkedAt = Date.now();
      deferredNotice = (background || page !== 'check-updates') && !!updateNoticeId(report, preferences);
    })().catch(cause => { if (!disposed) error = message(cause); })
      .finally(() => { checking = null; refreshStatus(); });
    refreshStatus();
    return checking;
  }

  function clearNotice() {
    notice?.remove(); notice = null; deferredNotice = false;
  }
  function interact() { lastInteraction = Date.now(); }
  function preferencesChanged(event: StorageEvent) {
    if (event.key !== key && event.key !== null) return;
    loadPreferences();
    if (!updateNoticeId(report, preferences)) clearNotice();
    refreshStatus();
  }
  function tick() {
    if (disposed || document.hidden || !document.hasFocus()) return;
    const busy = activeDialog || !options.canNotify() || document.querySelector('dialog[open], .modal-backdrop, .overlay-panel:not([hidden])');
    if (notice) notice.hidden = !!busy;
    if (busy || Date.now() - lastInteraction < 1800) return;
    if (!checking && supported() && updateCheckDue(preferences, Date.now())) void check(true);
    if (!deferredNotice || notice) return;
    notice = element('aside', 'editor-update-notice');
    notice.setAttribute('aria-label', 'App update available');
    const view = button(options.appName + ' update available', () => show('check-updates', true));
    const dismiss = button('×', () => {
      if (report?.available) savePreferences({ ...preferences, dismissedRelease: report.available.id });
      clearNotice();
    });
    dismiss.setAttribute('aria-label', 'Dismiss this update');
    notice.append(view, dismiss);
    shell().append(notice);
  }
  return {
    commands, show, close,
    start() {
      if (interval || disposed) return;
      loadPreferences();
      void loadInfo();
      document.addEventListener('keydown', interact, { passive: true });
      document.addEventListener('pointerdown', interact, { passive: true });
      window.addEventListener('storage', preferencesChanged);
      interval = setInterval(tick, 15_000);
    },
    dispose() {
      disposed = true; if (interval) clearInterval(interval);
      document.removeEventListener('keydown', interact); document.removeEventListener('pointerdown', interact);
      window.removeEventListener('storage', preferencesChanged);
      close(); clearNotice();
    },
  };
}
