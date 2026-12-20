type Diagnostic = {
  path?: string;
  line: number;
  column?: number;
  message: string;
  severity: 'error' | 'warning';
};

const texLocation = /^\s*(.+?\.(?:tex|ltx|sty|cls|bib)):(\d+)(?::(\d+))?:\s*(.+)$/i;
const texInput = /\((?:"([^"]+\.(?:tex|ltx|sty|cls|bib))"|([^()\s]+\.(?:tex|ltx|sty|cls|bib)))(?=[\s()]|$)|[()]/gi;
const pythonFrame = /^\s*File "([^"]+)", line (\d+)(?:, in .*)?$/;
const pythonException = /^([\w.]+(?:: .*)?)$/;

export function parseBuildDiagnostics(log: string, language: 'latex' | 'python' | 'both'): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  const seen = new Set<string>();
  const pythonFrames: { path: string; line: number }[] = [];
  const texInputs: Array<string | undefined> = [];
  let texError: Pick<Diagnostic, 'path' | 'message'> | undefined;
  function add(diagnostic: Diagnostic) {
    const key = JSON.stringify(diagnostic);
    if (diagnostic.line < 1 || !Number.isSafeInteger(diagnostic.line) || seen.has(key)) return;
    seen.add(key);
    diagnostics.push(diagnostic);
  }
  function finishTraceback(message: string) {
    for (const frame of pythonFrames.reverse()) add({ ...frame, message, severity: 'error' });
    pythonFrames.length = 0;
  }
  for (const line of log.split(/\r?\n/)) {
    if (language !== 'python') {
      const location = texLocation.exec(line);
      if (location) {
        const [, path, number, column, message] = location;
        add({ path, line: Number(number), column: column ? Number(column) : undefined, message,
          severity: /\bwarning\b/i.test(message) ? 'warning' : 'error' });
        texError = undefined;
        continue;
      }
      if (line.startsWith('! ')) {
        texError = { path: [...texInputs].reverse().find(Boolean), message: line.slice(2) };
        continue;
      }
      const fallback = /^l\.(\d+)\s/.exec(line);
      if (fallback && texError) {
        add({ ...texError, line: Number(fallback[1]), severity: 'error' });
        texError = undefined;
        continue;
      }
      for (const marker of line.matchAll(texInput)) {
        if (marker[0] === ')') texInputs.pop();
        else texInputs.push(marker[1] ?? marker[2]);
      }
    }
    if (language !== 'latex') {
      if (line.startsWith('Traceback ')) finishTraceback('Python traceback');
      const frame = pythonFrame.exec(line);
      if (frame) pythonFrames.push({ path: frame[1], line: Number(frame[2]) });
      else if (pythonFrames.length && pythonException.test(line)) finishTraceback(line);
    }
  }
  finishTraceback('Python traceback');
  return diagnostics;
}

function portablePath(path: string) {
  return path.replaceAll('\\', '/').replace(/^\/\/\?\/UNC\//i, '//').replace(/^\/\/\?\//, '');
}

export function buildPathKey(path: string, windows: boolean) {
  const normalized = portablePath(path).replace(/\/+$/, '');
  return windows ? normalized.toLowerCase() : normalized;
}

export function projectDiagnosticPath(path: string, root: string, folder = '') {
  const windows = /^[a-z]:|^\/\//i.test(portablePath(root));
  const rootPath = buildPathKey(root, windows);
  const reported = portablePath(path);
  const absolute = /^(?:\/|[a-z]:)/i.test(reported);
  if (absolute && !buildPathKey(reported, windows).startsWith(`${rootPath}/`)) return undefined;
  const parts: string[] = [];
  const relative = absolute ? reported.slice(rootPath.length + 1) : [folder, reported].filter(Boolean).join('/');
  for (const part of relative.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (!parts.length) return undefined;
      parts.pop();
    } else parts.push(part);
  }
  return buildPathKey(parts.join('/'), windows) || undefined;
}
