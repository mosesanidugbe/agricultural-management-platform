# Prototype verification

Verified against disposable local PostgreSQL databases and a production build. No live business data or services were used.

- ESLint, TypeScript, and the Next.js production build passed.
- **17 unit tests and two PostgreSQL migration tests:** calendar arithmetic, work dates and crop timelines, status badges, crop profiles and qualitative assessments, obsolete progress writes, bounded image processing, and PDF generation. Migration 003 keeps legacy progress in an internal archive and preserves photos and reports without inventing dates or observations. Migration 004 removes expense records and expense-specific audit entries, preserves field activity, tasks and cycle dates, and does not infer stock quantities.
- **9 Playwright browser/API scenarios:** allocation → cycle → photo → report, role and image authorization, mobile and desktop layouts for all three roles, crop badges, mobile stage → assessment → revision → completion → PDF, date validation, and allocation/access revocation. Quantity-only coverage includes mobile input setup → acquisition → application → reload, admin review and farm filtering, customer isolation, rejected expense writes and monetary fields, assignment revocation, and concurrent and backdated applications that would overdraw stock.
- Browser tests include emulated 320px and 390px layouts. No physical-phone or production security audit was performed.

Use the [README](../README.md) test instructions for a local rerun. Set `FARM_UPGRADE_TEST_DATABASE_URL` only for a disposable database to include the migration tests.
