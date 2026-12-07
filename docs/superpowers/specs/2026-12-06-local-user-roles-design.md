# Local users and role management

Date: 2026-12-06
Status: approved by the user on 2026-12-06

## Intent

Provide individual internal monitoring-console accounts and server-enforced permissions. There is no
public registration. The first superadmin is created manually in PostgreSQL; only a superadmin can
create subsequent users through the console. This is an internal operations portal, not merchant
customer authentication. Roles apply across this collector's projects; project-specific grants are out
of scope for the first implementation. Country deployments keep separate databases and user lists.

## Approaches

1. Native local users and database sessions: fits the requested manual first-superadmin bootstrap and
   superadmin-managed users. Uses the existing PostgreSQL deployment and no identity-provider service.
2. External Keycloak/OIDC: would reuse central identity and MFA, but requires a realm/client/group
   mapping and changes the requested account creation flow. Not selected for this first implementation.

The proposed approach is native local users. Existing project/application/telemetry IDs and stored data
remain unchanged. There is no project redesign or general-purpose identity platform.

## Permission model

| Capability                                                            | Superadmin | Admin | Viewer |
| --------------------------------------------------------------------- | ---------- | ----- | ------ |
| Read projects, applications, traces, metrics, jobs, logs and profiles | Yes        | Yes   | Yes    |
| Create/edit/delete projects and applications                          | Yes        | Yes   | No     |
| List/create/revoke API keys and purge/trim telemetry                  | Yes        | Yes   | No     |
| Change collector-wide settings                                        | Yes        | No    | No     |
| List/create users, assign roles, disable users and reset passwords    | Yes        | No    | No     |
| Change own password and log out                                       | Yes        | Yes   | Yes    |

Permissions are enforced on backend endpoints, with matching UI visibility. Hiding a button alone does
not grant protection. Public health/auth session/login and API-key-authenticated ingest retain explicit
separate contracts; ingest never authenticates through a dashboard role. New unclassified write routes
must fail closed rather than gaining permissions from the HTTP method alone.

## Storage

Add an explicit Kysely migration after the security migrations:

- `users`: UUID, normalized unique email, display name, password hash, role, active flag,
  must-change-password flag, created/updated timestamps. Passwords use asynchronous Node scrypt with
  per-user random salts and recorded parameters; no plaintext passwords are stored.
- `user_sessions`: random opaque token stored only as a SHA-256 hash, user ID, issued/expiry timestamps,
  and revocation state. Index token hash and expiry. Never expose session hashes in responses.
- `user_audit_events`: actor ID, action, target ID and timestamp for user/security mutations. Do not
  record passwords, temporary credentials or session tokens.

Each authenticated request resolves its user and current role from shared storage. Disable, password
reset and permission changes take effect on all pods. Session cleanup is bounded and uses the existing
maintenance conventions. Existing shared-password cookies are invalidated by the transition.

## Bootstrap

There is no registration endpoint, default account, automatic superadmin creation or fallback to the
shared AUTH_PASSWORD. An offline/local CLI reads a password without echo and generates a transaction
containing only its scrypt hash for manual database execution. The transaction locks the users table and
creates the initial superadmin only when no users exist, preventing competing bootstrap executions.
The CLI must not place the password in shell arguments, logs, SQL output or Git.

If no users exist, the portal shows a setup-required message and bootstrap instructions. Administrative
APIs remain unauthorized. Database-only migration and OpenAPI commands still work without a user.
An operator with direct database administrator access remains a trusted recovery actor.

## Login and sessions

Login uses email + password with generic credential errors and no public account discovery or signup.
Keep the newly implemented shared login/IP rate limiter and trusted-proxy behavior. Unknown accounts
perform a dummy password hash check to reduce timing differences. Use database sessions and the existing
HttpOnly/SameSite=Lax/Secure cookie policy. AUTH_PASSWORD stops being a runtime authentication option;
remove it from example/local configs once the bootstrap transition is ready.

Superadmin-created users receive a temporary password once and must change it on first login. There is
no email delivery dependency or public forgotten-password flow in this slice. Superadmin can reset a
user's password and revoke sessions. Own password changes require the current password and revoke
other sessions. Prevent concurrent changes from disabling/demoting the last active superadmin.

## UI

Reuse existing dashboard components and styling. Replace the shared-password login with email/password.
Add a superadmin-only Users section with a list, create form, role/active controls and reset action.
Add own password change and user identity/role to the existing account controls. Viewer does not see
management actions; direct unauthorized URLs/API calls still receive 403. Never render password hashes.

## Verification

- Unit tests for each role/permission, generic login failures, password verification, session expiry,
  forced password change, last-superadmin protection and bootstrap guard.
- Temporary PostgreSQL/API checks for manual bootstrap, two-pod sessions and immediate revocation,
  concurrent last-superadmin changes and direct viewer/admin API bypass attempts.
- Verify telemetry ingest API keys and existing telemetry reads remain compatible.
- Build, typecheck, lint, format, unit tests and OpenAPI/client generation.
- No production database changes, public signup, external identity service, MFA, project-scoped grants
  or changes to the commercial Observe SDK/browser compatibility in this implementation.
