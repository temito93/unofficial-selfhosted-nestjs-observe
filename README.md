<h1 align="center">unofficial-selfhosted-nestjs-observe</h1>

<p align="center">
  Self-hosted collector and dashboard for <a href="https://github.com/nestjs/observe"><code>@nestjs/observe</code></a>, <code>@nestjs/observe-browser</code>, and <strong>OpenTelemetry</strong> (<code>OTLP/HTTP</code> — Java, Rust, Laravel/PHP, Go, Python).<br />
  Keep your requests, jobs, errors, logs, traces, runtime metrics and browser RUM on your own infrastructure.
</p>

<p align="center">
  <a href="https://github.com/temito93/unofficial-selfhosted-nestjs-observe/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="License: MIT" /></a>
  <a href="https://github.com/nestjs/observe"><img src="https://img.shields.io/badge/%40nestjs%2Fobserve-0.3.20-red.svg" alt="@nestjs/observe 0.3.20" /></a>
  <a href="#opentelemetry-otlphttp--java-rust-laravel-go-python"><img src="https://img.shields.io/badge/OTLP%2FHTTP-traces%20%26%20logs-blueviolet.svg" alt="OTLP/HTTP traces & logs" /></a>
  <a href="https://hub.docker.com/r/temitooj/nestjs-observe"><img src="https://img.shields.io/badge/docker-temitooj%2Fnestjs--observe-2496ED.svg" alt="Docker Hub" /></a>
  <a href="https://github.com/temito93/unofficial-selfhosted-nestjs-observe/blob/main/docs/browser.md"><img src="https://img.shields.io/badge/%40nestjs%2Fobserve--browser-0.1.2-blue.svg" alt="@nestjs/observe-browser 0.1.2" /></a>
</p>

> [!IMPORTANT]
> This collector supports **`@nestjs/observe` 0.3.20 or earlier** and **`@nestjs/observe-browser` 0.1.2** (MIT).
> Newer `@nestjs/observe` releases ship under a commercial license that forbids sending telemetry to self-hosted collectors. Pin exact versions without `^`:
>
> ```sh
> pnpm add @nestjs/observe@0.3.20 --save-exact
> pnpm add @nestjs/observe-browser@0.1.2 --save-exact
> ```

---

## Features

- **Backend telemetry (`@nestjs/observe` <= `0.3.20`)**: HTTP requests, GraphQL/RPC/WS, queue jobs & crons, automatic & manual spans (`pg` SQL formatting, outbound HTTP), interactive **Waterfall & Flame** with live **Replay & hover-scrubbing**, grouped errors with source-map code frames (`sourceContext.sourceMaps`), trace-linked **Logs** with level histogram & severity-highlighted TypeScript frames, and per-instance runtime metrics (CPU, memory, GC, event loop).
- **OpenTelemetry (`OTLP/HTTP JSON`)**: Native `POST /v1/traces` and `POST /v1/logs` endpoints for **Java, Rust, Laravel/PHP, Go, Python** and any OTel SDK — with automatic W3C `traceparent` / UUID trace normalization, Service Map DB & outbound HTTP mapping, and Java/PHP/Rust stack-frame fingerprinting.
- **Interactive Request & Response Journey**: Pan/zoom trace flow graph, request-scoped vs full-trace toggle, step-by-step execution sequence timeline, and service/frontend origin badges across Requests, Jobs, Logs, Errors, and Browser views.
- **Interactive Service Map**: Left-to-right topology across inbound traffic, applications, queues, databases and external APIs, with hover isolation, node detail drawers and zoom controls.
- **Browser RUM (`@nestjs/observe-browser` `0.1.2`)**: Web Vitals (LCP, INP, CLS, FCP, TTFB), page views, browser error groups, frontend fetch/XHR calls joined to backend traces via `traceparent`, per-app public keys (`pk_…`), and origin allowlists.
- **Multi-project RBAC & reporting**: `Superadmin`, `Admin` and `Viewer` console users backed by PostgreSQL (`observe` schema), temporary password emails, global Local / UTC timezone switcher, live mode, and automated weekly email reports via Graphile Worker (no Redis needed).

---

## Table of Contents

