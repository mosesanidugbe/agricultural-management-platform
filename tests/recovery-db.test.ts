import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { pool, StoreError, transaction } from '../lib/db'
import { allowRecoveryConfirmation, allowRecoveryRequest, changeAccountPassword, digestSecret, resetAccountPassword, sendPasswordRecovery } from '../lib/account-security'
import { hashPassword, verifyPassword } from '../lib/password'

const url = process.env.FARM_RECOVERY_TEST_DATABASE_URL
const slug = 'recovery-' + randomBytes(8).toString('hex')
before(() => {
  if (!url) return
  assert(['127.0.0.1','localhost'].includes(new URL(url!).hostname), 'Use only a disposable loopback database.')
  delete process.env.FARM_HOSTED_PILOT
  delete process.env.VERCEL
  process.env.DATABASE_URL = url
  process.env.FARM_ORG_SLUG = slug
})
after(async () => { if (url) await pool().end() })

test('PostgreSQL recovery expires, scopes accounts, consumes once under concurrency and revokes sessions', { skip: !url }, async () => {
  const password = 'Temporary fictional password!'
  const firstReplacement = 'First fictional replacement!'
  const secondReplacement = 'Second fictional replacement!'
  const email = 'fictional-recovery@example.test'
  const accounts = await transaction(async db => {
    const [{ id: orgId }, { id: otherOrg }] = (await db.query(
      "INSERT INTO orgs(slug,name) VALUES($1,'Recovery fixture'),($2,'Other fixture') RETURNING id",
      [slug, slug + '-other'])).rows as {id:string}[]
    const passwordHash = await hashPassword(password)
    const [{ id }, { id: otherId }] = (await db.query(
      "INSERT INTO users(org_id,name,email,role,password_hash,must_change_password) VALUES($1,'Fixture',$3,'manager',$4,true),($2,'Other',$3,'manager',$4,false) RETURNING id",
      [orgId, otherOrg, email, passwordHash])).rows as {id:string}[]
    await db.query("INSERT INTO sessions(token_hash,org_id,user_id,expires_at) VALUES('session-one',$1,$2,now()+interval '1 hour'),('session-two',$1,$2,now()+interval '1 hour'),('other',$3,$4,now()+interval '1 hour')",
      [orgId, id, otherOrg, otherId])
    return { id, orgId, otherOrg }
  })
  const sent: string[] = []
  const deliver = async (recipient: string, token: string) => { assert.equal(recipient,email); sent.push(token); return true }
  await sendPasswordRecovery('not-a-user@example.test', deliver)
  assert.equal(sent.length,0)
  await sendPasswordRecovery(email, deliver)
  const [first] = sent
  const { rows: [stored] } = await pool().query(
    'SELECT token_hash, (expires_at > now() + interval \'29 min\' AND expires_at <= now() + interval \'30 min\') AS valid_expiry FROM password_recovery_tokens')
  assert.equal(stored.token_hash, digestSecret(first))
  assert.equal(stored.valid_expiry, true)
  assert.notEqual(stored.token_hash, first)

  process.env.FARM_ORG_SLUG = slug + '-other'
  await assert.rejects(resetAccountPassword(first,firstReplacement), { status: 400 })
  process.env.FARM_ORG_SLUG = slug
  await pool().query("UPDATE password_recovery_tokens SET expires_at=now()-interval '1 second' WHERE token_hash=$1", [digestSecret(first)])
  await assert.rejects(resetAccountPassword(first,firstReplacement), { status: 400 })
  await sendPasswordRecovery(email, deliver)
  await sendPasswordRecovery(email, deliver)
  const [, winner, outstanding] = sent
  const results = await Promise.allSettled([resetAccountPassword(winner,firstReplacement),resetAccountPassword(winner,secondReplacement)])
  assert.equal(results.filter(result=>result.status==='fulfilled').length,1)
  const denied = results.find(result=>result.status==='rejected')
  assert(denied && denied.reason instanceof StoreError && denied.reason.status===400)
  await assert.rejects(resetAccountPassword(outstanding,secondReplacement), { status: 400 })
  const { rows: [row] } = await pool().query('SELECT password_hash,must_change_password FROM users WHERE id=$1',[accounts.id])
  assert.equal(row.must_change_password,false)
  assert.equal(await verifyPassword(results[0].status==='fulfilled'?firstReplacement:secondReplacement,row.password_hash),true)
  assert.deepEqual((await pool().query('SELECT token_hash FROM sessions')).rows,[{token_hash:'other'}])
  assert.equal((await pool().query('SELECT count(*)::int AS n FROM password_recovery_tokens')).rows[0].n,0)
  const audits = (await pool().query('SELECT action,detail FROM audit WHERE org_id=$1',[accounts.orgId])).rows
  assert.equal(audits.filter(row=>row.action==='auth.password.reset').length,1)
  for(const secret of [password,firstReplacement,secondReplacement,...sent]) assert(!JSON.stringify(audits).includes(secret))
  await assert.rejects(changeAccountPassword({...accounts,sessionHash:'session-one'},firstReplacement,secondReplacement), {status:401})
})

test('recovery bucket concurrency and stored secrets are exercised in the recovery fixture', { skip: !url }, async () => {
  const email = randomBytes(8).toString('hex') + '@example.test'
  const token = randomBytes(32).toString('base64url')
  assert.equal((await Promise.all(Array.from({length:9},()=>allowRecoveryRequest(email)))).filter(Boolean).length,3)
  assert.equal((await Promise.all(Array.from({length:10},()=>allowRecoveryConfirmation(token)))).filter(Boolean).length,8)
  const keys = (await pool().query('SELECT bucket FROM login_attempts')).rows.map(row=>String(row.bucket))
  assert(keys.length>=4 && keys.every(key=>/^[a-f0-9]{64}$/.test(key) && !key.includes(email) && !key.includes(token)))
})
