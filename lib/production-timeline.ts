import type {Cycle} from './contracts'

export const farmTimeZone='Africa/Lagos'
const calendar=new Intl.DateTimeFormat('en-CA',{timeZone:farmTimeZone,year:'numeric',month:'2-digit',day:'2-digit'})
const displayDate=new Intl.DateTimeFormat('en-GB',{timeZone:'UTC',year:'numeric',month:'short',day:'numeric'})
const dayMs=86_400_000

/** Farm calendar days, not the device's timezone or partial 24-hour periods. */
export function farmToday(asOf=new Date()):string {
  const records=Object.fromEntries(calendar.formatToParts(asOf).map(x=>[x.type,x.value]))
  return records.year+'-'+records.month+'-'+records.day
}
function day(value:string|null|undefined):number|null {
  if(!value||!/^\d{4}-\d{2}-\d{2}$/.test(value))return null
  const stamp=Date.parse(value+'T00:00:00.000Z')
  if(!Number.isFinite(stamp)||new Date(stamp).toISOString().slice(0,10)!==value)return null
  return stamp/dayMs
}
export function timelineDate(value:string|null|undefined):string {
  const parsed=day(value)
  return parsed===null?'Not recorded':displayDate.format(new Date(parsed*dayMs))
}
export type TimelineCycle=Pick<Cycle,'startDate'|'plantingDate'|'targetDate'|'completedDate'|'status'>
export type Timeline = {
  state:'upcoming'|'scheduled'|'overdue'|'completed'|'unavailable'
  percent:number|null
  elapsedDays:number|null
  expectedDays:number|null
  remainingDays:number|null
  overdueDays:number
  actualDays:number|null
  message:string
}
const unit=(n:number)=>n===1?'day':'days'

export function productionTimeline(cycle:TimelineCycle,asOf=farmToday()):Timeline {
  const planting=day(cycle.plantingDate), target=day(cycle.targetDate), today=day(asOf), done=day(cycle.completedDate)
  const expected=planting!==null&&target!==null&&target>planting ? target-planting : null
  const base:Timeline={state:'unavailable',percent:null,elapsedDays:null,expectedDays:expected,remainingDays:null,overdueDays:0,actualDays:null,message:'Record the actual planting date and estimated harvest date to calculate a timeline.'}
  if(today===null)return {...base,message:'The reference date is not valid.'}
  const pct=(elapsed:number,total:number)=>Math.min(100,Math.max(0,Math.floor(elapsed/total*100)))
  if(cycle.status==='completed'){
    if(done===null||planting===null||done<planting||done>today){
      return {...base,state:'completed',message:'Confirm the actual planting and completion dates to show the completed duration.'}
    }
    const actual=done-planting
    return {...base,state:'completed',actualDays:actual,elapsedDays:actual,percent:expected===null?null:pct(actual,expected),
      message:'Completed in '+actual+' '+unit(actual)+'.'}
  }
  if(planting===null){
    if(cycle.status==='planned'&&!cycle.plantingDate&&target!==null) {
      const scheduled=day(cycle.startDate)
      if(scheduled!==null&&target>scheduled){
        return {...base,state:'upcoming',percent:0,elapsedDays:0,message:'Not planted yet. Remaining days will be calculated once planting is recorded.'}
      }
    }
    return base
  }
  if(expected===null){
    return {...base,message:target===null?'Record an estimated harvest date to calculate a timeline.':'The estimated harvest date must be after the actual planting date.'}
  }
  if(today<planting)return {...base,state:'upcoming',percent:0,elapsedDays:0,remainingDays:expected,message:'Upcoming. Planting has not started.'}
  const elapsedDays=today-planting,remainingDays=Math.max(0,expected-elapsedDays),overdueDays=Math.max(0,elapsedDays-expected)
  return {...base,state:overdueDays?'overdue':'scheduled',percent:pct(elapsedDays,expected),elapsedDays,remainingDays,overdueDays,
    message:overdueDays?'Estimated harvest date passed '+overdueDays+' '+unit(overdueDays)+' ago.':remainingDays===0?'Estimated harvest date is today.':'Elapsed time against the current estimate.'}
}
