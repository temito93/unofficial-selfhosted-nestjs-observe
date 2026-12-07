import { describe, expect, it } from 'vitest';
import {
  CODE_LINE_CUT,
  limitCodeFrames,
  maskPrivateKeyBlocks,
  MAX_CODE_FRAME_CONTEXT_LINES,
  MAX_CODE_FRAME_PATH_LENGTH,
  MAX_CODE_FRAMES,
  MAX_CODE_FRAMES_CHARS,
  MAX_CODE_LINE_LENGTH,
  sanitizeCodeFrames,
  withSanitizedCodeFrames,
} from './code-frames.js';
import type { WireCodeFrame, WireTelemetryBatch } from './wire.js';

/** The shape @nestjs/observe 0.3.20 sends (`collectCodeFrames`). */
const frame = (overrides: Partial<WireCodeFrame> = {}): WireCodeFrame => ({
  file: '/app/src/users/users.service.ts',
  line: 42,
  firstLine: 37,
  lines: Array.from({ length: 11 }, (_, i) => `line ${37 + i}`),
  ...overrides,
});

describe('sanitizeCodeFrames', () => {
  it('keeps valid frames from the agent as they are', () => {
    const frames = [
      frame(),
      frame({ file: '/app/src/a.ts', line: 1, firstLine: 1, lines: ['x'] }),
    ];
    expect(sanitizeCodeFrames(frames)).toEqual(frames);
  });

  it('is null without frames, for old payloads and junk', () => {
    expect(sanitizeCodeFrames(undefined)).toBeNull();
    expect(sanitizeCodeFrames(null)).toBeNull();
    expect(sanitizeCodeFrames('frames')).toBeNull();
    expect(sanitizeCodeFrames([])).toBeNull();
    expect(sanitizeCodeFrames([{}, 42, null])).toBeNull();
  });

  it.each([
    ['a missing file', { file: undefined }],
    ['an empty file', { file: '' }],
    ['a too long path', { file: `/${'a'.repeat(MAX_CODE_FRAME_PATH_LENGTH)}` }],
    ['a fractional line', { line: 4.5 }],
    ['a zero first line', { firstLine: 0 }],
    ['a string line', { line: '42' }],
    ['non-string lines', { lines: ['a', 2] }],
    ['no lines', { lines: [] }],
    ['a line before the slice', { line: 36 }],
    ['a line after the slice', { line: 48 }],
  ])('skips a frame with %s', (_, overrides) => {
    const bad = { ...frame(), ...overrides };
    expect(sanitizeCodeFrames([bad, frame()])).toEqual([frame()]);
  });

  it('keeps at most the agent limit of frames', () => {
    const frames = Array.from({ length: MAX_CODE_FRAMES + 5 }, () => frame());
    expect(sanitizeCodeFrames(frames)).toHaveLength(MAX_CODE_FRAMES);
  });

  it('trims context beyond the agent limit around the highlighted line', () => {
    const lines = Array.from({ length: 300 }, (_, i) => `l${i + 1}`);
    const [kept] = sanitizeCodeFrames([
      { file: '/app/a.ts', line: 150, firstLine: 1, lines },
    ])!;
    expect(kept.firstLine).toBe(150 - MAX_CODE_FRAME_CONTEXT_LINES);
    expect(kept.lines).toHaveLength(2 * MAX_CODE_FRAME_CONTEXT_LINES + 1);
    expect(kept.lines[kept.line - kept.firstLine]).toBe('l150');
  });

  it('masks a key before trimming can cut its BEGIN line off', () => {
    const lines = [
      '-----BEGIN PRIVATE KEY-----',
      'c2hvcnQta2V5LWJvZHk=',
      'c2Vjb25kLWJvZHk=',
      '-----END PRIVATE KEY-----',
      ...Array.from({ length: 60 }, (_, i) => `code ${i}`),
    ];
    // line 54: the trimmed window starts at line 4, after the BEGIN line
    const [kept] = sanitizeCodeFrames([
      { file: '/app/a.ts', line: 54, firstLine: 1, lines },
    ])!;
    expect(kept.firstLine).toBe(4);
    expect(kept.lines[0]).toBe('[REDACTED]');
    expect(kept.lines.join('\n')).not.toContain('Ym9keQ');
    expect(JSON.stringify(kept)).not.toMatch(/c2hvcnQ|c2Vjb25k/);
  });

  it('cuts long lines and marks the cut', () => {
    const [kept] = sanitizeCodeFrames([
      frame({ line: 1, firstLine: 1, lines: ['x'.repeat(10_000)] }),
    ])!;
    expect(kept.lines[0]).toHaveLength(MAX_CODE_LINE_LENGTH);
    expect(kept.lines[0].endsWith(CODE_LINE_CUT)).toBe(true);
  });

  it('drops the frames past the per-error size budget', () => {
    const big = (file: string) =>
      frame({
        file,
        line: 1,
        firstLine: 1,
        lines: Array.from({ length: 101 }, () =>
          'y'.repeat(MAX_CODE_LINE_LENGTH),
        ),
      });
    const kept = sanitizeCodeFrames(
      Array.from({ length: 5 }, (_, i) => big(`/app/${i}.ts`)),
    )!;
    const size = kept.reduce(
      (total, f) => total + f.file.length + f.lines.join('').length,
      0,
    );
    expect(kept.length).toBeLessThan(5);
    expect(size).toBeLessThanOrEqual(MAX_CODE_FRAMES_CHARS);
    expect(kept[0].file).toBe('/app/0.ts');
  });

  it('is idempotent', () => {
    const once = sanitizeCodeFrames([
      frame({ lines: ['z'.repeat(9000), ...frame().lines.slice(1)] }),
    ]);
    expect(sanitizeCodeFrames(once)).toEqual(once);
  });
});

