<h1 align="center">unofficial-selfhosted-nestjs-observe</h1>

<p align="center">
  Self-hosted collector and dashboard for <a href="https://github.com/nestjs/observe"><code>@nestjs/observe</code></a> and <code>@nestjs/observe-browser</code>.<br />
  Keep your NestJS requests, jobs, errors, logs, traces, runtime metrics and browser RUM on your own infrastructure.
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="License: MIT" /></a>
  <a href="https://github.com/nestjs/observe"><img src="https://img.shields.io/badge/%40nestjs%2Fobserve-0.3.20-red.svg" alt="@nestjs/observe 0.3.20" /></a>
  <a href="docs/browser.md"><img src="https://img.shields.io/badge/%40nestjs%2Fobserve--browser-0.1.2-blue.svg" alt="@nestjs/observe-browser 0.1.2" /></a>
</p>

> [!IMPORTANT]
> This collector works with **`@nestjs/observe` 0.3.20 or earlier** and **`@nestjs/observe-browser` 0.1.2** (MIT).
> Later `@nestjs/observe` releases ship under the NestJS Observe Agent License, which forbids sending
> telemetry to a self-hosted collector.

Pin the exact agent version, without a `^` range, in your NestJS app (and browser package in web apps):

```sh
pnpm add @nestjs/observe@0.3.20 --save-exact
pnpm add @nestjs/observe-browser@0.1.2 --save-exact
```

## Features

- **Drop-in backend collector** for `@nestjs/observe` up to `0.3.20`: requests (with HTTP method badges),
  jobs, custom spans, grouped errors with source-map code frames (`sourceContext.sourceMaps`), logs linked to
  their traces, and runtime metrics (CPU, memory, GC, event loop) per instance.
- **Browser RUM (`@nestjs/observe-browser` 0.1.2)**: page views, Web Vitals (LCP, INP, CLS, FCP, TTFB),
  fetch/XHR requests joined to backend traces by `traceparent`, grouped browser errors, per-app public keys
  (`pk_…`), allowed origins and per-app retention ([docs/browser.md](docs/browser.md)).
- **Global Local / UTC timezone switcher** in the header with exact dates and timestamps across tables, logs
  (with millisecond precision), and detail pages.
- **Projects, applications and API keys**: one project per environment, one application per service, plus
  browser apps for front ends.
- **Individual console users & RBAC** (`Superadmin`, `Admin`, `Viewer`), temporary password emails, and
  automated **weekly email reports** via Graphile Worker.
- **Live mode** and a single PostgreSQL database (`observe` schema) with day-partitioned telemetry and
  configurable retention.

## Quick start with Docker

Build the API and bundled dashboard from this local checkout:

```sh
cp deploy/.env.example deploy/.env
# Set POSTGRES_PASSWORD in deploy/.env.
# Generate with: openssl rand -hex 32

docker compose --env-file deploy/.env -f deploy/docker-compose.yml up -d --build
```

Open **http://localhost:4500**. Before signing in, create the first Superadmin using the SQL bootstrap
below. Without a user, the dashboard shows setup guidance and protected APIs remain inaccessible.
Compose refuses to start if the database password is missing. The port binds to `127.0.0.1` by default;
other hosts cannot connect directly. Migrations run on startup. Stop the stack with the same Compose
options and `down`; data remains unless `down -v` is used.

| Variable                                 | Default            | Description                                               |
| ---------------------------------------- | ------------------ | --------------------------------------------------------- |
| `POSTGRES_PASSWORD`                      | (none)             | Required database password.                               |
| `OBSERVE_VERSION`                        | `local`            | Tag for the image built from this checkout.               |
| `OBSERVE_BIND_ADDRESS`                   | `127.0.0.1`        | Host address to publish.                                  |
| `OBSERVE_PORT`                           | `4500`             | Dashboard, API and ingest port on the host.               |
| `TRUST_PROXY`                            | (empty)            | Actual proxy IPs/CIDRs; empty ignores forwarding headers. |
| `CORS_ORIGINS`                           | (empty in Compose) | Exact browser origins; empty is same-origin only.         |
| `INGEST_REQUESTS_PER_MINUTE`             | `120`              | Backend ingest requests per minute per application.       |
| `BROWSER_REQUESTS_PER_MINUTE`            | `600`              | Browser beacons per minute per browser app.               |
| `BROWSER_REQUESTS_PER_CLIENT_PER_MINUTE` | `30`               | Browser beacons per minute per browser app and client IP. |
| `RETENTION_DAYS`                         | `14`               | Days of raw telemetry.                                    |
| `AGGREGATE_RETENTION_DAYS`               | `90`               | Days of charts and stats.                                 |

