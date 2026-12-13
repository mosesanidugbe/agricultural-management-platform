import type { PoolClient, QueryResultRow } from 'pg'
import type {
  Activity, ActivityInput, Allocation, Assignment, Audit, Branding, Command, Cycle, Farm, InputItem, InputMovement, Notification,
  Observation, ObservationInput, Person, Plot, Principal, Report, ReportDocument, Role, ScheduleRevision, Snapshot, Task,
} from './contracts'
import { StoreError, transaction } from './db'
import { stagesForCrop } from './crop-stages'

export { StoreError } from './db'

export type Photo = { bytes: Buffer; width: number; height: number }
export type MutationResult = { id: string }

const personColumns = 'id,name,email,role,active'
const farmColumns = 'f.id,f.name,f.location,f.description'
const plotColumns = 'p.id,p.farm_id AS "farmId",p.code,p.name,p.area_ha::float8 AS "areaHa",p.description'
const allocationColumns = `a.id,a.customer_id AS "customerId",a.plot_id AS "plotId",a.kind,a.start_date::text AS "startDate",a.end_date::text AS "endDate"`
const cycleColumns = `c.id,c.plot_id AS "plotId",c.crop,c.variety,c.start_date::text AS "startDate",c.planting_date::text AS "plantingDate",c.target_date::text AS "targetDate",c.completed_date::text AS "completedDate",c.status`
const reportColumns = `r.id,r.customer_id AS "customerId",r.plot_id AS "plotId",r.title,to_char(r.generated_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "generatedAt"`
const notificationColumns = `n.id,n.title,n.detail,to_char(n.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "createdAt",n.read_at IS NOT NULL AS read`
const activityJoin = `JOIN cycles c ON (c.org_id,c.id)=(v.org_id,v.cycle_id)
  JOIN users u ON (u.org_id,u.id)=(v.org_id,v.actor_id)
  LEFT JOIN photos ph ON (ph.org_id,ph.activity_id)=(v.org_id,v.id)`
const activityColumns = (isCustomer: boolean) => `v.id,v.cycle_id AS "cycleId",c.plot_id AS "plotId",v.kind,v.activity_date::text AS date,
  v.title,v.notes,v.customer_visible AS "customerVisible",v.harvest_kg::float8 AS "harvestKg",ph.id AS "photoId",
  ${isCustomer ? "'Field team'" : 'u.name'} AS "actorName"`

const observationJoin = `JOIN cycles c ON (c.org_id,c.id)=(o.org_id,o.cycle_id)
  JOIN users u ON (u.org_id,u.id)=(o.org_id,o.actor_id)
  LEFT JOIN photos ph ON (ph.org_id,ph.observation_id)=(o.org_id,o.id)`
const observationColumns = (isCustomer: boolean) => `o.id,o.cycle_id AS "cycleId",c.plot_id AS "plotId",o.kind,
  o.observed_on::text AS "observedOn",o.stage_key AS "stageKey",o.stage_label AS "stageLabel",o.assessment,o.notes,
  o.customer_visible AS "customerVisible",ph.id AS "photoId",
  to_char(o.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "createdAt",
  ${isCustomer ? "'Field team'" : 'u.name'} AS "actorName"`
const farmDate = `(CURRENT_TIMESTAMP AT TIME ZONE 'Africa/Lagos')::date`

const activeGrant = `a.start_date<=CURRENT_DATE AND (a.end_date IS NULL OR a.end_date>CURRENT_DATE)`
const cycleTerm = `a.id=c.allocation_id AND a.kind<>'OWN' AND c.start_date>=a.start_date AND (a.end_date IS NULL OR c.start_date<a.end_date)`
const noticeGrant = `(n.allocation_id IS NULL OR EXISTS(
  SELECT 1 FROM allocations a WHERE a.org_id=n.org_id AND a.id=n.allocation_id AND a.customer_id=n.customer_id AND ${activeGrant}
))`
const reportGrant = `EXISTS(
  SELECT 1 FROM allocations a WHERE a.org_id=r.org_id AND a.id=r.allocation_id AND a.customer_id=r.customer_id AND ${activeGrant}
)`

function managerPlots(expression: string, actor = '$2') {
  return `EXISTS(SELECT 1 FROM assignments m WHERE m.org_id=$1 AND m.manager_id=${actor} AND m.plot_id=${expression})`
}
function customerPlots(expression: string, requireCycle = false) {
  return `EXISTS(SELECT 1 FROM allocations a WHERE a.org_id=$1 AND a.customer_id=$2 AND a.plot_id=${expression}
    AND ${activeGrant}${requireCycle ? ` AND ${cycleTerm}` : ''})`
}
function plotVisibility(p: Principal, expression: string) {
  return p.role === 'admin' ? 'TRUE' : p.role === 'manager' ? managerPlots(expression) : customerPlots(expression)
}
function cycleVisibility(p: Principal) {
  return p.role === 'customer' ? customerPlots('c.plot_id', true) : plotVisibility(p, 'c.plot_id')
}
function activityVisibility(p: Principal) {
  return p.role === 'customer' 
    ? `${cycleVisibility(p)} AND v.customer_visible AND v.activity_date BETWEEN c.start_date AND CURRENT_DATE`
    : cycleVisibility(p)
}
function observationVisibility(p: Principal) {
  return p.role === 'customer'
    ? `${cycleVisibility(p)} AND o.customer_visible AND o.observed_on BETWEEN c.start_date AND ${farmDate}`
    : cycleVisibility(p)
}
function actorParams(p: Principal) { return p.role === 'admin' ? [p.orgId] : [p.orgId,p.id] }

