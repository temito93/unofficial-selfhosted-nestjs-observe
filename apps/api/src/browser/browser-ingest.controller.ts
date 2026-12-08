import {
  Body,
  Controller,
  Headers,
  HttpCode,
  Param,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { Public } from '../auth/http/public.decorator.js';
import {
  BrowserIngestService,
  type BeaconReply,
} from './browser-ingest.service.js';

/**
 * The @nestjs/observe-browser 0.1.2 beacon: `POST /browser/v1/:publicKey`, a JSON text
 * body (`text/plain`, so a CORS-simple request without a preflight), sent with
 * `credentials: "omit"`. A contract with the SDK: path and status semantics must not
 * change. Outside the `/api` prefix and the dashboard's session; the public key and
 * the app's allowed origins are the only access control, so the CORS header names
 * the one allowed origin, never `*`.
 */
@ApiExcludeController()
@Public()
@Controller('browser/v1')
export class BrowserIngestController {
  constructor(private readonly ingest: BrowserIngestService) {}

  @Post(':publicKey')
  @HttpCode(202)
  async beacon(
    @Param('publicKey') publicKey: string,
    @Headers('origin') origin: string | undefined,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body() body: unknown,
  ): Promise<BeaconReply> {
    const appId = await this.ingest.authorize(publicKey, origin);
    // Allowed origin only: from here on the page can read the reply (clock, pause).
    res.setHeader('Access-Control-Allow-Origin', origin as string);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Cache-Control', 'no-store');
    return this.ingest.ingest(appId, req.ip ?? 'unknown', body);
  }
}
