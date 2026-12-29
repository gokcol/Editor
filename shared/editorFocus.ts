// A native dialog may collapse selections when it returns focus, particularly
// in Chromium. Save both endpoints (including direction) before leaving the
// editor. Monaco owns its own selection, independent of its hidden input.
export function rememberFocus(fallback: () => void): () => void {
  const target = document.activeElement;
  if (!(target instanceof HTMLElement) || target === document.body) return fallback;
  let restore: (() => void) | undefined;
  if (target instanceof HTMLTextAreaElement && target.matches('.editor')) {
    const { selectionStart, selectionEnd, selectionDirection, scrollTop, scrollLeft, value } = target;
    restore = () => {
      if (target.value !== value) return;
      target.setSelectionRange(selectionStart, selectionEnd, selectionDirection);
      target.scrollTo(scrollLeft, scrollTop);
    };
  } else if (target.isContentEditable) {
    const selection = window.getSelection();
    if (selection?.anchorNode && selection.focusNode) {
      const { anchorNode, anchorOffset, focusNode, focusOffset } = selection;
      const valid = (node: Node, offset: number) =>
        target.contains(node) && offset <= (node.nodeValue?.length ?? node.childNodes.length);
      restore = () => {
        if (valid(anchorNode, anchorOffset) && valid(focusNode, focusOffset)) {
          selection.setBaseAndExtent(anchorNode, anchorOffset, focusNode, focusOffset);
        }
      };
    }
  }
  return () => {
    if (!target.isConnected) return fallback();
    target.focus({ preventScroll: true });
    restore?.();
  };
}