async function many<T extends QueryResultRow>(db: PoolClient, sql: string, values: unknown[]): Promise<T[]> {
  return (await db.query<T>(sql, values)).rows
}
async function one<T extends QueryResultRow>(db: PoolClient, sql: string, values: unknown[]): Promise<T | undefined> {
  return (await many<T>(db, sql, values))[0]
}
const fail = (status: number, message: string): never => { throw new StoreError(status, message) }
const missing = (): never => fail(404, 'That record is unavailable in this workspace.')
const invalid = (message: string): never => fail(400, message)
const conflict = (message: string): never => fail(409, message)

async function principal(db: PoolClient, p: Principal, lock?: 'share' | 'update'): Promise<Person> {
  const account = await one<Person>(db,`SELECT ${personColumns} FROM users
    WHERE org_id=$1 AND id=$2 AND active AND role=$3 ${lock === 'update' ? 'FOR UPDATE' : lock === 'share' ? 'FOR SHARE' : ''}`,[p.orgId,p.id,p.role])
  return account ?? fail(401,'Please sign in to an active account.')
}
function role(p: Principal, ...allowed: Role[]) {
  if (!allowed.includes(p.role)) fail(403,'Your role cannot perform this operation.')
}

export async function getSnapshot(p: Principal, branding: Branding): Promise<Snapshot> {
  return transaction(async (db) => {
    const me = await principal(db,p)
    const args = actorParams(p)
    const users = p.role === 'admin'
      ? await many<Person>(db,`SELECT ${personColumns} FROM users WHERE org_id=$1 ORDER BY role,name,id`, [p.orgId])
      : [me]
    const farms = await many<Farm>(db,`SELECT ${farmColumns} FROM farms f WHERE f.org_id=$1
      AND ${p.role === 'admin' ? 'TRUE' : `EXISTS(SELECT 1 FROM plots p WHERE p.org_id=f.org_id AND p.farm_id=f.id AND ${plotVisibility(p,'p.id')})`}
      ORDER BY f.name,f.id`,args)
    const plots = await many<Plot>(db,`SELECT ${plotColumns} FROM plots p WHERE p.org_id=$1 AND ${plotVisibility(p,'p.id')}
      ORDER BY p.code,p.id`,args)
    const allocations = p.role === 'manager' ? [] : await many<Allocation>(db,`SELECT ${allocationColumns} FROM allocations a WHERE a.org_id=$1
      AND ${p.role === 'admin' ? 'TRUE' : `a.customer_id=$2 AND ${activeGrant}`}
      ORDER BY a.start_date DESC,a.id`,args)
    const assignments = p.role === 'customer' ? [] : await many<Assignment>(db,`SELECT manager_id AS "managerId",plot_id AS "plotId" FROM assignments
      WHERE org_id=$1 AND ${p.role === 'admin' ? 'TRUE' : 'manager_id=$2'} ORDER BY plot_id,manager_id`,args)
    const cycles = await many<Cycle>(db,`SELECT ${cycleColumns} FROM cycles c WHERE c.org_id=$1 AND ${cycleVisibility(p)}
      ORDER BY c.start_date DESC,c.id`,args)
    const activities = await many<Activity>(db,`SELECT ${activityColumns(p.role === 'customer')} FROM activities v ${activityJoin}
      WHERE v.org_id=$1 AND ${activityVisibility(p)}
      ORDER BY v.activity_date DESC,v.created_at DESC,v.id`,args)
    const observations = await selectObservations(db,p)
    const revisions = p.role === 'customer' ? [] : await many<ScheduleRevision>(db,`SELECT r.id,r.cycle_id AS "cycleId",
      c.plot_id AS "plotId",r.previous_date::text AS "previousDate",r.new_date::text AS "newDate",r.reason,u.name AS "actorName",
      to_char(r.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "createdAt"
      FROM cycle_estimate_revisions r JOIN cycles c ON (c.org_id,c.id)=(r.org_id,r.cycle_id)
      JOIN users u ON (u.org_id,u.id)=(r.org_id,r.actor_id)
      WHERE r.org_id=$1 AND ${cycleVisibility(p)} ORDER BY r.created_at DESC,r.id`,args)
    const inputItems = p.role === 'customer' ? [] : await many<InputItem>(db,`SELECT i.id,i.plot_id AS "plotId",i.name,i.unit,
      COALESCE(SUM(CASE WHEN m.kind='acquired' THEN m.quantity ELSE -m.quantity END),0)::float8 AS "onHand"
      FROM input_items i LEFT JOIN input_movements m ON (m.org_id,m.plot_id,m.item_id)=(i.org_id,i.plot_id,i.id)
      WHERE i.org_id=$1 AND ${plotVisibility(p,'i.plot_id')} GROUP BY i.id ORDER BY lower(i.name),i.id`,args)
    const inputMovements = p.role === 'customer' ? [] : await many<InputMovement>(db,`SELECT m.id,m.item_id AS "itemId",
      m.plot_id AS "plotId",m.cycle_id AS "cycleId",m.kind,m.movement_date::text AS date,
      m.quantity::float8 AS quantity,m.notes,u.name AS "actorName"
      FROM input_movements m JOIN users u ON (u.org_id,u.id)=(m.org_id,m.actor_id)
      WHERE m.org_id=$1 AND ${plotVisibility(p,'m.plot_id')} ORDER BY m.movement_date DESC,m.created_at DESC,m.id`,args)
    const tasks = p.role === 'customer' ? [] : await many<Task>(db,`SELECT t.id,t.plot_id AS "plotId",t.title,t.due_date::text AS "dueDate",t.complete
      FROM tasks t WHERE t.org_id=$1 AND ${plotVisibility(p,'t.plot_id')} ORDER BY t.complete,t.due_date,t.id`,args)
    const reports = p.role === 'manager' ? [] : await many<Report>(db,`SELECT ${reportColumns} FROM reports r WHERE r.org_id=$1
      AND ${p.role === 'admin' ? 'TRUE' : `r.customer_id=$2 AND ${reportGrant}`} ORDER BY r.generated_at DESC,r.id`,args)
    const notifications = p.role !== 'customer' ? [] : await many<Notification>(db,`SELECT ${notificationColumns} FROM notifications n
      WHERE n.org_id=$1 AND n.customer_id=$2 AND ${noticeGrant} ORDER BY n.created_at DESC,n.id`,args)
    const audit = p.role !== 'admin' ? [] : await many<Audit>(db,`SELECT x.id,x.action,x.detail,u.name AS "actorName",
      to_char(x.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "createdAt"
      FROM audit x JOIN users u ON (u.org_id,u.id)=(x.org_id,x.actor_id) WHERE x.org_id=$1
      ORDER BY x.created_at DESC,x.id LIMIT 200`,args)
    return {branding,me,users,farms,plots,allocations,assignments,cycles,observations,revisions,activities,inputItems,inputMovements,tasks,reports,notifications,audit}
  },true)
}

