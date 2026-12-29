// Runs only on the disposable Windows CI runner, against real Tauri/WebView2
// binaries. CDP is enabled by CI runtime settings, never by
// production configuration. No renderer test API is compiled into either app.
import assert from 'node:assert/strict';
import { spawn, execFile } from 'node:child_process';
import { readFile, writeFile, mkdir, mkdtemp } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

assert.equal(process.platform, 'win32');
const [modulePath, binaryDir, reportDir] = process.argv.slice(2);
const { chromium } = await import(pathToFileURL(resolve(modulePath)).href);
const directory = await mkdtemp(join(tmpdir(), 'editor-native-smoke-'));
await mkdir(reportDir, { recursive: true });
const results = [];
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const installed = await readFile(join(reportDir, 'Windows-installation.json'), 'utf8').then(text => JSON.parse(text.replace(/^\uFEFF/, ''))).catch(() => []);
const ports = { '7TXT': 9222, Yedit: 9223 };
const apps = installed.length ? installed.map(entry => entry.app) : Object.keys(ports);
const normalize = value => value.replaceAll('\u00a0', ' ');

async function eventually(action, message, timeout = 45000) {
  const deadline = Date.now() + timeout;
  let error;
  while (Date.now() < deadline) {
    try { const value = await action(); if (value) return value; }
    catch (e) { error = e; }
    await delay(250);
  }
  throw new Error(`${message}: ${error?.message || 'timed out'}`);
}

