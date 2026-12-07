/**
 * Copies text to the clipboard. A pending text is handed to the clipboard as a
 * promise (`ClipboardItem`) so the write stays tied to the click that started it,
 * which Safari requires; elsewhere it falls back to `writeText` once resolved.
 * Rejects when the browser refuses (no permission, or an insecure http origin).
 */
export async function copyText(text: string | Promise<string>): Promise<void> {
  const clipboard =
    typeof navigator === 'undefined' ? undefined : navigator.clipboard;
  if (!clipboard)
    throw new Error(
      'The clipboard is not available here (it needs HTTPS or localhost).',
    );
  if (
    typeof text !== 'string' &&
    typeof ClipboardItem !== 'undefined' &&
    typeof clipboard.write === 'function'
  ) {
    try {
      const blob = text.then(
        (value) => new Blob([value], { type: 'text/plain' }),
      );
      await clipboard.write([new ClipboardItem({ 'text/plain': blob })]);
      return;
    } catch {
      // Older engines refuse a promised item: retry with the resolved text.
    }
  }
  await clipboard.writeText(await text);
}
