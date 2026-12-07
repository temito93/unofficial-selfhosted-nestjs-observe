# Weekly Email Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans inline and a fresh read-only reviewer at completion.

**Goal:** Superadmin-configurable weekly all-project reports delivered through Graphile/PostgreSQL and Tetri-style SMTP.
**Architecture:** A weekly-email feature owns settings, immutable snapshots and per-recipient delivery state. A small Graphile runner schedules local-time-aware preparation and dispatch; domain code renders HTML/text without network resources. Existing auth, database and frontend patterns are reused.
**Tech Stack:** Existing Nest/Kysely/React plus graphile-worker 0.18.0, nodemailer 9.1.1 and its types; Node/pnpm remain aligned with product-platform.
**Spec:** docs/superpowers/specs/2026-12-07-weekly-email-design.md

## Global constraints

- One global list, 20 validated recipients maximum; empty list skips sends. collector.manage permission only.
- COUNTRY and APP_TIMEZONE are deployment-configured; Monday 09:00 and local Monday-to-Monday periods, including DST, never a hardcoded Tbilisi/UTC offset.
- No real emails in tests; no RabbitMQ/Redis; no newer Observe SDK; no user index reset or commits.
- SMTP uses MAILER_* names from Tetri. Credentials never returned or stored in settings/job payloads.
- Email follows supplied design without quota/plan text. Use real rollup counts and merged-histogram percentiles.
- Three total attempts for known retryable errors; uncertain SMTP outcomes remain unknown, not blindly retried.

## Review focus

- DST, year rollover and pre-Monday-09:00 execution must select the correct complete week.
- Concurrent preparation, removed/re-added recipients, stale workers and ambiguous SMTP success must not falsely mark sent.
- SMTP/config failure must not open protected endpoints, leak credentials or stop ordinary telemetry access.
- Long malicious project/route names, unsafe dashboard links and previews must remain escaped and isolated.
- Missing data, zero baselines, histogram merging and retention must not fabricate statistics or erase active work.

## Task 1: Domain and configuration

Files: weekly-email/domain/{period,report,render,smtp-config}.ts plus specs; config/env.ts; API manifest.

- [x] Add failing unit tests for timezone boundaries, eligible periods, weighted p95, baseline deltas, template escaping/config/classification.
- [x] Implement pure domain helpers and validated optional MAILER_*, COUNTRY/APP_TIMEZONE and feature worker config.
- [x] Run focused domain tests after dependency installation; no real SMTP.

## Task 2: Persistence and preparation

Files: migration 0020, database types/registry; weekly-email/application/ports.ts and service; infrastructure/postgres-weekly-email.repository.ts and postgres-report-reader.ts.

- [x] Add fake-port service tests for no recipients, removed recipients, duplicate preparation and terminal state.
- [x] Add singleton settings, immutable reports and unique per-report recipient delivery rows with indexes.
- [x] Read aggregate totals/histogram cells by project/week and HTTP operation, reuse existing histogram calculation.
- [x] Atomically persist a report and enqueue Graphile dispatch jobs, with uniqueness retained after completed-job removal.

## Task 3: Worker and SMTP

Files: weekly-email/infrastructure/{weekly-email-worker,smtp-mailer}.ts; weekly-email.module.ts; app.module.ts.

- [x] Use a bounded independent pg pool, Graphile distributed tick, startup tick and graceful runner/pool shutdown.
- [x] Claim deliveries transactionally; recheck current recipient membership; process retryable, permanent and unknown outcomes distinctly.
- [x] Configure bounded Tetri-style Nodemailer transport; only accept actual SMTP acceptance as sent.
- [x] Recover expired sending claims to unknown; clean terminal history after 30 days without removing active tasks.

## Task 4: Protected API and settings UI

Files: weekly-email/http DTO/controller; features/weekly-email/{queries,panel}; instance-settings-page and router loader.

- [x] Expose safe settings/status and real HTML/text preview through collector.manage endpoints.
- [x] Regenerate OpenAPI/client, use generated DTOs in query/mutation factories.
- [x] Add recipient editing, readiness/schedule, Save and sandboxed Preview using existing components/tokens.
- [x] Verify desktop/narrow layouts and the supplied email appearance, including long values.

## Task 5: Verification and operations

Files: env examples/ignored envs, deploy compose, README, execution ledger.

- [x] Document SMTP/worker/timezone configuration, SQL migration and uncertain-outcome operations.
- [x] Unit suites, typecheck, lint, build and formatting.
- [x] Disposable DB/Graphile and local fake-mail verification of concurrency, snapshot arithmetic, retry/cancellation/retention and permissions.
- [x] Fresh independent review, fix confirmed findings and remove temporary resources.

## Rulings

- The user initially installed dependencies, then explicitly authorized fixing the duplicate allowBuilds mapping and running install; installation completed successfully.
- Follow root AGENTS: stay on current main checkout, preserve all user/staged changes, no commits/pushes.
- COUNTRY does not uniquely determine timezone; APP_TIMEZONE is authoritative and settings display both explicitly.