async function start(app, args, port) {
  const registration = installed.find(entry => entry.app === app);
  const executable = registration?.executable || join(binaryDir, `${app}.exe`);
  const environment = { ...process.env };
  // SDK environment overrides can shadow the machine policies configured by
  // install-windows-packages.ps1. Use one configuration source on the CI host.
  for (const key of Object.keys(environment)) {
    if (key.toUpperCase().startsWith('WEBVIEW2_')) delete environment[key];
  }
  let child;
  if (registration?.activation) {
    const launchArgs = ['-NoProfile', '-File', resolve('scripts/activate-store-app.ps1'), '-ApplicationId', registration.activation];
    if (args[0]) launchArgs.push('-Document', args[0]);
    const launched = await promisify(execFile)('powershell.exe', launchArgs);
    const pid = Number(launched.stdout.trim());
    assert.ok(Number.isInteger(pid) && pid > 0, 'Packaged app activation must return its PID');
    child = { pid, exitCode: null };
  } else child = spawn(executable, args, {
    env: environment,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  child.stdout?.on('data', chunk => { output += chunk; });
  child.stderr?.on('data', chunk => { output += chunk; });
  child.on?.('error', error => { output += error.message; });
  let browser;
  try {
    await eventually(async () => {
      assert.equal(child.exitCode, null, `${app} exited: ${output}`);
      const response = await fetch(`http://127.0.0.1:${port}/json/version`);
      return response.ok;
    }, `${app} WebView2 startup`);
    browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
    const page = await eventually(() => browser.contexts().flatMap(context => context.pages())
      .find(page => /tauri\.localhost|tauri:/.test(page.url())), `${app} local page`);
    await page.waitForLoadState('domcontentloaded');
    assert.ok(await page.evaluate(() => Boolean(window.__TAURI_INTERNALS__)), 'Use the native IPC bridge');
    return { child, browser, page };
  } catch (error) {
    const diagnostics = await promisify(execFile)('pwsh', ['-NoProfile', '-File', resolve('scripts/windows-diagnostics.ps1'), app, resolve(reportDir)]).catch(e => ({ stdout: e.stdout || '', stderr: e.stderr || e.message }));
    await stop({ child, browser });
    throw new Error(`${error.message}\n${output}\n${diagnostics.stdout}\n${diagnostics.stderr}`);
  }
}

async function stop({ child, browser }) {
  await browser?.close().catch(() => {});
  if (child.pid && child.exitCode === null) {
    await promisify(execFile)('taskkill', ['/PID', String(child.pid), '/T', '/F']).catch(() => {});
  }
  await delay(700);
}

async function verifyPrintLayout(page, app, expected) {
  // Stop at the system dialog boundary on the disposable Windows runner.
  await page.evaluate(() => {
    window.print = () => {
      window.dispatchEvent(new Event('beforeprint'));
      window.printRequested = true;
    };
  });
  await page.keyboard.press('Control+p');
  if (app === 'Yedit') {
    await page.locator('.quick-open-modal').waitFor();
    assert.ok(!await page.evaluate(() => window.printRequested), 'Ctrl+P stays with Quick Open');
    await page.keyboard.press('Escape');
    await page.locator('.quick-open-modal').waitFor({ state: 'hidden' });
    await page.keyboard.press('Control+Shift+p');
    await page.locator('.palette-input input').fill('print');
    await page.locator('.palette-list button').filter({ hasText: 'Print…' }).click();
  }
  await page.waitForFunction(() => window.printRequested);
  const output = page.locator(app === '7TXT' ? '.print-document' : '#print-document');
  assert.equal(await output.isVisible(), false);
  await page.emulateMedia({ media: 'print' });
  assert.equal(await output.isVisible(), true);
  assert.equal((await output.textContent()).replaceAll('\r\n', '\n'), expected);
  assert.equal(await page.locator(app === '7TXT' ? '.app-shell' : '#root').isVisible(), false);
  await page.emulateMedia({ media: 'screen' });
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  assert.equal(await output.isVisible(), false);
}

for (const app of apps) {
  const initial = 'Native Windows fixture — Türkçe ıİşğü\nSecond line\n';
  const saved = `Saved by ${app} on Windows — ıİşğü\nA new line\n`;
  const recovered = `Unsaved recovery in ${app} — ıİ\nKeep this draft\n`;
  const source = join(directory, `${app}.txt`);
  await writeFile(source, initial, 'utf8');
  const registration = installed.find(entry => entry.app === app);
  const checkpoints = [...new Set([registration?.checkpoint || join(process.env.APPDATA, app === '7TXT' ? 'com.gokcol.7txt' : 'com.yedit.desktop', 'recovery', '6d61696e.json'), registration?.checkpointFallback].filter(Boolean))];
  let checkpoint;
  let session;
  try {
    session = await start(app, [source], ports[app]);
    const { page } = session;
    if (process.env.EDITOR_VERIFY_UPDATES === '1' || process.env.EDITOR_VERIFY_STORE_UPDATES === '1') {
      const updateInfo = await page.evaluate(() => window.__TAURI_INTERNALS__.invoke('updates_info'));
      assert.equal(updateInfo.appName, app, 'Native update commands are available to the main window');
      const testPackage = process.env.EDITOR_VERIFY_STORE_UPDATES === '1';
      assert.equal(updateInfo.channel, testPackage ? 'sideloaded' : 'github', 'Update channel matches the native installation signature');
      assert.match(updateInfo.installedVersion, testPackage ? /^\d+\.\d+\.\d+\.\d+$/ : /^\d+\.\d+\.\d+$/);
      const aboutInfo = await page.evaluate(() => window.__TAURI_INTERNALS__.invoke('app_support_info'));
      assert.equal(aboutInfo.platform, 'Windows');
      assert.equal(aboutInfo.reviewLabel, testPackage ? null : 'Star on GitHub');
      const storeId = app === '7TXT' ? '9PB1F4G8F3WH' : '9P3QNM6NK8L4';
      assert.equal(updateInfo.releasesUrl, testPackage ? 'https://apps.microsoft.com/detail/' + storeId : 'https://github.com/gokcol/Editor/releases');
    }
    async function text() {
      return app === '7TXT' ? page.locator('textarea.editor:not(.editor-secondary)').inputValue()
        : page.locator('.monaco-editor .view-lines').first().innerText().then(normalize);
    }
    await eventually(async () => (await text()).includes('Native Windows fixture'), `${app} external file open`);
    const editor = app === '7TXT' ? page.locator('textarea.editor:not(.editor-secondary)') : page.locator('.monaco-editor textarea').first();
    await editor.focus();
    await page.keyboard.press('Control+Home');
    await page.keyboard.press('Control+a');
    await page.keyboard.insertText(saved);
    await page.keyboard.press('Control+s');
    await eventually(async () => (await readFile(source, 'utf8')).replaceAll('\r\n', '\n') === saved, `${app} Ctrl+S native file save`);
    await page.keyboard.press('Control+a');
    await page.keyboard.insertText(recovered);
    await eventually(async () => {
      for (const candidate of checkpoints) {
        if ((await readFile(candidate, 'utf8').catch(() => '')).includes('Keep this draft')) {
          checkpoint = candidate; return true;
        }
      }
      return false;
    }, `${app} durable recovery checkpoint in ${checkpoints.join(' or ')}`);
    assert.ok(!(await readFile(checkpoint, 'utf8')).includes('Recovery could not be saved'));
    await page.screenshot({ path: join(reportDir, `${app}-Windows-editing.png`) });
    const verifyPrint = process.env.EDITOR_VERIFY_UPDATES === '1' || process.env.EDITOR_VERIFY_STORE_UPDATES === '1';
    if (verifyPrint) await verifyPrintLayout(page, app, recovered);
    await stop(session); session = undefined;
    session = await start(app, [], ports[app]);
    await eventually(async () => app === '7TXT'
      ? (await session.page.locator('textarea.editor:not(.editor-secondary)').inputValue()).includes('Keep this draft')
      : normalize(await session.page.locator('.monaco-editor .view-lines').first().innerText()).includes('Keep this draft'), `${app} recovery after crash`);
    await session.page.screenshot({ path: join(reportDir, `${app}-Windows-recovery.png`) });
    results.push({ app, nativeFileOpen: true, unicodeSave: true, recoveryCheckpoint: true, crashRecovery: true,
      printLayout: verifyPrint || undefined, checkpoint });
  } catch (error) {
    await session?.page.screenshot({ path: join(reportDir, `${app}-Windows-failure.png`) }).catch(() => {});
    throw error;
  } finally {
    if (session) await stop(session);
    await writeFile(join(reportDir, 'Windows-smoke.json'), JSON.stringify(results, null, 2) + '\n');
  }
}

const verifyVisualMarkdown = process.env.EDITOR_VERIFY_UPDATES === '1'
  || process.env.EDITOR_VERIFY_STORE_UPDATES === '1';
if (apps.includes('7TXT') && verifyVisualMarkdown) {
  const path = join(directory, 'Visual Markdown.md');
  const source = '# Visual Markdown\n\nA **visual** smoke test.\n\n| Task | Status |\n| --- | --- |\n| Draft | Ready |\n';
  await writeFile(path, source, 'utf8');
  const session = await start('7TXT', [path], 9222);
  const { page } = session;
  try {
    const sourceEditor = page.locator('textarea.editor:not(.editor-secondary)');
    await eventually(async () => await sourceEditor.inputValue() === source, '7TXT Markdown file open');
    await page.getByRole('button', { name: 'Preview', exact: true }).click();
    await page.getByRole('button', { name: 'Edit formatted Markdown' }).click();
    const visual = page.getByRole('textbox', { name: 'Visual Markdown editor' });
    await visual.waitFor({ state: 'visible' });
    assert.equal(await sourceEditor.inputValue(), source, 'Entering the visual editor preserves the Markdown');
    await visual.getByRole('cell', { name: 'Ready', exact: true }).click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Add row below', exact: true }).click();
    assert.equal(await visual.getByRole('row').count(), 3);

    await page.getByRole('button', { name: 'Find and replace', exact: true }).click();
    await page.getByRole('searchbox', { name: 'Find in document' }).fill('visual smoke');
    await page.getByRole('searchbox', { name: 'Replace with' }).fill('formatted');
    await page.getByRole('button', { name: 'All', exact: true }).click();
    assert.match(await visual.innerText(), /A formatted test\./);
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await eventually(async () => (await readFile(path, 'utf8')).includes('A **formatted** test.'), '7TXT saved formatted edits to disk');
    results.find(result => result.app === '7TXT').nativeVisualMarkdown = true;
    await writeFile(join(reportDir, 'Windows-smoke.json'), JSON.stringify(results, null, 2) + '\n');
  } catch (error) {
    await page.screenshot({ path: join(reportDir, '7TXT-Visual-Markdown-failure.png') }).catch(() => {});
    throw error;
  } finally {
    await stop(session);
  }
}
console.log(JSON.stringify(results, null, 2));

if (process.env.EDITOR_STORE_SCREENSHOTS === '1') {
  const fixtures = [
    ['7TXT', '01-text', 'Project notes.txt', 'Project notes\n=============\n\nRelease checklist\n\n- Review the draft\n- Keep sources in ordinary files\n- Save a local copy\n\nUnicode works here: Türkçe ıİşğü, café, 日本語.\n\nAll examples in these screenshots are fictional.\n'],
    ['7TXT', '02-markdown', 'Planning.md', '# Project planning\n\nA clear plan, kept in a local Markdown file.\n\n## This week\n\n- [x] Collect ideas\n- [x] Write a first draft\n- [ ] Review and share\n\n## Milestones\n\n| Stage | Status |\n| --- | --- |\n| Draft | Ready |\n| Review | Next |\n\n## Notes\n\nKeep **important details** easy to find.\n'],
    ['Yedit', '01-code', 'Project.json', '{\n  "project": "Local workspace",\n  "version": "1.0",\n  "tasks": [\n    { "name": "Draft", "done": true },\n    { "name": "Review", "done": false }\n  ],\n  "notes": "Fictional example data"\n}\n'],
    ['Yedit', '02-diagram', 'Workflow.mmd', 'flowchart TD\n  A[Collect ideas] --> B[Write a draft]\n  B --> C{Review complete?}\n  C -->|Yes| D[Save and share]\n  C -->|Revise| B\n'],
  ];
  const evidence = [];
  for (const [app, label, filename, source] of fixtures.filter(([app]) => apps.includes(app))) {
    const path = join(directory, filename); await writeFile(path, source);
    const session = await start(app, [path], app === '7TXT' ? 9222 : 9223);
    try {
      const { page } = session;
      await page.setViewportSize({ width: 1600, height: 1000 });
      await eventually(async () => app === '7TXT'
        ? (await page.locator('textarea.editor:not(.editor-secondary)').inputValue()).includes(source.split('\n')[0])
        : normalize(await page.locator('.monaco-editor .view-lines').first().innerText()).includes(source.split('\n')[0]), `${app} screenshot document open`);
      if (app === '7TXT' && filename.endsWith('.md') && !await page.locator('.preview-pane').isVisible()) {
        await page.locator('button[data-action="toggle-preview"]').first().click();
      }
      if (app === 'Yedit') {
        const render = page.getByRole('button', { name: 'Render preview', exact: true });
        if (await render.count()) await render.click();
        const references = page.locator('button[title="Hide references"]');
        if (await references.count()) await references.click();
        await page.locator('button[title="Fit output to the canvas"]').click();
      }
      await delay(4500);
      const screenshot = `${app}-${label}.png`;
      await page.screenshot({ path: join(reportDir, screenshot) });
      evidence.push({ app, screenshot, filename, width: 1600, height: 1000, fictionalDocument: true,
        capture: 'Native Windows WebView2 renderer in installed MSIX test identity; same released executable as unsigned Store package. No marketing overlays or post-capture resizing.' });
    } finally { await stop(session); }
  }
  await writeFile(join(reportDir, 'screenshot-provenance.json'), JSON.stringify(evidence, null, 2) + '\n');
}
