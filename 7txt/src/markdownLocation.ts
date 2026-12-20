import type { TextIndex } from './textIndex';

export type MarkdownLocation = { line: number; top: number };
export type MarkdownBlock = { line: number; element: HTMLElement };

export function blockAtLine<T extends MarkdownBlock>(blocks: T[], line: number) {
  let block = blocks[0];
  for (const next of blocks) {
    if (next.line > line) break;
    block = next;
  }
  return block;
}

export function blockLocation(scroll: HTMLElement, blocks: MarkdownBlock[], preferred?: MarkdownBlock): MarkdownLocation {
  const viewport = scroll.getBoundingClientRect();
  const preferredRect = preferred?.element.getBoundingClientRect();
  if (preferred && preferredRect && preferredRect.top >= viewport.top && preferredRect.top < viewport.bottom) {
    return { line: preferred.line, top: preferredRect.top - viewport.top };
  }
  const edge = viewport.top + 4;
  let low = 0;
  let high = blocks.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (blocks[mid].element.getBoundingClientRect().top <= edge) low = mid + 1;
    else high = mid;
  }
  const previous = blocks[low - 1];
  const block = previous && previous.element.getBoundingClientRect().bottom > edge
    ? previous : blocks[low] ?? previous;
  return { line: block?.line ?? 1, top: Math.max(0, (block?.element.getBoundingClientRect().top ?? viewport.top) - viewport.top) };
}

export function scrollToBlock(scroll: HTMLElement, block: MarkdownBlock | undefined, location: MarkdownLocation) {
  if (!block) {
    scroll.scrollTop = 0;
    return;
  }
  scroll.scrollTop += block.element.getBoundingClientRect().top - scroll.getBoundingClientRect().top - location.top;
}

// A textarea's DOM does not expose wrapped line positions. Measure the
// active buffer only when switching views, with the same font and wrap width.
function measureSource<T>(surface: HTMLTextAreaElement, index: TextIndex, measure: (top: (offset: number) => number) => T): T {
  const style = getComputedStyle(surface);
  const padding = parseFloat(style.paddingTop);
  const lineHeight = parseFloat(style.lineHeight);
  if (surface.wrap === 'off') return measure(offset => padding + (index.positionAt(offset).line - 1) * lineHeight);
  const mirror = document.createElement('div');
  const text = document.createTextNode(surface.value + '\u200B');
  mirror.append(text);
  Object.assign(mirror.style, {
    position: 'fixed', visibility: 'hidden', pointerEvents: 'none', left: '0', top: '0',
    width: `${surface.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)}px`,
    font: style.font, lineHeight: style.lineHeight, letterSpacing: style.letterSpacing,
    tabSize: style.tabSize, whiteSpace: 'pre-wrap', overflowWrap: style.overflowWrap,
  });
  document.body.append(mirror);
  try {
    const range = document.createRange();
    range.setStart(text, 0);
    range.setEnd(text, 1);
    const baseline = range.getBoundingClientRect().top;
    return measure(offset => {
      range.setStart(text, offset);
      range.setEnd(text, offset + 1);
      return padding + range.getBoundingClientRect().top - baseline;
    });
  } finally {
    mirror.remove();
  }
}

export function sourceLocation(surface: HTMLTextAreaElement, index: TextIndex): MarkdownLocation {
  return measureSource(surface, index, top => {
    const cursor = top(surface.selectionStart) - surface.scrollTop;
    if (cursor >= 0 && cursor < surface.clientHeight) {
      return { line: index.positionAt(surface.selectionStart).line, top: cursor };
    }
    let low = 1;
    let high = index.lineCount;
    while (low < high) {
      const mid = Math.ceil((low + high) / 2);
      if (top(index.rangeForLine(mid).start) <= surface.scrollTop + 4) low = mid;
      else high = mid - 1;
    }
    return { line: low, top: Math.max(0, top(index.rangeForLine(low).start) - surface.scrollTop) };
  });
}

export function showSourceLocation(surface: HTMLTextAreaElement, index: TextIndex, location: MarkdownLocation) {
  const start = index.rangeForLine(location.line).start;
  if (index.positionAt(surface.selectionStart).line !== location.line) surface.setSelectionRange(start, start);
  surface.scrollTop = measureSource(surface, index, top => top(surface.selectionStart) - location.top);
}
