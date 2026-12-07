import { describe, expect, it } from 'vitest';
import {
  describeCodeFrames,
  frameLocation,
  modulePath,
  parseStack,
  parseStackLine,
} from './code-frames';

const STACK = [
  "TypeError: Cannot read properties of undefined (reading 'price')",
  '    at CatalogService.score (/app/src/catalog/catalog.service.ts:77:31)',
  '    at Array.map (<anonymous>)',
  '    at async CatalogService.buildInsights (/app/src/catalog/catalog.service.ts:52:22)',
  '    at /app/src/main.ts:10:5',
  '    at process.processTicksAndRejections (node:internal/process/task_queues:95:5)',
].join('\n');

const frame = (file: string, line: number) => ({
  file,
  line,
  firstLine: line - 1,
  lines: ['before', 'throw', 'after'],
});

describe('parseStackLine', () => {
  it('reads named, async, constructor and bare frames', () => {
    expect(parseStackLine('    at A.b (/x/a.ts:1:2)')).toEqual({
      functionName: 'A.b',
      file: '/x/a.ts',
      line: 1,
      column: 2,
    });
    expect(parseStackLine('    at async A.b (/x/a.ts:1:2)')?.functionName).toBe(
      'A.b',
    );
    expect(parseStackLine('    at new Foo (/x/a.ts:3:4)')?.functionName).toBe(
      'new Foo',
    );
    expect(parseStackLine('    at /x/a.ts:5:6')).toEqual({
      functionName: null,
      file: '/x/a.ts',
      line: 5,
      column: 6,
    });
  });

  it('turns file URLs into paths', () => {
    expect(
      parseStackLine('    at f (file:///app/dist/main.js:7:8)')?.file,
    ).toBe('/app/dist/main.js');
  });

  it('ignores lines without a position and message text', () => {
    expect(parseStackLine('    at Array.map (<anonymous>)')).toBeUndefined();
    expect(parseStackLine('TypeError: boom')).toBeUndefined();
    expect(
      parseStackLine(`    at f (/a.ts:1:${'1'.repeat(5000)})`),
    ).toBeUndefined();
  });
});

describe('parseStack', () => {
  it('keeps positioned frames in order', () => {
    expect(parseStack(STACK).map((f) => f.line)).toEqual([77, 52, 10, 95]);
    expect(parseStack(null)).toEqual([]);
  });
});

