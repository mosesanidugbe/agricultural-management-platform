# Prototype verification

Verified against disposable local PostgreSQL databases and a production build. No live business data or services were used.

- ESLint, TypeScript, and the Next.js production build passed.
- **14 unit tests plus a PostgreSQL migration test:** calendar arithmetic, leap day and Lagos midnight; upcoming, due, overdue and completed timelines; missing or invalid dates; crop profiles and qualitative unassessed values; obsolete manual writes; image validation, input bounds, and PDF generation. The upgrade test verifies that legacy percentages are archived, actual dates and dated observations are not invented, and previous photo IDs and report snapshots survive.
- **6 Playwright browser/API scenarios:** original allocation → cycle → photo → report workflow, cross-role and image boundaries, 320/390/1440px layouts for all roles, mobile stage → assessment → revision → completion → PDF, write validation and assigned-manager rules, and old allocation/access revocation.
- Supplemental browser checks on clean data covered all three portals, established and upcoming production, overdue filtering, staff revision history, shared vs internal assessment photos, layout, and that revised dates never change observed stages. No physical-phone or production security audit was performed.

Use the [README](../README.md) test instructions for a local rerun. Set `FARM_UPGRADE_TEST_DATABASE_URL` only for a disposable database to include the migration test.
