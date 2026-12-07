# Console password email implementation

- [x] Add failing self-update, credential-email and no-secret-response regressions.
- [x] Add a password-delivery port and bounded shared SMTP transport; preserve weekly reports.
- [x] Enforce transactional email acceptance, no self role/status edits, actor eligibility and session revocation.
- [x] Update protected DTO/OpenAPI and user-management UI: own Change password link, other-user Reset password, no secret display.
- [x] Verify all-role forced password change, SMTP rollback, SQL constraints, frontend rendering and build/check gates.

Reference: user instruction and Turkey `apps/api/src/app/backoffice/services/admin-account.service.ts`, resetAdminUserPassword/changeOwnPassword. Delivery follows its transaction behavior using this application's existing SMTP service rather than RMQ.