describe('describeCodeFrames', () => {
  it('adds the function and column of the matching stack line', () => {
    const [top, caller] = describeCodeFrames(STACK, [
      frame('/app/src/catalog/catalog.service.ts', 77),
      frame('/app/src/catalog/catalog.service.ts', 52),
    ]);
    expect(top).toMatchObject({
      functionName: 'CatalogService.score',
      column: 31,
      isTopOfStack: true,
    });
    expect(caller).toMatchObject({
      functionName: 'CatalogService.buildInsights',
      column: 22,
      isTopOfStack: false,
    });
  });

  it('pairs source-mapped frames with the compiled stack by module, in order', () => {
    const stack = [
      'Error: Insufficient funds in wallet w1',
      '    at WalletService.debit (/app/dist/wallet.service.js:25:19)',
      '    at WalletService.debit (file:///app/node_modules/@nestjs/observe/dist/instrument/create-instance-decorator.instrument.js:306:79)',
      '    at WalletController.debit (/app/dist/wallet.controller.js:24:37)',
    ].join('\n');
    const [top, caller] = describeCodeFrames(stack, [
      frame('/app/src/wallet.service.ts', 20),
      frame('/app/src/wallet.controller.ts', 10),
    ]);
    expect(top).toMatchObject({
      functionName: 'WalletService.debit',
      column: null,
      isTopOfStack: true,
    });
    expect(caller).toMatchObject({
      functionName: 'WalletController.debit',
      column: null,
      isTopOfStack: false,
    });
    expect(frameLocation(top)).toBe('/app/src/wallet.service.ts:20');
  });

  it('does not pair a module match out of stack order', () => {
    const stack = [
      'Error',
      '    at A.run (/app/dist/a.js:1:1)',
      '    at B.run (/app/dist/b.js:2:1)',
    ].join('\n');
    const views = describeCodeFrames(stack, [
      frame('/app/src/b.ts', 5),
      frame('/app/src/a.ts', 9),
    ]);
    expect(views.map((v) => v.functionName)).toEqual(['B.run', null]);
  });

  it('does not pair modules of the same name in different directories', () => {
    const stack = [
      'Error: declined',
      '    at OrdersService.execute (/app/dist/orders/service.js:40:11)',
      '    at PaymentsService.charge (/app/dist/payments/service.js:12:9)',
    ].join('\n');
    const [view] = describeCodeFrames(stack, [
      frame('/app/src/payments/service.ts', 18),
    ]);
    expect(view).toMatchObject({
      functionName: 'PaymentsService.charge',
      isTopOfStack: false,
    });
    const [orphan] = describeCodeFrames(stack, [
      frame('/app/src/refunds/service.ts', 18),
    ]);
    expect(orphan).toMatchObject({ functionName: null, isTopOfStack: false });
  });

  it('pairs a monorepo build nested under dist/apps/<name>', () => {
    const stack =
      'Error\n    at WalletService.debit (/repo/dist/apps/wallet-api/wallet/wallet.service.js:25:19)';
    const [view] = describeCodeFrames(stack, [
      frame('/repo/apps/wallet-api/src/wallet/wallet.service.ts', 20),
    ]);
    expect(view).toMatchObject({
      functionName: 'WalletService.debit',
      isTopOfStack: true,
    });
  });

  it('does not guess when the match is ambiguous or has no root', () => {
    const twoFiles = [
      'Error',
      '    at A.run (/app/dist/a/orders/service.js:1:1)',
      '    at B.run (/app/dist/b/orders/service.js:2:1)',
    ].join('\n');
    expect(
      describeCodeFrames(twoFiles, [frame('/app/src/orders/service.ts', 5)])[0]
        .functionName,
    ).toBeNull();
    const bare = 'Error\n    at A.run (/app/dist/nested/service.js:1:1)';
    expect(
      describeCodeFrames(bare, [frame('/app/src/service.ts', 5)])[0]
        .functionName,
    ).toBeNull();
    const noRoot = 'Error\n    at A.run (/srv/app/service.js:1:1)';
    expect(
      describeCodeFrames(noRoot, [frame('/srv/app/service.ts', 5)])[0]
        .functionName,
    ).toBeNull();
  });

  it('leaves function and column unknown when no stack line matches', () => {
    const [view] = describeCodeFrames(STACK, [frame('/app/src/other.ts', 3)]);
    expect(view).toMatchObject({
      functionName: null,
      column: null,
      isTopOfStack: false,
    });
    expect(frameLocation(view)).toBe('/app/src/other.ts:3');
  });

  it('pairs repeated frames of a recursion one to one', () => {
    const stack = 'Error\n    at f (/a.ts:2:1)\n    at f (/a.ts:2:1)';
    const views = describeCodeFrames(stack, [
      frame('/a.ts', 2),
      frame('/a.ts', 2),
    ]);
    expect(views.map((v) => v.isTopOfStack)).toEqual([true, false]);
  });

  it('skips malformed frames and handles payloads without codeFrames', () => {
    expect(describeCodeFrames(STACK, undefined)).toEqual([]);
    expect(
      describeCodeFrames(STACK, [
        { file: '/a.ts', line: 9, firstLine: 1, lines: ['x'] },
        { file: '/a.ts' },
        null,
      ]),
    ).toEqual([]);
  });
});

describe('modulePath', () => {
  it('is the path below the last source or build root, without extension', () => {
    expect(modulePath('/app/dist/orders/service.js')).toBe('orders/service');
    expect(modulePath('/app/src/orders/service.ts')).toBe('orders/service');
    expect(modulePath('C:\\app\\src\\a\\b.tsx')).toBe('a/b');
    expect(modulePath('/srv/app/service.js')).toBeNull();
  });
});
