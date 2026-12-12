import { Pool } from 'pg'
import type { PoolClient } from 'pg'
import { databaseOptions, hostedPilot, pilotSchema } from './pilot'

export class StoreError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message)
    this.name = 'StoreError'
  }
}

const runtime = globalThis as typeof globalThis & { farmPrototypePool?: Pool }

export function pool(): Pool {
  const connectionString = process.env.DATABASE_URL
  if (!connectionString) throw new StoreError(503, 'The prototype database is not configured.')
  if (!runtime.farmPrototypePool) {
    runtime.farmPrototypePool = new Pool({
      ...databaseOptions(connectionString),
      connectionTimeoutMillis: 5000,
      idleTimeoutMillis: 10000,
      allowExitOnIdle: true,
    })
    runtime.farmPrototypePool.on('error', (error: NodeJS.ErrnoException) => {
      console.error('Idle farm database connection failed:', error.code ?? 'unknown')
    })
  }
  return runtime.farmPrototypePool
}

export async function transaction<T>(run: (db: PoolClient) => Promise<T>, readOnly = false): Promise<T> {
  const db = await pool().connect()
  try {
    await db.query(readOnly ? 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY' : 'BEGIN')
    await db.query("SET LOCAL TIME ZONE 'UTC'; SET LOCAL DateStyle = 'ISO, YMD'; SET LOCAL statement_timeout = '8s'; SET LOCAL lock_timeout = '5s'")
    // Supavisor transaction pooling cannot preserve connection-level SETs.
    // Set the private search path on every transaction, not on pool startup.
    if (hostedPilot()) await db.query('SET LOCAL search_path TO '+pilotSchema+', extensions, pg_temp')
    const result = await run(db)
    await db.query('COMMIT')
    return result
  } catch (error) {
    await db.query('ROLLBACK').catch(() => undefined)
    if (error && typeof error === 'object' && 'code' in error) {
      if (error.code === '23P01') throw new StoreError(409, 'That plot is already allocated during the requested term.')
      if (error.code === '23505') throw new StoreError(409, 'That record already exists or the plot is already allocated.')
      if (error.code === '23514' || error.code === '22007' || error.code === '22008' || error.code === '22003' || error.code === '22P02') {
        throw new StoreError(400, 'One or more values are not valid for this operation.')
      }
      if (error.code === '23503') throw new StoreError(409, 'A related record is no longer available.')
      if (error.code === '55P03' || error.code === '57014' || error.code === '40P01' || error.code === '40001') {
        throw new StoreError(503, 'The workspace is busy. Please retry in a moment.')
      }
    }
    throw error
  } finally {
    db.release()
  }
}