For a TLS-terminating proxy, configure only its actual addresses in `TRUST_PROXY` and ensure it
replaces `X-Forwarded-For` and `X-Forwarded-Proto`. Do not trust every address or a hop count.
Use a private network and HTTPS before exposing the collector remotely. CORS does not authorize
non-browser clients; API-key and session authentication still apply.

The deployed collector's self-observation endpoint is explicitly loopback. Application telemetry can
contain secrets and personal data: redact it before sending and restrict collector network egress.
Login, ingest and browser beacon budgets are shared through PostgreSQL, including across restarts and pods.
Expired counter rows are cleaned hourly in batches; no Redis service is needed.

## Connect your NestJS app

1. In the dashboard, **create a project** and **add an application** for each Nest service. Its first API
   key is created with it: copy it right away, **the secret is shown only once**.
2. Set the agent's environment:

   ```sh
   OBSERVE_ENDPOINT=http://<collector-host>:3000
   OBSERVE_APP_KEY=YOUR_APP_KEY
   OBSERVE_APP_SECRET=YOUR_APP_SECRET
   ```

3. Register `ObserveModule` (the variables must be set before the app starts, e.g. `node --env-file=.env`):

   ```ts
   export const { ObserveModule, ObserveInstrument } = createObserveModule();

   @Module({
     imports: [
       ObserveModule.forRoot({
         endpoint: process.env.OBSERVE_ENDPOINT,
         appKey: process.env.OBSERVE_APP_KEY,
         appSecret: process.env.OBSERVE_APP_SECRET,
         serviceId: 'orders-api',
         forwardLogs: true,
       }),
     ],
   })
   export class AppModule {}
   ```

[`examples/nest-inventory-api`](examples/nest-inventory-api) is a complete instrumented app whose endpoints
call public APIs, so it produces multi-span traces, logs and errors to try the dashboard with.

## Connect your web front end (Browser RUM)

1. In the dashboard, open your project's **Browser** tab and create a browser app with its exact allowed
   origins (`http(s)://host[:port]`) and retention (1–90 days).
2. Copy the generated **public key** (`pk_…`). This key is safe to embed in the front-end bundle and can
   only post beacons to `POST /browser/v1/:publicKey` (`text/plain`, no CORS preflight).
3. Initialize `@nestjs/observe-browser` `0.1.2` pointing `endpoint` at the collector base URL (and enable
   `tracePropagationTargets` only for your own API origins so `traceparent` links browser fetch spans to
   backend requests). See [docs/browser.md](docs/browser.md) for the allowlist and wire details.

## Security

The console requires individual users. There is no public registration and no shared-password fallback.
The first **Superadmin** is created manually in the database; then Superadmin adds users in **Access & users**.

| Role       | Permissions                                                |
| ---------- | ---------------------------------------------------------- |
| Superadmin | Users, roles, collector settings and all Admin permissions |
| Admin      | Projects, applications, API keys and telemetry             |
| Viewer     | Read telemetry only                                        |

Every role can change its own password and end its own browser sessions. New users and password resets
receive a random temporary password by email; it is never returned in API responses or shown to the operator.
The user must replace it before accessing telemetry. A Superadmin cannot change their own role or active status.
Disabling a user or resetting their password ends their sessions. Roles are read from the database on
every protected request, across all API instances. The last active Superadmin cannot be disabled or demoted.

### First Superadmin (manual SQL bootstrap)

Apply migrations first (`pnpm --filter api db:migrate`, or start Docker so its startup migration runs).
Create the first Superadmin **only by manually executing SQL** in this collector's PostgreSQL database.
The default collector schema is `observe` (`DATABASE_SCHEMA=observe`); `public` is not searched.
Use [`deploy/bootstrap-superadmin.sql`](deploy/bootstrap-superadmin.sql) in your database client:

