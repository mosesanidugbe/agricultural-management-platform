import { z } from 'zod'
import { activityKinds, assessmentChoices, inputUnits, type AssessmentField } from './contracts'
export const id=z.uuid()
const text=(max:number)=>z.string().trim().min(1,'Enter a value.').max(max)
const optionalText=(max:number)=>z.string().trim().max(max)
const date=z.iso.date().refine(value=>value>='2000-01-01'&&value<='2100-12-31','Enter a date from 2000 through 2100.')
const email=z.email().max(254)
const inputMovement={action:z.literal('input.record'),plotId:id,itemId:id,date,notes:optionalText(500),
  quantity:z.number().min(.001).max(1_000_000).refine(n=>/^\d+(?:\.\d{1,3})?$/.test(String(n)),'Use up to three decimal places.') }
const inputRecord=z.discriminatedUnion('kind',[
  z.object({...inputMovement,kind:z.literal('acquired'),cycleId:id.optional()}).strict(),
  z.object({...inputMovement,kind:z.literal('applied'),cycleId:id}).strict(),
])
export const loginSchema=z.object({email,password:z.string().min(1).max(128)}).strict()
export const commandSchema=z.discriminatedUnion('action',[
  z.object({action:z.literal('user.create'),name:text(120),email,role:z.enum(['customer','manager']),password:z.string().min(12,'Use at least 12 characters.').max(128)}).strict(),
  z.object({action:z.literal('user.active'),userId:id,active:z.boolean()}).strict(),
  z.object({action:z.literal('farm.create'),name:text(120),location:text(160),description:optionalText(1200)}).strict(),
  z.object({action:z.literal('plot.create'),farmId:id,code:text(48),name:text(120),areaHa:z.number().min(.001).max(1_000_000),description:optionalText(1200)}).strict(),
  z.object({action:z.literal('allocation.create'),customerId:id,plotId:id,kind:z.enum(['OWN','GROW','OWN_GROW']),startDate:date}).strict(),
  z.object({action:z.literal('allocation.end'),allocationId:id,endDate:date}).strict(),
  z.object({action:z.literal('assignment.set'),managerId:id,plotId:id,assigned:z.boolean()}).strict(),
  z.object({action:z.literal('cycle.create'),plotId:id,crop:text(120),variety:optionalText(120),startDate:date,plantingDate:date.optional(),targetDate:date.optional()}).strict()
    .refine(d=>!d.plantingDate||!d.targetDate||d.targetDate>d.plantingDate,{path:['targetDate'],message:'The harvest estimate must be after actual planting.'}),
  z.object({action:z.literal('cycle.planting'),cycleId:id,plantingDate:date}).strict(),
  z.object({action:z.literal('cycle.estimate'),cycleId:id,targetDate:date,reason:text(500)}).strict(),
  z.object({action:z.literal('cycle.complete'),cycleId:id,completedDate:date}).strict(),
  z.object({action:z.literal('input.create'),plotId:id,name:text(120),unit:z.enum(inputUnits)}).strict(),
  inputRecord,
  z.object({action:z.literal('task.create'),plotId:id,title:text(160),dueDate:date}).strict(),
  z.object({action:z.literal('task.toggle'),taskId:id,complete:z.boolean()}).strict(),
  z.object({action:z.literal('report.generate'),customerId:id,plotId:id,title:text(160)}).strict(),
  z.object({action:z.literal('notification.read'),notificationId:id}).strict(),
  z.object({action:z.literal('profile.update'),name:text(120)}).strict(),
])
export const activitySchema=z.object({cycleId:id,kind:z.enum(Object.keys(activityKinds) as (keyof typeof activityKinds)[]),date,
  title:text(160),notes:optionalText(2400),customerVisible:z.boolean(),harvestKg:z.number().min(.001).max(100_000_000).optional(),
}).strict().superRefine((input,ctx)=>{
  if((input.kind==='harvest') !== (input.harvestKg!==undefined))ctx.addIssue({code:'custom',path:['harvestKg'],message:'Enter a positive harvest weight for harvest records only.'})
})

const conditions=<K extends AssessmentField>(field:K)=>z.enum(Object.keys(assessmentChoices[field]) as Extract<keyof typeof assessmentChoices[K],string>[])
const assessmentSchema=z.object({overall:conditions('overall'),pest:conditions('pest'),disease:conditions('disease'),soilMoisture:conditions('soilMoisture'),weeds:conditions('weeds'),recommendedActions:optionalText(1600)}).strict()
const observationFields={cycleId:id,observedOn:date,notes:optionalText(2400),customerVisible:z.boolean()}
export const observationSchema=z.discriminatedUnion('kind',[
  z.object({...observationFields,kind:z.literal('stage'),stageKey:z.string().regex(/^[a-z0-9-]{1,80}$/)}).strict(),
  z.object({...observationFields,kind:z.literal('assessment'),assessment:assessmentSchema}).strict(),
])
