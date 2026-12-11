import {test} from 'node:test'
import assert from 'node:assert/strict'
import { farmToday, productionTimeline, type TimelineCycle } from '../lib/production-timeline'
import { stagesForCrop } from '../lib/crop-stages'
import { commandSchema,observationSchema } from '../lib/validation'
import { unassessed } from '../lib/contracts'

const cycle:TimelineCycle={status:'active',startDate:'2026-01-01',plantingDate:'2026-01-10',targetDate:'2026-04-20',completedDate:null}
const id='179a3908-1cc5-4b3f-a715-7dfe5d198a26'

test('schedule uses actual planting, not the record start, and computes days and percentage',()=>{
  const t=productionTimeline(cycle,'2026-02-09')
  assert.equal(t.state,'scheduled')
  assert.deepEqual([t.percent,t.elapsedDays,t.expectedDays,t.remainingDays,t.overdueDays],[30,30,100,70,0])
})
test('planting day and a credible plan before planting start at 0%; unplanted plans do not fake an actual date',()=>{
  const before=productionTimeline(cycle,'2026-01-07')
  assert.deepEqual([before.state,before.percent,before.elapsedDays,before.expectedDays,before.remainingDays],['upcoming',0,0,100,100])
  const planned=productionTimeline({...cycle,status:'planned',plantingDate:null},'2026-01-07')
  assert.deepEqual([planned.state,planned.percent,planned.expectedDays,planned.remainingDays],['upcoming',0,null,null])
  const day=productionTimeline(cycle,'2026-01-10')
  assert.deepEqual([day.state,day.percent,day.elapsedDays],['scheduled',0,0])
})
test('due date is not overdue; late timelines cap the bar and report actual overdue days',()=>{
  const due=productionTimeline(cycle,'2026-04-20')
  assert.deepEqual([due.state,due.percent,due.overdueDays,due.remainingDays],['scheduled',100,0,0])
  const late=productionTimeline(cycle,'2026-04-25')
  assert.deepEqual([late.state,late.percent,late.elapsedDays,late.expectedDays,late.overdueDays,late.remainingDays],['overdue',100,105,100,5,0])
})
test('completion freezes elapsed date and actual duration; early closure does not claim 100% time elapsed',()=>{
  const early=productionTimeline({...cycle,status:'completed',completedDate:'2026-04-10'},'2026-05-15')
  assert.deepEqual([early.state,early.actualDays,early.percent,early.overdueDays,early.remainingDays],['completed',90,90,0,null])
  const done=productionTimeline({...cycle,status:'completed',targetDate:null,completedDate:'2026-04-24'},'2026-06-21')
  assert.deepEqual([done.state,done.actualDays,done.percent,done.overdueDays],['completed',104,null,0])
  const old=productionTimeline({...cycle,status:'completed'},'2026-05-30')
  assert.deepEqual([old.state,old.actualDays,old.percent,old.overdueDays],['completed',null,null,0])
})
test('missing, invalid or conflicting dates do not display a fabricated percentage',()=>{
  const examples=[{plantingDate:null},{targetDate:null},{targetDate:'2026-01-10'},{targetDate:'2026-01-09'},{targetDate:'2026-02-30'},{plantingDate:'bad-date'}]
  for(const sample of examples){
    const t=productionTimeline({...cycle,...sample},'2026-06-01')
    assert.equal(t.state,'unavailable');assert.equal(t.percent,null)
  }
  assert.equal(productionTimeline(cycle,'invalid').percent,null)
})
test('calendar arithmetic crosses leap day; local midnight follows Africa/Lagos',()=>{
  const t=productionTimeline({...cycle,plantingDate:'2028-02-28',targetDate:'2028-03-02'},'2028-03-01')
  assert.deepEqual([t.elapsedDays,t.expectedDays,t.remainingDays],[2,3,1])
  assert.equal(farmToday(new Date('2026-12-11T23:50:00Z')),'2026-12-12')
})
test('stage templates are crop-specific and fall back safely; assessed values are qualitative',()=>{
  assert.deepEqual(stagesForCrop('Maize').map(x=>x.label),['Land preparation','Planting','Germination','Vegetative growth','Tasseling and silking','Grain filling','Maturity','Harvesting'])
  assert(stagesForCrop('Tomato').some(x=>x.key==='fruit-set'))
  assert(!stagesForCrop('Maize').some(x=>x.key==='fruit-set'))
  assert(stagesForCrop('Cassava').some(x=>x.key==='root-bulking'))
  assert(stagesForCrop('Unlisted crop').length>0)
  const assessment={kind:'assessment',cycleId:id,observedOn:'2026-08-10',customerVisible:false,notes:'Visual visit only',assessment:unassessed}
  assert(observationSchema.safeParse(assessment).success)
  assert(!observationSchema.safeParse({...assessment,assessment:{...unassessed,soilMoisture:12}}).success)
})
test('old manually maintained percentages and impossible or unjustified updates are rejected by API validation',()=>{
  const create={action:'cycle.create',plotId:id,crop:'Maize',variety:'',startDate:'2026-01-01',plantingDate:'2026-01-10',targetDate:'2026-04-20'}
  assert(commandSchema.safeParse(create).success)
  assert(!commandSchema.safeParse({...create,targetDate:'2026-01-10'}).success)
  assert(!commandSchema.safeParse({...create,plantingDate:'2026-02-30'}).success)
  assert(!commandSchema.safeParse({...create,progress:65}).success)
  assert(!commandSchema.safeParse({action:'cycle.update',cycleId:id,stage:'Flowering',progress:65,status:'active'}).success)
  assert(!commandSchema.safeParse({action:'cycle.estimate',cycleId:id,targetDate:'2026-07-10',reason:'  '}).success)
})
