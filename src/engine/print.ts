import type { DocumentModel } from '../types';
import { printableMarkdown } from './markdown';

function clearPrintDocument() {
  document.getElementById('print-document')?.remove();
}

export async function printDocument({ value, sourceType }: Pick<DocumentModel, 'value' | 'sourceType'>) {
  // Monaco only mounts the visible lines. Print a snapshot of the entire buffer
  // outside the scaled workbench, including changes that haven't been saved.
  const output = document.createElement('article');
  output.id = 'print-document';
  if (sourceType === 'markdown') {
    output.append(printableMarkdown(value));
    output.classList.add('print-markdown');
  }
  if (!output.textContent?.trim() && !output.querySelector('hr, input[type="checkbox"]')) {
    output.textContent = value;
    output.classList.remove('print-markdown');
  }

  // The native sheet opens asynchronously and can request several previews.
  // Keep the snapshot until printing finishes, or replace it on the next print.
  clearPrintDocument();
  document.body.append(output);
  window.addEventListener('afterprint', clearPrintDocument, { once: true });
  try {
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    await window.print();
  } catch (error) {
    window.removeEventListener('afterprint', clearPrintDocument);
    clearPrintDocument();
    throw error;
  }
}
