# Temporary Field Atlas phone pilot on Vercel and Supabase

**For an approved, private, fictional-data evaluation only.** This branch doesn't deploy anything. Pick a removal date before provisioning (for example, seven days after sharing). Do not upload actual farm photos, contracts, financial records or personal data. Don't copy your existing local database to the cloud.

[Vercel Hobby is restricted to personal or non-commercial use](https://vercel.com/legal/terms). Don't assume it covers a trial with a prospective customer. Use an eligible plan you already have approval to use, or keep the evaluation local. Confirm included usage and spending controls before provisioning. No Supabase or Vercel add-ons are needed.

**Password recovery update:** Before updating an existing pilot, run migration 005 and reapply `db/pilot-privileges.sql`. See the [account security runbook](password-recovery.md) for the exact steps and optional Resend configuration. Do not reseed an existing pilot.

## 1. Prepare independent projects (after approval)

1. Check out the reviewed branch or merge commit and run `npm ci` with Node.js 22.12+. Use a **maintenance clone** for database work and a separate **clean deployment clone** with no local or maintenance secrets. Git auto-deploys are disabled in `vercel.json`.
2. Create a **new Supabase project only for this pilot**. Save the generated database-owner password in your password manager. Choose an available Supabase region close to the Vercel Function region (for example, Frankfurt / `fra1` when available).
3. In Supabase **Integrations → Data API → Overview**, turn **Enable Data API** off. Do not add `field_atlas_pilot` to Exposed Schemas or Extra Search Path. Turn off **Automatically expose new tables** if available. Field Atlas doesn't use Supabase Auth, the Supabase client SDK, REST, GraphQL or Storage. [Data API security](https://supabase.com/docs/guides/api/securing-your-api)
4. In **Database Settings → SSL Configuration**, turn on **Enforce SSL on incoming connections** and download the database CA certificate. Save the PEM certificate outside the checkout, for example as `supabase-ca.crt`. Use it for the shared pooler, not a certificate from the Supabase website. [Supabase connections](https://supabase.com/docs/guides/database/connecting-to-postgres) · [SSL enforcement](https://supabase.com/docs/guides/platform/ssl-enforcement)
5. On the approved Vercel scope, create an **empty project without importing Git**. With a current signed-in CLI use `vercel project add <project-name>`, select the scope, then run `vercel link --project <project-name> --scope <team-slug>` in the clean deployment clone. In **Settings → Deployment Protection**, enable Vercel Authentication for **All Deployments** and grant the tester access as permitted by your plan. Don't use a public exception. [Vercel Deployment Protection](https://vercel.com/docs/deployment-protection)
6. In **Settings → Domains**, identify the single protected HTTPS project hostname the tester will use. Use it as `APP_ORIGIN` (not a generated per-deploy URL, share token, path or trailing slash). If the assigned domain differs from what you expected, use the assigned one. Share only this canonical hostname.

## 2. Migrate and seed from the maintenance clone

In **Supabase → Connect**, copy the **Session pooler** URL (port **5432**, IPv4, username `postgres.<project-ref>`). A verified direct connection to database port 5432 also works on a machine with IPv6. Use the owner for these operations, never for Vercel. Use the real pooler host supplied by Supabase; don't infer it from the region.

Populate this gitignored `.env.local` in the maintenance clone only. Percent-encode special characters in the URI password. Do not append `?sslmode=...` or other query options; the driver configures verified TLS. Previously exported variables take precedence over the file, so clear stale values before running the commands.

```dotenv
FARM_HOSTED_PILOT=1
DEMO_MODE=1
FARM_ORG_SLUG=pilot
APP_ORIGIN=https://the-assigned-protected-host.vercel.app
DATABASE_URL=postgresql://postgres.PROJECT_REF:ENCODED_OWNER_PASSWORD@POOLER_HOST:5432/postgres
DATABASE_CA_BASE64=
PILOT_ADMIN_PASSWORD=
PILOT_MANAGER_PASSWORD=
PILOT_CUSTOMER_PASSWORD=
PILOT_OTHER_MANAGER_PASSWORD=
PILOT_OTHER_CUSTOMER_PASSWORD=
```

For the CA, PowerShell: `[Convert]::ToBase64String([IO.File]::ReadAllBytes((Resolve-Path 'C:/path/supabase-ca.crt').Path))`. Bash: `base64 < /path/supabase-ca.crt | tr -d '\r\n'`. For the five accounts, generate **five different** 24–128 character random passwords in your password manager (32+ characters recommended, no spaces). Don't paste account passwords into Vercel or the repository.

```powershell
npm run db:migrate
npm run db:seed
```

The migration creates the private `field_atlas_pilot` schema and applies checksummed migrations 001–005 in order, with `btree_gist` available in `extensions`. The seed creates fictional data and stores a separate salted scrypt hash for each account. It refuses to reseed an existing pilot; rerunning it does not rotate passwords. For a subsequent code update, migrate and reapply the privileges below without reseeding. Remove the five seed secrets from the file after setup; keep the passwords in your password manager. Do not import an existing estate or reuse an old pilot. Migration 004 removes obsolete financial rows only from the legacy schema being migrated; the hosted setup starts fresh.

| Role | Email | Password variable |
| --- | --- | --- |
| Administrator | `admin@demo.example` | `PILOT_ADMIN_PASSWORD` |
| North Ridge manager | `manager@demo.example` | `PILOT_MANAGER_PASSWORD` |
| North Ridge customer | `customer@demo.example` | `PILOT_CUSTOMER_PASSWORD` |
| Separate manager | `other-manager@demo.example` | `PILOT_OTHER_MANAGER_PASSWORD` |
| Separate customer | `other-customer@demo.example` | `PILOT_OTHER_CUSTOMER_PASSWORD` |

## 3. Set up the restricted database role

From the maintenance clone, connect with PostgreSQL's `psql` as owner over the **Session pooler**. The password prompt avoids storing it in history. Replace the placeholder host, CA path and project ref:

```powershell
psql "host=POOLER_HOST port=5432 dbname=postgres user=postgres.PROJECT_REF sslmode=verify-full sslrootcert=C:/path/supabase-ca.crt" -X -W -v ON_ERROR_STOP=1
```

In `psql` (on Windows, use forward slashes in paths):

```text
CREATE ROLE field_atlas_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
\password field_atlas_runtime
\i db/pilot-privileges.sql
\i db/pilot-verify.sql
\q
```

Generate a sixth distinct password at the prompt. The privilege script grants necessary access to the runtime role, not the ability to create schema objects or access the migration/legacy tables. It revokes pilot access for PUBLIC and the three Data API roles; the verification script checks effective privileges, including inherited grants. Expect `Pilot schema permissions verified.` Stop on an error. Rerun both scripts as owner after future migrations. Keep the separate Data API toggle off as well.

Check the new role through **Transaction pooler** port **6543**, over verified TLS:

```powershell
psql "host=POOLER_HOST port=6543 dbname=postgres user=field_atlas_runtime.PROJECT_REF sslmode=verify-full sslrootcert=C:/path/supabase-ca.crt" -X -W -v ON_ERROR_STOP=1 -c "select count(*) from field_atlas_pilot.users"
```

Expect five just after seeding. If verification fails, check the certificate, exact host, project ref, role and password. Do not work around it with the owner login, disabled verification or a session-pooler URL in Vercel.

## 4. Configure Vercel and deploy only when approved

In **Settings → Environment Variables**, add these variables to **Production** only for this dedicated project.

| Variable | Value |
| --- | --- |
| `FARM_HOSTED_PILOT` | `1` (the Vercel system environment also triggers hosted mode) |
| `APP_ORIGIN` | Exact canonical HTTPS origin, match the maintenance setup |
| `FARM_ORG_SLUG` | `pilot` (match the seed) |
| `DATABASE_URL` | **Secret/Sensitive**: `postgresql://field_atlas_runtime.PROJECT_REF:ENCODED_RUNTIME_PASSWORD@POOLER_HOST:6543/postgres`; no query options |
| `DATABASE_CA_BASE64` | Base64 of the Supabase CA |
| `FARM_BRAND_NAME`, `FARM_BRAND_INITIALS`, `FARM_BRAND_DESCRIPTOR`, `FARM_BRAND_ACCENT` | Optional; omit for Field Atlas defaults |

Leave `DEMO_MODE`, `PILOT_*_PASSWORD` and `COOKIE_SECURE` unset in Vercel. No keys need the `NEXT_PUBLIC_` prefix. Even if demo mode is accidentally enabled, hosted quick-fill stays off. The app opens at most one pg connection per warm pool, uses transaction pooling without named prepared statements and sets its schema/search path and timeouts inside each transaction. TLS validates the hostname and CA. Vercel must use the restricted login, not the owner.

Framework Preset: **Next.js**. Root: repo root. Install: `npm ci`. Build: `npm run build`. Output: default. Node: **22.x** or newer supported compatible version. Set the Function region near Supabase. Confirm the project is protected and your linked deployment clone contains **no maintenance secrets**. When authorized, manually run `vercel deploy --prod` in the linked clone. The Vercel environment name “Production” is not approval to store real data. Leave Git auto-deploy off and keep any CLI metadata in gitignored `.vercel/`.

## 5. Gates before sharing with the tester

- **HTTPS and access:** Check an unauthenticated browser hits Vercel protection. On the protected canonical hostname, verify HTTP redirects to HTTPS, the phone trusts the cert, and HTTPS sends HSTS. Once admitted, no Field Atlas quick-fill is present and the local demo password is rejected. The app cookie is `__Host-field_atlas_session`, Secure, HttpOnly, SameSite=Strict, Path=/, no Domain. After logout, `/api/state` must return 401. Mutations require the exact origin and app request header; wrong origins return 403. The database caps login attempts at eight per account and 160 per organization per 15 minutes, including successful attempts, so use a nonexistent email when checking 429.
- **Postgres only:** Check that the Supabase Data API remains off, the private schema is not exposed, and `db/pilot-verify.sql` passes. If performing an HTTP check against Supabase, use a publishable key with the `field_atlas_pilot` schema profile; `/rest/v1/users?select=id&limit=1` must not return a successful response or any data. Never use the owner password or service key for this check.
- **Physical phone:** Log into all three portals. Use a fictional JPEG from the phone picker on a manager entry, check it as the assigned customer, and generate and download the PDF. The other customer must not see the photo or report, even with the direct URLs. Use separate browser profiles or sign out between roles. Test mobile Safari and Chrome when available.
- **Photo sizing:** The server accepts 4 MiB per photo and **4,259,840 bytes total** over multipart, below Vercel's default **4.5 MB** without optional beta settings. The mobile picker tries to resize larger JPEG/PNG/WebP files up to 24 MiB. Unsupported HEIC must be exported as JPEG; very large photos can exceed device memory. The server still validates and strips metadata, and rejects directly uploaded images over 20 megapixels. [Vercel Functions limits](https://vercel.com/docs/functions/limitations)
- **Keep the dataset small:** Photos are resized JPEG bytes in PostgreSQL; PDFs are rendered from PostgreSQL report snapshots. Watch Supabase database size and egress and Vercel usage. Large bulk imports and large aggregate JSON/PDF responses may exceed platform limits; no pagination or streaming was added. This is a small evaluation, not a new production estate. A paused database or region/credential mismatch can make it temporarily unavailable.

Local tests do not verify your live Vercel edge redirects/protection, real Supavisor and certificate routing, Supabase Data API dashboard settings or a physical device. Keep those checks as launch blockers, not reasons to bypass the safeguards.

## 6. Close the pilot

Revoke the tester's Vercel access (and any private link) and remove the deployment when the evaluation ends so old deployment URLs no longer serve it. To freeze access earlier, run the following **only in the dedicated pilot database** as owner:

```sql
BEGIN;
UPDATE field_atlas_pilot.users SET active = false;
DELETE FROM field_atlas_pilot.sessions;
COMMIT;
```

Remove temporary runtime variables and rotate/discard the credentials. Delete the dedicated Supabase project only after confirming which evaluation records to keep; deletion is irreversible. There is no automatic cleanup or expiration of the deployment, so put the end date on your calendar.
