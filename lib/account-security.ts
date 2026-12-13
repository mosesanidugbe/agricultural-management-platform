import { createHash, randomBytes } from 'node:crypto'
import type { PoolClient } from 'pg'
import { orgSlug } from './config'
import { StoreError, transaction } from './db'
import { hashPassword, verifyPassword } from './password'
import type { RecoverySender } from './recovery-email'
import { RECOVERY_INVALID, RECOVERY_MINUTES } from './recovery-policy'

export const digestSecret = (value: string) => createHash('sha256').update(value).digest('hex')
type Identity = { id: string; orgId: string }
type Account = Identity & { email: string; password_hash: string }
type Session = Identity & { sessionHash: string }

type Bucket = { kind: string; identity?: string; max: number; minutes: number }

export async function allowSecurityAction(buckets: Bucket[]) {
  return transaction(async db => {
    for (const bucket of buckets) {
      const key = digestSecret(JSON.stringify(['account-security', orgSlug(), bucket.kind, bucket.identity]))
      const { rows: [row] } = await db.query<{ attempts: number }>(`INSERT INTO login_attempts AS b(bucket,attempts,reset_at)
        VALUES($1,1,clock_timestamp()+make_interval(mins=>$2))
        ON CONFLICT(bucket) DO UPDATE SET
          attempts=CASE WHEN b.reset_at<=clock_timestamp() THEN 1 ELSE LEAST(b.attempts+1,$3::int+1) END,
          reset_at=CASE WHEN b.reset_at<=clock_timestamp() THEN EXCLUDED.reset_at ELSE b.reset_at END
        RETURNING attempts`, [key, bucket.minutes, bucket.max])
      if (row.attempts > bucket.max) return false
    }
    if (Math.random() < .05) await db.query("DELETE FROM login_attempts WHERE reset_at < clock_timestamp() - interval '1 day'")
    return true
  })
}

export const allowRecoveryRequest = (email: string) => allowSecurityAction([
  { kind: 'recovery-request-site', max: 120, minutes: 15 },
  { kind: 'recovery-request-address', identity: email, max: 3, minutes: 60 },
])
export const allowRecoveryConfirmation = (token: string) => allowSecurityAction([
  { kind: 'recovery-confirmation-site', max: 100, minutes: 15 },
  { kind: 'recovery-confirmation-token', identity: token, max: 8, minutes: 15 },
])

function audit(db: PoolClient, account: Identity, action: string, detail: string) {
  return db.query('INSERT INTO audit(org_id,actor_id,action,detail) VALUES($1,$2,$3,$4)',
    [account.orgId, account.id, action, detail])
}

export async function sendPasswordRecovery(email: string, send: RecoverySender) {
  const account = await transaction(async db => {
    const { rows: [found] } = await db.query<Identity>(`SELECT u.id,u.org_id AS "orgId" FROM users u
      JOIN orgs o ON o.id=u.org_id WHERE o.slug=$1 AND u.email=$2 AND u.active`, [orgSlug(), email])
    return found
  }, true)
  if (!account || !await allowSecurityAction([{ kind: 'recovery-mail-budget', max: 80, minutes: 1440 }])) return

  const token = randomBytes(32).toString('base64url')
  const digest = digestSecret(token)
  const issued = await transaction(async db => {
    const { rows: [found] } = await db.query<Identity & {email: string}>(`SELECT id,org_id AS "orgId",email FROM users
      WHERE org_id=$1 AND id=$2 AND active AND email=$3 FOR UPDATE`, [account.orgId, account.id, email])
    if (!found) return undefined
    await db.query('DELETE FROM password_recovery_tokens WHERE expires_at<=clock_timestamp()')
    await db.query(`INSERT INTO password_recovery_tokens(token_hash,org_id,user_id,expires_at)
      VALUES($1,$2,$3,clock_timestamp()+make_interval(mins=>$4))`, [digest, found.orgId, found.id, RECOVERY_MINUTES])
    await audit(db, found, 'auth.recovery.request', 'A password recovery link was requested for this account. Requester identity was not verified.')
    return found
  })
  if (!issued) return

  let accepted = false
  // No provider error body, password, recipient or reset URL in application logs.
  try { accepted = await send(issued.email, token, randomBytes(16).toString('hex')) } catch { /* handled below */ }
  await transaction(async db => {
    // A provider timeout is ambiguous: the email may still be delivered.
    // Leave the token valid for its original window, even on rejection, then expire it normally.
    await audit(db, issued, accepted ? 'auth.recovery.accepted' : 'auth.recovery.delivery_failed', accepted
      ? 'The email provider accepted a password recovery message.'
      : 'Could not confirm that the email provider accepted a password recovery message.')
  })
}

