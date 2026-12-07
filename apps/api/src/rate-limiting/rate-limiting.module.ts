import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { PostgresRequestBudget } from './postgres-request-budget.js';
import { RateLimitExceptionFilter } from './rate-limit-exception.js';
import { RequestBudget } from './request-budget.js';

@Module({
  providers: [
    { provide: RequestBudget, useClass: PostgresRequestBudget },
    { provide: APP_FILTER, useClass: RateLimitExceptionFilter },
  ],
  exports: [RequestBudget],
})
export class RateLimitingModule {}
