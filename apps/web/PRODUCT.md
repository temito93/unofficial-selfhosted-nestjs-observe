# Product context

This self-hosted operations console lets an internal team inspect application telemetry while keeping the data on its own infrastructure. The approved access model uses Superadmin, Admin and Viewer roles, without public registration. Superadmin manages people and collector settings; Admin manages projects, applications and keys; Viewer reads telemetry. All roles can change their own password and sign out.

Extend the existing dashboard design: reuse its sidebar, dark and light theme tokens, shadcn controls, panels, tables and forms. The user approved the existing visual world for these access-management screens. Keep security actions explicit, show temporary credentials only once, and make role restrictions clear without exposing secrets.