- [Deployment Modes](#deployment-modes)
  - [1. Local Development (pnpm)](#1-local-development-pnpm)
  - [2. Dev / Staging (Docker Prebuilt Image)](#2-dev--staging-docker-prebuilt-image)
  - [3. Build & Run from Local Checkout (Docker Compose)](#3-build--run-from-local-checkout-docker-compose)
  - [4. Production Deployment Guide](#4-production-deployment-guide)
- [First Superadmin Bootstrap](#first-superadmin-bootstrap)
- [Environment Variables Reference](#environment-variables-reference)
  - [Required vs Defaults Summary](#required-vs-defaults-summary)
  - [Complete Variable Reference](#complete-variable-reference)
- [Integrate Your NestJS Backend](#integrate-your-nestjs-backend)
- [OpenTelemetry (OTLP/HTTP) — Java, Rust, Laravel, Go, Python](#opentelemetry-otlphttp--java-rust-laravel-go-python)
- [Integrate Your Frontend (Browser RUM)](#integrate-your-frontend-browser-rum)
- [Security & Retention](#security--retention)
- [Weekly Email Reports & SMTP](#weekly-email-reports--smtp)

---

## Deployment Modes

### 1. Local Development (pnpm)

Requires **Node `26.13.0`** (`.nvmrc`), **pnpm `12.17.0`**, and **Docker** for local PostgreSQL:

```sh
git clone https://github.com/temito93/unofficial-selfhosted-nestjs-observe.git
cd unofficial-selfhosted-nestjs-observe
cp .env.example .env
pnpm install
pnpm db:up     # Starts PostgreSQL on localhost:5432
pnpm dev       # Starts API on :3000 (Swagger: /api/docs) and Vite UI on :5173
```

- Open the dashboard at **http://localhost:5173** (API + ingest runs on **http://localhost:3000**).
- Note: In `pnpm dev`, `DASHBOARD_DIR` is intentionally unset, so `http://localhost:3000/` returns `404` while `http://localhost:5173` serves the Vite dashboard.
- First-time login requires creating the initial Superadmin (see [First Superadmin Bootstrap](#first-superadmin-bootstrap)).
- Useful scripts: `pnpm build`, `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm format:check`, `pnpm api:generate`, and `pnpm --filter ./apps/web dev:demo` (preview UI on synthetic demo data with no backend).

### 2. Dev / Staging (Docker Prebuilt Image)

Pull the multi-arch image (`linux/amd64`, `linux/arm64`) directly from Docker Hub:

```sh
docker pull temitooj/nestjs-observe:latest
```

The container bundles **both the collector API and the compiled dashboard** (`DASHBOARD_DIR=/app/public`) on port `3000`, so `/` serves the UI and `/applications/telemetry`, `/v1/traces`, `/v1/logs`, and `/browser/v1/:publicKey` accept telemetry on the same port.

> [!IMPORTANT]
> The prebuilt `runner` image sets `DATABASE_MIGRATE_ON_START=false` by default (for multi-pod safety in production). For single-instance Dev/Staging with Docker, set **`DATABASE_MIGRATE_ON_START=true`** so tables are created automatically on startup.

Minimal `docker-compose.yml` for Dev / Staging:

```yaml
services:
  postgres:
    image: postgres:18.6-alpine
    restart: unless-stopped
    environment:
      POSTGRES_USER: observe
      POSTGRES_PASSWORD: change-me-strong-password
      POSTGRES_DB: observe
    volumes:
      - observe_pg:/var/lib/postgresql
    healthcheck:
      test: ['CMD-SHELL', 'pg_isready -U observe -d observe']
      interval: 5s
      timeout: 3s
      retries: 10

  observe:
    image: temitooj/nestjs-observe:latest
    restart: unless-stopped
    depends_on:
      postgres:
        condition: service_healthy
    environment:
      DATABASE_HOST: postgres
      DATABASE_PORT: '5432'
      DATABASE_USER: observe
      DATABASE_PASSWORD: change-me-strong-password
      DATABASE_NAME: observe
      DATABASE_SCHEMA: observe
      DATABASE_MIGRATE_ON_START: 'true'
      OBSERVE_ENDPOINT: http://127.0.0.1:3000
      # CORS_ORIGINS: http://localhost:4500   # Only needed if dashboard is hosted on a different origin
    ports:
      - '4500:3000'

volumes:
  observe_pg:
```

Open **http://localhost:4500**, then run [First Superadmin Bootstrap](#first-superadmin-bootstrap).

### 3. Build & Run from Local Checkout (Docker Compose)

The repository's [`deploy/docker-compose.yml`](deploy/docker-compose.yml) separates migrations into a dedicated one-shot `migrate` container before starting `observe`:

```sh
cp deploy/.env.example deploy/.env
# Required: set POSTGRES_PASSWORD in deploy/.env (e.g. openssl rand -hex 32)
docker compose --env-file deploy/.env -f deploy/docker-compose.yml up -d --build
```

By default it binds to `127.0.0.1:4500`. Stop with `docker compose --env-file deploy/.env -f deploy/docker-compose.yml down` (add `-v` only if you want to erase Postgres data).

### 4. Production Deployment Guide

1. **PostgreSQL & Dedicated Schema (`observe`)**
   - Point `DATABASE_HOST`, `DATABASE_PORT`, `DATABASE_USER`, `DATABASE_PASSWORD`, `DATABASE_NAME` at your managed PostgreSQL instance (`AWS RDS` CA bundle is preloaded via `NODE_EXTRA_CA_CERTS`).
   - All collector tables live in `DATABASE_SCHEMA` (default `observe`); Graphile Worker maintains `graphile_worker`.
   - Grant the migration role `CREATE` on the database (or pre-create schemas `observe` and `graphile_worker`).
2. **Run Migrations Before Traffic**
   - In multi-replica deployments (Kubernetes / ECS), keep `DATABASE_MIGRATE_ON_START=false` on app pods and run the `migrator` target as a pre-deploy Job/init step:
     ```sh
     docker build --target migrator -t observe-migrator .
     # Runs: node dist/database/migrate.js
     ```
     Or for existing API images, trigger a single one-off container with `DATABASE_MIGRATE_ON_START=true`.
3. **HTTPS Reverse Proxy & `TRUST_PROXY`**
   - Terminate TLS at Ingress / ALB / Nginx and expose the collector over HTTPS outside localhost.
   - Set `TRUST_PROXY` to the **exact proxy IPs or CIDRs** (e.g., `10.0.0.0/8,172.16.0.0/12`). Never trust `*` or an unrestricted hop count.
   - Set `CORS_ORIGINS` empty when using the bundled dashboard on the same origin, or to the exact dashboard origin(s) if served separately.
   - Use `/api/health` (`GET`, unauthenticated `200 OK`) for Kubernetes liveness/readiness probes.
4. **Telemetry & Network Hygiene**
   - Restrict outbound network access and point `OBSERVE_ENDPOINT` at `http://127.0.0.1:3000` (loopback) if self-observation is enabled.
   - Rate-limit budgets and login attempts are persisted atomically in PostgreSQL across all pods (`rate_limit_buckets`); configure identical rate-limit env vars across replicas.
5. **SMTP for Users & Weekly Reports**
   - Set `OBSERVE_DASHBOARD_URL` (public HTTPS URL of the dashboard) and `MAILER_SMTP_*` / `MAILER_FROM` so admins can invite users, reset passwords, and send weekly digests.

---

## First Superadmin Bootstrap

There is no public registration and no default password. Create the first **Superadmin** using either environment variables on first startup/migration or manual SQL:

### Option 1 (Recommended — Environment Variables)

Set these variables on first API boot or `migrator` job run:

```env
BOOTSTRAP_SUPERADMIN_EMAIL=admin@example.com
BOOTSTRAP_SUPERADMIN_PASSWORD=YourStrongTempPass123! # 12–1024 characters
BOOTSTRAP_SUPERADMIN_NAME=Admin                       # optional, defaults to Admin
```

- Follows the one-time bootstrap pattern (`KC_BOOTSTRAP_ADMIN_*`): if **no console users exist yet**, the API or migrator hashes the password with `scrypt` (`N=32768, r=8, p=1`), creates the `superadmin` user with `must_change_password=true`, and logs a `user.bootstrap` audit event.
- If any user already exists in `users`, these variables are safely ignored and never overwrite existing accounts.
- Sign in on the dashboard and set a new password on the mandatory password-change screen. Remove or rotate `BOOTSTRAP_SUPERADMIN_PASSWORD` afterward if desired. Subsequent users are invited by the Superadmin in **Settings → Access & users**.

### Option 2 (Manual SQL)

1. Generate a compatible salted scrypt hash (`scrypt$32768$8$1$...`) for a password of **12–1024 characters**:

   ```sh
   node -e "const c=require('node:crypto'),pw=process.argv[1];if(!pw||pw.length<12)throw Error('Need >=12 chars');const s=c.randomBytes(16),k=c.scryptSync(pw,s,64,{N:32768,r:8,p:1,maxmem:64*1024*1024});console.log(['scrypt',32768,8,1,s.toString('base64url'),k.toString('base64url')].join('$'));" 'YourStrongTempPass123!'
   ```

2. Edit [`deploy/bootstrap-superadmin.sql`](deploy/bootstrap-superadmin.sql) — replace `account_email`, `account_name`, and `REPLACE_WITH_SCRYPT_HASH` — and execute the transaction against your PostgreSQL collector DB (`observe` schema).
3. Sign in on the dashboard and set a new password on the mandatory password-change screen. Subsequent users are invited by the Superadmin in **Settings → Access & users**.

---

## Environment Variables Reference

### Required vs Defaults Summary

- **No env var is strictly hard-required to boot `apps/api`** (`validateEnv` provides local defaults matching `postgres:5432`, user/db/schema `observe`, password `observe`).
- **Required in `deploy/docker-compose.yml`**: `POSTGRES_PASSWORD`.
- **Required in Production**: `DATABASE_HOST`, `DATABASE_USER`, `DATABASE_PASSWORD`, `DATABASE_NAME` (real DB credentials), `TRUST_PROXY` (when behind a load balancer), `OBSERVE_DASHBOARD_URL` + `MAILER_SMTP_HOST` + `MAILER_FROM` (if managing users via email or sending weekly reports).
- **Important Docker vs Local Dev difference**:
  - In `Dockerfile` (`runner` image): `API_PORT=3000`, `DASHBOARD_DIR=/app/public`, `DATABASE_MIGRATE_ON_START=false`.
  - Outside Docker (`Env` class defaults): `DASHBOARD_DIR` is unset (API-only), `DATABASE_MIGRATE_ON_START=true`, `CORS_ORIGINS=http://localhost:5173`.

### Complete Variable Reference

#### Database & Migrations

| Variable                    | Required / Default                 | Description                                                         |
| --------------------------- | ---------------------------------- | ------------------------------------------------------------------- |
| `DATABASE_HOST`             | Default: `localhost`               | PostgreSQL hostname (`postgres` in Docker Compose).                 |
| `DATABASE_PORT`             | Default: `5432`                    | PostgreSQL port (`1`–`65535`).                                      |
| `DATABASE_USER`             | Default: `observe`                 | PostgreSQL username.                                                |
| `DATABASE_PASSWORD`         | Default: `observe` (set in prod!)  | PostgreSQL password (`POSTGRES_PASSWORD` maps here in `deploy/`).   |
| `DATABASE_NAME`             | Default: `observe`                 | PostgreSQL database name.                                           |
| `DATABASE_SCHEMA`           | Default: `observe`                 | Dedicated schema for collector tables (`public` is never searched). |
| `DATABASE_POOL_MAX`         | Default: `10`                      | Max connections in `pg` pool (`1`–`200`).                           |
| `DATABASE_MIGRATE_ON_START` | `true` locally / `false` in Docker | Auto-run Kysely migrations on API boot (`true`/`false`).            |

#### Initial Superadmin Bootstrap (Optional)

| Variable                        | Required / Default | Description                                                                                      |
| ------------------------------- | ------------------ | ------------------------------------------------------------------------------------------------ |
| `BOOTSTRAP_SUPERADMIN_EMAIL`    | Unset              | Initial Superadmin email (`3`–`254` chars). Must be paired with `BOOTSTRAP_SUPERADMIN_PASSWORD`. |
| `BOOTSTRAP_SUPERADMIN_PASSWORD` | Unset              | Initial Superadmin password (`12`–`1024` chars). Ignored once any console user exists.           |
| `BOOTSTRAP_SUPERADMIN_NAME`     | Default: `Admin`   | Display name for the bootstrapped Superadmin (`1`–`100` chars).                                  |

#### Server, Networking & Frontend

| Variable        | Required / Default                                | Description                                                               |
| --------------- | ------------------------------------------------- | ------------------------------------------------------------------------- |
| `API_PORT`      | Default: `3000`                                   | HTTP listening port (`1`–`65535`).                                        |
| `DASHBOARD_DIR` | Unset locally / `/app/public` in Docker           | Directory with built SPA served at `/`. Unset runs API-only.              |
| `CORS_ORIGINS`  | `http://localhost:5173` locally / empty in Docker | Comma-separated exact browser origins. Empty allows same-origin only.     |
| `TRUST_PROXY`   | Default: empty                                    | Comma-separated proxy IPs/CIDRs (e.g. `10.0.0.0/8`). Empty ignores `X-*`. |
| `VITE_API_URL`  | `http://localhost:3000` locally / empty in Docker | Frontend build-time API base URL (empty = same-origin in Docker).         |

#### Retention, Rate Limits & Redaction

| Variable                                 | Required / Default | Description                                                           |
| ---------------------------------------- | ------------------ | --------------------------------------------------------------------- |
| `RETENTION_DAYS`                         | Default: `14`      | Days to keep raw partitioned telemetry before dropping (`1`–`3650`).  |
| `AGGREGATE_RETENTION_DAYS`               | Default: `90`      | Days to keep 1m/5m rollups and charts (`1`–`3650`).                   |
| `INGEST_REQUESTS_PER_MINUTE`             | Default: `120`     | Shared ingest rate limit per application across all pods (`1`–`10k`). |
| `BROWSER_REQUESTS_PER_MINUTE`            | Default: `600`     | Browser beacon limit per browser app per minute (`1`–`100k`).         |
| `BROWSER_REQUESTS_PER_CLIENT_PER_MINUTE` | Default: `30`      | Browser beacon limit per browser app and client IP (`1`–`10k`).       |
| `TELEMETRY_REDACT_KEYS`                  | Default: empty     | Comma-separated extra secret keys to redact (e.g. `email,phone`).     |

#### Emails, Timezone & Weekly Worker

| Variable                      | Required / Default | Description                                                                |
| ----------------------------- | ------------------ | -------------------------------------------------------------------------- |
| `APP_TIMEZONE`                | Default: `UTC`     | IANA timezone for weekly report windows (e.g. `Asia/Tbilisi`).             |
| `COUNTRY`                     | Default: empty     | Optional 2-letter ISO country code context for weekly reports (e.g. `GE`). |
| `WEEKLY_EMAIL_WORKER_ENABLED` | Default: `true`    | Enable Graphile Worker for weekly email reports (`true`/`false`).          |
| `OBSERVE_DASHBOARD_URL`       | Default: empty     | Public dashboard URL used inside email links/buttons.                      |
| `MAILER_SMTP_HOST`            | Default: empty     | SMTP host. Empty disables outbound emails without failing startup.         |
| `MAILER_SMTP_PORT`            | Default: `587`     | SMTP port.                                                                 |
| `MAILER_SMTP_USERNAME`        | Default: empty     | SMTP username (if auth required).                                          |
| `MAILER_SMTP_PASSWORD`        | Default: empty     | SMTP password.                                                             |
| `MAILER_FROM`                 | Default: empty     | Sender header, e.g. `"Observe <noreply@example.com>"`.                     |

#### Self-Observation (Optional)

| Variable             | Required / Default                         | Description                                                              |
| -------------------- | ------------------------------------------ | ------------------------------------------------------------------------ |
| `OBSERVE_ENDPOINT`   | Unset / `http://127.0.0.1:3000` in Compose | Collector URL where this instance sends self-telemetry.                  |
| `OBSERVE_APP_KEY`    | Unset                                      | Optional explicit API key (otherwise controlled via Collector settings). |
| `OBSERVE_APP_SECRET` | Unset                                      | Optional explicit API secret matching `OBSERVE_APP_KEY`.                 |

#### Local `deploy/docker-compose.yml` Overrides

| Variable               | Required / Default   | Description                                                          |
| ---------------------- | -------------------- | -------------------------------------------------------------------- |
| `POSTGRES_PASSWORD`    | **Required**         | Passed to Postgres container and `DATABASE_PASSWORD` in Compose.     |
| `POSTGRES_PORT`        | Default: `5432`      | Localhost Postgres port in root `docker-compose.yml` (`pnpm db:up`). |
| `OBSERVE_BIND_ADDRESS` | Default: `127.0.0.1` | Host IP published by `deploy/docker-compose.yml`.                    |
| `OBSERVE_PORT`         | Default: `4500`      | Host port mapped to container port `3000`.                           |
| `OBSERVE_VERSION`      | Default: `local`     | Local Docker image tag built by `deploy/docker-compose.yml`.         |

---

## Integrate Your NestJS Backend

1. In the dashboard, create a **Project** (one per environment, e.g. `local`, `staging`, `prod`) and add an **Application** per service. Copy the API key & secret immediately (**shown once**).
2. Pass `instrument` when creating the NestJS app (`main.ts`) and register `ObserveModule.forRoot(...)`:

```ts
// observe.ts
import { createObserveModule } from '@nestjs/observe';

export const { ObserveModule, ObserveInstrument } = createObserveModule();
```

```ts
// main.ts
const app = await NestFactory.create(AppModule, {
  instrument: ObserveInstrument,
});
```

```ts
// app.module.ts
@Module({
  imports: [
    ObserveModule.forRoot({
      enabled: process.env.OBSERVE_ENABLED === 'true',
      endpoint: process.env.OBSERVE_ENDPOINT, // e.g. http://localhost:4500 or http://observe:3000
      appKey: process.env.OBSERVE_APP_KEY,
      appSecret: process.env.OBSERVE_APP_SECRET,
      serviceId: 'orders-api',
      forwardLogs: true,
      sourceContext: { linesOfContext: 5, maxFrames: 5, sourceMaps: true },
    }),
  ],
})
export class AppModule {}
```

See [`examples/nest-inventory-api`](examples/nest-inventory-api) for a complete working NestJS service.

## OpenTelemetry (OTLP/HTTP) — Java, Rust, Laravel, Go, Python

Non-NestJS services can send traces and logs directly via standard OpenTelemetry **OTLP/HTTP JSON** (`POST /v1/traces` and `POST /v1/logs`, optionally gzip-compressed):

```env
OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:3023
OTEL_EXPORTER_OTLP_PROTOCOL=http/json
OTEL_EXPORTER_OTLP_HEADERS=x-api-key=<key>,x-api-secret=<secret>
OTEL_SERVICE_NAME=<service-name>
```

> [!NOTE]
> `OTEL_EXPORTER_OTLP_PROTOCOL=http/json` is required (binary `http/protobuf` returns `415 Unsupported Media Type`). Traces propagate across NestJS, Browser RUM, Java, Rust, and PHP/Laravel via standard W3C `traceparent` headers.

## Integrate Your Frontend (Browser RUM)

1. Open your project's **Browser** tab, add a browser app with exact allowed origins (`http://localhost:5173`, `https://app.example.com`) and copy its public key (`pk_…`).
2. Initialize `@nestjs/observe-browser` `0.1.2` before rendering your app:

```ts
import { initBrowserObserve } from '@nestjs/observe-browser';

initBrowserObserve({
  endpoint: import.meta.env.VITE_OBSERVE_ENDPOINT, // Collector URL (e.g. https://observe.example.com)
  publicKey: import.meta.env.VITE_OBSERVE_PUBLIC_KEY, // pk_...
  release: import.meta.env.VITE_APP_VERSION,
  tracePropagationTargets: [/^https:\/\/api\.example\.com/], // Attach `traceparent` to your own API only
});
```

Beacons are sent to `POST /browser/v1/:publicKey` (`text/plain`, `credentials: "omit"`). See [docs/browser.md](docs/browser.md) for full details.

---

## Security & Retention

- **PII & secret redaction**: Built-in secret keys (`password`, `authorization`, `cookie`, API keys, tokens, private keys), URL query secrets and SQL/code-frame secrets are scrubbed on ingestion; extend with `TELEMETRY_REDACT_KEYS`.
- **RBAC & sessions**: `HttpOnly`, `SameSite=Lax`, SHA-256 hashed session tokens; disabling or resetting a user revokes active sessions across all pods.
- **Rate limiting**: Login is throttled per IP (`10` failed attempts / 15 min). Ingest & browser beacon rate limits return `429` + `Retry-After` and fail closed (`503`) if DB storage is unavailable.

## Weekly Email Reports & SMTP

Superadmins configure recipients in **Settings → Weekly email report** (up to 20 emails). Every Monday at `09:00` in `APP_TIMEZONE`, Graphile Worker compiles requests, error rate, p95 latency and top slowest operations for the prior Monday–Monday window. User creation and password resets require `MAILER_SMTP_*`, `MAILER_FROM` and `OBSERVE_DASHBOARD_URL` to be configured.

## Docs & License

- [docs/protocol.md](docs/protocol.md) · `@nestjs/observe` wire protocol
- [docs/browser.md](docs/browser.md) · `@nestjs/observe-browser` `0.1.2` RUM integration
- [docs/adr](docs/adr) · architecture decision records
- [MIT License](LICENSE)
