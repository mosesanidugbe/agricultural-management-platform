export type Role = 'admin' | 'manager' | 'customer'
export type Arrangement = 'OWN' | 'GROW' | 'OWN_GROW'
export type CycleStatus = 'planned' | 'active' | 'completed'
export type ActivityKind = 'planting' | 'irrigation' | 'fertilization' | 'harvest' | 'incident' | 'observation'
export type Branding = { name:string; descriptor:string; initials:string; accent:string; demoLabel:string }
export type Person = { id:string; name:string; email:string; role:Role; active:boolean }
export type Principal = Person & { orgId:string }
export type Farm = { id:string; name:string; location:string; description:string }
export type Plot = { id:string; farmId:string; code:string; name:string; areaHa:number; description:string }
export type Allocation = { id:string; customerId:string; plotId:string; kind:Arrangement; startDate:string; endDate:string|null }
export type Assignment = { managerId:string; plotId:string }
export type Cycle = { id:string; plotId:string; crop:string; variety:string; startDate:string; plantingDate:string|null; targetDate:string|null; completedDate:string|null; status:CycleStatus }
export type Activity = { id:string; cycleId:string; plotId:string; kind:ActivityKind; date:string; title:string; notes:string; customerVisible:boolean; harvestKg:number|null; photoId:string|null; actorName:string }
export const inputUnits = ['kg', 'g', 'L', 'mL', 'units', 'bags', 'packs'] as const
export type InputUnit = typeof inputUnits[number]
export type InputKind = 'acquired' | 'applied'
export type InputItem = { id:string; plotId:string; name:string; unit:InputUnit; onHand:number }
export type InputMovement = {
  id:string; itemId:string; plotId:string; cycleId:string|null; kind:InputKind; date:string;
  quantity:number; notes:string; actorName:string;
}
export type Task = { id:string; plotId:string; title:string; dueDate:string; complete:boolean }
export type Report = { id:string; customerId:string; plotId:string; title:string; generatedAt:string }
export type Notification = { id:string; title:string; detail:string; createdAt:string; read:boolean }
export type Audit = { id:string; action:string; detail:string; actorName:string; createdAt:string }
export const assessmentChoices = {
  overall: { not_assessed:'Not assessed', good:'Good', fair:'Fair', poor:'Poor' },
  pest: { not_assessed:'Not assessed', none_observed:'None observed', low:'Low', moderate:'Moderate', high:'High' },
  disease: { not_assessed:'Not assessed', none_observed:'No symptoms observed', suspected:'Symptoms observed' },
  soilMoisture: { not_assessed:'Not assessed', dry:'Dry', moist:'Moist', wet:'Wet', waterlogged:'Waterlogged' },
  weeds: { not_assessed:'Not assessed', none_observed:'None observed', low:'Low', moderate:'Moderate', high:'High' },
} as const
export type AssessmentField = keyof typeof assessmentChoices
export type Assessment = { [K in AssessmentField]: keyof typeof assessmentChoices[K] } & { recommendedActions:string }
export const assessmentFieldLabels:Record<AssessmentField,string>={overall:'Overall crop condition',pest:'Observed pest activity',disease:'Disease symptoms',soilMoisture:'Soil moisture condition',weeds:'Weed pressure'}
export const unassessed:Assessment={overall:'not_assessed',pest:'not_assessed',disease:'not_assessed',soilMoisture:'not_assessed',weeds:'not_assessed',recommendedActions:''}
type ObservationCommon={cycleId:string; observedOn:string; notes:string; customerVisible:boolean}
export type ObservationInput=ObservationCommon & ({kind:'stage'; stageKey:string} | {kind:'assessment'; assessment:Assessment})
export type Observation=ObservationCommon & {id:string; plotId:string; createdAt:string; actorName:string; photoId:string|null} & (
 {kind:'stage';stageKey:string;stageLabel:string;assessment:null} | {kind:'assessment';stageKey:null;stageLabel:null;assessment:Assessment}
)
export type ScheduleRevision={id:string;cycleId:string;plotId:string;previousDate:string|null;newDate:string;reason:string;actorName:string;createdAt:string}
export type Snapshot = { branding:Branding; me:Person; users:Person[]; farms:Farm[]; plots:Plot[]; allocations:Allocation[]; assignments:Assignment[]; cycles:Cycle[]; observations:Observation[]; revisions:ScheduleRevision[]; activities:Activity[]; inputItems:InputItem[]; inputMovements:InputMovement[]; tasks:Task[]; reports:Report[]; notifications:Notification[]; audit:Audit[] }
export type ActivityInput = { cycleId:string; kind:ActivityKind; date:string; title:string; notes:string; customerVisible:boolean; harvestKg?:number }
export type Command =
 | { action:'user.create'; name:string; email:string; role:'customer'|'manager'; password:string }
 | { action:'user.active'; userId:string; active:boolean }
 | { action:'farm.create'; name:string; location:string; description:string }
 | { action:'plot.create'; farmId:string; code:string; name:string; areaHa:number; description:string }
 | { action:'allocation.create'; customerId:string; plotId:string; kind:Arrangement; startDate:string }
 | { action:'allocation.end'; allocationId:string; endDate:string }
 | { action:'assignment.set'; managerId:string; plotId:string; assigned:boolean }
 | { action:'cycle.create'; plotId:string; crop:string; variety:string; startDate:string; plantingDate?:string; targetDate?:string }
 | { action:'cycle.planting'; cycleId:string; plantingDate:string }
 | { action:'cycle.estimate'; cycleId:string; targetDate:string; reason:string }
 | { action:'cycle.complete'; cycleId:string; completedDate:string }
 | { action:'input.create'; plotId:string; name:string; unit:InputUnit }
 | ({ action:'input.record'; plotId:string; itemId:string; date:string; quantity:number; notes:string } &
    ({kind:'acquired'; cycleId?:string} | {kind:'applied'; cycleId:string}))
 | { action:'task.create'; plotId:string; title:string; dueDate:string }
 | { action:'task.toggle'; taskId:string; complete:boolean }
 | { action:'report.generate'; customerId:string; plotId:string; title:string }
 | { action:'notification.read'; notificationId:string }
 | { action:'profile.update'; name:string }
export type ReportDocument = { report:Report; customerName:string; farmName:string; plotCode:string; plotName:string; areaHa:number; kind:Arrangement; cycles:Cycle[]; activities:Activity[]; observations?:Observation[] }
export const arrangements:Record<Arrangement,string>={OWN:'OWN', GROW:'GROW', OWN_GROW:'OWN + GROW'}
export const activityKinds:Record<ActivityKind,string>={planting:'Planting',irrigation:'Irrigation',fertilization:'Fertilization',harvest:'Harvest',incident:'Pest / disease incident',observation:'Field observation'}
export function assessmentLabel<K extends AssessmentField>(field:K,value:Assessment[K]):string{return (assessmentChoices[field] as Record<string,string>)[String(value)] ?? 'Not assessed'}