1. Replace the email and display name.
2. Replace `REPLACE_WITH_SCRYPT_HASH` with a unique salted hash in the application's
   `scrypt$32768$8$1$<base64url-salt>$<base64url-key>` format (16-byte salt, 64-byte derived key).
   Plaintext passwords, PostgreSQL login-password hashes and pgcrypto bcrypt hashes are not compatible.
3. Execute the complete transaction against the collector database. It refuses to run if any user already exists.
4. Sign in with the corresponding temporary password and replace it on the required password-change screen.

There is no `pnpm` bootstrap command or public registration. The template creates an audit event and does
not change telemetry or ingest keys. Subsequent users are created by the Superadmin through Access & users.

Migration `0019-console-users` adds `users`, `user_sessions` and `user_audit_events`. Cookies are
HttpOnly/SameSite=Lax, Secure over trusted HTTPS; only a SHA-256 hash of each random session token is
stored. Session lifetime remains configurable in Collector settings (1–365 days), and each user has at
most 20 browser sessions.

Agents retain API-key access to `POST /applications/telemetry` and `POST /applications/profiles`, and browser
SDKs post to `POST /browser/v1/:publicKey`; health and auth status/login/logout are public, while all
other controllers require explicit permissions. Serve the dashboard over HTTPS outside localhost. Audit
events record user security actions and actor/target IDs, without password or session credentials.

### Shared limits and telemetry redaction

- Login allows ten attempts per client in a 15-minute window. A successful sign-in resets its counter.
  Equivalent IPv4/IPv6 addresses share a counter; stored login bucket keys contain a SHA-256 IP hash.
- Both authenticated backend ingest endpoints share `INGEST_REQUESTS_PER_MINUTE` (default `120`) per
  application across all API keys and pods. Browser beacons enforce `BROWSER_REQUESTS_PER_MINUTE` (default
  `600`) per browser app and `BROWSER_REQUESTS_PER_CLIENT_PER_MINUTE` (default `30`) per browser app and
  client IP. Invalid batches also consume budget. Rejected requests return `429` and `Retry-After`; a
  counter storage failure returns `503` instead of silently disabling the limit.
- Configure the same limits on every pod. Counter reservations are one atomic database statement and use
  database time (`rate_limit_buckets`, migration `0018-rate-limit-buckets`).
- Before new telemetry/profiles are stored, built-in secret keys (passwords, authorization/cookie headers,
  API keys, tokens and private keys) are replaced with `[REDACTED]`. Common credential forms in log text,
  JSON log strings and URL query/user-info values are covered too. Browser beacons are rebuilt from an
  allowlist in `src/browser/domain/browser-batch.ts`.
- `TELEMETRY_REDACT_KEYS=email,phone` extends the structured-key and key/value rules. Extra keys do not
  remove built-in rules. Ordinary account identifiers and email/phone fields are preserved by default.
- This is defense in depth, not a universal PII/secret detector. Opaque text and unknown secret formats
  still need redaction in the sending application.
- Expired request-limit buckets are eligible for cleanup one hour after expiry. Each hourly pass removes
  up to 1000 rows; `SKIP LOCKED` lets pods process separate rows without locking active counters.

## Weekly email reports

Superadmin configures **Collector settings → Weekly email report**. One global list (up to 20 email
addresses, entered one per line) receives a combined report for every project. Clear the list to stop
sending. Preview uses real aggregates and never sends mail. Admin and Viewer cannot read or change this
configuration.

The report covers the previous complete Monday-to-Monday week in `APP_TIMEZONE`, compared with the week
before: requests, request error rate, histogram-based p95, and the three slowest HTTP operations by p95.
It contains no billing quota, plan text, tracking pixels, hosted fonts or externally loaded images.

```env
COUNTRY=GE
APP_TIMEZONE=Asia/Tbilisi
WEEKLY_EMAIL_WORKER_ENABLED=true
OBSERVE_DASHBOARD_URL=https://monitor.example.com
MAILER_SMTP_HOST=smtp.example.com
MAILER_SMTP_PORT=587
MAILER_SMTP_USERNAME=
MAILER_SMTP_PASSWORD=
MAILER_FROM="Observe <noreply@example.com>"
```

