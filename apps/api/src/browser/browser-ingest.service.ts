import {
  ForbiddenException,
  Injectable,
  PayloadTooLargeException,
  UnauthorizedException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';
import { RateLimitException } from '../rate-limiting/rate-limit-exception.js';
import { RequestBudget } from '../rate-limiting/request-budget.js';
import { BrowserRepository, type BrowserKey } from './browser.repository.js';
import {
  MAX_BEACON_BYTES,
  sanitizeBrowserBatch,
} from './domain/browser-batch.js';
import { PUBLIC_KEY } from './domain/browser-key.js';

/** How long a key lookup is reused: a disabled key or a removed origin applies within it. */
const KEY_CACHE_MS = 30_000;
const MAX_CACHED_KEYS = 1000;

export interface BeaconReply {
  serverTime: string;
}

/**
 * Accepts one beacon: a known, enabled public key, an `Origin` the app allows, the
 * app's and the client's rate budgets, a body within 64 KB that is a v1 batch. Then
 * stores what the allowlist keeps (browser-batch.ts).
 *
 * Answers as the SDK expects: 401 for an unknown key and 403 for a disabled app or a
 * foreign origin (the SDK stops sending), 429 with Retry-After, 202 otherwise.
 */
@Injectable()
export class BrowserIngestService {
  private readonly keys = new Map<
    string,
    { key: BrowserKey | null; until: number }
  >();
  private readonly perApp: number;
  private readonly perClient: number;

  constructor(
    private readonly repository: BrowserRepository,
    private readonly budget: RequestBudget,
    config: ConfigService<Env, true>,
  ) {
    this.perApp = config.get('BROWSER_REQUESTS_PER_MINUTE', { infer: true });
    this.perClient = config.get('BROWSER_REQUESTS_PER_CLIENT_PER_MINUTE', {
      infer: true,
    });
  }

  /** The app's id when the key may post from this origin; throws otherwise. */
  async authorize(
    publicKey: string,
    origin: string | undefined,
  ): Promise<string> {
    if (!PUBLIC_KEY.test(publicKey))
      throw new UnauthorizedException('Unknown public key');
    const key = await this.lookup(publicKey);
    if (!key) throw new UnauthorizedException('Unknown public key');
    if (!key.enabled) throw new ForbiddenException('Browser app disabled');
    if (!origin || !key.allowedOrigins.includes(origin))
      throw new ForbiddenException('Origin not allowed');
    return key.id;
  }

  async ingest(
    appId: string,
    client: string,
    body: unknown,
  ): Promise<BeaconReply> {
    for (const [bucket, limit] of [
      [`browser:${appId}`, this.perApp],
      [`browser:${appId}:${client}`, this.perClient],
    ] as const) {
      const decision = await this.budget.consume(bucket, limit, 60);
      if (!decision.allowed)
        throw new RateLimitException(decision.retryAfterSeconds);
    }
    if (typeof body === 'string' && Buffer.byteLength(body) > MAX_BEACON_BYTES)
      throw new PayloadTooLargeException();
    const batch = sanitizeBrowserBatch(body);
    if (!batch) throw new UnprocessableEntityException('Not a beacon');
    if (batch.views.length || batch.errors.length)
      await this.repository.write(appId, batch);
    return { serverTime: new Date().toISOString() };
  }

  /** Drops cached lookups, so a dashboard change applies at once on this instance. */
  forget(publicKey?: string): void {
    if (publicKey) this.keys.delete(publicKey);
    else this.keys.clear();
  }

  private async lookup(publicKey: string): Promise<BrowserKey | null> {
    const cached = this.keys.get(publicKey);
    if (cached && cached.until > Date.now()) return cached.key;
    const key = await this.repository.findByKey(publicKey);
    if (this.keys.size >= MAX_CACHED_KEYS) this.keys.clear();
    this.keys.set(publicKey, { key, until: Date.now() + KEY_CACHE_MS });
    return key;
  }
}
