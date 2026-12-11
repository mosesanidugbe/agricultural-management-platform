export type Role = 'admin' | 'manager' | 'customer'
export type Arrangement = 'OWN' | 'GROW' | 'OWN_GROW'
export type CycleStatus = 'planned' | 'active' | 'completed'
export type ActivityKind = 'planting' | 'irrigation' | 'fertilization' | 'harvest' | 'incident' | 'observation'
export type Stage = 'Preparation' | 'Planting' | 'Establishment' | 'Vegetative' | 'Flowering' | 'Fruiting' | 'Harvest'
export type Branding = { name:string; descriptor:string; initials:string; accent:string; demoLabel:string }
export type Person = { id:string; name:string; email:string; role:Role; active:boolean }
export type Principal = Person & { orgId:string }
export type Farm = { id:string; name:string; location:string; description:string }
export type Plot = { id:string; farmId:string; code:string; name:string; areaHa:number; description:string }
export type Allocation = { id:string; customerId:string; plotId:string; kind:Arrangement; startDate:string; endDate:string|null }
export type Assignment = { managerId:string; plotId:string }
export type Cycle = { id:string; plotId:string; crop:string; variety:string; startDate:string; targetDate:string|null; stage:Stage; progress:number; status:CycleStatus }
export type Activity = { id:string; cycleId:string; plotId:string; kind:ActivityKind; date:string; title:string; notes:string; customerVisible:boolean; harvestKg:number|null; photoId:string|null; actorName:string }
export type Expense = { id:string; cycleId:string; plotId:string; date:string; label:string; category:string; amountNgn:number }
export type Task = { id:string; plotId:string; title:string; dueDate:string; complete:boolean }
export type Report = { id:string; customerId:string; plotId:string; title:string; generatedAt:string }
export type Notification = { id:string; title:string; detail:string; createdAt:string; read:boolean }
export type Audit = { id:string; action:string; detail:string; actorName:string; createdAt:string }
export type Snapshot = { branding:Branding; me:Person; users:Person[]; farms:Farm[]; plots:Plot[]; allocations:Allocation[]; assignments:Assignment[]; cycles:Cycle[]; activities:Activity[]; expenses:Expense[]; tasks:Task[]; reports:Report[]; notifications:Notification[]; audit:Audit[] }
export type ActivityInput = { cycleId:string; kind:ActivityKind; date:string; title:string; notes:string; customerVisible:boolean; harvestKg?:number }
export type Command =
 | { action:'user.create'; name:string; email:string; role:'customer'|'manager'; password:string }
 | { action:'user.active'; userId:string; active:boolean }
 | { action:'farm.create'; name:string; location:string; description:string }
 | { action:'plot.create'; farmId:string; code:string; name:string; areaHa:number; description:string }
 | { action:'allocation.create'; customerId:string; plotId:string; kind:Arrangement; startDate:string }
 | { action:'allocation.end'; allocationId:string; endDate:string }
 | { action:'assignment.set'; managerId:string; plotId:string; assigned:boolean }
 | { action:'cycle.create'; plotId:string; crop:string; variety:string; startDate:string; targetDate?:string; stage:Stage }
 | { action:'cycle.update'; cycleId:string; stage:Stage; progress:number; status:CycleStatus }
 | { action:'expense.add'; cycleId:string; date:string; label:string; category:string; amountNgn:number }
 | { action:'task.create'; plotId:string; title:string; dueDate:string }
 | { action:'task.toggle'; taskId:string; complete:boolean }
 | { action:'report.generate'; customerId:string; plotId:string; title:string }
 | { action:'notification.read'; notificationId:string }
 | { action:'profile.update'; name:string }
export type ReportDocument = { report:Report; customerName:string; farmName:string; plotCode:string; plotName:string; areaHa:number; kind:Arrangement; cycles:Cycle[]; activities:Activity[] }
export const arrangements:Record<Arrangement,string>={OWN:'OWN', GROW:'GROW', OWN_GROW:'OWN + GROW'}
export const activityKinds:Record<ActivityKind,string>={planting:'Planting',irrigation:'Irrigation',fertilization:'Fertilization',harvest:'Harvest',incident:'Pest / disease incident',observation:'Field observation'}
export const stages:Stage[]=['Preparation','Planting','Establishment','Vegetative','Flowering','Fruiting','Harvest']