`APP_TIMEZONE` is an IANA timezone (e.g. `Asia/Tbilisi`, `Asia/Tashkent`, `Europe/Berlin`), not a fixed
UTC offset. The schedule is Monday 09:00 in that timezone, including DST. `COUNTRY` supplies optional
two-letter country context and does not override the timezone. Defaults are `UTC` and no country.
Changing the deployment timezone affects future reports; a local week label already prepared is not
prepared again. The email button uses `OBSERVE_DASHBOARD_URL`, never a request header.

Graphile Worker uses the existing PostgreSQL database and its own `graphile_worker` schema; no Redis or
RabbitMQ is needed. Application migration `0020-weekly-email` creates singleton settings, immutable report
snapshots and delivery history. Set `WEEKLY_EMAIL_WORKER_ENABLED=false` to disable the worker in a
deployment. Empty SMTP settings do not stop the API; no report is prepared until SMTP and
`OBSERVE_DASHBOARD_URL` are set and at least one recipient exists.

### User password emails

User creation and password reset use `MAILER_SMTP_*`, `MAILER_FROM` and `OBSERVE_DASHBOARD_URL`. They
do not depend on the weekly email worker being enabled or having report recipients. SMTP configuration
must be ready before an operator can create a user or reset another user's password.

Creation/reset, session revocation and the audit record commit only after SMTP accepts the message; known
mail failures roll back the database transaction. The temporary credential is never persisted as
plaintext, included in a job, logged or returned through the API. Every role with
`must_change_password=true` is denied dashboard reads and writes until the password is replaced; own
security actions and logout remain available.

### Dedicated PostgreSQL schema

`DATABASE_SCHEMA=observe` applies to every API and email-worker connection. All collector tables,
partitions, histogram helpers and Kysely migration metadata live in that schema. Graphile maintains its
own `graphile_worker` schema. The migration role needs `CREATE` on the database (or the DBA can
pre-create and grant the schema); runtime roles need `USAGE` and the appropriate object privileges.

For an existing installation in `public`, stop **all** collector API/worker instances, take a database
backup, then manually run [`deploy/move-public-to-observe.sql`](deploy/move-public-to-observe.sql) in the
collector database before setting `DATABASE_SCHEMA=observe` and restarting.

### Project management

Users with project-management permission can open a project's settings directly from the gear action on
its card, including a project without applications. Names can change regardless of telemetry; the slug
and existing dashboard URLs remain stable.

Project deletion is allowed only when none of its current applications have stored telemetry across all
dates (`409 PROJECT_NOT_EMPTY` otherwise). Empty applications and their API keys are removed with an
empty project.

### Release checks

GitHub release checks and the Updates settings panel have been removed. The collector does not make
outbound release-check requests, expose `/api/updates` routes or use `UPDATE_CHECK`. Existing
`update_check` rows and migration `0013` remain as inactive historical database state.

## Development

Requires Node 26 LTS (`26.13.0` in `.nvmrc`), pnpm `12.17.0` and Docker for local PostgreSQL.

```sh
cp .env.example .env
pnpm install
pnpm db:up     # PostgreSQL on localhost:5432
pnpm dev       # API on :3000 (Swagger at /api/docs), dashboard on :5173
```

Other scripts: `pnpm build`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm format` and
`pnpm api:generate` (regenerates `apps/api/openapi.json` and the dashboard's client). `pnpm --filter web dev:demo`
runs the dashboard locally on generated data without a backend. Conventions for contributors and coding
agents are in [AGENTS.md](AGENTS.md).

## Docs

- [docs/protocol.md](docs/protocol.md): the `@nestjs/observe` wire protocol.
- [docs/browser.md](docs/browser.md): browser RUM ingest (`@nestjs/observe-browser` `0.1.2`).
- [docs/adr](docs/adr): architecture decisions.
- [TODO.md](TODO.md): telemetry that is stored but not shown yet.

## License

[MIT](LICENSE).
