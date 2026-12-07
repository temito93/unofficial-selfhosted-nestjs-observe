import { describe, expect, it, vi } from 'vitest';
import './observe.js';

type Factory = (
  config: { get: (key: string) => unknown },
  boot: { source: string; credentials: { appKey: string; appSecret: string } },
) => { endpoint?: string };
const captured = vi.hoisted(() => ({
  factory: undefined as unknown as Factory,
}));
vi.mock('@nestjs/observe', () => ({
  createObserveModule: () => ({
    ObserveModule: {
      forRootAsync: (options: { useFactory: Factory }) => {
        captured.factory = options.useFactory;
        return {};
      },
    },
    ObserveInstrument: undefined,
  }),
}));

function options(source: string, endpoint?: string) {
  const values: Record<string, unknown> = {
    API_PORT: 4500,
    OBSERVE_ENDPOINT: endpoint,
    OBSERVE_APP_KEY: 'test-key',
    OBSERVE_APP_SECRET: 'test-secret',
  };
  return captured.factory(
    { get: (key) => values[key] },
    {
      source,
      credentials: { appKey: 'self-key', appSecret: 'self-secret' },
    },
  );
}

describe('collector self-observation endpoint', () => {
  it.each(['env', 'self', 'off'])(
    'uses loopback when the endpoint is omitted in %s mode',
    (source) => {
      expect(options(source).endpoint).toBe('http://127.0.0.1:4500');
      expect(options(source, '').endpoint).toBe('http://127.0.0.1:4500');
    },
  );

  it('preserves an explicitly configured collector', () => {
    expect(options('env', 'https://collector.example.com').endpoint).toBe(
      'https://collector.example.com',
    );
  });
});
