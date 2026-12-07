import { afterEach, describe, expect, it, vi } from 'vitest';
import { copyText } from './clipboard';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('copyText', () => {
  it('writes text with writeText', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    await copyText('hello');
    expect(writeText).toHaveBeenCalledWith('hello');
  });

  it('waits for a pending text without ClipboardItem', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    vi.stubGlobal('ClipboardItem', undefined);
    await copyText(Promise.resolve('later'));
    expect(writeText).toHaveBeenCalledWith('later');
  });

  it('rejects when the clipboard is missing (insecure origin)', async () => {
    vi.stubGlobal('navigator', {});
    await expect(copyText('x')).rejects.toThrow(/HTTPS or localhost/);
  });

  it('rejects when the browser refuses the write', async () => {
    vi.stubGlobal('navigator', {
      clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
    });
    await expect(copyText('x')).rejects.toThrow('denied');
  });
});
