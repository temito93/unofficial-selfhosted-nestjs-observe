import { UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';
import type { Env } from '../../config/env.js';
import { RateLimitException } from '../../rate-limiting/rate-limit-exception.js';
import {
  RequestBudget,
  type BudgetDecision,
} from '../../rate-limiting/request-budget.js';
import { IngestRateLimitGuard } from './ingest-rate-limit.guard.js';

class FakeBudget extends RequestBudget {
  calls: string[] = [];
  remaining = 2;
  consume(
    key: string,
    _limit: number,
    _seconds: number,
  ): Promise<BudgetDecision> {
    this.calls.push(key);
    return Promise.resolve({
      allowed: this.remaining-- > 0,
      retryAfterSeconds: 20,
    });
  }
  reset(): Promise<void> {
    return Promise.resolve();
  }
}
const config = { get: () => 2 } as unknown as ConfigService<Env, true>;
const context = (applicationId?: string) =>
  ({
    switchToHttp: () => ({ getRequest: () => ({ applicationId }) }),
  }) as unknown as ExecutionContext;

describe('IngestRateLimitGuard', () => {
  it('shares one application budget across endpoint/instance calls', async () => {
    const budget = new FakeBudget();
    const first = new IngestRateLimitGuard(budget, config);
    const second = new IngestRateLimitGuard(budget, config);
    await expect(first.canActivate(context('app'))).resolves.toBe(true);
    await expect(second.canActivate(context('app'))).resolves.toBe(true);
    await expect(first.canActivate(context('app'))).rejects.toThrow(
      RateLimitException,
    );
    expect(budget.calls).toEqual(['ingest:app', 'ingest:app', 'ingest:app']);
  });
  it('does not create buckets for unauthenticated input', async () => {
    const budget = new FakeBudget();
    await expect(
      new IngestRateLimitGuard(budget, config).canActivate(context()),
    ).rejects.toThrow(UnauthorizedException);
    expect(budget.calls).toEqual([]);
  });
  it('propagates storage failures instead of granting an unlimited budget', async () => {
    const budget = new FakeBudget();
    vi.spyOn(budget, 'consume').mockRejectedValue(
      new Error('storage unavailable'),
    );
    await expect(
      new IngestRateLimitGuard(budget, config).canActivate(context('app')),
    ).rejects.toThrow('storage unavailable');
  });
});
