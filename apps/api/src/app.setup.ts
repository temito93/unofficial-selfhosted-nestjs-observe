import { RequestMethod, type INestApplication } from '@nestjs/common';

/** Query routes are served under this prefix; the agents' ingest routes are not. */
export const API_PREFIX = 'api';

/**
 * Route prefixing shared by `main.ts` and OpenAPI generation, so the spec paths
 * match the running app. Needs no providers, so it works in preview mode.
 */
export function applyGlobalPrefix(app: INestApplication): void {
  app.setGlobalPrefix(API_PREFIX, {
    exclude: [
      { path: 'applications/telemetry', method: RequestMethod.POST },
      { path: 'applications/profiles', method: RequestMethod.POST },
      // OpenTelemetry OTLP/HTTP JSON ingest (src/ingest).
      { path: 'v1/traces', method: RequestMethod.POST },
      { path: 'v1/logs', method: RequestMethod.POST },
      // The browser SDK's beacon (src/browser).
      { path: 'browser/v1/:publicKey', method: RequestMethod.POST },
    ],
  });
}