async function writeAudit(db: PoolClient,p: Principal,action: string,detail: string) {
  await db.query('INSERT INTO audit(org_id,actor_id,action,detail) VALUES($1,$2,$3,$4)',[p.orgId,p.id,action,detail])
}
async function rowId(db: PoolClient,sql: string,params: unknown[]): Promise<string> {
  const row = await one<{id:string}>(db,sql,params)
  return row?.id ?? missing()
}
async function scopedPlot(db: PoolClient,p: Principal,id: string,write: boolean): Promise<Plot> {
  role(p,'admin','manager')
  // The same plot lock serializes a field write and an administrator revoking an assignment.
  const plot = await one<Plot>(db,`SELECT ${plotColumns} FROM plots p 
    WHERE p.org_id=$1 AND p.id=$2 ${write ? 'FOR UPDATE OF p' : ''}`,[p.orgId,id])
  if (!plot) return missing()
  if (p.role === 'manager') {
    const assigned = await one(db,'SELECT 1 FROM assignments WHERE org_id=$1 AND manager_id=$2 AND plot_id=$3',[p.orgId,p.id,id])
    if (!assigned) return missing()
  }
  return plot
}
async function fieldCycle(db: PoolClient,p: Principal,id: string,write: boolean): Promise<Cycle> {
  role(p,'admin','manager')
  const row = await one<{plotId:string}>(db,'SELECT plot_id AS "plotId" FROM cycles WHERE org_id=$1 AND id=$2',[p.orgId,id])
  if (!row) return missing()
  await scopedPlot(db,p,row.plotId,write)
  return await one<Cycle>(db,`SELECT ${cycleColumns} FROM cycles c WHERE c.org_id=$1 AND c.id=$2`,[p.orgId,id]) ?? missing()
}
export async function assertFieldCycle(p: Principal,id: string): Promise<Cycle> {
  role(p,'admin','manager')
  return transaction(async (db) => {
    await principal(db,p)
    return fieldCycle(db,p,id,false)
  },true)
}
async function activePerson(db: PoolClient,p: Principal,id: string,kind: Role): Promise<Person> {
  return await one<Person>(db,`SELECT ${personColumns} FROM users WHERE org_id=$1 AND id=$2 AND active AND role=$3`,[p.orgId,id,kind]) ?? missing()
}
function validateNotBefore(date: string,start: string,message: string) {
  if (date < start) invalid(message)
}
async function validateNotFuture(db: PoolClient,date: string,message: string) {
  const result = await one<{future:boolean}>(db,`SELECT $1::date > ${farmDate} AS future`,[date])
  if (result?.future) invalid(message)
}
function validateExpectedDuration(target: string | null,planting: string | null) {
  if (target && planting && target <= planting) invalid('Estimated harvest must be after actual planting.')
}
async function insertNotice(db: PoolClient,p: Principal,allocation: Pick<Allocation,'customerId'|'id'>,title: string,detail: string) {
  await db.query(`INSERT INTO notifications(org_id,customer_id,allocation_id,title,detail)
    VALUES($1,$2,$3,$4,$5)`,[p.orgId,allocation.customerId,allocation.id,title,detail])
}

