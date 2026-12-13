import { createHash, randomBytes } from 'node:crypto'
import { cookies } from 'next/headers'
import { appOrigin, orgSlug } from './config'
import { StoreError, transaction } from './db'
import { hostedPilot } from './pilot'
import type { Principal } from './contracts'
import { verifyPassword, dummyPasswordHash } from './password'
export { hashPassword } from './password'

const sessionCookie=()=>secureCookies()?'__Host-field_atlas_session':'field_atlas_session'
const duration=12*60*60
const digest=(value:string)=>createHash('sha256').update(value).digest('hex')
async function throttle(email:string) {
  const slug=orgSlug()
  await transaction(async db=>{
    const buckets=[{key:digest(slug+':account:'+email),max:8},{key:digest(slug+':site'),max:160}]
    for(const {key,max} of buckets) {
      const {rows:[row]}=await db.query<{attempts:number}>(`INSERT INTO login_attempts AS existing(bucket,attempts,reset_at)
        VALUES($1,1,clock_timestamp()+interval '15 minutes')
        ON CONFLICT(bucket) DO UPDATE SET
          attempts=CASE WHEN existing.reset_at < clock_timestamp() THEN 1 ELSE LEAST(existing.attempts+1,500) END,
          reset_at=CASE WHEN existing.reset_at < clock_timestamp() THEN EXCLUDED.reset_at ELSE existing.reset_at END
        RETURNING attempts`,[key])
      if(row.attempts>max)throw new StoreError(429,'Too many attempts. Try again in 15 minutes.')
    }
    if(Math.random()<.05)await db.query("DELETE FROM login_attempts WHERE reset_at < clock_timestamp() - interval '1 day'")
  })
}
const secureCookies=()=>hostedPilot()||process.env.COOKIE_SECURE==='1'||appOrigin().startsWith('https:')
const cookieOptions=(maxAge:number)=>({httpOnly:true,sameSite:'strict' as const,secure:secureCookies(),maxAge,path:'/'})
export async function login(email:string,password:string) {
  const normalized=email.trim().toLowerCase()
  await throttle(normalized)
  const {rows:[row]}=await transaction(db=>db.query<{id:string;orgId:string;password_hash:string;active:boolean}>(`SELECT u.id,u.org_id AS "orgId",u.password_hash,u.active
    FROM users u JOIN orgs o ON u.org_id=o.id WHERE o.slug=$1 AND u.email=$2`,[orgSlug(),normalized]),true)
  const valid=await verifyPassword(password,row?.password_hash??dummyPasswordHash)
  if(!valid||!row?.active)throw new StoreError(401,'Email address or password not recognized.')
  const token=randomBytes(32).toString('base64url')
  await transaction(async db=>{
    // Recheck the verified hash under a lock so a racing reset cannot be followed by a session using the old password.
    const eligible=await db.query('SELECT id FROM users WHERE org_id=$1 AND id=$2 AND active AND password_hash=$3 FOR SHARE',[row.orgId,row.id,row.password_hash])
    if(!eligible.rowCount)throw new StoreError(401,'Email address or password not recognized.')
    const {rowCount}=await db.query(`INSERT INTO sessions(token_hash,org_id,user_id,expires_at)
     SELECT $1,org_id,id,clock_timestamp()+make_interval(secs=>$4) FROM users WHERE org_id=$2 AND id=$3 AND active`,
    [digest(token),row.orgId,row.id,duration])
    if(!rowCount)throw new StoreError(401,'Email address or password not recognized.')
    await db.query('DELETE FROM sessions WHERE org_id=$1 AND user_id=$2 AND expires_at<=now()',[row.orgId,row.id])
  })
  ;(await cookies()).set(sessionCookie(),token,cookieOptions(duration))
}
export async function logout() {
  const jar=await cookies()
  const token=jar.get(sessionCookie())?.value
  if(token && /^[\w-]{43}$/.test(token))await transaction(db=>db.query('DELETE FROM sessions WHERE token_hash=$1',[digest(token)]))
  jar.set(sessionCookie(),'',cookieOptions(0))
}
export async function clearSessionCookie() {
  ;(await cookies()).set(sessionCookie(),'',cookieOptions(0))
}
type CredentialSession=Principal & {mustChangePassword:boolean;sessionHash:string}

export async function credentialSession():Promise<CredentialSession|null> {
  const token=(await cookies()).get(sessionCookie())?.value
  if(!token||!/^[-\w]{43}$/.test(token))return null
  const sessionHash=digest(token)
  const {rows:[u]}=await transaction(db=>db.query<Omit<CredentialSession,'sessionHash'>>(`SELECT
    u.id,u.org_id AS "orgId",u.name,u.email,u.role,u.active,u.must_change_password AS "mustChangePassword"
    FROM sessions s JOIN users u ON (u.org_id,u.id)=(s.org_id,s.user_id) JOIN orgs o ON u.org_id=o.id
    WHERE s.token_hash=$1 AND s.expires_at>clock_timestamp() AND u.active AND o.slug=$2`,[sessionHash,orgSlug()]),true)
  return u ? {...u,sessionHash} : null
}
export async function requireCredentialSession() {
  const u=await credentialSession()
  if(!u)throw new StoreError(401,'Sign in to continue.')
  return u
}
export async function requirePrincipal():Promise<Principal> {
  const session=await requireCredentialSession()
  if(session.mustChangePassword)throw new StoreError(403,'Change your temporary password before opening the workspace.')
  return {id:session.id,orgId:session.orgId,name:session.name,email:session.email,role:session.role,active:session.active}
}
