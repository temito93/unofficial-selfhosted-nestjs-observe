<p align="center">
  <img src="docs/assets/logo.svg" alt="" width="96" height="96" />
</p>

<h1 align="center">unofficial-selfhosted-nestjs-observe</h1>

<p align="center">
  A self-hosted collector and dashboard for <a href="https://github.com/nestjs/observe"><code>@nestjs/observe</code></a>.<br />
  Keep your NestJS requests, jobs, errors, logs, traces and metrics on your own infrastructure, with no plan limits.
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="License: MIT" /></a>
  <a href="https://github.com/nestjs/observe"><img src="https://img.shields.io/badge/%40nestjs%2Fobserve-%E2%89%A4%200.3.20-red.svg" alt="@nestjs/observe 0.3.20 or earlier" /></a>
  <a href="https://montejojorge.github.io/unofficial-selfhosted-nestjs-observe/"><img src="https://img.shields.io/badge/demo-live-brightgreen.svg" alt="Live demo" /></a>
</p>

<p align="center">
  <a href="https://montejojorge.github.io/unofficial-selfhosted-nestjs-observe/"><strong>Try the live demo</strong></a>: the dashboard running in your browser on generated data, no backend.
</p>

> [!NOTE]
> This is a community project, not affiliated with the NestJS team. It is built with AI: most of the code
> and docs were written by AI coding agents, reviewed and directed by the maintainer.

