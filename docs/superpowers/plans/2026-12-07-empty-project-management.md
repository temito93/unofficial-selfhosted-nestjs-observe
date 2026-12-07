# Empty-project management

User-approved rule: only projects without stored telemetry may be deleted. Rename remains available regardless of traffic to users with projects.manage. Make management discoverable directly from the project grid, and show a two-address example in weekly recipients. Explain Updates and Self-observe without changing their behavior.

- [x] Reproduce current populated-project deletion against disposable PostgreSQL (profile-only project incorrectly deleted).
- [x] Lock project and its applications, check every application-scoped telemetry table without a time filter, then allow deletion only if empty; retain API key eviction/purge safety.
- [x] Share an application row lock in telemetry/profile ingestion to serialize acceptance with deletion and reject stale deleted application IDs.
- [x] Add project-card management link and accurate settings/delete copy, plus multiline recipient example.
- [x] Verify empty/no-app projects, populated profiles/logs/aggregates, rename, concurrency in both orders, frontend and backend gates.