async function replacePassword(db: PoolClient, account: Identity, password: string, via: 'change' | 'reset') {
  await db.query('UPDATE users SET password_hash=$3,must_change_password=false WHERE org_id=$1 AND id=$2',
    [account.orgId, account.id, await hashPassword(password)])
  await db.query('DELETE FROM sessions WHERE org_id=$1 AND user_id=$2', [account.orgId, account.id])
  await db.query('DELETE FROM password_recovery_tokens WHERE org_id=$1 AND user_id=$2', [account.orgId, account.id])
  await audit(db, account, 'auth.password.' + via, via === 'reset'
    ? 'Password reset using a verified recovery link; existing sessions were revoked.'
    : 'Password changed after verifying the current password; existing sessions were revoked.')
}

export async function changeAccountPassword(session: Session, current: string, replacement: string) {
  if (!await allowSecurityAction([{ kind: 'password-change', identity: session.id, max: 8, minutes: 15 }])) {
    throw new StoreError(429, 'Too many attempts. Try again in 15 minutes.')
  }
  const changed = await transaction(async db => {
    const { rows: [account] } = await db.query<Account>(`SELECT id,org_id AS "orgId",email,password_hash
      FROM users WHERE org_id=$1 AND id=$2 AND active FOR UPDATE`, [session.orgId, session.id])
    const live = await db.query(`SELECT 1 FROM sessions WHERE token_hash=$1 AND org_id=$2 AND user_id=$3
      AND expires_at>clock_timestamp()`, [session.sessionHash, session.orgId, session.id])
    if (!account || !live.rowCount) throw new StoreError(401, 'Sign in to continue.')
    if (!await verifyPassword(current, account.password_hash)) {
      await audit(db, account, 'auth.password.change_denied', 'The current password could not be verified.')
      return false
    }
    if (current === replacement) throw new StoreError(400, 'Choose a password different from your current one.')
    await replacePassword(db, account, replacement, 'change')
    return true
  })
  if (!changed) throw new StoreError(400, 'Your current password is incorrect.')
}

export async function resetAccountPassword(token: string, replacement: string) {
  const digest = digestSecret(token)
  await transaction(async db => {
    // All credential writes lock the account first. A concurrent consumer must
    // recheck expiration and token existence in a fresh statement under that lock.
    const { rows: [account] } = await db.query<Account>(`SELECT u.id,u.org_id AS "orgId",u.email,u.password_hash
      FROM users u JOIN password_recovery_tokens t ON (u.org_id,u.id)=(t.org_id,t.user_id)
      JOIN orgs o ON o.id=u.org_id WHERE o.slug=$1 AND t.token_hash=$2 AND t.expires_at>clock_timestamp()
      AND u.active FOR UPDATE OF u`, [orgSlug(), digest])
    if (!account) throw new StoreError(400, RECOVERY_INVALID)
    const live = await db.query(`SELECT 1 FROM password_recovery_tokens
      WHERE org_id=$1 AND user_id=$2 AND token_hash=$3 AND expires_at>clock_timestamp()`, [account.orgId, account.id, digest])
    if (!live.rowCount) throw new StoreError(400, RECOVERY_INVALID)
    if (await verifyPassword(replacement, account.password_hash)) throw new StoreError(400, 'Choose a password different from your current one.')
    await replacePassword(db, account, replacement, 'reset')
  })
}
