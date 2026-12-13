# Prototype verification

Verified against disposable local PostgreSQL databases and a production build. No live business data or services were used.

- ESLint, TypeScript, and the Next.js production build passed.
- **17 unit tests and two PostgreSQL migration tests:** calendar arithmetic, work dates and crop timelines, status badges, crop profiles and qualitative assessments, obsolete progress writes, bounded image processing, and PDF generation. Migration 003 keeps legacy progress in an internal archive and preserves photos and reports without inventing dates or observations. Migration 004 removes expense records and expense-specific audit entries, preserves field activity, tasks and cycle dates, and does not infer stock quantities.
- **9 Playwright browser/API scenarios:** allocation → cycle → photo → report, role and image authorization, mobile and desktop layouts for all three roles, crop badges, mobile stage → assessment → revision → completion → PDF, date validation, and allocation/access revocation. Quantity-only coverage includes mobile input setup → acquisition → application → reload, admin review and farm filtering, customer isolation, rejected expense writes and monetary fields, assignment revocation, and concurrent and backdated applications that would overdraw stock.
- Browser tests include emulated 320px and 390px layouts. No physical-phone or production security audit was performed.

Use the [README](../README.md) test instructions for a local rerun. Set `FARM_UPGRADE_TEST_DATABASE_URL` only for a disposable database to include the migration tests.

## Hosted pilot rehearsal

Ran on December 12, 2026, against disposable local PostgreSQL with TLS and the production Next.js build behind a local HTTPS reverse proxy. The hosted server used the restricted database role and did not have any of the seed passwords in its environment. The build used Vercel-mode configuration without database or seed secrets.

| Check | Result |
| --- | --- |
| `npm run lint` | Passed |
| `npm run typecheck` | Passed |
| `npm test` | 26 passed: 22 unit and 4 PostgreSQL tests, none skipped |
| `npm run build` | Passed |
| `npm run test:e2e`, hosted-mode local HTTPS | 12 passed: nine portal workflows and three hosted checks |
| `npm run test:e2e tests/flows.spec.ts`, local HTTP | All nine regressions passed against a separate seeded database |

The database tests cover both existing upgrades, effective denial for Data API roles even when preexisting grants are present, restricted-role reads with no migration/DDL access, a verified TLS connection and rejection of an untrusted certificate. The hosted browser tests cover HSTS and HTTPS, no quick-fill or local-default login, host-only secure cookie options, logout, invalid origins and missing request headers, concurrent 429 responses, a simulated mobile picker compressing an actual large PNG, upload rejection above the multipart cap, and successful display of the stored JPEG. All three role portals and customer PDF access ran against the restricted role. Both the hosted-mode and local databases were newly migrated and seeded.

For a rerun, set `FARM_UPGRADE_TEST_DATABASE_URL` to a disposable PostgreSQL database. To include the pilot SQL checks, point `FARM_PILOT_TEST_DATABASE_URL` at a **local-only** TLS-enabled fixture with the seeded private schema, a distinct `field_atlas_runtime` role and fixture roles `anon`, `authenticated` and `service_role`; set `FARM_HOSTED_PILOT=1` and `DATABASE_CA_BASE64` to the fixture certificate. Run the browser checks on a fresh seeded app in that mode with an HTTPS loopback origin and the five seed-only fixture passwords set in the test shell. For a self-signed loopback HTTPS proxy only, Playwright can be run with `PILOT_TEST_INSECURE_LOOPBACK_CERT=1`; that switch does not change database TLS verification. Never run automated write tests against a shared pilot.

Unverified by design: live Vercel redirects and protection, the actual Supavisor connection and effective Data API gateway configuration, physical-device photo picker behavior, and capacity at sustained load. [Required pre-share checks](hosted-pilot.md#5-gates-before-sharing-with-the-tester).

## Account security and recovery

Rehearsed on December 13, 2026. Production Next.js ran against disposable loopback PostgreSQL, both over local HTTP and in hosted mode behind a local HTTPS proxy. The hosted app used the restricted PostgreSQL role with certificate verification. Recovery mail passed through the real Resend adapter to a test-only loopback mailbox. No requests were sent to Resend.

| Check | Result |
| --- | --- |
| `npm run lint` and `npm run typecheck` | Passed |
| `npm run build` | Passed in local and hosted modes |
| `npm test` with database fixtures | 31 passed: 24 unit and 7 PostgreSQL checks |
| Playwright, local HTTP | 11 passed: two account-security flows and nine portal regressions |
| Playwright, hosted-mode local HTTPS | 14 passed: two account-security flows, nine portal regressions, three hosted checks |

Verified the first-login gate against direct API reads and writes, password confirmation, denial of an incorrect current password, sign-in with the new password, same public reply for unknown and known email, exact-origin enforcement, a mobile reset from the received link, token removal from the page URL, single-use and parallel reset protection, expiry, hashed storage, throttling, tenant isolation, session revocation and credential-free audit events. Migration 005 preserves existing account and allocation data. All three portals expose **Change password** in desktop and narrow-phone layouts. No live Resend inbox, real phone or production deployment was tested.
