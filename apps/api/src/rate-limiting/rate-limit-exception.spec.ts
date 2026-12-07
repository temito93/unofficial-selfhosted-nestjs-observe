import type { ArgumentsHost } from '@nestjs/common';
import { expect, it, vi } from 'vitest';
import {
  RateLimitException,
  RateLimitExceptionFilter,
} from './rate-limit-exception.js';

it('returns 429 with Retry-After for agent backoff', () => {
  const response = {
    setHeader: vi.fn().mockReturnThis(),
    status: vi.fn().mockReturnThis(),
    json: vi.fn(),
  };
  const host = {
    switchToHttp: () => ({ getResponse: () => response }),
  } as unknown as ArgumentsHost;
  new RateLimitExceptionFilter().catch(new RateLimitException(25), host);
  expect(response.setHeader).toHaveBeenCalledWith('Retry-After', '25');
  expect(response.status).toHaveBeenCalledWith(429);
  expect(response.json).toHaveBeenCalledWith({
    statusCode: 429,
    message: 'Too many requests',
    retryAfterSeconds: 25,
  });
});
