import { X509Certificate } from 'node:crypto'
import type { PoolConfig } from 'pg'

export const pilotSchema = 'field_atlas_pilot'
export const pilotRuntimeRole = 'field_atlas_runtime'
export const onVercel = () => process.env.VERCEL === '1'
export const hostedPilot = () => onVercel() || process.env.FARM_HOSTED_PILOT === '1'

export function isLoopback(host: string) {
  return ['127.0.0.1','localhost','[::1]','::1'].includes(host)
}

export function configuredOrigin() {
  const raw = process.env.APP_ORIGIN || (hostedPilot() ? '' : 'http://127.0.0.1:3000')
  const url = URL.parse(raw)
  if (!url || url.origin !== raw || (url.protocol !== 'https:' && (hostedPilot() || url.protocol !== 'http:'))) {
    throw new Error('Set APP_ORIGIN to the exact workspace origin (HTTPS required for the hosted pilot).')
  }
  return url.origin
}

export function databaseOptions(connectionString: string): PoolConfig {
  if (!hostedPilot()) {
    const url = URL.parse(connectionString)
    if (!url || !isLoopback(url.hostname)) throw new Error('Remote databases require FARM_HOSTED_PILOT=1.')
    return { connectionString, max: 5 }
  }
  const url = URL.parse(connectionString)
  // pg's URI SSL parameters can replace a programmatic SSL object. Accept a bare URI
  // so certificate validation cannot be downgraded by sslmode or other query settings.
  if (!url || !['postgres:','postgresql:'].includes(url.protocol) || !url.hostname || url.search || url.hash) {
    throw new Error('Hosted DATABASE_URL must be a PostgreSQL URI without query options or fragments.')
  }
  if (onVercel() && (!url.hostname.endsWith('.pooler.supabase.com') || url.port !== '6543' ||
      !url.username.startsWith(pilotRuntimeRole + '.'))) {
    throw new Error('Vercel requires the restricted Field Atlas role on the Supabase transaction pooler.')
  }
  const base64 = process.env.DATABASE_CA_BASE64
  if (!base64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) throw new Error('Set DATABASE_CA_BASE64 to the Supabase CA certificate.')
  const ca = Buffer.from(base64, 'base64').toString('utf8')
  try { new X509Certificate(ca) } catch { throw new Error('DATABASE_CA_BASE64 must decode to a PEM certificate.') }
  return { connectionString, max: 1, ssl: { ca, rejectUnauthorized: true, minVersion: 'TLSv1.2' } }
}
