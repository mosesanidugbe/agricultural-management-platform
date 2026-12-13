import type { CSSProperties } from 'react'
import type { Cycle } from '@/lib/contracts'
import { productionTimeline,timelineDate } from '@/lib/production-timeline'
import { cropCycleStatus } from '@/lib/crop-cycle-status'
import { Pill } from './ui'

const dateLabel=(value:string|null)=>timelineDate(value)
const quantity=(value:number|null)=>value===null?'Not available':String(value)
export function CropCycleBadge({cycle,asOf}:{cycle:Cycle;asOf?:string}){
  const badge=cropCycleStatus(cycle,asOf)
  return <span className="crop-cycle-badge" data-testid="crop-cycle-badge"><Pill tone={badge.tone}>{badge.label}</Pill></span>
}
export function ProductionTimeline({cycle,compact=false,asOf}:{cycle:Cycle;compact?:boolean;asOf?:string}){
  const model=productionTimeline(cycle,asOf)
  const label='Expected growing period elapsed'
  return <section className={'production-timeline production-'+model.state+(compact?' production-compact':'')} aria-label={'Production timeline: '+cycle.crop}>
    <strong className="production-heading">Production timeline</strong>
    {model.percent!==null&&<>
      <div className="production-progress-label"><span>{label}{model.state==='completed'?' at completion':''}</span><strong>{model.percent}%</strong></div>
      <progress className="sr-only" value={model.percent} max={100} aria-label={label}/>
      <div className="motion-progress" aria-hidden="true">
        <span style={{'--progress-fraction': model.percent/100} as CSSProperties}/>
      </div>
    </>}
    <dl className="production-facts">
      <div><dt>Actual planting date</dt><dd>{dateLabel(cycle.plantingDate)}</dd></div>
      <div><dt>Estimated harvest date</dt><dd>{dateLabel(cycle.targetDate)}</dd></div>
      {model.state==='completed'?
        <><div><dt>Actual completion date</dt><dd>{dateLabel(cycle.completedDate)}</dd></div>
          <div><dt>Actual growing duration</dt><dd>{model.actualDays===null?'Not available':model.actualDays+(model.actualDays===1?' day':' days')}</dd></div></>:
        model.percent!==null&&<><div><dt>Days elapsed</dt><dd>{quantity(model.elapsedDays)}</dd></div>
          <div><dt>Total expected growing days</dt><dd>{quantity(model.expectedDays)}</dd></div>
          <div><dt>Estimated days remaining</dt><dd>{quantity(model.remainingDays)}</dd></div></>
      }
      {model.state==='completed'&&model.expectedDays!==null&&<div><dt>Total expected growing days</dt><dd>{model.expectedDays}</dd></div>}
    </dl>
    <p className="production-note">{model.message} {model.percent!==null&&model.state!=='upcoming'&&'This measures time, not crop maturity.'}</p>
  </section>
}
