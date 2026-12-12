import { createHash } from 'node:crypto'
import { readdir,readFile } from 'node:fs/promises'
import { pool,transaction } from '../lib/db'
import { hostedPilot,onVercel,pilotSchema } from '../lib/pilot'

const base=new URL('../db/',import.meta.url)
try {
  if(onVercel())throw new Error('Run migrations from a separate terminal, never in Vercel.')
  if(hostedPilot())await transaction(async db=>{
    await db.query('SELECT pg_advisory_xact_lock(347050112)')
    await db.query('CREATE SCHEMA IF NOT EXISTS extensions')
    await db.query('CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA extensions')
    await db.query('CREATE SCHEMA IF NOT EXISTS '+pilotSchema)
    await db.query('REVOKE ALL ON SCHEMA '+pilotSchema+' FROM PUBLIC')
  })
  for (const file of (await readdir(base)).filter(name=>/^\d{3}_.+\.sql$/.test(name)).sort()) {
    const sql=await readFile(new URL(file,base),'utf8')
    const hash=createHash('sha256').update(sql).digest('hex')
    await transaction(async db=>{
      await db.query("SELECT pg_advisory_xact_lock(347050112)")
      await db.query('CREATE TABLE IF NOT EXISTS schema_migrations(name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())')
      const {rows:[row]}=await db.query<{checksum:string}>('SELECT checksum FROM schema_migrations WHERE name=$1',[file])
      if(row && row.checksum!==hash)throw new Error('Applied migration has changed: '+file)
      if(row)return
      await db.query(sql)
      await db.query('INSERT INTO schema_migrations(name,checksum) VALUES($1,$2)',[file,hash])
      console.log('Applied',file)
    })
  }
} finally {
  if(process.env.DATABASE_URL)await pool().end()
}
