import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {Client} from 'pg'

const database=process.env.FARM_UPGRADE_TEST_DATABASE_URL
test('003 preserves legacy records and original values without inventing actual dates or observations',{skip:!database},async()=>{
  const db=new Client({connectionString:database})
  await db.connect()
  try{
    await db.query('BEGIN')
    const schema='upgrade_test_'+randomBytes(8).toString('hex')
    await db.query('CREATE SCHEMA '+schema)
    await db.query('SET LOCAL search_path TO '+schema+',public')
    const sql=async (name:string)=>db.query(await readFile(new URL('../db/'+name,import.meta.url),'utf8'))
    await sql('001_core.sql')
    await sql('002_login.sql')
    const result=await db.query<{cycle_id:string;photo_id:string;report_id:string}>(`WITH
      org AS (INSERT INTO orgs(slug,name) VALUES('legacy','Fictional Legacy') RETURNING id),
      farm AS (INSERT INTO farms(org_id,name,location) SELECT id,'Legacy plot site','Fictional' FROM org RETURNING id,org_id),
      plot AS (INSERT INTO plots(org_id,farm_id,name,code,area_ha) SELECT org_id,id,'Demo plot','LC-01',0.8 FROM farm RETURNING id,org_id),
      customer AS (INSERT INTO users(org_id,name,email,role,password_hash) SELECT id,'Test Customer','legacy@example.test','customer','non-login testing value' FROM org RETURNING id,org_id),
      staff AS (INSERT INTO users(org_id,name,email,role,password_hash) SELECT id,'Test Staff','staff@example.test','manager','non-login testing value' FROM org RETURNING id,org_id),
      allocation AS (INSERT INTO allocations(org_id,customer_id,plot_id,kind,start_date)
        SELECT p.org_id,u.id,p.id,'GROW','2024-01-01' FROM plot p JOIN customer u ON p.org_id=u.org_id RETURNING id,org_id,customer_id,plot_id),
      cycle AS (INSERT INTO cycles(org_id,plot_id,crop,start_date,target_date,stage,progress,status,allocation_id)
        SELECT org_id,plot_id,'Maize','2024-01-05','2024-04-30','Vegetative',67,'completed',id FROM allocation RETURNING id,org_id),
      act AS (INSERT INTO activities(org_id,cycle_id,kind,activity_date,title,customer_visible,actor_id)
        SELECT c.org_id,c.id,'observation','2024-02-05','Legacy observation',true,s.id FROM cycle c JOIN staff s ON c.org_id=s.org_id RETURNING id,org_id),
      photo AS (INSERT INTO photos(org_id,activity_id,bytes,width,height)
        SELECT org_id,id,decode('ffffffffffffffffffffffff','hex'),25,25 FROM act RETURNING id),
      report AS (INSERT INTO reports(org_id,customer_id,plot_id,title,payload,allocation_id)
        SELECT org_id,customer_id,plot_id,'Old snapshot','{"cycles":[{"progress":67}]}'::jsonb,id FROM allocation RETURNING id)
      SELECT cycle.id AS cycle_id,photo.id AS photo_id,report.id AS report_id FROM cycle CROSS JOIN photo CROSS JOIN report`)
    const legacy=result.rows[0]
    await sql('003_production_timeline.sql')
    const {rows:[cycle]}=await db.query("SELECT status,start_date::text,target_date::text,planting_date,completed_date,to_jsonb(c) ? 'progress' AS has_progress FROM cycles c WHERE id=$1",[legacy.cycle_id])
    assert.deepEqual(cycle,{status:'completed',start_date:'2024-01-05',target_date:'2024-04-30',planting_date:null,completed_date:null,has_progress:false})
    const archive=await db.query('SELECT stage,progress FROM cycle_legacy_progress WHERE cycle_id=$1',[legacy.cycle_id])
    assert.deepEqual(archive.rows,[{stage:'Vegetative',progress:67}])
    assert.equal((await db.query('SELECT id FROM cycle_observations WHERE cycle_id=$1',[legacy.cycle_id])).rowCount,0)
    assert.equal((await db.query('SELECT id FROM photos WHERE id=$1 AND activity_id IS NOT NULL AND observation_id IS NULL',[legacy.photo_id])).rowCount,1)
    assert.equal((await db.query("SELECT payload->'cycles'->0->>'progress' AS p FROM reports WHERE id=$1",[legacy.report_id])).rows[0].p,'67')
  }finally{await db.query('ROLLBACK').catch(()=>undefined);await db.end()}
})
