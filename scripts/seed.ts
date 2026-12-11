import { readFile } from 'node:fs/promises'
import { pool,transaction } from '../lib/db'
import { hashPassword } from '../lib/password'
import { branding,demoMode,orgSlug,DEMO_ACCOUNTS,DEMO_PASSWORD } from '../lib/config'
import { sanitizePhoto } from '../lib/media'
import { runCommand } from '../lib/store'
import type { Principal } from '../lib/contracts'
import type { PoolClient } from 'pg'

const day=(offset:number)=>new Date(Date.now()+offset*86_400_000).toISOString().slice(0,10)
async function uuid(db:PoolClient,sql:string,values:unknown[]){
  const {rows:[row]}=await db.query<{id:string}>(sql+' RETURNING id',values)
  return row.id
}
async function photo(file:string){
  return sanitizePhoto(new File([await readFile(new URL('../assets/'+file,import.meta.url))],file,{type:'image/jpeg'}))
}

async function seed() {
  if(!demoMode())throw new Error('Enable DEMO_MODE=1 for a new dedicated demo database before seeding.')
  const password=await hashPassword(DEMO_PASSWORD)
  const images=await Promise.all([photo('seed-field.jpg'),photo('seed-growth.jpg')])
  const setup=await transaction(async db=>{
    const {rows:[org]}=await db.query<{id:string}>('INSERT INTO orgs(slug,name) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING id',[orgSlug(),branding().name])
    if(!org)return null
    const userIds=[]
    for(const a of DEMO_ACCOUNTS)userIds.push(await uuid(db,'INSERT INTO users(org_id,name,email,role,password_hash) VALUES($1,$2,$3,$4,$5)',[org.id,a.name,a.email,a.role,password]))
    const [admin,manager,customer,otherManager,otherCustomer]=userIds
    const north=await uuid(db,'INSERT INTO farms(org_id,name,location,description) VALUES($1,$2,$3,$4)',[org.id,'North Ridge Farm','Fictional site · Ogun State','Demonstration site for irrigated vegetables and seasonal field crops.'])
    const valley=await uuid(db,'INSERT INTO farms(org_id,name,location,description) VALUES($1,$2,$3,$4)',[org.id,'Cedar Valley Farm','Fictional site · Oyo State','A second fictional site showing how access can be scoped by plot.'])
    const plots=[]
    for(const [farm,code,name,area,notes] of [
      [north,'NR-01','Tomato Terrace',.8,'Upper field with drip irrigation. Example record only.'],
      [north,'NR-02','Market Garden',.4,'Trial rows for mixed peppers.'],
      [north,'NR-03','East Meadow',1.2,'Demonstration land-only allocation with no managed cycle.'],
      [north,'NR-04','New Season Block',.7,'Open example plot for the guided demonstration.'],
      [valley,'CV-01','Cassava Court',1.4,'Second manager assignment and separate customer access.'],
    ])plots.push(await uuid(db,'INSERT INTO plots(org_id,farm_id,code,name,area_ha,description) VALUES($1,$2,$3,$4,$5,$6)',[org.id,farm,code,name,area,notes]))
    const [p1,p2,p3,p4,p5]=plots
    for(const [u,p] of [[manager,p1],[manager,p2],[manager,p3],[manager,p4],[otherManager,p5]])await db.query('INSERT INTO assignments(org_id,manager_id,plot_id) VALUES($1,$2,$3)',[org.id,u,p])
    const grants=[]
    for(const [u,p,kind,start] of [[customer,p1,'OWN_GROW',-96],[customer,p2,'GROW',-126],[customer,p3,'OWN',-175],[otherCustomer,p5,'GROW',-81]] as const){
      grants.push(await uuid(db,'INSERT INTO allocations(org_id,customer_id,plot_id,kind,start_date) VALUES($1,$2,$3,$4,$5)',[org.id,u,p,kind,day(start)]))
    }
    const cycles=[]
    for(const [plot,crop,variety,start,target,stage,progress,status,allocation] of [
      [p1,'Tomatoes','Roma VF',-47,28,'Flowering',59,'active',grants[0]],
      [p2,'Sweet peppers','California Wonder',-105,-8,'Harvest',100,'completed',grants[1]],
      [p2,'Habanero peppers','Scotch bonnet type',-19,65,'Establishment',24,'active',grants[1]],
      [p5,'Cassava','Early-bulking trial',-56,215,'Vegetative',32,'active',grants[3]],
    ] as const){
      cycles.push(await uuid(db,'INSERT INTO cycles(org_id,plot_id,crop,variety,start_date,target_date,stage,progress,status,allocation_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[org.id,plot,crop,variety,day(start),day(target),stage,progress,status,allocation]))
    }
    const [c1,c2,c3,c4]=cycles
    for(const [cycle,kind,days,title,notes,shared,kg,actor,img] of [
      [c1,'observation',-1,'Flowering across the south rows','The south rows have started flowering. The team photographed one representative plant during the field walk.',true,null,manager,images[1]],
      [c1,'irrigation',-4,'Drip lines checked and flushed','Cleared two blocked emitters along the center bed and rechecked flow.',true,null,manager,null],
      [c1,'fertilization',-8,'Side dressing completed','The field crew recorded this week’s nutrient application for the tomato block.',true,null,manager,null],
      [c1,'incident',-10,'Leaf spotting in one corner','Internal scouting note. Isolated one affected section for closer assessment.',false,null,manager,null],
      [c1,'planting',-47,'Roma seedlings transplanted','Started the season with 620 seedlings across prepared and labelled beds.',true,null,manager,images[0]],
      [c2,'harvest',-7,'Final sweet pepper picking','Harvest weighed and transferred to the packing station.',true,118,manager,null],
      [c2,'harvest',-18,'First graded pepper harvest','Recorded field weight before packing.',true,76,manager,null],
      [c3,'planting',-19,'Habanero seedlings settled','Replaced a few weak seedlings and recorded the new stand count.',true,null,manager,null],
      [c4,'observation',-3,'Cassava stand count completed','Separate demonstration customer record.',true,null,otherManager,null],
    ] as const){
      const activity=await uuid(db,'INSERT INTO activities(org_id,cycle_id,kind,activity_date,title,notes,customer_visible,harvest_kg,actor_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',[org.id,cycle,kind,day(days),title,notes,shared,kg,actor])
      if(img)await db.query('INSERT INTO photos(org_id,activity_id,bytes,width,height) VALUES($1,$2,$3,$4,$5)',[org.id,activity,img.bytes,img.width,img.height])
    }
    for(const [cycle,when,label,category,amount] of [[c1,-25,'Drip line connectors','Irrigation',23500],[c1,-14,'Stakes and twine','Inputs',42000],[c3,-13,'Nursery trays','Inputs',16000],[c2,-8,'Sorting and grading','Labour',29500],[c1,-2,'Replacement emitters','Irrigation',13500],[c4,-5,'Field crew transport','Logistics',17000]] as const){
      await db.query('INSERT INTO expenses(org_id,cycle_id,expense_date,label,category,amount_ngn) VALUES($1,$2,$3,$4,$5,$6)',[org.id,cycle,day(when),label,category,amount])
    }
    for(const [plot,title,due,done] of [[p1,'Inspect tomato support lines',2,false],[p2,'Record chilli stand count',1,false],[p1,'Flush drip lines',-4,true],[p5,'Weed cassava access rows',3,false]] as const){
      await db.query('INSERT INTO tasks(org_id,plot_id,title,due_date,complete) VALUES($1,$2,$3,$4,$5)',[org.id,plot,title,day(due),done])
    }
    await db.query('INSERT INTO notifications(org_id,customer_id,title,detail,allocation_id) VALUES($1,$2,$3,$4,$5)',[org.id,customer,'New field photograph','Flowering was recorded on Tomato Terrace.',grants[0]])
    await db.query('INSERT INTO audit(org_id,actor_id,action,detail) VALUES($1,$2,$3,$4)',[org.id,admin,'demo.seed','Created the fictional estate workspace.'])
    const principal:Principal={id:admin,orgId:org.id,active:true,...DEMO_ACCOUNTS[0]}
    return {principal,customer,p1}
  })
  if(setup){await runCommand(setup.principal,{action:'report.generate',customerId:setup.customer,plotId:setup.p1,title:'Tomato Terrace · Sample field report'});console.log('Fictional estate and role accounts seeded.')}
  else console.log('Demo organization already exists. No demo records changed.')
}

try {await seed()} finally {if(process.env.DATABASE_URL)await pool().end()}
