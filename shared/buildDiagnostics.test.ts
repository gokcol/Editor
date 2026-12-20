import assert from 'node:assert/strict';
import test from 'node:test';
import { parseBuildDiagnostics, projectDiagnosticPath } from '../src/engine/buildDiagnostics.ts';

test('LaTeX keeps the full filename, line, and optional column across repeated logs', () => {
  const error = 'C:\\Drafts\\My Book\\chapters\\intro.tex:14:3: Undefined control sequence.';
  const [issue, extra] = parseBuildDiagnostics(`${error}\r\n${error}`, 'latex');
  assert.deepEqual(issue, {
    path: 'C:\\Drafts\\My Book\\chapters\\intro.tex', line: 14, column: 3,
    message: 'Undefined control sequence.', severity: 'error',
  });
  assert.equal(extra, undefined);
  assert.equal(parseBuildDiagnostics('! Missing $ inserted.\nl.21 item', 'latex')[0].line, 21);
  const legacy = parseBuildDiagnostics('(./book.tex\n(./chapters/intro.tex\n! Missing $ inserted.\nl.21 item\n)', 'both');
  assert.equal(legacy[0].path, './chapters/intro.tex');
});

test('Python traceback frames retain their files and show the failing frame first', () => {
  const issues = parseBuildDiagnostics(`Traceback (most recent call last):
  File "/tmp/current buffer.py", line 8, in <module>
    prepare()
  File "/notes/helpers.py", line 42, in prepare
    raise ValueError("example")
ValueError: example
`, 'python');
  assert.deepEqual(issues.map(({ path, line, message }) => [path, line, message]), [
    ['/notes/helpers.py', 42, 'ValueError: example'],
    ['/tmp/current buffer.py', 8, 'ValueError: example'],
  ]);
});

test('Build paths resolve from the working folder and stay inside the project', () => {
  const root = 'C:\\Drafts\\My Book';
  assert.equal(projectDiagnosticPath('c:\\drafts\\my book\\Chapters\\Intro.tex', root), 'chapters/intro.tex');
  assert.equal(projectDiagnosticPath('../intro.tex', '/notes', 'chapters'), 'intro.tex');
  assert.equal(projectDiagnosticPath('./helper.py', '/notes', 'scripts'), 'scripts/helper.py');
  assert.equal(projectDiagnosticPath('../../other.py', '/notes', 'scripts'), undefined);
  assert.equal(projectDiagnosticPath('/notes-backup/main.tex', '/notes'), undefined);
  assert.equal(projectDiagnosticPath('/notes/../private/main.tex', '/notes'), undefined);
});
