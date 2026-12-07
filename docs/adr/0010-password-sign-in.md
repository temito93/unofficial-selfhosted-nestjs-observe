# ADR 0010: Individual console users and database sessions

- Status: accepted; supersedes the original shared-password design
- Date: 2026-12-06

The fork requires internal users without public signup. Superadmin manages users and collector settings;
Admin manages projects, applications and keys; Viewer reads telemetry. Every authenticated role may change
its own password and revoke its own browser sessions. Permissions are explicit controller/handler metadata,
and unclassified protected routes deny access, including for Superadmin. Read permission never authorizes a write.

Passwords use asynchronous scrypt with a unique random salt, fixed recorded parameters and constant-time comparison.
Unknown users perform the same KDF work. Login failures are generic. New users and password resets receive a
random temporary password sent only by email; the account may use only its own security actions until replaced.

Migration 0019 creates users, user_sessions and user_audit_events. An operator manually applies the hash-only SQL template in
`deploy/bootstrap-superadmin.sql`; no package-manager bootstrap command exists. The transaction refuses nonempty users and serializes competing bootstraps.
Creation/reset await bounded SMTP acceptance within the transaction, following the Turkey administrator flow;
SMTP failures roll back database changes. SMTP acknowledgement and PostgreSQL commit are not atomic, so a
commit failure or ambiguous SMTP outcome can produce an unusable email credential; operators must explicitly retry.
Temporary passwords are never returned by the API or stored as plaintext. Superadmins cannot edit their own role/status.
Subsequent security mutations serialize on the users table, recheck the Superadmin actor, protect the last active
Superadmin, and write an audit event in the same transaction. There is no physical-delete API.

Opaque random 256-bit cookies replace legacy HMAC cookies. Only token SHA-256 hashes are stored. Every protected
request reads current role, active state and session validity from PostgreSQL. Disable/reset/logout therefore apply
across pods. Own password change preserves this session and revokes others. At most 20 sessions per user are retained.
Current global session_days can shorten existing sessions; fixed expiry never extends automatically. Hourly cleanup
removes up to 1000 expired/revoked sessions with SKIP LOCKED. Cookie flags remain HttpOnly, SameSite=Lax and Secure
when Express derives HTTPS through an explicitly trusted proxy.

Health, status/login/logout and API-key-authenticated ingest remain public to the console guard. Shared PostgreSQL
login and ingest limits, explicit TRUST_PROXY/CORS_ORIGINS and redaction remain in force. AUTH_PASSWORD is removed;
zero users means setup guidance and denied protected access, never an open dashboard. The public MSW demo remains
an isolated frontend mock and does not expose unsupported user management.

No telemetry tables, existing API keys or historic telemetry are rewritten by this migration. Retained legacy
auth_settings.session_secret is unused. See README for manual bootstrap and deployment instructions.
