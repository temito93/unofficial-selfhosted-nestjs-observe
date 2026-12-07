import { ExpressAdapter } from '@nestjs/platform-express';
import type { Express, Request } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { configureHttpSecurity } from './http-security.js';

function setup(proxies = '', origins = 'http://localhost:5173') {
  const app = new ExpressAdapter().getInstance() as Express;
  const enableCors = vi.fn();
  configureHttpSecurity(
    { set: (name, value) => app.set(name, value), enableCors },
    {
      TRUST_PROXY: proxies,
      CORS_ORIGINS: origins,
    },
  );
  function request(
    remoteAddress: string,
    headers: Record<string, string> = {},
    encrypted = false,
  ): Request {
    const socket = { remoteAddress, encrypted };
    return Object.create(app.request, {
      app: { value: app },
      socket: { value: socket },
      connection: { value: socket },
      headers: { value: headers },
    }) as Request;
  }
  return { request, enableCors };
}

describe('HTTP proxy trust', () => {
  it('ignores spoofed forwarding headers on a direct connection', () => {
    const { request } = setup();
    const req = request('203.0.113.10', {
      'x-forwarded-for': '198.51.100.1',
      'x-forwarded-proto': 'https',
    });
    expect(req.ip).toBe('203.0.113.10');
    expect(req.secure).toBe(false);
    expect(request('203.0.113.10', {}, true).secure).toBe(true);
  });

  it('preserves distinct client IPs behind a trusted proxy', () => {
    const { request } = setup('10.20.0.0/24');
    const first = request('10.20.0.5', { 'x-forwarded-for': '198.51.100.1' });
    const second = request('10.20.0.5', { 'x-forwarded-for': '198.51.100.2' });
    expect(first.ip).toBe('198.51.100.1');
    expect(second.ip).toBe('198.51.100.2');
  });

  it('does not trust forwarding headers from an unlisted peer', () => {
    const { request } = setup('10.20.0.0/24');
    const req = request('203.0.113.10', {
      'x-forwarded-for': '198.51.100.1',
      'x-forwarded-proto': 'https',
    });
    expect(req.ip).toBe('203.0.113.10');
    expect(req.secure).toBe(false);
  });

  it('stops at the nearest untrusted hop instead of accepting a forged leftmost IP', () => {
    const { request } = setup('10.20.0.0/24');
    expect(
      request('10.20.0.5', { 'x-forwarded-for': '192.0.2.99, 198.51.100.1' })
        .ip,
    ).toBe('198.51.100.1');
  });

  it.each(['10.20.0.5', '::ffff:10.20.0.5', '::1'])(
    'supports a trusted peer at %s',
    (peer) => {
      const { request } = setup('10.20.0.0/24,::1');
      const req = request(peer, {
        'x-forwarded-for': '198.51.100.1',
        'x-forwarded-proto': 'https',
      });
      expect(req.ip).toBe('198.51.100.1');
      expect(req.secure).toBe(true);
    },
  );
});

describe('HTTP CORS policy', () => {
  it('uses exact allowed origins instead of reflecting any origin', () => {
    expect(
      setup('', 'https://observe.example.com,http://localhost:5173').enableCors,
    ).toHaveBeenCalledWith({
      origin: ['https://observe.example.com', 'http://localhost:5173'],
      credentials: true,
    });
  });

  it('can disable cross-origin access for a same-origin deployment', () => {
    expect(setup('', '').enableCors).toHaveBeenCalledWith({
      origin: false,
      credentials: true,
    });
  });
});
