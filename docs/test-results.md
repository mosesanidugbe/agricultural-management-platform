# Prototype verification

Verified against a clean local PostgreSQL instance and a production build. No live business data or services were used.

- Migrations and seed each ran twice; the second invocation did not overwrite records.
- ESLint, TypeScript and the Next.js production build passed.
- **6 automated unit tests** passed: password hashing, input and harvest validation, image decoding and metadata removal, bounded request reading, and paginated PDF generation.
- **4 automated browser/API scenarios** passed: three-role allocation → cycle → photograph → customer update → PDF; authentication, role and image validation boundaries; all roles at 1440px, 390px, and 320px; overlapping allocations and revocation of old records and sessions.
- Additional isolated checks: manager mobile progress, harvest, tasks and expenses; customer profile, notifications and PDF download; admin mobile forms and access management. Automated accessibility checks on two admin views had no findings under the rules tested. This is not a full accessibility or security audit.

The three portal layouts were reviewed using emulated desktop and mobile viewports. No physical-device test or production deployment performed.
