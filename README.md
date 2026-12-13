# Field Atlas | Agricultural management prototype

An unofficial, local-first demonstration of a farm operations workspace. Three roles share one PostgreSQL database, with access enforced on the server. All accounts, names, plots, crop records, dates, input quantities and harvest weights are fictional. The two licensed photographs are illustrative and do not depict the sample estate.

Already running Field Atlas? Back up before the [quantity-only Inputs upgrade](docs/inputs-migration.md). For an older release, see the [production timeline guide](docs/production-timelines.md) as well.

## Temporary hosted pilot

Read the [Vercel + Supabase pilot runbook](docs/hosted-pilot.md) before provisioning anything. It covers the private schema, restricted pooler role, verified TLS, secure seeding, mobile photo limits, launch checks and teardown. Git pushes do not deploy the app.

[Account security and email recovery](docs/password-recovery.md) covers Resend setup, migration 005, and local tests. Email recovery is disabled until configured.

## Run locally

Requirements: Node.js 22.12+, npm, and PostgreSQL 14+ with the standard `btree_gist` extension available. Use a **new, disposable database**; do not use a production database. The migration account must be able to create tables and enable that extension in this database. PostgreSQL includes it on typical installations (Linux packages may call it `postgresql-contrib`).

1. Clone the repository and open a shell inside it. Run `npm ci`.
2. In PostgreSQL, create a database such as `farm_atlas_demo` (e.g. `CREATE DATABASE farm_atlas_demo;`).
3. Copy `.env.example` to `.env.local` (`cp .env.example .env.local` in bash; `Copy-Item .env.example .env.local` in PowerShell). Set `DATABASE_URL` to your local database URL. URL-encode special characters in the password. Keep `APP_ORIGIN=http://127.0.0.1:3000`. Use that exact address in the browser.
4. Run these commands:
   ```text
   npm run db:migrate
   npm run db:seed
   npm run dev
   ```
5. Open [the local workspace](http://127.0.0.1:3000). For a production-build rehearsal, run `npm run build` followed by `npm start` instead of the dev server.

Migrations are ordered and checksum-checked. Seeding requires `DEMO_MODE=1`, skips an already seeded organization, and never resets existing records. To replay from a clean slate, use a new disposable database. The local app binds to loopback. Never expose the local quick-fill build or reuse its password in a hosted pilot.

### Demo logins

Use the sign-in screen's three quick-fill choices or enter an account manually. All seeded users share the **fictional local demo password** `FieldDemo-128!`.

| Role | Demo email | Scope |
| --- | --- | --- |
| Administrator | `admin@demo.example` | Entire sample organization |
| Farm manager | `manager@demo.example` | Assigned plots at North Ridge |
| Customer | `customer@demo.example` | Only this account's plots, shared cultivation records and reports |
| Separate farm manager | `other-manager@demo.example` | Cedar Valley's assigned plot only |
| Separate customer | `other-customer@demo.example` | Separated data; useful for review |

Do not reuse these accounts in production. Browser sessions are independent; use separate browser profiles or sign out between roles.

### Present the demo

1. Administrator → **Customers → New customer**. Create a fictional person, a unique `@demo.example` address, and a throwaway password of at least 12 characters.
2. **Land & plots → Allocate plot**. Select the new customer and `NR-04 · New Season Block` with **OWN + GROW**. Its sample assignment to the main farm manager already exists. Keep the allocation start date at today.
3. Farm manager → **Start a cycle** on NR-04. Enter a sample crop and use today as its start. Navigate to **Activity log → Log activity**, select the new cycle, record an observation, attach `assets/seed-growth.jpg`, and leave customer sharing enabled. Confirm the upload saves.
4. Sign in as the new customer. Open **Farm updates** to see that plot's record and photograph. A new portal notification will be listed. If the customer was already signed in, use **Refresh updates** or reload.
5. Administrator → **Operations → Refresh operations** to see the new entry. Open **Reports → New report**, select the same customer and plot, and generate the PDF. The customer can download the same snapshot under **Reports** after refreshing.
6. For contrast, sign in as the unrelated customer: the new plot, photo and report won't be available.

### Configurable branding

Set `FARM_BRAND_NAME`, `FARM_BRAND_INITIALS`, `FARM_BRAND_DESCRIPTOR`, and `FARM_BRAND_ACCENT` in gitignored `.env.local`, then restart the app. Report headers use the same business name. Do not commit a client identity, photos from a client, real credentials, or local databases in a publicly visible checkout. See [architecture and assumptions](docs/architecture.md) and [photo credits](docs/assets.md).

## What works

- **Customer portal:** role-specific overview, plot and arrangement details, calculated production timelines, shared observed stages and qualitative conditions, filterable field history and private photography, harvest totals, dated PDF snapshots, in-app notifications and editable display name.
- **Field manager portal:** assigned plots, mobile cycle and field activity forms, actual planting/completion dates, reasoned harvest-estimate revisions, crop-specific stage history, qualitative assessments, secure JPEG/PNG/WebP uploads, incident logging, tasks, and quantity-only input inventory, acquisitions and applications.
- **Administrator:** dashboard charts from real recorded quantities and counts, customer and field accounts, land and allocations, field monitoring with overdue timelines, stage and field-condition history, estimate revision trail, input inventory and harvest, report snapshots and audited changes.
- **Controls:** fixed role templates with account suspension/restoration, hashed passwords and opaque sessions, server enforcement on reads and writes, same-origin mutations, bounded image decoding and re-encoding, and scope checks on direct photo and report URLs. The database rejects overlapping allocation terms and cross-organization relationships.

Roles are fixed rather than free-form. A demo allocation neither transfers land title nor promises production, revenue, or returns. Managers record actual observations; percentages measure elapsed time against a harvest estimate. No biological stage is inferred from the calendar, and no predictive or external data is used. No processing of payments, GPS maps, satellite imagery, IoT, SMS, email notifications, or third-party APIs is included.

## Test

```sh
npm run lint
npm run typecheck
npm test
npm run build
```

For browser tests, install Chromium once with `npx playwright install chromium` (or point `PLAYWRIGHT_CHROMIUM_EXECUTABLE` at a compatible local binary). Start the application against a **fresh migrated and seeded disposable database**, then run `npm run test:e2e` in a second shell. If testing a custom port, pass the same `APP_ORIGIN` to that shell. Browser tests create and modify fictional records. Re-seed into a fresh database before another full run. Set `CAPTURE_SCREENSHOTS=1` to write screenshots to ignored `artifacts/screens/`. Browser viewports emulate phones; they are not a substitute for field-device testing.

The database upgrade tests run when `FARM_UPGRADE_TEST_DATABASE_URL` points to a disposable PostgreSQL database; otherwise they are skipped. See [verification details](docs/test-results.md) and [commercial options and production readiness](docs/rollout.md).
