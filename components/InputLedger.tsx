import type { Snapshot } from '../lib/contracts'
import { Empty } from './ui'
import './inputs.css'

const count = new Intl.NumberFormat('en-NG', { maximumFractionDigits: 3 })
const date = new Intl.DateTimeFormat('en-NG', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })

export function InputLedger({ data, plotIds }: { data: Snapshot; plotIds?: ReadonlySet<string> }) {
  const inventory = data.inputItems.filter(item => !plotIds || plotIds.has(item.plotId))
  if (!inventory.length) return <Empty title="No inputs recorded" description="Add an input to a plot, then log what was received or applied." />

  const items = new Map(inventory.map(item => [item.id, item]))
  const plots = new Map(data.plots.map(plot => [plot.id, plot.code]))
  const cycles = new Map(data.cycles.map(cycle => [cycle.id, cycle.crop]))
  const movements = data.inputMovements.filter(movement => items.has(movement.itemId))
  return <div className="input-ledger">
    <h3>On hand by plot</h3>
    <ul className="input-rows" aria-label="Input inventory">
      {inventory.map(item => <li key={item.id}>
        <div><strong>{item.name}</strong><small>{plots.get(item.plotId)}</small></div>
        <b>{count.format(item.onHand)} {item.unit}</b>
      </li>)}
    </ul>
    <details open>
      <summary>Acquisition &amp; application history <span>{movements.length}</span></summary>
      {movements.length ? <ul className="input-rows" aria-label="Input history">
        {movements.map(record => {
          const item = items.get(record.itemId)!
          const detail = [plots.get(record.plotId), record.cycleId && cycles.get(record.cycleId), date.format(new Date(record.date)), record.actorName].filter(Boolean).join(' · ')
          return <li key={record.id}>
            <div><strong>{record.kind === 'acquired' ? 'Acquired' : 'Applied'} · {item.name}</strong><small>{detail}</small>
              {record.notes && <small>{record.notes}</small>}
            </div>
            <b>{record.kind === 'acquired' ? '+' : '−'}{count.format(record.quantity)} {item.unit}</b>
          </li>
        })}
      </ul> : <p>No acquisitions or applications recorded yet.</p>}
    </details>
  </div>
}