> [!IMPORTANT]
> This project only works with **`@nestjs/observe` 0.3.20 or earlier**. Later releases may not work correctly
> with this collector, and they ship under the NestJS Observe Agent License, which only allows sending
> telemetry to NestJS Observe: pointing them at this collector would breach that license. See
> [issue #1](https://github.com/MontejoJorge/unofficial-selfhosted-nestjs-observe/issues/1).

Install or downgrade the agent to that exact version, without a `^` range, in your Nest app:

```sh
pnpm add @nestjs/observe@0.3.20 --save-exact
```

[![Requests page of the live demo: request rate and status split, latency with a release marker, and the operations table](docs/assets/screenshots/requests.png)](https://montejojorge.github.io/unofficial-selfhosted-nestjs-observe/)

## Features

- **Drop-in collector** for the `@nestjs/observe` agent up to 0.3.20: you only change its `endpoint`.
- **Requests and jobs** with latency percentiles, error rates and a trace waterfall per execution.
- **Spans**: calls, duration and failures of the spans you create with `tracer.createSpan`, each call
  linked to its trace.
- **Errors** grouped, **logs** linked to their traces, and **runtime metrics** (CPU, memory, GC, event
  loop) per instance.
- **Projects, applications and API keys**: one project per environment, one application per service.
- **Live mode**, and a single PostgreSQL database with day-partitioned telemetry and retention.

## Quick start with Docker

This fork builds the API and bundled dashboard from the local checkout. The upstream published image
does not contain this fork's security fixes.

```sh
cp deploy/.env.example deploy/.env
# Set POSTGRES_PASSWORD in deploy/.env.
# Generate with: openssl rand -hex 32

docker compose --env-file deploy/.env -f deploy/docker-compose.yml up -d --build
```

Open **http://localhost:4500**. Before signing in, create the first Superadmin using the SQL bootstrap
below. Without a user, the dashboard shows setup guidance and protected APIs remain inaccessible.
Compose refuses to start if the database password is missing. The port binds to `127.0.0.1` by default; other hosts cannot connect directly.
Migrations run on startup. Stop the stack with the same Compose options and `down`; data remains
unless `down -v` is used.

| Variable                   | Default            | Description                                               |
| -------------------------- | ------------------ | --------------------------------------------------------- |
| `POSTGRES_PASSWORD`        | (none)             | Required database password.                               |
| `OBSERVE_VERSION`          | `local`            | Tag for the image built from this checkout.               |
| `OBSERVE_BIND_ADDRESS`     | `127.0.0.1`        | Host address to publish.                                  |
| `OBSERVE_PORT`             | `4500`             | Dashboard, API and ingest port on the host.               |
| `TRUST_PROXY`              | (empty)            | Actual proxy IPs/CIDRs; empty ignores forwarding headers. |
| `CORS_ORIGINS`             | (empty in Compose) | Exact browser origins; empty is same-origin only.         |
| `RETENTION_DAYS`           | `14`               | Days of raw telemetry.                                    |
| `AGGREGATE_RETENTION_DAYS` | `90`               | Days of charts and stats.                                 |

For a TLS-terminating proxy, configure only its actual addresses in `TRUST_PROXY` and ensure it
replaces `X-Forwarded-For` and `X-Forwarded-Proto`. Do not trust every address or a hop count.
Use a private network and HTTPS before exposing the collector remotely. CORS does not authorize
non-browser clients; API-key and session authentication still apply.

The deployed collector's self-observation endpoint is explicitly loopback. Application telemetry can
contain secrets and personal data: redact it before sending and restrict collector network egress.
Login and ingest request budgets are shared through PostgreSQL, including across restarts and pods.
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

Migration `0019-console-users` adds `users`, `user_sessions` and `user_audit_events`. Deploying this change
invalidates previous shared-password cookies. Bootstrap once after migration; existing ingest keys keep working.
`AUTH_PASSWORD` is no longer read and should be removed from deployments. Session lifetime remains configurable
in Collector settings (1–365 days). Cookies are HttpOnly/SameSite=Lax, Secure over trusted HTTPS; only a
SHA-256 hash of each random session token is stored. Each user has at most 20 browser sessions.

Agents retain API-key access to `POST /applications/telemetry` and `POST /applications/profiles`; health
and auth status/login/logout are public, while all other controllers require explicit permissions.
Serve the dashboard over HTTPS outside localhost. Audit events record user security actions and actor/target IDs,
without password or session credentials.

### Shared limits and telemetry redaction

- Login allows ten attempts per client in a 15-minute window. A successful sign-in resets its counter.
  Equivalent IPv4/IPv6 addresses share a counter; stored login bucket keys contain a SHA-256 IP hash.
- Both authenticated ingest endpoints share `INGEST_REQUESTS_PER_MINUTE` (default `120`) per application,
  across all API keys and pods. Invalid batches also consume budget. Rejected requests return `429` and
  `Retry-After`; a counter storage failure returns `503` instead of silently disabling the limit.
- Configure the same limits on every pod. Counter reservations are one atomic database statement and use
  database time. Migration `0018-rate-limit-buckets` adds the counter table and expiry index.
- Before new telemetry/profiles are stored, built-in secret keys (passwords, authorization/cookie headers,
  API keys, tokens and private keys) are replaced with `[REDACTED]`. Common credential forms in log text,
  JSON log strings and URL query/user-info values are covered too.
- `TELEMETRY_REDACT_KEYS=email,phone` extends the structured-key and key/value rules. Extra keys do not
  remove built-in rules. Ordinary account identifiers and email/phone fields are preserved by default.
- This is defense in depth, not a universal PII/secret detector. Opaque text and unknown secret formats
  still need redaction in the sending application. Existing database rows are not rewritten by this change.
- Expired request-limit buckets are eligible for cleanup one hour after expiry. Each hourly pass removes
  up to 1000 rows; `SKIP LOCKED` lets pods process separate rows without locking active counters.

## Development

Requires Node 26 LTS (26.13.0), pnpm 12.17.0 and Docker for local PostgreSQL.
The exact development version is pinned in `.nvmrc`; pnpm is pinned in `package.json`.
Run `nvm install` and `nvm use` from the repository root to select Node.

```sh
cp .env.example .env
pnpm install
pnpm db:up     # PostgreSQL on localhost:5432
pnpm dev       # API on :3000 (Swagger at /api/docs), dashboard on :5173
```

Other scripts: `pnpm build`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm format` and `pnpm api:generate`
(regenerates `openapi.json` and the dashboard's client). Conventions for contributors and coding agents are
in [AGENTS.md](AGENTS.md).

Pushing a `v*` tag such as `v1.3.1` (or running the **Docker image** workflow by hand) builds the image
for amd64 and arm64 and publishes it as that tag, `v` included, and as `latest`.

`pnpm --filter web dev:demo` runs the dashboard with no backend, on generated data (see
[apps/web/AGENTS.md](apps/web/AGENTS.md#demo-mode)). Running the **Demo** workflow by hand publishes it to
GitHub Pages.

## Docs

- [docs/protocol.md](docs/protocol.md): the `@nestjs/observe` wire protocol.
- [docs/adr](docs/adr): architecture decisions.
- [TODO.md](TODO.md): telemetry that is stored but not shown yet.

## License

[MIT](LICENSE).

## Weekly email reports

Superadmin configures **Collector settings → Weekly email report**. One global list (up to 20 email
addresses) receives a combined report for every project. Clear the list to stop sending. Preview uses
real aggregates and never sends mail. Admin and Viewer cannot read/change this configuration.

The report covers the previous complete Monday-to-Monday week in `APP_TIMEZONE`, compared with the week
before: requests, request error rate, histogram-based p95, and the three slowest HTTP operations by p95.
It contains no billing quota, plan text, tracking pixels, hosted fonts or externally loaded images.

Configure SMTP using the same names as Tetri:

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

`APP_TIMEZONE` is an IANA timezone, not a fixed UTC offset: e.g. `Asia/Tashkent`, `Europe/Istanbul`,
`Europe/Berlin`. The schedule is Monday 09:00 in that timezone, including DST. `COUNTRY` supplies optional
two-letter country context and does not override the timezone; a country can have multiple timezones.
Defaults are UTC and no country. Changing deployment timezone affects future reports; a local week label
already prepared is not prepared again. The email button uses `OBSERVE_DASHBOARD_URL`, never a request header.

Graphile Worker uses the existing database and its own `graphile_worker` schema; there is no Redis or
RabbitMQ. Application migration `0020-weekly-email` creates singleton settings, immutable report snapshots
and delivery history. Start with `pnpm --filter api db:migrate` if startup migrations are disabled.
The worker creates/upgrades its own schema on startup and uses a separate pool of at most three connections
per API instance, with one worker per instance. It may run on multiple pods sharing the database.
Only the most recently completed eligible local week is prepared, so restarts do not send months of reports.

The worker checks local eligibility every ten minutes. Preparation and enqueue are transactional; persistent
week/recipient uniqueness survives completed-job cleanup. Removed recipients' pending deliveries are cancelled;
a send already claimed before removal may still finish. Newly added recipients join the next report once the
current one has already been prepared. SMTP/worker misconfiguration is displayed in settings and does not
turn a skipped delivery into a successful send. SMTP secrets stay in environment/deployment secrets.

Known pre-send/transient SMTP rejection has at most three send attempts with Graphile backoff. Permanent
rejection is failed. SMTP acceptance is recorded as sent; it is not an inbox-delivery guarantee. Disconnects
with uncertain acceptance are unknown and are not automatically resent. A process lost during sending becomes
unknown after 15 minutes; the hourly maintenance pass performs recovery. Correlate with the stable Message-ID
`<weekly-DELIVERY_UUID@DASHBOARD_HOST>` and SMTP-provider logs before any manual reconciliation. Never reset an
unknown delivery to pending until the provider confirms non-acceptance. Graphile cannot make SMTP exactly-once.

An accepted message followed by a database finalization failure remains sending/unknown rather than being
silently sent again. Pending infrastructure-failed jobs are restored during maintenance while actual SMTP
attempts remain bounded. Terminal delivery/report history is removed after 30 days; pending/sending work is
preserved. Cleanup removes only this feature's terminal job keys, never other worker tasks or telemetry.

Set `WEEKLY_EMAIL_WORKER_ENABLED=false` to stop this feature's runners in a deployment. Optional empty SMTP
configuration does not stop the API; no report is prepared until SMTP and the dashboard URL are ready and at
least one recipient is present. Allow outbound traffic only to your configured SMTP server if the collector
uses a restrictive network policy. Development verification uses disposable databases and a fake local SMTP
server; it does not send mail to real addresses.

### Dedicated PostgreSQL schema

`DATABASE_SCHEMA=observe` applies to every API and email-worker connection. All collector tables,
partitions, histogram helpers and Kysely migration metadata live in that schema. Graphile maintains its
own `graphile_worker` schema. The migration role needs CREATE on the database (or the DBA can pre-create
and grant the schema); runtime roles need USAGE and the appropriate object privileges.

For an existing installation in `public`, stop **all** collector API/worker instances, take a database
backup, then manually run [`deploy/move-public-to-observe.sql`](deploy/move-public-to-observe.sql) in the
collector database. It moves only known collector tables, their partitions/owned sequences/indexes and
`histogram_add`, preserving IDs, data, foreign keys and migration history. Other public tables stay put.
Set `DATABASE_SCHEMA=observe` and restart. Startup refuses to silently initialize a second empty collector
when legacy public migration metadata exists. Changing the environment alone does not move data.

For a different schema, adjust the script target and manual bootstrap qualifiers to match the environment.
To roll back, stop all instances again and reverse the script's source/target values before restarting old
code with its previous search path. Do not mix old public-schema instances with migrated instances.

### User password emails

User creation and password reset use the existing `MAILER_SMTP_*`, `MAILER_FROM` and
`OBSERVE_DASHBOARD_URL` settings. They do not depend on the weekly email worker being enabled or having
report recipients. No extra environment key, queue or service is required. SMTP configuration must be
ready before an operator can create a user or reset another user's password.

As in the Turkey Citypay administrator flow, creation/reset, session revocation and the audit record
commit only after SMTP accepts the recipient/message. Known mail failures roll the database transaction
back. Calls use bounded SMTP timeouts and are not automatically retried. SMTP and PostgreSQL cannot share
an atomic commit: an uncertain acknowledgement or a database commit failure can leave an emailed temporary
password unusable. Retry reset explicitly in that case; do not assume SMTP acceptance means inbox delivery.
The temporary credential is never persisted as plaintext, included in a job, logged or returned through
the API. Every role with `must_change_password=true` is denied dashboard reads and writes until the
password is replaced; own security actions and logout remain available.

### Project management

Users with project-management permission can open a project's settings directly from the gear action on
its card, including a project without applications. Names can change regardless of telemetry; the slug
and existing dashboard URLs remain stable.

Project deletion is allowed only when none of its current applications have stored telemetry. The check
covers raw events, logs, metrics, profiles, aggregates and telemetry metadata across all dates, not the
selected dashboard range. The API returns `409 PROJECT_NOT_EMPTY` when data remains. Empty applications
and their API keys are removed with an empty project. Application-level deletion/purge behavior is unchanged.
Ingestion holds a shared application row lock until commit; project deletion locks its applications
before checking, preventing data from arriving between the empty check and deletion.

Weekly email recipients are entered one per line, for example:

```text
ops@example.com
engineering@example.com
```

### Release checks

GitHub release checks and the Updates settings panel have been removed. The collector does not make
outbound release-check requests, expose `/api/updates` routes or use `UPDATE_CHECK`. Existing
`update_check` rows and migration 0013 remain as inactive historical database state.
