import {test} from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import {Client} from 'pg'

const url=process.env.FARM_PILOT_TEST_DATABASE_URL
test('private schema denies Data API access even when pilot table grants were present',{skip:!url},async()=>{
  assert(['localhost','127.0.0.1'].includes(new URL(url!).hostname),'Use an isolated local PostgreSQL fixture.')
  const client=new Client({connectionString:url})
  await client.connect()
  const sql=(file:string)=>readFile(new URL('../db/'+file,import.meta.url),'utf8')
  try{
    await client.query('BEGIN')
    // The hosted migration/seed rehearsal builds the actual schema first.
    await client.query('GRANT USAGE ON SCHEMA field_atlas_pilot TO anon, authenticated, service_role')
    await client.query('GRANT SELECT ON ALL TABLES IN SCHEMA field_atlas_pilot TO anon, authenticated, service_role')
    const verify=await sql('pilot-verify.sql')
    await client.query('SAVEPOINT before_verify')
    await assert.rejects(client.query(verify),/Unexpected pilot privileges/)
    await client.query('ROLLBACK TO SAVEPOINT before_verify')
    const privileges=(await sql('pilot-privileges.sql')).replace(/^BEGIN;$/m,'').replace(/^COMMIT;$/m,'')
    await client.query(privileges)
    await client.query(verify)
    await client.query('SET LOCAL ROLE field_atlas_runtime')
    assert.equal((await client.query('SELECT count(*)::int AS n FROM field_atlas_pilot.users')).rows[0].n,5)
    await client.query('SAVEPOINT before_forbidden')
    await assert.rejects(client.query('SELECT name FROM field_atlas_pilot.schema_migrations'),{code:'42501'})
    await client.query('ROLLBACK TO SAVEPOINT before_forbidden')
    await assert.rejects(client.query('CREATE TABLE field_atlas_pilot.unexpected (id int)'),{code:'42501'})
  }finally{await client.query('ROLLBACK').catch(()=>undefined);await client.end()}
})

test('PostgreSQL uses certificate-verified TLS for the hosted pilot',{skip:!url || !process.env.DATABASE_CA_BASE64},async()=>{
  const {databaseOptions}=await import('../lib/pilot')
  assert.equal(process.env.FARM_HOSTED_PILOT,'1','Run this against the isolated hosted-mode TLS fixture.')
  const options=databaseOptions(url!)
  assert.equal(options.max,1)
  const trusted=new Client(options)
  await trusted.connect()
  try{
    const {rows:[row]}=await trusted.query('SELECT ssl, version FROM pg_stat_ssl WHERE pid=pg_backend_pid()')
    assert.equal(row.ssl,true)
    assert.match(row.version,/^TLSv1\.[23]$/)
  }finally{await trusted.end()}
  const untrusted=new Client({...options,ssl:{rejectUnauthorized:true}})
  await assert.rejects(untrusted.connect(),{code:'DEPTH_ZERO_SELF_SIGNED_CERT'})
  await untrusted.end().catch(()=>undefined)
})
