import {
  Catch,
  HttpException,
  HttpStatus,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import type { Response } from 'express';

export class RateLimitException extends HttpException {
  constructor(
    readonly retryAfterSeconds: number,
    message = 'Too many requests',
  ) {
    super(
      { statusCode: 429, message, retryAfterSeconds },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}

@Catch(RateLimitException)
export class RateLimitExceptionFilter implements ExceptionFilter {
  catch(error: RateLimitException, host: ArgumentsHost): void {
    host
      .switchToHttp()
      .getResponse<Response>()
      .setHeader(
        'Retry-After',
        String(Math.max(1, Math.ceil(error.retryAfterSeconds))),
      )
      .status(HttpStatus.TOO_MANY_REQUESTS)
      .json(error.getResponse());
  }
}