export async function addActivity(p: Principal,input: ActivityInput,photo?: Photo): Promise<MutationResult> {
  role(p,'admin','manager')
  return transaction(async (db) => {
    await principal(db,p,'share')
    const c = await fieldCycle(db,p,input.cycleId,true)
    validateNotBefore(input.date,c.startDate,'The activity cannot be recorded before the crop cycle starts.')
    const dateCheck = await one<{future:boolean}>(db,'SELECT $1::date > CURRENT_DATE AS future',[input.date])
    if (dateCheck?.future) invalid('A completed farm activity cannot have a future date.')
    if (input.kind === 'harvest' && (!input.harvestKg || input.harvestKg <= 0)) invalid('Enter a positive harvest weight in kilograms.')
    const id = await rowId(db,`INSERT INTO activities(org_id,cycle_id,kind,activity_date,title,notes,customer_visible,harvest_kg,actor_id)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
      [p.orgId,c.id,input.kind,input.date,input.title,input.notes,input.customerVisible,input.kind === 'harvest' ? input.harvestKg : null,p.id])
    if (photo) {
      await db.query('INSERT INTO photos(org_id,activity_id,bytes,width,height) VALUES($1,$2,$3,$4,$5)',
        [p.orgId,id,photo.bytes,photo.width,photo.height])
    }
    if (input.customerVisible) {
      const grants = await many<Allocation>(db,`SELECT ${allocationColumns} FROM allocations a
        JOIN cycles c ON c.org_id=a.org_id AND c.plot_id=a.plot_id AND c.id=$3
        JOIN users u ON (u.org_id,u.id)=(a.org_id,a.customer_id)
        WHERE a.org_id=$1 AND a.plot_id=$2 AND u.active AND ${activeGrant} AND ${cycleTerm}`,[p.orgId,c.plotId,c.id])
      for (const grant of grants) await insertNotice(db,p,grant,'New farm update',`${c.crop}: ${input.title}`.slice(0,400))
    }
    await writeAudit(db,p,'activity.create',`Recorded ${input.kind} on ${c.crop}${photo ? ' with a progress photo' : ''}.`)
    return {id}
  })
}

async function selectObservations(db: PoolClient,p: Principal,plotId?: string): Promise<Observation[]> {
  const args = actorParams(p)
  const filter = plotId ? `AND c.plot_id=$${args.push(plotId)}` : ''
  return many<Observation>(db,`SELECT ${observationColumns(p.role === 'customer')} FROM cycle_observations o ${observationJoin}
    WHERE o.org_id=$1 AND ${observationVisibility(p)} ${filter}
    ORDER BY o.observed_on DESC,o.created_at DESC,o.id`,args)
}

export async function addObservation(p: Principal,input: ObservationInput,photo?: Photo): Promise<MutationResult> {
  role(p,'admin','manager')
  return transaction(async (db) => {
    await principal(db,p,'share')
    const c = await fieldCycle(db,p,input.cycleId,true)
    validateNotBefore(input.observedOn,c.startDate,'An observation cannot predate the cycle record.')
    await validateNotFuture(db,input.observedOn,'An observation date cannot be in the future.')
    if (c.completedDate && input.observedOn > c.completedDate) invalid('An observation cannot be after actual completion.')
    const stage = input.kind === 'stage' ? stagesForCrop(c.crop).find(s => s.key === input.stageKey) : undefined
    if (input.kind === 'stage' && !stage) return invalid('Choose a development stage that applies to this crop.')
    const id = await rowId(db,`INSERT INTO cycle_observations(org_id,cycle_id,kind,observed_on,stage_key,stage_label,assessment,notes,customer_visible,actor_id)
      VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10) RETURNING id`,[
      p.orgId,c.id,input.kind,input.observedOn,stage?.key ?? null,stage?.label ?? null,
      input.kind === 'assessment' ? JSON.stringify(input.assessment) : null,input.notes,input.customerVisible,p.id,
    ])
    if (photo) {
      await db.query('INSERT INTO photos(org_id,observation_id,bytes,width,height) VALUES($1,$2,$3,$4,$5)',
        [p.orgId,id,photo.bytes,photo.width,photo.height])
    }
    if (input.customerVisible) {
      const grants = await many<Allocation>(db,`SELECT ${allocationColumns} FROM allocations a
        JOIN cycles c ON c.org_id=a.org_id AND c.plot_id=a.plot_id AND c.id=$3
        JOIN users u ON (u.org_id,u.id)=(a.org_id,a.customer_id)
        WHERE a.org_id=$1 AND a.plot_id=$2 AND u.active AND ${activeGrant} AND ${cycleTerm}`,[p.orgId,c.plotId,c.id])
      for (const grant of grants) await insertNotice(db,p,grant,stage ? 'New stage observation' : 'New field assessment',
        `${c.crop}: ${stage?.label ?? 'Field conditions assessed'}`.slice(0,400))
    }
    await writeAudit(db,p,input.kind === 'stage' ? 'observation.stage' : 'observation.assessment',
      `Recorded ${stage?.label ?? 'field conditions'} on ${c.crop} for ${input.observedOn}${photo ? ' with a photo' : ''}.`)
    return {id}
  })
}

export async function getPhoto(p: Principal,id: string): Promise<Photo> {
  return transaction(async (db) => {
    await principal(db,p)
    const key = p.role === 'admin' ? '$2' : '$3'
    const photo = await one<Photo>(db,`
      SELECT ph.bytes,ph.width,ph.height FROM photos ph
        JOIN activities v ON (v.org_id,v.id)=(ph.org_id,ph.activity_id)
        JOIN cycles c ON (c.org_id,c.id)=(v.org_id,v.cycle_id)
        WHERE ph.org_id=$1 AND ph.id=${key} AND ${activityVisibility(p)}
      UNION ALL
      SELECT ph.bytes,ph.width,ph.height FROM photos ph
        JOIN cycle_observations o ON (o.org_id,o.id)=(ph.org_id,ph.observation_id)
        JOIN cycles c ON (c.org_id,c.id)=(o.org_id,o.cycle_id)
        WHERE ph.org_id=$1 AND ph.id=${key} AND ${observationVisibility(p)}
      `,[...actorParams(p),id])
    return photo ?? missing()
  },true)
}

async function makeReport(db: PoolClient,p: Principal,cmd: Extract<Command,{action:'report.generate'}>): Promise<string> {
  const plot = await scopedPlot(db,p,cmd.plotId,true)
  const customer = await activePerson(db,p,cmd.customerId,'customer')
  const a = await one<Allocation>(db,`SELECT ${allocationColumns} FROM allocations a
    WHERE a.org_id=$1 AND a.customer_id=$2 AND a.plot_id=$3 AND ${activeGrant}`,[p.orgId,customer.id,plot.id])
  if (!a) return fail(409,'Assign this plot to the customer before preparing a report.')
  const farm = await one<Farm>(db,`SELECT ${farmColumns} FROM farms f WHERE f.org_id=$1 AND f.id=$2`,[p.orgId,plot.farmId]) ?? missing()
  const customerScope: Principal = { ...customer, orgId:p.orgId }
  const dataArgs = [p.orgId,customer.id,plot.id]
  const cycles = await many<Cycle>(db,`SELECT ${cycleColumns} FROM cycles c WHERE c.org_id=$1 AND c.plot_id=$3 
    AND ${cycleVisibility(customerScope)} ORDER BY c.start_date DESC,c.id`, dataArgs)
  const activities = await many<Activity>(db,`SELECT ${activityColumns(true)} FROM activities v ${activityJoin}
    WHERE v.org_id=$1 AND c.plot_id=$3
    AND ${activityVisibility(customerScope)} ORDER BY v.activity_date DESC,v.created_at DESC`,dataArgs)
  const observations = await selectObservations(db,customerScope,plot.id)
  const initial = await one<Report>(db,`INSERT INTO reports AS r(org_id,customer_id,plot_id,title,payload,allocation_id)
    VALUES($1,$2,$3,$4,'{}'::jsonb,$5) RETURNING ${reportColumns}`,[p.orgId,customer.id,plot.id,cmd.title,a.id])
  const report = initial ?? missing()
  const content: ReportDocument = {
    report,customerName:customer.name,farmName:farm.name,plotCode:plot.code,plotName:plot.name,areaHa:plot.areaHa,kind:a.kind,cycles,activities,observations,
  }
  await db.query('UPDATE reports SET payload=$3::jsonb WHERE org_id=$1 AND id=$2',[p.orgId,report.id,JSON.stringify(content)])
  await insertNotice(db,p,a,'Farm report ready',cmd.title)
  return report.id
}

export async function getReport(p: Principal,id: string): Promise<ReportDocument> {
  role(p,'admin','customer')
  return transaction(async (db) => {
    await principal(db,p)
    const row = p.role === 'admin'
      ? await one<{payload:ReportDocument}>(db,'SELECT payload FROM reports WHERE org_id=$1 AND id=$2',[p.orgId,id])
      : await one<{payload:ReportDocument}>(db,`SELECT r.payload FROM reports r WHERE r.org_id=$1 AND r.id=$2
          AND r.customer_id=$3 AND ${reportGrant}`,[p.orgId,id,p.id])
    if (!row) return missing()
    const data = row.payload
    // Older report snapshots remain unchanged in SQL. Project only the modern fields for rendering.
    const cycles = data.cycles.map(c => ({
      id:c.id,plotId:c.plotId,crop:c.crop,variety:c.variety,startDate:c.startDate,
      plantingDate:c.plantingDate ?? null,targetDate:c.targetDate ?? null,completedDate:c.completedDate ?? null,
      status:c.status,
    }))
    return {...data,cycles,observations:data.observations ?? []}
  },true)
}

export async function runCommand(p: Principal,cmd: Command,passwordHash?: string): Promise<MutationResult> {
  return transaction(async (db) => {
    await principal(db,p,cmd.action === 'profile.update' ? 'update' : 'share')
    let id: string
    let detail: string
    switch (cmd.action) {
      case 'user.create': {
        role(p,'admin')
        if (cmd.role !== 'customer' && cmd.role !== 'manager') return invalid('Only customers and managers can be added in the prototype.')
        if (!passwordHash) return invalid('Account credentials are unavailable.')
        id = await rowId(db,`INSERT INTO users(org_id,name,email,role,password_hash,must_change_password)
          VALUES($1,$2,$3,$4,$5,true) RETURNING id`,[p.orgId,cmd.name,cmd.email.trim().toLowerCase(),cmd.role,passwordHash])
        detail = `Created ${cmd.role} account for ${cmd.name}.`
        break
      }
      case 'user.active': {
        role(p,'admin')
        id = await rowId(db,`UPDATE users SET active=$3 WHERE org_id=$1 AND id=$2 AND role IN('customer','manager') RETURNING id`,
          [p.orgId,cmd.userId,cmd.active])
        if (!cmd.active) {
          await db.query('DELETE FROM sessions WHERE org_id=$1 AND user_id=$2',[p.orgId,id])
          await db.query('DELETE FROM password_recovery_tokens WHERE org_id=$1 AND user_id=$2',[p.orgId,id])
        }
        detail = cmd.active ? 'Reactivated a non-admin account.' : 'Suspended a non-admin account and revoked its sessions.'
        break
      }
      case 'farm.create': {
        role(p,'admin')
        id = await rowId(db,`INSERT INTO farms(org_id,name,location,description) VALUES($1,$2,$3,$4) RETURNING id`,
          [p.orgId,cmd.name,cmd.location,cmd.description])
        detail = `Created farm ${cmd.name}.`
        break
      }
      case 'plot.create': {
        role(p,'admin')
        const farm = await one<{id:string}>(db,'SELECT id FROM farms WHERE org_id=$1 AND id=$2',[p.orgId,cmd.farmId])
        if (!farm) return missing()
        const code = cmd.code.toUpperCase()
        id = await rowId(db,`INSERT INTO plots(org_id,farm_id,code,name,area_ha,description) VALUES($1,$2,$3,$4,$5,$6) RETURNING id`,
          [p.orgId,cmd.farmId,code,cmd.name,cmd.areaHa,cmd.description])
        detail = `Created plot ${code}.`
        break
      }
      case 'allocation.create': {
        role(p,'admin')
        const plot = await scopedPlot(db,p,cmd.plotId,true)
        await activePerson(db,p,cmd.customerId,'customer')
        const clash = await one(db,`SELECT 1 FROM allocations WHERE org_id=$1 AND plot_id=$2
          AND (end_date IS NULL OR end_date>$3::date) LIMIT 1`,[p.orgId,cmd.plotId,cmd.startDate])
        if (clash) return conflict('That plot is already allocated during the requested term.')
        id = await rowId(db,`INSERT INTO allocations(org_id,customer_id,plot_id,kind,start_date)
          VALUES($1,$2,$3,$4,$5) RETURNING id`,[p.orgId,cmd.customerId,cmd.plotId,cmd.kind,cmd.startDate])
        await insertNotice(db,p,{id,customerId:cmd.customerId},'Plot allocation recorded',`Plot ${plot.code} has been allocated to your account.`)
        detail = `Allocated plot ${plot.code} as ${cmd.kind.replace('_',' + ')}.`
        break
      }
      case 'allocation.end': {
        role(p,'admin')
        const allocation = await one<Allocation>(db,`SELECT ${allocationColumns} FROM allocations a WHERE a.org_id=$1 AND a.id=$2`,
          [p.orgId,cmd.allocationId])
        if (!allocation) return missing()
        const plot = await scopedPlot(db,p,allocation.plotId,true)
        validateNotBefore(cmd.endDate,allocation.startDate,'The allocation cannot end before it starts.')
        id = await rowId(db,'UPDATE allocations SET end_date=$3 WHERE org_id=$1 AND id=$2 AND end_date IS NULL RETURNING id',
          [p.orgId,cmd.allocationId,cmd.endDate])
        detail = `Set the end date for plot ${plot.code}'s allocation.`
        break
      }
      case 'assignment.set': {
        role(p,'admin')
        const plot = await scopedPlot(db,p,cmd.plotId,true)
        const manager = await one<Person>(db,`SELECT ${personColumns} FROM users WHERE org_id=$1 AND id=$2 AND role='manager'`,
          [p.orgId,cmd.managerId])
        if (!manager || (cmd.assigned && !manager.active)) return missing()
        if (cmd.assigned) await db.query('INSERT INTO assignments(org_id,manager_id,plot_id) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',
          [p.orgId,manager.id,plot.id])
        else await db.query('DELETE FROM assignments WHERE org_id=$1 AND manager_id=$2 AND plot_id=$3',[p.orgId,manager.id,plot.id])
        id = plot.id
        detail = `${cmd.assigned ? 'Assigned' : 'Removed access for'} ${manager.name} on plot ${plot.code}.`
        break
      }
      case 'cycle.create': {
        const plot = await scopedPlot(db,p,cmd.plotId,true)
        if (cmd.targetDate) validateNotBefore(cmd.targetDate,cmd.startDate,'Estimated harvest cannot be before the cycle record starts.')
        if (cmd.plantingDate) {
          validateNotBefore(cmd.plantingDate,cmd.startDate,'Actual planting cannot be before the cycle record starts.')
          await validateNotFuture(db,cmd.plantingDate,'Actual planting cannot be in the future. Leave it blank until planting occurs.')
        }
        validateExpectedDuration(cmd.targetDate ?? null,cmd.plantingDate ?? null)
        id = await rowId(db,`INSERT INTO cycles(org_id,plot_id,crop,variety,start_date,planting_date,target_date,status,allocation_id)
          VALUES($1,$2,$3,$4,$5,$6,$7,CASE WHEN $6::date IS NULL THEN 'planned' ELSE 'active' END,
            (SELECT a.id FROM allocations a WHERE a.org_id=$1 AND a.plot_id=$2 AND a.kind<>'OWN'
              AND a.start_date<=$5::date AND (a.end_date IS NULL OR a.end_date>$5::date))) RETURNING id`,
          [p.orgId,plot.id,cmd.crop,cmd.variety,cmd.startDate,cmd.plantingDate ?? null,cmd.targetDate ?? null])
        detail = `Started tracking ${cmd.crop} on plot ${plot.code}.`
        break
      }
      case 'cycle.planting': {
        const c = await fieldCycle(db,p,cmd.cycleId,true)
        if (c.completedDate) return conflict('A completed timeline cannot be changed.')
        validateNotBefore(cmd.plantingDate,c.startDate,'Actual planting cannot be before the cycle record starts.')
        await validateNotFuture(db,cmd.plantingDate,'Actual planting cannot be in the future.')
        validateExpectedDuration(c.targetDate,cmd.plantingDate)
        if (c.plantingDate === cmd.plantingDate) return {id:c.id}
        id = await rowId(db,`UPDATE cycles SET planting_date=$3,status=CASE WHEN status='planned' THEN 'active' ELSE status END
          WHERE org_id=$1 AND id=$2 RETURNING id`,[p.orgId,c.id,cmd.plantingDate])
        detail = `Recorded actual planting for ${c.crop}: ${c.plantingDate ?? 'not recorded'} → ${cmd.plantingDate}.`
        break
      }
      case 'cycle.estimate': {
        const c = await fieldCycle(db,p,cmd.cycleId,true)
        if (c.completedDate) return conflict('Estimated harvest cannot change after actual completion.')
        const reason = cmd.reason.trim()
        if (!reason || reason.length > 500) return invalid('Enter the reason for changing the harvest estimate.')
        if (c.targetDate === cmd.targetDate) return invalid('Choose a different estimated harvest date.')
        validateNotBefore(cmd.targetDate,c.startDate,'Estimated harvest cannot be before the cycle record starts.')
        validateExpectedDuration(cmd.targetDate,c.plantingDate)
        id = await rowId(db,'UPDATE cycles SET target_date=$3 WHERE org_id=$1 AND id=$2 RETURNING id',[p.orgId,c.id,cmd.targetDate])
        await db.query(`INSERT INTO cycle_estimate_revisions(org_id,cycle_id,previous_date,new_date,reason,actor_id)
          VALUES($1,$2,$3,$4,$5,$6)`,[p.orgId,c.id,c.targetDate,cmd.targetDate,reason,p.id])
        detail = `Revised ${c.crop} estimated harvest: ${c.targetDate ?? 'not recorded'} → ${cmd.targetDate}.`
        break
      }
      case 'cycle.complete': {
        const c = await fieldCycle(db,p,cmd.cycleId,true)
        if (c.completedDate) return conflict('This cycle already has an actual completion date.')
        if (!c.plantingDate) return invalid('Record the actual planting date before completing this cycle.')
        validateNotBefore(cmd.completedDate,c.plantingDate,'Actual completion cannot be before actual planting.')
        await validateNotFuture(db,cmd.completedDate,'Actual completion cannot be in the future.')
        const laterObservation = await one(db,`SELECT 1 FROM cycle_observations
          WHERE org_id=$1 AND cycle_id=$2 AND observed_on>$3 LIMIT 1`,[p.orgId,c.id,cmd.completedDate])
        if (laterObservation) return invalid('Actual completion cannot predate a recorded crop observation.')
        const laterApplication = await one(db,`SELECT 1 FROM input_movements
          WHERE org_id=$1 AND plot_id=$2 AND cycle_id=$3 AND kind='applied' AND movement_date>$4 LIMIT 1`,
          [p.orgId,c.plotId,c.id,cmd.completedDate])
        if (laterApplication) return invalid('Actual completion cannot predate a recorded input application.')
        id = await rowId(db,`UPDATE cycles SET status='completed',completed_date=$3 WHERE org_id=$1 AND id=$2 RETURNING id`,
          [p.orgId,c.id,cmd.completedDate])
        detail = `Recorded ${c.crop} cycle completion on ${cmd.completedDate}.`
        break
      }
      case 'input.create': {
        const plot = await scopedPlot(db,p,cmd.plotId,true)
        const item = await one(db,`SELECT 1 FROM input_items WHERE org_id=$1 AND plot_id=$2 AND lower(name)=lower($3)`,
          [p.orgId,plot.id,cmd.name])
        if (item) return conflict('An input with that name already exists on this plot.')
        id = await rowId(db,`INSERT INTO input_items(org_id,plot_id,name,unit) VALUES($1,$2,$3,$4) RETURNING id`,
          [p.orgId,plot.id,cmd.name,cmd.unit])
        detail = `Added input ${cmd.name} to plot ${plot.code}.`
        break
      }
      case 'input.record': {
        // Serialize writes for a plot and recheck manager assignment after taking the lock.
        const plot = await scopedPlot(db,p,cmd.plotId,true)
        const item = await one<Pick<InputItem,'name'|'unit'>>(db,`SELECT name,unit FROM input_items
          WHERE org_id=$1 AND plot_id=$2 AND id=$3`,[p.orgId,plot.id,cmd.itemId])
        if (!item) return missing()
        await validateNotFuture(db,cmd.date,'An input record cannot have a future date.')
        if (cmd.cycleId) {
          const cycle = await one<Cycle>(db,`SELECT ${cycleColumns} FROM cycles c WHERE c.org_id=$1 AND c.plot_id=$2 AND c.id=$3`,
            [p.orgId,plot.id,cmd.cycleId])
          if (!cycle) return missing()
          validateNotBefore(cmd.date,cycle.startDate,'An input record cannot predate its selected crop cycle.')
          if (cmd.kind === 'applied' && cycle.completedDate && cmd.date > cycle.completedDate) {
            return invalid('An application date cannot be after the crop cycle was completed.')
          }
        }
        id = await rowId(db,`INSERT INTO input_movements(org_id,plot_id,item_id,cycle_id,kind,movement_date,quantity,notes,actor_id)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
          [p.orgId,plot.id,cmd.itemId,cmd.cycleId ?? null,cmd.kind,cmd.date,cmd.quantity,cmd.notes,p.id])
        if (cmd.kind === 'applied') {
          // Use exact numeric quantities; a backdated application must not make any day's closing balance negative.
          const shortage = await one(db,`SELECT 1 FROM (
            SELECT SUM(SUM(CASE WHEN kind='acquired' THEN quantity ELSE -quantity END))
              OVER (ORDER BY movement_date) AS stock
            FROM input_movements WHERE org_id=$1 AND plot_id=$2 AND item_id=$3 GROUP BY movement_date
          ) ledger WHERE stock<0 LIMIT 1`,[p.orgId,plot.id,cmd.itemId])
          if (shortage) return conflict('Not enough stock on the selected date or a later recorded date. Check the input history.')
        }
        detail = `${cmd.kind === 'acquired' ? 'Acquired' : 'Applied'} ${cmd.quantity} ${item.unit} of ${item.name} on plot ${plot.code}.`.slice(0,400)
        break
      }
      case 'task.create': {
        const plot = await scopedPlot(db,p,cmd.plotId,true)
        id = await rowId(db,'INSERT INTO tasks(org_id,plot_id,title,due_date) VALUES($1,$2,$3,$4) RETURNING id',
          [p.orgId,plot.id,cmd.title,cmd.dueDate])
        detail = `Added a field task on plot ${plot.code}.`
        break
      }
      case 'task.toggle': {
        role(p,'admin','manager')
        const t = await one<{plotId:string}>(db,'SELECT plot_id AS "plotId" FROM tasks WHERE org_id=$1 AND id=$2',[p.orgId,cmd.taskId])
        if (!t) return missing()
        const plot = await scopedPlot(db,p,t.plotId,true)
        id = await rowId(db,'UPDATE tasks SET complete=$3 WHERE org_id=$1 AND id=$2 RETURNING id',[p.orgId,cmd.taskId,cmd.complete])
        detail = `${cmd.complete ? 'Completed' : 'Reopened'} a field task on plot ${plot.code}.`
        break
      }
      case 'report.generate': {
        role(p,'admin')
        id = await makeReport(db,p,cmd)
        detail = 'Generated a customer-facing farm report.'
        break
      }
      case 'notification.read': {
        role(p,'customer')
        id = await rowId(db,`UPDATE notifications n SET read_at=COALESCE(n.read_at,now())
          WHERE n.org_id=$1 AND n.id=$2 AND n.customer_id=$3 AND ${noticeGrant} RETURNING id`,[p.orgId,cmd.notificationId,p.id])
        return {id}
      }
      case 'profile.update': {
        id = await rowId(db,'UPDATE users SET name=$3 WHERE org_id=$1 AND id=$2 RETURNING id',[p.orgId,p.id,cmd.name])
        detail = 'Updated own display name.'
        break
      }
      default: return invalid('That action is not available.')
    }
    await writeAudit(db,p,cmd.action,detail)
    return {id}
  })
}
