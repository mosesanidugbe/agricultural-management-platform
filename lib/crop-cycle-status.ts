import { productionTimeline, type TimelineCycle } from './production-timeline'

type DisplayCycle = Omit<TimelineCycle, 'status'> & { status: TimelineCycle['status'] | 'cancelled' }
type Badge = {
  label: 'Upcoming' | 'Within estimated window' | 'Overdue' | 'Active' | 'Completed' | 'Cancelled' | 'Dates needed'
  tone: 'green' | 'amber' | 'neutral' | 'danger'
}

/** Presentation only. Lifecycle, dates, and timeline calculation remain separate. */
export function cropCycleStatus(cycle: DisplayCycle, asOf?: string): Badge {
  const { status } = cycle
  if (status === 'completed') return { label: 'Completed', tone: 'neutral' }
  if (status === 'cancelled') return { label: 'Cancelled', tone: 'neutral' }

  const { state } = productionTimeline({ ...cycle, status }, asOf)
  if (state === 'upcoming') return { label: 'Upcoming', tone: 'amber' }
  if (status === 'active') {
    if (state === 'overdue') return { label: 'Overdue', tone: 'danger' }
    if (state === 'scheduled') return { label: 'Within estimated window', tone: 'green' }
    return { label: 'Active', tone: 'green' }
  }
  return { label: 'Dates needed', tone: 'neutral' }
}
