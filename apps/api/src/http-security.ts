import { isIP } from 'node:net';
import type { Env } from './config/env.js';

function entries(value: string, setting: string): string[] {
  if (!value.trim()) return [];
  const result = value.split(',').map((entry) => entry.trim());
  if (result.some((entry) => !entry))
    throw new Error(`Invalid environment: ${setting} contains an empty entry`);
  return result;
}

/** Only explicit IPs/CIDRs: no blanket trust or hop counts. */
export function trustedProxies(value: string): string[] {
  const proxies = entries(value, 'TRUST_PROXY');
  for (const proxy of proxies) {
    const parts = proxy.split('/');
    const family = isIP(parts[0]);
    const prefix = parts[1];
    if (
      !family ||
      parts[0].includes('%') ||
      parts.length > 2 ||
      (prefix !== undefined &&
        (!/^\d+$/.test(prefix) ||
          Number(prefix) < 1 ||
          Number(prefix) > (family === 4 ? 32 : 128)))
    )
      throw new Error(
        'Invalid environment: TRUST_PROXY requires explicit IP addresses or non-zero CIDRs',
      );
  }
  return proxies;
}

/** Exact browser origins; an empty list disables cross-origin access. */
export function corsOrigins(value: string): string[] {
  const origins = entries(value, 'CORS_ORIGINS');
  for (const origin of origins) {
    let url: URL;
    try {
      url = new URL(origin);
    } catch {
      throw new Error(
        'Invalid environment: CORS_ORIGINS requires exact HTTP(S) origins',
      );
    }
    if (!['http:', 'https:'].includes(url.protocol) || url.origin !== origin)
      throw new Error(
        'Invalid environment: CORS_ORIGINS requires exact HTTP(S) origins',
      );
  }
  return origins;
}

interface HttpSecurityApplication {
  set(setting: string, value: string[] | false): unknown;
  enableCors(options: {
    origin: string[] | false;
    credentials: boolean;
  }): unknown;
}

/** Shared by bootstrap and tests; forwarding headers are never trusted by default. */
export function configureHttpSecurity(
  app: HttpSecurityApplication,
  config: Pick<Env, 'TRUST_PROXY' | 'CORS_ORIGINS'>,
): void {
  const proxies = trustedProxies(config.TRUST_PROXY);
  const origins = corsOrigins(config.CORS_ORIGINS);
  app.set('trust proxy', proxies.length ? proxies : false);
  app.enableCors({
    origin: origins.length ? origins : false,
    credentials: true,
  });
}
