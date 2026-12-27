/**
 * Copies text to the clipboard. navigator.clipboard exists only in a secure
 * context (HTTPS or localhost), and phones open the app over plain HTTP on the
 * home network, so fall back to the older execCommand there.
 * Call it directly from a click: browsers refuse to copy otherwise.
 */
export async function copyText(text: string): Promise<void> {
  if (window.isSecureContext) return navigator.clipboard.writeText(text);

  const previousFocus = document.activeElement;
  const area = document.createElement('textarea');
  area.value = text;
  area.readOnly = true; // Keeps the phone keyboard closed.
  // 16px stops iOS from zooming in on focus.
  area.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px';
  document.body.append(area);
  try {
    area.focus({ preventScroll: true });
    area.setSelectionRange(0, text.length);
    if (!document.execCommand('copy')) throw new Error('Couldn’t copy the list');
  } finally {
    area.remove();
    if (previousFocus instanceof HTMLElement) previousFocus.focus({ preventScroll: true });
  }
}
