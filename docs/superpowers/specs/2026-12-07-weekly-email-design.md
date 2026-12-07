# Weekly email reports

Date: 2026-12-07
Status: approved by user 2026-12-07, with dynamic COUNTRY/APP_TIMEZONE correction

## Intent and agreed scope

Send one weekly report containing every project to a single configured recipient list. Superadmin
manages that list in Collector settings. An empty list means no sending. Reproduce the supplied email's
black background, dark rounded bordered card, red top accent and Observe/Weekly label, white heading,
monospace metrics and white dashboard button. Remove event-quota, plan/retention upsell and pricing links.

Use Nodemailer/SMTP with the same environment names and mailer separation as tetri-otc-backend.
Use Graphile Worker on the existing PostgreSQL database instead of RabbitMQ, as approved by the user.
Do not introduce Redis, RabbitMQ, a separate microservice, public subscription, billing or marketing features.
Do not import code from newer restrictively licensed Observe SDKs.

## Approaches

- RabbitMQ plus Tetri's consumer: reproduces its infrastructure but adds a broker solely for this feature;
  the user explicitly rejected that infrastructure cost.
- Graphile Worker plus Tetri-style SMTP provider: selected. Durable jobs, recurring scheduling, retry and
  multi-pod claims use PostgreSQL already deployed for the collector.
- A custom PostgreSQL queue: rejected; it would duplicate scheduling, retry and recovery behavior.

## Report and schedule (implementation defaults)

- Previous complete Monday-to-Monday week in APP_TIMEZONE, compared with the preceding complete local week. Convert boundaries to UTC for SQL; DST may make a week shorter/longer than 168 hours.
- Delivery Monday at 09:00 in the configured IANA APP_TIMEZONE (default UTC). COUNTRY is an optional ISO country code used as report context, never as a hardcoded Georgia timezone mapping. Graphile runs a distributed ten-minute UTC tick; the task checks local eligibility and persistent weekly uniqueness. Startup and missed-tick recovery covers only the most recently complete local week, at most seven days old. Settings show the configured country and timezone.
- Requests, request error rate, request p95 and the top three HTTP operations by p95 for each project.
  Durations use readable ms/s units. Histogram-based p95 follows the existing dashboard's calculation;
  never average percentiles. Request error definition matches the dashboard.
- Use requests_1m aggregates, not a scan of raw request/trace payloads. Group by project and reporting week;
  reuse existing histogram helpers. Include zero-traffic projects with explicit zero/empty values.
- Show relative changes where a baseline exists. New activity has a `new` label; undefined latency is a
  dash. Error-rate differences use percentage points. Lower error/latency is improvement.
- Escape project/operation names. A slow operation is plain text, not a URL supplied by telemetry.
- OBSERVE_DASHBOARD_URL supplies the button's configured absolute HTTP(S) URL; never use request Host.
- No external images, fonts or tracking pixels. Inline email CSS and table layouts preserve the supplied
  visual direction with email-client fallbacks. HTML and plain-text parts contain the same information.

## Configuration and access

- Add a Weekly email report panel to Collector settings, using existing panels/forms and dark/light tokens.
- Superadmin only (`collector.manage`) for reading/changing recipients and previewing the email. Admin and
  Viewer cannot fetch these configuration endpoints or see their controls.
- One email per line/chip; trim, canonicalize, validate, de-duplicate; maximum 20 recipients. Empty saves
  successfully and disables delivery. Show SMTP readiness without exposing host credentials.
- Save and Preview controls. Preview renders the same template with real last-complete-week statistics,
  without sending email. No send-test action in this scope.
- Recheck current recipient membership before dispatch, so removing a recipient cancels unsent delivery.
- SMTP secrets are environment/deployment configuration only, never stored or editable in the browser.
- Names: MAILER_SMTP_HOST, MAILER_SMTP_PORT (587 default), MAILER_SMTP_USERNAME,
  MAILER_SMTP_PASSWORD, MAILER_FROM. Empty SMTP configuration means skip/report unavailable, not a crash
  or a false successful send. Partial configuration is reported as invalid. Keep Tetri's port-465 secure
  transport and authenticated SMTP behavior, with bounded connection/greeting/socket timeouts.
- WEEKLY_EMAIL_WORKER_ENABLED permits deployment-level disabling. The empty recipient list remains the
  normal feature-off state. Optional mail configuration must not prevent the rest of the API starting.

## Persistence and execution

Add reversible migration 0020 with:

1. weekly_email_settings: singleton recipient list and updated_at.
2. weekly_email_reports: unique local period_key (Monday YYYY-MM-DD), UTC week_start/week_end and snapshotted country/timezone, immutable statistics snapshot, created_at.
3. weekly_email_deliveries: unique (report_id, recipient), status, attempt count, sent_at, sanitized
   failure code and timestamps. Keep SMTP credentials and bearer tokens out of rows/job payloads.

Graphile owns its own graphile_worker schema/migrations, separate from our Kysely migrations. Nest module
starts/stops its runner cleanly using the existing database connection settings and a small bounded pool.
A recurring build task snapshots the completed reporting week and creates per-recipient dispatch jobs.
Create report/delivery rows and Graphile jobs in the same database transaction. A week/recipient key plus
persistent uniqueness prevents re-enqueue of an already sent report; Graphile job_key alone is insufficient
once completed jobs are removed. Multiple pods can use the same task definitions and distributed cron.

Use three total attempts with Graphile backoff for known retryable/pre-send failures. Permanent recipient
rejection is terminal. A delivery that may have reached SMTP before connection/process loss is `unknown`;
do not promise exactly-once delivery or blindly retry that outcome. Recover abandoned send claims into
unknown state; retained failure/status information is available in operational logs and database records.
SMTP acceptance means accepted by the server, not guaranteed inbox delivery. A stable Message-ID aids
correlation but is not treated as a deduplication guarantee.

On unavailable SMTP or no recipients, do not create a successful-delivery record. Default missed-schedule
backfill is bounded to seven days; do not send months of old reports after startup. Cleanup terminal report
and delivery history after 30 days, preserve pending/active work, and let Graphile manage completed jobs.

## Verification and rollout

- Unit tests with fake ports for week boundaries/year rollover, baseline changes, weighted histogram p95,
  template escaping, empty recipients, permission checks, SMTP configuration, retry classification,
  removed recipients, duplicate preparation and uncertain delivery handling.
- Backend/frontend typecheck, lint, tests, builds, formatting and generated OpenAPI/client.
- Disposable PostgreSQL/Graphile and fake local mail transport tests: multi-worker claim/cron behavior,
  unique delivery rows, retry bounds, cancellation and retention. No real emails sent during development.
- Inspect email preview and settings at desktop/narrow sizes, including long project and operation names.
- Independent read-only review of permission, concurrency, secret handling and email-link boundaries.
- Add dependencies to manifests; user normally runs pnpm install. Preserve user changes and staged index.
- Add env examples, local ignored env entries where appropriate, Docker configuration and operator docs.
  Existing telemetry, auth, retention and ingest contracts remain unchanged.
