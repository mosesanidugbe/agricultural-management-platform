import { readFile } from 'node:fs/promises'
import { pool,transaction } from '../lib/db'
import { hashPassword } from '../lib/password'
import { branding,demoMode,orgSlug,DEMO_ACCOUNTS,seedPasswords,appOrigin } from '../lib/config'
import { sanitizePhoto } from '../lib/media'
import { runCommand } from '../lib/store'
import { unassessed, type Assessment,type Principal } from '../lib/contracts'
import { hostedPilot,onVercel } from '../lib/pilot'
import { stagesForCrop } from '../lib/crop-stages'
import {farmToday} from '../lib/production-timeline'
import type { PoolClient } from 'pg'

const day=(offset:number)=>farmToday(new Date(Date.now()+offset*86_400_000))
async function uuid(db:PoolClient,sql:string,values:unknown[]){
  const {rows:[row]}=await db.query<{id:string}>(sql+' RETURNING id',values)
  return row.id
}
async function photo(file:string){
  return sanitizePhoto(new File([await readFile(new URL('../assets/'+file,import.meta.url))],file,{type:'image/jpeg'}))
}

async function seed() {
  if(onVercel())throw new Error('Never seed in a Vercel build or function.')
  if(!demoMode())throw new Error('Enable DEMO_MODE=1 for a new dedicated demo database before seeding.')
  appOrigin()
  const passwords=await Promise.all(seedPasswords().map(hashPassword))
  const images=await Promise.all([photo('seed-field.jpg'),photo('seed-growth.jpg')])
  const setup=await transaction(async db=>{
    const {rows:[org]}=await db.query<{id:string}>('INSERT INTO orgs(slug,name) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING id',[orgSlug(),branding().name])
    if(!org)return null
    const userIds=[]
    for(const [index,a] of DEMO_ACCOUNTS.entries())userIds.push(await uuid(db,'INSERT INTO users(org_id,name,email,role,password_hash) VALUES($1,$2,$3,$4,$5)',[org.id,a.name,a.email,a.role,passwords[index]]))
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
    const seasons=[
      [p1,'Tomatoes','Roma VF',-48,-47,28,null,'active',grants[0]],
      [p2,'Sweet peppers','California Wonder',-108,-105,-8,-7,'completed',grants[1]],
      [p2,'Habanero peppers','Scotch bonnet type',-21,-19,65,null,'active',grants[1]],
      [p5,'Cassava','Early-bulking trial',-59,-56,215,null,'active',grants[3]],
      [p2,'Maize','Early white',-110,-103,-3,null,'active',grants[1]],
      [p1,'Tomatoes (next sowing)','Roma VF',8,null,94,null,'planned',grants[0]],
    ] as const
    for(const [plot,crop,variety,start,planted,target,complete,status,allocation] of seasons){
      cycles.push(await uuid(db,'INSERT INTO cycles(org_id,plot_id,crop,variety,start_date,planting_date,target_date,completed_date,status,allocation_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[org.id,plot,crop,variety,day(start),planted===null?null:day(planted),day(target),complete===null?null:day(complete),status,allocation]))
    }
    const [c1,c2,c3,c4,c5]=cycles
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
    for(const [cycleIndex,offset,key,notes,visible,img] of [
      [0,-47,'planting','Seedlings were transplanted into prepared tomato beds.',true,null],
      [0,-16,'vegetative-growth','New leaves and stems are established in the middle rows.',true,null],
      [0,-1,'flowering','First flowers were observed in the south rows. Other rows were not checked on this visit.',true,images[1]],
      [1,-7,'harvesting','The team finished the final supervised field picking.',true,null],
      [2,-9,'establishment','Most observed seedlings were upright and rooted.',true,null],
      [3,-5,'vegetative-growth','The canopy had expanded in the two rows inspected.',true,null],
      [4,-32,'tasseling-silking','Tassels and silks were visible on the rows inspected.',true,null],
      [4,-2,'maturity','Sampled ears showed mature grain. Harvest has not been recorded.',true,null],
    ] as const) {
      const crop=seasons[cycleIndex][1]
      const stage=stagesForCrop(crop).find(x=>x.key===key)
      if(!stage)throw Error('Invalid fictional stage: '+crop+'/'+key)
      const observation=await uuid(db,'INSERT INTO cycle_observations(org_id,cycle_id,kind,observed_on,stage_key,stage_label,notes,customer_visible,actor_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',[org.id,cycles[cycleIndex],'stage',day(offset),key,stage.label,notes,visible,cycleIndex===3?otherManager:manager])
      if(img)await db.query('INSERT INTO photos(org_id,observation_id,bytes,width,height) VALUES($1,$2,$3,$4,$5)',[org.id,observation,img.bytes,img.width,img.height])
    }
    const conditions:Array<[string,number,Assessment,string,boolean]>=[
      [c1,-2,{...unassessed,overall:'good',pest:'none_observed',soilMoisture:'moist',weeds:'low',recommendedActions:'Recheck soil at the next scheduled field visit.'},'The team assessed the rows beside the central path only.',true],
      [c1,-1,{...unassessed,disease:'suspected',recommendedActions:'Ask the field lead to assess the marked plants.'},'Internal note from the north corner. No diagnosis has been confirmed.',false],
      [c5,-2,{...unassessed,overall:'fair',soilMoisture:'dry',disease:'none_observed',recommendedActions:'Confirm harvest logistics before the next visit.'},'A visual check suggested drier topsoil. No moisture reading was taken.',true],
    ]
    for(const [cycle,offset,assessment,notes,visible] of conditions)await db.query('INSERT INTO cycle_observations(org_id,cycle_id,kind,observed_on,assessment,notes,customer_visible,actor_id) VALUES($1,$2,$3,$4,$5::jsonb,$6,$7,$8)',[org.id,cycle,'assessment',day(offset),JSON.stringify(assessment),notes,visible,manager])
    await db.query('INSERT INTO cycle_estimate_revisions(org_id,cycle_id,previous_date,new_date,reason,actor_id) VALUES($1,$2,$3,$4,$5,$6)',[org.id,c5,day(-9),day(-3),'The team revised the estimate after a field visit and checked availability of harvesting staff.',manager])
    for(const [plot,cycle,name,unit,actor,received,applied,when] of [
      [p1,c1,'Compost','kg',manager,80,22.5,-8],
      [p1,c1,'Tomato stakes','units',manager,120,90,-14],
      [p2,c3,'Habanero seedlings','units',manager,180,160,-19],
      [p5,c4,'Cassava cuttings','units',otherManager,200,150,-56],
    ] as const){
      const item=await uuid(db,'INSERT INTO input_items(org_id,plot_id,name,unit) VALUES($1,$2,$3,$4)',[org.id,plot,name,unit])
      await db.query(`INSERT INTO input_movements(org_id,plot_id,item_id,cycle_id,kind,movement_date,quantity,actor_id)
        VALUES($1,$2,$3,NULL,'acquired',$5,$6,$8),($1,$2,$3,$4,'applied',$7,$9,$8)`,
        [org.id,plot,item,cycle,day(when-2),received,day(when),actor,applied])
    }
    for(const [plot,title,due,done] of [[p1,'Inspect tomato support lines',2,false],[p2,'Record chilli stand count',1,false],[p1,'Flush drip lines',-4,true],[p5,'Weed cassava access rows',3,false]] as const){
      await db.query('INSERT INTO tasks(org_id,plot_id,title,due_date,complete) VALUES($1,$2,$3,$4,$5)',[org.id,plot,title,day(due),done])
    }
    await db.query('INSERT INTO notifications(org_id,customer_id,title,detail,allocation_id) VALUES($1,$2,$3,$4,$5)',[org.id,customer,'New field photograph','Flowering was recorded on Tomato Terrace.',grants[0]])
    await db.query('INSERT INTO audit(org_id,actor_id,action,detail) VALUES($1,$2,$3,$4)',[org.id,admin,'demo.seed','Created the fictional estate workspace.'])
    const principal:Principal={id:admin,orgId:org.id,active:true,name:DEMO_ACCOUNTS[0].name,email:DEMO_ACCOUNTS[0].email,role:'admin'}
    return {principal,customer,p1}
  })
  if(setup){await runCommand(setup.principal,{action:'report.generate',customerId:setup.customer,plotId:setup.p1,title:'Tomato Terrace · Sample field report'});console.log('Fictional estate and role accounts seeded.')}
  else if(hostedPilot()) throw new Error('Pilot organization already exists. Seeding does not rotate passwords; use a fresh pilot database.')
  else console.log('Demo organization already exists. No demo records changed.')
}

try {await seed()} finally {if(process.env.DATABASE_URL)await pool().end()}
