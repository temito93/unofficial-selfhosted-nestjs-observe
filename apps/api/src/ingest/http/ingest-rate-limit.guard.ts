import {
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env.js';
import { RateLimitException } from '../../rate-limiting/rate-limit-exception.js';
import { RequestBudget } from '../../rate-limiting/request-budget.js';
import type { IngestRequest } from './ingest-auth.guard.js';

/** Runs after authentication: telemetry and profiles share one application budget across all keys/pods. */
@Injectable()
export class IngestRateLimitGuard implements CanActivate {
  private readonly limit: number;
  constructor(
    private readonly budget: RequestBudget,
    config: ConfigService<Env, true>,
  ) {
    this.limit = config.get('INGEST_REQUESTS_PER_MINUTE', { infer: true });
  }
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const { applicationId } = context
      .switchToHttp()
      .getRequest<IngestRequest>();
    if (!applicationId)
      throw new UnauthorizedException('Missing ingest application');
    const decision = await this.budget.consume(
      `ingest:${applicationId}`,
      this.limit,
      60,
    );
    if (!decision.allowed)
      throw new RateLimitException(decision.retryAfterSeconds);
    return true;
  }
}
