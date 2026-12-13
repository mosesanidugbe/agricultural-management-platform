# Field Atlas account security and recovery

All three portals offer **Change password** in the account menu. An administrator still creates customer and manager accounts and shares the temporary password privately. New accounts have to choose their own password before seeing any portal data or performing portal actions. A completed email reset also counts as choosing a new password. Existing accounts, passwords, sessions, roles and plot allocations are not changed by the migration. Older versions never recorded which passwords were still temporary, so those accounts are not retroactively flagged.

Changing or resetting a password signs the account out on all devices and cancels any remaining reset links. Sign in again with the new password. Reset requests do not change the current password or sign anyone out until a valid link and a new password are submitted.

## Update an existing installation

1. Back up the database. In the reviewed code checkout, run `npm ci` and then `npm run db:migrate` before starting the updated app. Migration 005 adds an account flag and a token table without deleting records. Don't reseed an existing installation.
2. On a hosted pilot, run the migration as the database owner from your maintenance terminal using the verified-TLS session pooler URL and CA already described in the [pilot runbook](hosted-pilot.md). Then execute `db/pilot-privileges.sql`, followed by `db/pilot-verify.sql`, as that owner. Keep the private schema out of the Supabase Data API and use the restricted transaction-pooler role from the app. Do not use the owner URL in Vercel.
3. Rehearse against a disposable database first. An app rollback does not require down-migrating 005; keep the new schema. Until the updated app is restored, the older release will not enforce the new temporary-password gate.

Password changes and temporary-password enforcement work without email configuration. If email isn't configured, the forgot-password page explicitly says so without asking for an email.

## Enable email with Resend, without buying a plan

The app uses the Resend transactional email API directly. The [Free plan](https://resend.com/pricing?product=transactional) currently lists 100 emails/day and 3,000/month. That is enough for a small pilot. A real sending domain is separate: use a domain you already control, with permission to edit DNS. If there isn't one, keep email recovery disabled for real users rather than buying one for this pilot. The sender domain can differ from the app's HTTPS origin.

1. In [Resend Domains](https://resend.com/domains), add a transactional subdomain such as `notify.your-domain.tld`. At your DNS provider, add the exact sending records from Resend, including SPF and DKIM and the Return-Path MX record shown for sending. Wait for **Verified**. Follow [Resend's domain setup guide](https://resend.com/docs/dashboard/domains/introduction); set up DMARC as appropriate for your domain. No inbound mail configuration is needed.
2. In the domain settings, turn **click tracking and open tracking off** for recovery email. Click tracking can redirect or rewrite the reset link, which carries a one-time credential.
3. Create a [Sending Access key](https://resend.com/docs/dashboard/api-keys/introduction), scoped to that sender domain. Set the variables below in server-only settings (in a gitignored `.env.local` for local use; in approved hosted environments, mark the key as a secret). Never use a `NEXT_PUBLIC_` prefix. Leave email recovery disabled in other environments.
4. After the feature is reviewed and a deployment is separately approved, create a test account with an inbox you control. Request a link in the app, confirm it lands under the exact `APP_ORIGIN`, reset the password, and sign in. Verify an old session and the same link no longer work. Check Resend's delivery status if the email does not arrive. Resend's shared `resend.dev` sending address is restricted to [the verified account owner's email for testing](https://resend.com/docs/api-reference/errors); it will not send to pilot users. The fictional `@demo.example` seed addresses cannot receive email.

| Server variable | Value |
| --- | --- |
| `RESEND_API_KEY` | Secret sending-only Resend API key. |
| `FARM_RECOVERY_FROM_EMAIL` | Bare sender address on the verified domain, e.g. `accounts@notify.your-domain.tld`. |
| `APP_ORIGIN` | Existing exact workspace origin, no path or trailing slash. HTTPS is required when hosted; HTTP is only accepted for recovery on loopback. |

Both email settings are required to enable recovery. No separate token secret is required. Tokens are 32 cryptographically random bytes, stored only as SHA-256 digests in PostgreSQL, expire after 30 minutes, and are consumed atomically. The email link places the token in the URL fragment so normal HTTP access logs don't receive it. The reset page removes the fragment after reading it into memory; a link preview or GET does not consume it. Don't capture recovery request bodies or email content in application telemetry. Restrict access to Resend's dashboard and message retention: the sending provider necessarily receives the recipient and the recovery link.

## Rate limits and operational limits

- Recovery requests always return the same acknowledgement for valid email input, including unknown, inactive and throttled addresses. Account lookup and mail submission happen **after** the response, so their processing time is not observable in the request. Per workspace: 120 requests per 15 minutes, three per normalized address per hour, and up to 80 mail attempts per 24-hour window. Resend enforces its own separate quotas.
- Confirmations are limited to eight per token and 100 per workspace in 15 minutes. A signed-in user gets eight password-change attempts in 15 minutes. Existing login throttling stays in place.
- Audit events record request/acceptance/failure for known accounts and successful or denied changes as applicable. A request identifies the target account, not a verified requester. Audit records contain no passwords, tokens, URLs or provider errors.
- Delivery is best-effort once the response completes. A server interruption, provider failure, spam filtering, or quota can prevent delivery. Provider acceptance is not a delivery receipt. Check the audit and Resend delivery statuses; use a fresh request if appropriate. The pilot does not add a persistent mail queue, SMS fallback, or infrastructure. Further hardening for broad public usage may include edge abuse controls and managed delivery monitoring.

## Test without sending mail

Use a disposable seeded loopback database, never the live pilot. Standard lint, type, build and browser checks are listed in the [README](../README.md). To include the recovery SQL tests, point `FARM_RECOVERY_TEST_DATABASE_URL` at that migrated disposable database. Use `FARM_UPGRADE_TEST_DATABASE_URL` for the additive migration tests. The existing hosted rehearsal uses its separately configured TLS database and runtime grants.

For the recovery browser tests, set `TEST_RECOVERY_MAIL_PORT=3466` in both shells, and run `node tests/support/recovery-mailbox.mjs` in the first. In the second, use **only** the literal dummy key `RESEND_API_KEY=test-only-no-resend-key` and `FARM_RECOVERY_FROM_EMAIL=accounts@notify.example.com`. Run `npm run build`, then `node --import ./tests/support/intercept-resend.mjs node_modules/next/dist/bin/next start --hostname 127.0.0.1`. Run `npm run test:e2e -- tests/recovery.spec.ts` from another shell with the same loopback origin and mailbox port. The test preload intercepts the real transport's HTTPS request before it can reach Resend; the local mailbox keeps messages in memory only. Do not use either test script in a deployment.
