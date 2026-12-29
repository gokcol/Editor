// Run after building the renderers. Only the desktop and update services are
// replaced, in Vite's test transform. No network or real Store actions.
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { createServer } from 'vite';

const { values } = parseArgs({ options: {
  engine: { type: 'string', default: 'webkit' }, 'playwright-module': { type: 'string' },
  screenshots: { type: 'string' }, app: { type: 'string' },
} });
const pw = await import(values['playwright-module'] ? pathToFileURL(resolve(values['playwright-module'])).href : 'playwright');
const root = fileURLToPath(new URL('../', import.meta.url));
const browser = await pw[values.engine].launch();
if (values.screenshots) await mkdir(values.screenshots, { recursive: true });
const products = JSON.parse(await readFile(resolve(root, 'packaging/windows/msix/products.json'), 'utf8'));

async function run(app) {
  const text = app === '7TXT';
  const folder = text ? resolve(root, '7txt') : root;
  const config = JSON.parse(await readFile(resolve(folder, 'src-tauri/tauri.conf.json'), 'utf8'));
  const version = JSON.parse(await readFile(resolve(folder, 'package.json'), 'utf8')).version;
  assert.equal(config.version, version);
  assert.equal(config.productName, app);
  assert.equal(config.identifier, text ? 'com.gokcol.7txt' : 'com.yedit.desktop');
  assert.equal(products[app].packageVersion, version + '.0');
  assert.equal(products[app].storeId, text ? '9PB1F4G8F3WH' : '9P3QNM6NK8L4');
  const server = await createServer({
    root: folder, configFile: text ? false : undefined, logLevel: 'error',
    server: { host: '127.0.0.1', port: 0, fs: { allow: [root] } },
    resolve: { alias: text ? [{ find: /^@tauri-apps\/api\/(core|event|webview)$/, replacement: resolve(folder, 'tests/desktopMock.ts') }] : [] },
    plugins: [{ name: 'test-information', enforce: 'pre', transform(code, id) {
      if (id.endsWith('/desktop/browser.ts')) return code.replace('updates: unavailableUpdatesApi()', 'updates: window.testApi')
        .replace(/onMenuAction: [^\n]+/, 'onMenuAction: (cb) => { window.menu = cb; return () => {}; },');
      if (id.endsWith('/src/App.tsx')) return code.replace('editorRef.current = editor;', 'editorRef.current = editor; window.testEditor = editor;');
      if (id.endsWith('/7txt/src/main.ts')) return code.replace('createNativeUpdatesApi(),', 'window.testApi,') +
        '\nwindow.menu = (id) => window.__desktopTest.emit("menu-action",id); window.ready = () => recoveryReady && !shell.inert;';
      if (id.endsWith('/shared/updates.ts')) return code.replace('interval = setInterval(tick, 15_000);',
        'window.tick = () => { lastInteraction = 0; tick(); };');
    } }],
  });
  await server.listen();
  const url = 'http://127.0.0.1:' + server.httpServer.address().port;
  try {
    for (const mode of ['github', 'store', 'macStore', 'unlisted', 'sideloaded', 'automatic']) {
      const channel = mode === 'automatic' ? 'github' : mode === 'unlisted' ? 'macStore' : mode;
      const apple = channel === 'macStore';
      const mac = apple || (channel === 'github' && values.engine === 'webkit');
      const mod = mac ? 'Meta' : 'Control';
      const page = await browser.newPage({ viewport: { width: 1240, height: 830 } });
      page.setDefaultTimeout(7000);
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.route('**/*', route => new URL(route.request().url()).origin === url ? route.continue() : route.abort());
      const key = app.toLowerCase() + ':updates:v1';
      await page.addInitScript(({ app, version, mode, channel, mac, key }) => {
        if (window !== window.top) return;
        Object.defineProperty(navigator, 'platform', { value: mac ? 'MacIntel' : 'Win32' });
        Object.defineProperty(navigator, 'clipboard', { value: { write: async () => {}, writeText: async text => { window.copied = text; } } });
        const theme = channel === 'github' ? 'light' : 'dark';
        localStorage.setItem('7txt:ui-theme:v1', theme === 'dark' ? 'graphite' : theme);
        localStorage.setItem('yedit-settings', JSON.stringify({ appearance: theme, uiScale: 100 }));
        localStorage.setItem('yedit:durable-recovery', JSON.stringify({ savedAt: Date.now(), payload: {
          documents: [{ id: 'fixture', name: 'live.py', sourceType: 'python', value: 'unsaved source\nnext line', dirty: true, revision: 3 }],
          activeId: 'fixture',
        } }));
        if (mode === 'automatic') localStorage.setItem(key, JSON.stringify({ automatic: true }));
        const info = { appName: app, installedVersion: channel === 'store' ? version + '.0' : version,
          channel, build: channel === 'macStore' ? 42 : null, releasesUrl: mode === 'unlisted' ? null : 'fixture' };
        window.checks = 0;
        window.actions = [];
        window.result = 'available';
        window.testApi = {
          native: true, info: async () => info,
          support: async destination => { window.actions.push(destination); },
          open: async destination => { window.actions.push(destination); },
          check: async () => {
            window.checks++;
            if (window.result === 'timeout') throw new Error('Request timed out');
            if (window.result === 'broken') return {};
            if (window.result === 'pending') await new Promise(resolve => { window.finish = resolve; });
            return { info, available: window.result === 'current' ? null :
              { id: 'v2.0.0', title: app + ' 2.0.0 is available', notes: '<img onerror=alert(1)>', url: 'fixture' } };
          },
        };
      }, { app, version, mode, channel, mac, key });
      await page.goto(url);
      await page.waitForFunction(text ? () => window.ready?.() : () => window.menu && window.testEditor, null, { timeout: 20000 });
      const menu = id => page.evaluate(action => window.menu(action), id);
      const dialog = page.locator('dialog.editor-info[open]');
      const close = async () => {
        await page.keyboard.press('Escape');
        await dialog.waitFor({ state: 'detached' });
      };
      const current = async name => {
        await page.locator('dialog[open][data-page="' + name + '"]').waitFor();
        assert.equal(await page.locator('dialog[open], .modal-backdrop').count(), 1);
      };
      const palette = async query => {
        await page.keyboard.press(mod + '+Shift+p');
        const input = page.locator(text ? '.command-palette input' : '.palette-input input');
        await input.fill(query);
        await input.press('Enter');
      };
      const capture = async suffix => {
        if (values.screenshots) await page.screenshot({ path: resolve(values.screenshots, app + '-' + values.engine + '-' + mode + '-' + suffix + '.png') });
      };
      const editor = page.locator('textarea.editor:not(.editor-secondary)');
      if (text) {
        await editor.fill('unsaved source\nnext line');
        await editor.evaluate(el => { el.focus(); el.setSelectionRange(3, 7); });
      } else await page.evaluate(() => { window.testEditor.focus(); window.testEditor.setSelection({ startLineNumber: 1, startColumn: 4, endLineNumber: 1, endColumn: 8 }); });
      const snapshot = () => page.evaluate(isText => {
        const el = document.querySelector('textarea.editor:not(.editor-secondary)');
        return isText ? [el.value, el.selectionStart, el.selectionEnd] : [window.testEditor.getValue(), window.testEditor.getSelection()];
      }, text);
      const before = await snapshot();
      assert.match(before[0], /unsaved source/);
      await page.evaluate(() => window.tick());
      if (mode === 'automatic') {
        await page.waitForFunction(() => window.checks === 1);
        await page.evaluate(() => window.tick());
        const notice = page.locator('.editor-update-notice');
        await notice.waitFor();
        assert.equal(await dialog.count(), 0);
        assert.deepEqual(await snapshot(), before);
        await notice.getByLabel('Dismiss this update').click();
        await page.evaluate(() => window.tick());
        assert.equal(await notice.count(), 0);
        assert.equal(await page.evaluate(() => window.checks), 1);
        assert.equal(await page.evaluate(k => JSON.parse(localStorage[k]).dismissedRelease, key), 'v2.0.0');
        assert.deepEqual(await page.evaluate(() => window.actions), []);
        await page.close();
        console.log(app, mode, 'passed');
        continue;
      }
      await menu('about');
      await current('about');
      assert.equal(await dialog.locator('h2').innerText(), app);
      assert.equal(await dialog.locator('.info-header p').innerText(), text ? 'Text editor' : 'Code editor');
      assert.ok(await dialog.locator('img').evaluate(img => img.naturalWidth > 0));
      const expected = 'Version ' + version + (apple ? ' · Build 42' : '');
      assert.equal(await dialog.locator('.info-copy').innerText(), expected);
      await dialog.locator('.info-copy').click();
      assert.equal(await page.evaluate(() => window.copied), app + ' ' + expected);
      assert.equal(await dialog.locator('.info-copy-result').innerText(), 'Copied');
      const labels = await dialog.locator('.info-row strong').allInnerTexts();
      const feedback = channel === 'github' ? 'Star on GitHub' : channel === 'store' ? 'Rate on Microsoft Store' : 'Rate on the Mac App Store';
      const updates = apple ? 'Open Mac App Store' : 'Check for Updates…';
      const rate = !['sideloaded', 'unlisted'].includes(mode);
      assert.deepEqual(labels, mode === 'unlisted' ? ['What’s New'] : ['What’s New', updates, ...(rate ? [feedback] : [])]);
      await page.context().setOffline(true);
      await dialog.locator('.info-x').focus();
      await page.keyboard.press('Shift+Tab');
      assert.ok(await dialog.locator('.info-done').evaluate(el => el === document.activeElement));
      await page.keyboard.press('Tab');
      assert.ok(await dialog.locator('.info-x').evaluate(el => el === document.activeElement));
      await capture('about');
      await dialog.locator('.info-row').first().press('Enter');
      await current('whats-new');
      assert.deepEqual(await dialog.locator('h3').allInnerTexts(), ['New', 'Improved', 'Fixed', 'Previous releases']);
      assert.equal(await dialog.locator('details[open]').count(), 0);
      assert.match(await dialog.locator('summary').first().innerText(), /^1\.0\.6/);
      await dialog.locator('summary').filter({ hasText: '1.0.5' }).click();
      assert.match(await dialog.locator('details[open]').innerText(), text ? /Markdown/ : /Python/);
      assert.equal(await dialog.locator('.info-row').count(), rate ? 1 : 0);
      await capture('history');
      await menu('help-getting-started');
      await current('help-getting-started');
      assert.match(await dialog.innerText(), text ? /Focused Reading/ : /Safe Mode/);
      await dialog.getByText('Keyboard Shortcuts', { exact: true }).click();
      await current('help-shortcuts');
      assert.match(await dialog.innerText(), text ? /Print/ : /Quick [Oo]pen/);
      await close();
      assert.deepEqual(await snapshot(), before);
      assert.deepEqual(await page.evaluate(() => [window.checks, window.actions]), [0, []]);
      await palette('About ' + app);
      await current('about');
      await close();
      assert.deepEqual(await snapshot(), before);
      await palette("What's New");
      await current('whats-new');
      await dialog.locator('.info-back').click();
      await dialog.getByText('Privacy', { exact: true }).click();
      await current('privacy');
      assert.match(await dialog.innerText(), /Optional AI/);
      await dialog.locator('.info-back').click();
      assert.deepEqual(await page.evaluate(() => [window.checks, window.actions]), [0, []]);
      if (rate) {
        await dialog.getByText(feedback, { exact: true }).click();
        assert.deepEqual(await page.evaluate(() => window.actions), ['feedback']);
      }
      if (apple) {
        if (mode !== 'unlisted') {
          await dialog.getByText(updates, { exact: true }).click();
          assert.deepEqual(await page.evaluate(() => window.actions), ['feedback', 'releases']);
        }
        await close();
        await menu('check-updates');
        assert.equal(await page.evaluate(() => window.checks), 0);
        await page.waitForFunction(count => window.actions.length === count, mode === 'unlisted' ? 0 : 3);
        assert.equal(await dialog.count(), 0);
      } else {
        await dialog.getByText(updates, { exact: true }).click();
        await current('check-updates');
        const state = async name => page.locator('.editor-update-state[data-state="' + name + '"]').waitFor();
        if (mode === 'sideloaded') {
          await state('error');
          assert.equal(await dialog.locator('input').count(), 0);
          assert.equal(await page.evaluate(() => window.checks), 0);
          await dialog.getByText('Open Microsoft Store', { exact: true }).click();
        } else {
          await state('available');
          assert.equal(await dialog.locator('.editor-update-automatic').isChecked(), false);
          assert.equal(await dialog.locator('.editor-update-notes').innerText(), '<img onerror=alert(1)>');
          assert.equal(await dialog.locator('.editor-update-download').isVisible(), mode === 'github');
          await capture('available');
          for (const result of ['timeout', 'broken', 'pending']) {
            await page.evaluate(value => { window.result = value; }, result);
            await dialog.locator('.editor-update-check').click();
            if (result === 'pending') {
              await state('checking');
              await menu('check-updates');
              await page.evaluate(() => { window.result = 'current'; window.finish(); });
              await state('current');
            } else {
              await state('error');
              assert.equal(await dialog.locator('.editor-update-check').innerText(), 'Retry');
              assert.equal(await dialog.locator('.editor-update-download').isVisible(), false);
            }
          }
          assert.equal(await page.evaluate(() => window.checks), 4);
          await dialog.locator('.editor-update-automatic').check();
          await page.evaluate(() => { window.result = 'timeout'; });
          await dialog.locator('.editor-update-check').click();
          await state('error');
        }
        await close();
        await page.evaluate(() => window.tick());
        assert.equal(await page.evaluate(() => window.checks), mode === 'sideloaded' ? 0 : 5);
      }
      await page.context().setOffline(false);
      if (mode === 'github') {
        await palette('Help & tutorials');
        await current('help-getting-started');
        await close();
        await palette('Check for Updates');
        await current('check-updates');
        await dialog.locator('.editor-update-state[data-state="error"]').waitFor();
        await dialog.locator('.info-done').click();
        await dialog.waitFor({ state: 'detached' });
      }
      await page.keyboard.press(mod + '+,');
      if (text) {
        await current('settings');
        await dialog.getByLabel('Interface size').selectOption('very-large');
        await close();
      } else {
        await page.locator('.settings-modal').waitFor();
        await page.keyboard.press('Escape');
        await page.locator('.settings-modal').waitFor({ state: 'hidden' });
      }
      await page.setViewportSize({ width: 365, height: 385 });
      await page.evaluate(() => document.querySelector('.app-shell').style.setProperty('--ui-scale', '1.35'));
      await menu('about');
      await current('about');
      await capture('compact');
      for (const name of ['about', 'whats-new', 'help-getting-started', 'help-shortcuts']) {
        await menu(name);
        await current(name);
        const fits = await dialog.evaluate(el => {
          const body = el.querySelector('.info-body');
          body.scrollTop = body.scrollHeight;
          const footer = el.querySelector('.info-done').getBoundingClientRect();
          return body.scrollWidth <= body.clientWidth + 1 && footer.bottom <= innerHeight && footer.right <= innerWidth;
        });
        assert.ok(fits, name + ' must fit at increased scale');
      }
      await close();
      assert.deepEqual(await snapshot(), before);
      if (mode === 'github') {
        await page.setViewportSize({ width: 1240, height: 830 });
        if (text) await menu('close');
        else await page.locator('.tab-close').first().click();
        const confirmation = page.locator('dialog.tab-close-confirmation');
        await confirmation.waitFor();
        await menu('about');
        assert.equal(await dialog.count(), 0);
        // This is a synthetic dirty fixture in a fresh isolated context.
        await confirmation.locator('.discard').click();
        await confirmation.waitFor({ state: 'detached' });
        if (!text) await page.locator('.empty-workspace-shell').waitFor();
        await palette('About ' + app);
        await current('about');
        await close();
        await menu('settings');
        if (text) await current('settings');
        else await page.locator('.settings-modal').waitFor();
        await page.keyboard.press('Escape');
        if (text) {
          await menu('new-markdown');
          await menu('mode-edit');
          await editor.fill('A passage to keep.');
          await menu('mode-visual');
          const visual = page.locator('.visual-document [contenteditable=true]').first();
          await visual.waitFor();
          await visual.evaluate(el => {
            el.focus();
            const line = el.querySelector('p').firstChild;
            window.getSelection().setBaseAndExtent(line, 2, line, 9);
          });
          await page.waitForFunction(() => window.getSelection().toString() === 'passage');
          await menu('about');
          await current('about');
          await dialog.locator('.info-row').first().click();
          await current('whats-new');
          await close();
          assert.equal(await page.evaluate(() => window.getSelection().toString()), 'passage');
          await palette('About 7TXT');
          await current('about');
          await close();
          assert.equal(await page.evaluate(() => window.getSelection().toString()), 'passage');
          assert.equal(await visual.innerText(), 'A passage to keep.');
        } else {
          await menu('settings');
          await page.locator('.settings-about-button').click();
          await current('about');
          await close();
        }
      }
      assert.deepEqual(errors, []);
      await page.close();
      console.log(values.engine, app, mode, 'passed');
    }
  } finally { await server.close(); }
}
try {
  for (const app of values.app ? [values.app] : ['7TXT', 'Yedit']) await run(app);
} finally { await browser.close(); }
