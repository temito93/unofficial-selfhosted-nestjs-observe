# Browser ingest (@nestjs/observe-browser 0.1.2)

Real-user monitoring of web front ends: page views, Web Vitals, fetch/XHR requests and errors,
joined to backend traces. Code: `src/browser`; migration `0022-browser`.

## Browser apps

A browser app belongs to a project (dashboard: project → Browser) and has:

- a **public key** `pk_` + 32 base62 characters. It goes into the front's bundle, so it is public by
  design: it allows posting beacons and nothing else. Backend API keys (`obs_…`) are never accepted
  here, and a public key is never accepted by the backend ingest or the API. Rotating it refuses
  the old key at once.
- **allowed origins**: exact `http(s)://host[:port]` values (≤ 20). A beacon whose `Origin` is not
  listed, or has none, gets 403.
- **retention**: 1–90 days (default 14). Views, requests and errors older than that are deleted at
  boot and hourly; deleting the app deletes them at once.
- **enabled**: off answers 403 to every beacon (the SDK stops sending).

## The beacon

`POST /browser/v1/:publicKey`, outside the `/api` prefix and the dashboard session. The SDK sends a
JSON text body (`text/plain`, so no CORS preflight) with `credentials: "omit"`. Checked in order:

| Check                                                                                                        | Answer                                                                 |
| ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------- |
| key unknown or malformed                                                                                     | 401 (the SDK disables itself)                                          |
| app disabled, `Origin` missing or not allowed                                                                | 403 (the SDK disables itself)                                          |
| over `BROWSER_REQUESTS_PER_MINUTE` per app or `BROWSER_REQUESTS_PER_CLIENT_PER_MINUTE` per app and client IP | 429 with `Retry-After`                                                 |
| body over 64 KB                                                                                              | 413                                                                    |
| not a v1 batch                                                                                               | 422                                                                    |
| otherwise                                                                                                    | 202 `{ serverTime }` with `Access-Control-Allow-Origin: <that origin>` |

Key lookups are cached for 30 s per instance (a dashboard change on the same instance applies at
once).

## What is stored (allowlist)

`src/browser/domain/browser-batch.ts` rebuilds every record from scratch:

- **kept**: route templates (ids folded, query dropped), navigation type, Web Vitals (LCP, INP,
  CLS, FCP, TTFB), load and busy time; per request: method, host, path template, status,
  duration, span id, trace id, whether it carried `traceparent`; per error: class, frames (function,
  script path without origin or query, line, column), cause classes, handled; session id,
  release, environment, browser family, OS, device class.
- **dropped**: page URLs and referrers, user ids, the raw user agent, error messages (only an error
  code such as `PAYMENT_DECLINED` is kept; anything else becomes `Error details withheld`), stack
  text, tags, breadcrumbs, `extra`, attribution (elements), assets, custom spans, crash entries.

Errors are grouped by class, message (code) and the top three function names: bundle names and
minified positions change every build.

## Joining a browser request to the backend

A request that carried `traceparent: 00-<trace>-<span>-01` reached a backend request with
`trace_id = <trace>` (as a UUID) and tag `trace.parent_span_id = <span>` (set by the products'
Observe integration). `GET /api/projects/:project/browser-apps/:id/requests` returns each request
with that backend request (application, request id, operation, status, duration) when found, in the
same project, within an hour of it.
