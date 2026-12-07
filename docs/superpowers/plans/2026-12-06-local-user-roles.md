# Local Users and Roles Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Replace the collector shared password with manually bootstrapped individual users, database sessions and three server-enforced roles.

**Architecture:** Keep existing Nest feature modules, abstract repository ports, PostgreSQL/Kysely adapters and generated React API client. Users owns credentials/security mutations; Auth owns sessions, password verification and global permission enforcement. Ingest keeps its separate API-key contract.

**Tech Stack:** NestJS 12, Node crypto scrypt, Kysely/PostgreSQL, React 19, TanStack Query, React Router, existing shadcn components.

**Spec:** ../specs/2026-12-06-local-user-roles-design.md

## Global Constraints

- No public signup/default user/shared-password fallback; first superadmin is a manually executed hashed-password SQL bootstrap.
- Roles are global `superadmin`, `admin`, `viewer` across this collector's projects.
- Existing telemetry/application/project data and ingest keys must remain compatible.
- No plaintext password/session-token persistence or logging. Password hashes and session hashes never appear in DTOs.
- Preserve pre-existing staged lockfile changes. No install, commit, push or production migration is included in this implementation.
- Use existing checkout/main per AGENTS.md. Use unit tests with port fakes and temporary real-PostgreSQL checks; never mock Kysely.

## Review Focus

- Revoked/disabled/demoted users must lose access on another pod immediately, including writes from stale UI state.
- Zero-user boot must never expose an administrative creation route; competing SQL bootstrap must create at most one first user.
- Concurrent superadmin changes must never leave zero active superadmins.
- Temporary-password sessions may only read their session, change their own password and log out until password replacement.
- Viewers must not reach mutations or key/settings/user management through direct API requests or URLs.

## Task 1: Credential, role and schema foundations

**Files:** auth/domain/password.ts and specs; users/domain/user.ts and specs; database/migrations/0019-console-users.ts; database.types.ts; migrations/index.ts.

**Interfaces:** `UserRole`, `Permission`, `can(role, permission)`, `hashPassword(password):Promise<string>`, `verifyPassword(password,hash):Promise<boolean>`, `dummyPasswordHash`, `newSessionToken()`, `hashSessionToken(token)`.

- [x] Add failing tests for role matrix, scrypt verification, malformed hashes and opaque token hashing.
- [x] Run focused tests and observe missing behavior; implement asynchronous scrypt with random salt, fixed recorded safe parameters and timing-safe comparison.
- [x] Add users/sessions/audit schema with unique normalized email, role checks, expiry indexes and explicit reversible migration registration.
- [x] Verify focused tests and API typecheck/build.

## Task 2: User management and bootstrap

**Files:** users/application/{ports,users.service}; users/infrastructure/postgres-users.repository; users/http/{users.controller,users.dto}; users/users.module; auth/bootstrap-sql.ts and CLI; package.json.

**Interfaces:** `UsersRepository` methods findByEmail/findById/list/hasUsers/create/update/resetPassword/changeOwnPassword/auditList. Safe identity projection excludes hashes. All security mutations receive actor IDs and append audit events in their transaction.

- [x] Add failing port-fake tests for creation, temporary passwords, role/status updates, reset-self refusal and forced password change.
- [x] Implement normalized email, random temporary passwords, user pagination and audit DTOs.
- [x] Serialize role/status changes and recheck actor/last-active-superadmin in the transaction.
- [x] Implement `auth:bootstrap-sql`: hidden password input or explicit stdin, hash locally, emit only an escaped SQL transaction that refuses nonempty users.
- [x] Run focused tests; verify concurrent bootstrap/last-superadmin guards against temporary PostgreSQL.

## Task 3: Database sessions and backend permission boundaries

**Files:** auth/application/{ports,auth.service}; auth/infrastructure/postgres-sessions.repository; auth/http/{auth.dto,auth.controller,session-auth.guard,permission.decorator}; auth.module; all existing protected controllers; http-security/config/env specs.

**Interfaces:** session status includes enabled/authenticated/setupRequired/user. Login consumes email/password/IP and returns opaque cookie. Request auth context contains safe user identity and internal session hash only. Permissions are explicit controller/handler metadata and default deny.

- [x] Replace old service tests with failing individual-user/session tests: unknown-account dummy hash, disable/revoke across instances, temporary-password restrictions and own password/session changes.
- [x] Implement shared repository sessions, bounded active sessions per user, generic login failures and existing shared IP limiter.
- [x] Add email login, asynchronous logout/revocation, own password change and superadmin session settings. Remove shared AUTH_PASSWORD authentication and bootstrap requirement from HTTP config.
- [x] Classify every protected route; own-user actions remain available to all roles, writes need explicit manage permissions, ingest/public health remain separate.
- [x] Run API tests/build/typecheck/lint and regenerate OpenAPI/client.

## Task 4: Dashboard login, users and role-aware controls

**Files:** features/auth/{queries,login-page,change-password-page,permissions,use-permissions}; features/admin-users/{queries,users-page}; components/layout/{app-nav,app-shell}; lib/paths; router; existing management forms/actions; demo auth handlers.

**Interfaces:** generated DTOs and API methods only; query/mutation factories own HTTP calls. Role helper consumes session user and returns permission flags; demo bypass is frontend mock-only.

- [x] Add failing pure role/navigation tests and extend safe redirect tests.
- [x] Add email/password login, zero-user setup guidance and mandatory password-change screen. Fetch authoritative session after login instead of inventing a user in cache.
- [x] Add superadmin Users list/create/edit/reset and one-time temporary credential display using existing panels/forms/dialogs.
- [x] Add identity/role/change-password navigation; hide all unauthorized actions and reject protected direct routes before their loaders run.
- [x] Update sign-in settings and demo session mocks; clear sensitive query cache on logout/user/session change.
- [x] Run web tests/typecheck/lint/build and inspect desktop/narrow layouts in browser with synthetic users.

## Task 5: End-to-end security proof and operational handoff

**Files:** README, .env examples/local ignored envs, protocol/ADR documentation, this ledger.

- [x] Temporary PostgreSQL/API tests: bootstrap empty/nonempty, superadmin/admin/viewer direct API permissions, forced password change, cross-pod role/session revocation and concurrent last-superadmin edits.
- [x] Verify existing ingest credentials still work and old shared-password cookies fail.
- [x] Remove obsolete AUTH_PASSWORD env settings only once replacement bootstrap path is ready; document SQL generation and manual execution.
- [x] Run complete backend/frontend checks; request a fresh read-only whole-change reviewer, fix confirmed important regressions and remove temporary test resources.

## Execution ledger

- 2026-12-06: User approved the three-role design and manual SQL bootstrap; native execution selected as routine implementation choice.
- Ruling: Retain existing uncommitted security work and staged user lockfile; do not create commits or include unrelated user changes.
- Ruling: Administrative users live at `/api/admin/users`, distinct from the existing telemetry `/api/users` resource.
- Ruling: Reject administrator self-reset in the users endpoint; use own password change instead, avoiding loss of the one-time credential UI during self-session revocation.
- Ruling: Keep at most 20 active sessions per user to bound storage for repeated valid logins.

## Verification outcome

Completed 2026-12-06. See the execution ledger for exact checks, live PostgreSQL/API evidence, independent review and operational handoff. The user’s actual database still needs migrations and manual first-Superadmin SQL execution. No commits or pushes were created.