describe('maskPrivateKeyBlocks', () => {
  it('masks every line of a multi-line key and keeps the line count', () => {
    const lines = [
      'const key = `',
      '-----BEGIN PRIVATE KEY-----',
      'MIIEvQIBADANBgkqhkiG9w0BAQEFAASC',
      '-----END PRIVATE KEY-----',
      '`;',
    ];
    expect(maskPrivateKeyBlocks(lines)).toEqual([
      'const key = `',
      '[REDACTED]',
      '[REDACTED]',
      '[REDACTED]',
      '`;',
    ]);
  });

  it('masks to the end when the key is cut off', () => {
    expect(
      maskPrivateKeyBlocks(['-----BEGIN RSA PRIVATE KEY-----', 'abc', 'def']),
    ).toEqual(['[REDACTED]', '[REDACTED]', '[REDACTED]']);
  });

  it('masks the body above an END line whose BEGIN was cut off', () => {
    expect(
      maskPrivateKeyBlocks([
        'abc',
        'def',
        '-----END PRIVATE KEY-----',
        'throw new Error();',
      ]),
    ).toEqual(['[REDACTED]', '[REDACTED]', '[REDACTED]', 'throw new Error();']);
  });

  it('masks long base64-only lines whose markers are outside the slice', () => {
    const body =
      'MIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQC7VJTUt9Us8cKj';
    expect(
      maskPrivateKeyBlocks([`  '${body}\\n' +`, `  ${body}`, 'const x = 1;']),
    ).toEqual(['[REDACTED]', '[REDACTED]', 'const x = 1;']);
  });

  it('keeps ordinary code', () => {
    const lines = [
      "const url = 'https://example.com/api/v1/wallets';",
      'return this.wallets.debit(id, 250);',
      '    thisIsAVeryLongPropertyNameUsedByTheWalletServiceForAuditing,',
      'x'.repeat(80),
    ];
    expect(maskPrivateKeyBlocks(lines)).toBe(lines);
  });

  it('returns the same array when there is nothing to mask', () => {
    const lines = ['a', 'b'];
    expect(maskPrivateKeyBlocks(lines)).toBe(lines);
  });
});

describe('withSanitizedCodeFrames', () => {
  it('leaves an error without codeFrames untouched', () => {
    const error = { message: 'boom', stack: 'Error: boom' };
    expect(withSanitizedCodeFrames(error)).toBe(error);
  });

  it('removes unusable codeFrames and keeps the other fields', () => {
    expect(
      withSanitizedCodeFrames({
        message: 'boom',
        cls: 'Error',
        codeFrames: 'x',
      }),
    ).toEqual({ message: 'boom', cls: 'Error' });
  });
});

describe('limitCodeFrames', () => {
  it('sanitizes execution and span errors without mutating the batch', () => {
    const tooMany = Array.from({ length: 30 }, () => frame());
    const batch: WireTelemetryBatch = {
      serviceId: 'svc',
      snapshots: [
        {
          ti: 't',
          op: 'GET /',
          e: { message: 'boom', codeFrames: tooMany },
          t: [
            {
              o: 'auto',
              c: 'A',
              m: 'b',
              e: { message: 'boom', codeFrames: tooMany },
              ch: [
                {
                  o: 'auto',
                  c: 'C',
                  m: 'd',
                  e: { message: 'x', codeFrames: [{} as WireCodeFrame] },
                },
              ],
            },
          ],
        },
      ],
      jobs: [
        { i: '1', ti: 't', e: { message: 'boom', codeFrames: tooMany }, t: [] },
      ],
    };
    const before = JSON.stringify(batch);
    const limited = limitCodeFrames(batch);
    expect(JSON.stringify(batch)).toBe(before);
    const request = limited.snapshots![0];
    expect(request.e!.codeFrames).toHaveLength(MAX_CODE_FRAMES);
    const span = request.t[0];
    expect((span.e as { codeFrames: unknown[] }).codeFrames).toHaveLength(
      MAX_CODE_FRAMES,
    );
    expect(span.ch![0].e).toEqual({ message: 'x' });
    expect(limited.jobs![0].e!.codeFrames).toHaveLength(MAX_CODE_FRAMES);
  });

  it('passes a batch without errors through', () => {
    const batch: WireTelemetryBatch = {
      serviceId: 'svc',
      snapshots: [{ ti: 't', op: 'GET /', t: [] }],
    };
    expect(limitCodeFrames(batch)).toEqual(batch);
  });
});
