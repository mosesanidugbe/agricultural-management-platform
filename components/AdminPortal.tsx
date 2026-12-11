'use client'

import { useState, type FormEvent, type ReactNode } from 'react'
import {
  Activity as ActivityIcon, ArrowDownToLine, ArrowRight, CalendarDays, Camera, Check, CircleDollarSign,
  ClipboardList, FileText, Grid2X2, Layers, MapPin, Plus, RefreshCw, ShieldCheck, Sprout, UserRoundPlus, Users, Wheat, X,
} from 'lucide-react'
import {
  activityKinds, arrangements, assessmentFieldLabels, assessmentLabel, type Activity, type Allocation,
  type Arrangement, type Assessment, type AssessmentField, type Command, type Cycle, type Observation,
  type ScheduleRevision, type Snapshot,
} from '../lib/contracts'
import { productionTimeline } from '../lib/production-timeline'
import { ProductionTimeline } from './ProductionTimeline'
import { Empty, Feedback, Metric, PageHead, Pill, PortalShell, SectionHead, usePortal } from './ui'
import './admin.css'

const nav = [
  { id: 'overview', label: 'Overview', icon: Grid2X2 },
  { id: 'customers', label: 'Customers', icon: Users },
  { id: 'land', label: 'Land & plots', icon: MapPin },
  { id: 'team', label: 'Field team', icon: ShieldCheck },
  { id: 'operations', label: 'Operations', icon: Sprout },
  { id: 'reports', label: 'Reports', icon: FileText },
  { id: 'audit', label: 'Audit log', icon: ClipboardList },
]

type Send = (command: Command, success?: string) => Promise<boolean>
type PanelProps = { data: Snapshot; send: Send; busy: boolean }
const shortDate = new Intl.DateTimeFormat('en-NG', { timeZone: 'UTC', day: 'numeric', month: 'short' })
const prettyDate = new Intl.DateTimeFormat('en-NG', { timeZone: 'Africa/Lagos', day: 'numeric', month: 'short', year: 'numeric' })
const dateTime = new Intl.DateTimeFormat('en-NG', { timeZone: 'Africa/Lagos', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
const numbers = new Intl.NumberFormat('en-NG', { maximumFractionDigits: 2 })
const currency = new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', maximumFractionDigits: 0 })
const getText = (f: FormData, key: string) => String(f.get(key) ?? '').trim()
// Date-only authorization uses the PostgreSQL transaction's UTC calendar.
const today = () => new Date().toISOString().slice(0, 10)
const humanDate = (d: string) => d ? prettyDate.format(new Date(d)) : 'Not set'
const initials = (s: string) => s.trim().split(/\s+/).slice(0, 2).map(a => a[0]?.toUpperCase() ?? '').join('')
const activeAllocations = (data: Snapshot, day = today()) => data.allocations.filter(a => a.startDate <= day && (!a.endDate || a.endDate > day))
const newest = <T extends {date:string}>(items: T[]) => [...items].sort((a, b) => b.date.localeCompare(a.date))
const planDescription:Record<Arrangement,string> = {
  OWN: 'Land allocation only',
  GROW: 'Managed production access',
  OWN_GROW: 'Land and managed production',
}

function useSubmit(send: Send, close: () => void) {
  return async (e: FormEvent<HTMLFormElement>, command: (data: FormData) => Command, success: string) => {
    e.preventDefault()
    const ok = await send(command(new FormData(e.currentTarget)), success)
    if (ok) close()
  }
}

function Editor({ title, description, onClose, children }: { title: string; description?: string; onClose: () => void; children: ReactNode }) {
  return (
    <section className="admin-editor panel" aria-label={title}>
      <SectionHead title={title} description={description} action={<button className="admin-icon" type="button" aria-label={'Close ' + title.toLowerCase()} onClick={onClose}><X size={19} /></button>} />
      {children}
    </section>
  )
}

function Actions({ busy, onCancel, label }: { busy: boolean; onCancel: () => void; label: string }) {
  return (
    <div className="admin-actions">
      <button className="btn btn-secondary" type="button" onClick={onCancel}>Cancel</button>
      <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? 'Saving…' : label}</button>
    </div>
  )
}

function LastSevenDays({ all }: { all: Pick<Activity,'date'|'customerVisible'>[] }) {
  const anchor = new Date(newest(all)[0]?.date ?? today())
  const max = 7
  const days = Array.from({ length: max }, (_, i) => {
    const day = new Date(anchor.valueOf())
    day.setUTCDate(day.getUTCDate() - (max - 1 - i))
    const iso = day.toISOString().slice(0, 10)
    const logs = all.filter(a => a.date === iso)
    return { day, count: logs.length, shared: logs.filter(a => a.customerVisible).length }
  })
  const ceiling = Math.max(3, ...days.map(d => d.count))
  const total = days.reduce((sum, d) => sum + d.count, 0)
  return (
    <section className="panel admin-chart">
      <SectionHead title="Field activity" description="Work logs and observations · 7 days ending at the latest update" />
      <div className="admin-chart-meta"><strong>{total}</strong><span>{total === 1 ? 'entry recorded' : 'entries recorded'}</span></div>
      <div className="admin-chart-bars" role="list" aria-label="Daily field activity">
        {days.map(({ day, count, shared }) => (
          <div className="admin-chart-col" key={day.toISOString()} role="listitem">
            <div className="admin-chart-track" aria-hidden="true">
              <div className="admin-chart-fill" style={{ height: Math.max(4, count / ceiling * 100) + '%' }} data-empty={!count}>
                {shared > 0 && <div className="admin-chart-shared" style={{ height: shared / count * 100 + '%' }} />}
                {count > 0 && <b>{count}</b>}
              </div>
            </div>
            <time dateTime={day.toISOString().slice(0, 10)}>{shortDate.format(day)}</time>
            <span className="admin-sr">: {count} logged, {shared} shared with customers</span>
          </div>
        ))}
      </div>
      <div className="admin-chart-key"><span><i /> Internal entries</span><span><i /> Customer-visible</span></div>
    </section>
  )
}

function PlanBreakdown({ allocations }: { allocations: Allocation[] }) {
  return (
    <section className="panel admin-plans">
      <SectionHead title="Allocation mix" description="Current arrangements across the estate" />
      <div className="admin-plan-total"><strong>{allocations.length}</strong><span>{allocations.length === 1 ? 'active allocation' : 'active allocations'}</span></div>
      {(Object.keys(arrangements) as Arrangement[]).map(key => {
        const count = allocations.filter(a => a.kind === key).length
        return (
          <div className="admin-plan-row" key={key}>
            <div><strong>{arrangements[key]}</strong><small>{planDescription[key]}</small></div>
            <div><span className="admin-plan-track" aria-hidden="true"><span data-plan={key} style={{ width: (allocations.length ? count / allocations.length * 100 : 0) + '%' }} /></span><b aria-label={count + ' ' + arrangements[key] + ' allocations'}>{count}</b></div>
          </div>
        )
      })}
    </section>
  )
}

function ActivityRows({ data, limit }: { data: Snapshot; limit?: number }) {
  const rows = newest(data.activities).slice(0, limit)
  const plots = new Map(data.plots.map(p => [p.id, p]))
  const cycles = new Map(data.cycles.map(c => [c.id, c]))
  if (!rows.length) return <Empty title="No field entries yet" description="Activity appears here when the field team records work on an assigned plot." />
  return (
    <ul className="admin-feed">
      {rows.map(a => (
        <li key={a.id}>
          <span className="admin-feed-icon" data-kind={a.kind}>{a.photoId ? <Camera size={19} /> : a.kind === 'harvest' ? <Wheat size={19} /> : <ActivityIcon size={19} />}</span>
          <div className="admin-feed-copy">
            <strong>{a.title}</strong>
            <span>{plots.get(a.plotId)?.code ?? 'Plot'} · {cycles.get(a.cycleId)?.crop ?? 'Cycle'} · {activityKinds[a.kind]}</span>
            {!limit && a.notes && <p>{a.notes}</p>}
            {!limit && a.photoId && <a className="admin-text-action" href={'/api/photos/' + a.photoId} target="_blank" rel="noreferrer"><Camera size={15} /> View photo</a>}
          </div>
          <div className="admin-feed-label">
            <time dateTime={a.date}>{humanDate(a.date)}</time>
            <Pill tone={a.customerVisible ? 'green' : 'neutral'}>{a.customerVisible ? 'Shared' : 'Internal'}</Pill>
          </div>
        </li>
      ))}
    </ul>
  )
}

function IntroArt() {
  return (
    <svg className="admin-intro-art" viewBox="0 0 466 190" fill="none" aria-hidden="true" preserveAspectRatio="xMaxYMid slice">
      <defs>
        <pattern id="estate-grid" width="32" height="32" patternUnits="userSpaceOnUse"><path d="M0 32V0H32" stroke="#A0BF90" opacity=".09" /></pattern>
        <linearGradient id="estate-land" x1="160" y1="129" x2="449" y2="92" gradientUnits="userSpaceOnUse"><stop stopColor="#25493A" stopOpacity="0"/><stop offset="1" stopColor="#719D68" stopOpacity=".55"/></linearGradient>
      </defs>
      <path fill="url(#estate-grid)" d="M0 0h466v190H0z"/>
      <circle cx="374" cy="59" r="34" fill="#F1C87C" opacity=".85"/>
      <circle cx="374" cy="59" r="50" stroke="#F1C87C" strokeDasharray="2 5" opacity=".7"/>
      <path d="M100 132c61-57 112-68 160-45 36 18 72 21 113-4 34-20 64-23 93-11v118H100z" fill="url(#estate-land)"/>
      <path d="M100 132c61-57 112-68 160-45 36 18 72 21 113-4 34-20 64-23 93-11" stroke="#A9C592" strokeOpacity=".7" />
      <path d="M132 149c57-43 102-62 151-34 34 20 68 21 105 0 29-17 52-20 78-11M116 167c65-38 116-56 167-25 35 21 69 18 103-1 30-16 54-20 80-12M103 186c80-31 134-49 181-18 35 22 70 14 108-4 23-11 48-16 74-12" stroke="#C7D9A1" strokeOpacity=".62" />
      <path d="M312 139v-28m0 18c-8 0-13-5-14-12 8 0 14 5 14 12zm0-6c7 0 12-5 13-11-6 0-12 4-13 11zM421 165v-32m0 20c-8 0-13-5-14-12 8 0 14 5 14 12zm0-6c7 0 12-5 13-11-6 0-12 4-13 11z" stroke="#C4DA9B" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  )
}

function Overview({ data, go }: { data: Snapshot; go: (s: string) => void }) {
  const allocations = activeAllocations(data)
  const active = data.cycles.filter(c => c.status === 'active')
  const overdue = data.cycles.filter(c => productionTimeline(c).state === 'overdue').length
  const harvest = data.activities.reduce((sum, a) => sum + (a.harvestKg ?? 0), 0)
  return (
    <>
      <PageHead eyebrow="Administration · Estate ledger" title="Estate overview" description={'Welcome back, ' + data.me.name.split(' ')[0] + '. Here’s what’s happening across your farms.'} action={<button className="btn btn-primary" onClick={() => go('reports')}><FileText size={17} /> Open reports</button>} />
      <section className="admin-intro" aria-label="Farm operations workspace">
        <IntroArt />
        <div className="admin-intro-copy">
          <span className="admin-intro-kicker"><span /> Operations brief</span>
          <h2>From the field to the record.</h2>
          <p>Manage land, coordinate fieldwork, and give customers a clear view of their plots.</p>
          <button className="admin-intro-link" onClick={() => go('operations')}>Review field operations <ArrowRight size={16} /></button>
        </div>
      </section>
      <div className="metric-grid admin-metrics">
        <Metric label="Plots on record" value={numbers.format(data.plots.length)} detail={numbers.format(data.farms.length) + (data.farms.length === 1 ? ' farm · ' : ' farms · ') + numbers.format(data.plots.reduce((sum, p) => sum + p.areaHa, 0)) + ' ha'} icon={MapPin} />
        <Metric label="Active allocations" value={numbers.format(allocations.length)} detail={numbers.format(data.users.filter(u => u.role === 'customer' && u.active).length) + ' active customer accounts'} icon={Users} />
        <Metric label="Active crop cycles" value={numbers.format(active.length)} detail={overdue ? numbers.format(overdue) + ' past estimated harvest' : 'No cycles past estimated harvest'} icon={Sprout} />
        <Metric label="Harvest recorded" value={numbers.format(harvest) + ' kg'} detail="Across all recorded cycles" icon={Wheat} />
      </div>
      <div className="admin-analytics">
        <LastSevenDays all={[...data.activities, ...data.observations.map(o => ({ date: o.observedOn, customerVisible: o.customerVisible }))]} />
        <PlanBreakdown allocations={allocations} />
      </div>
      <section className="panel">
        <SectionHead title="Latest from the field" description="Recent entries across the workspace" action={<button className="admin-text-action" onClick={() => go('operations')}>All operations <ArrowRight size={16} /></button>} />
        <ActivityRows data={data} limit={4} />
      </section>
    </>
  )
}

function People({ data, send, busy, role }: PanelProps & { role: 'customer' | 'manager' }) {
  const [editor, setEditor] = useState(false)
  const [query, setQuery] = useState('')
  const [remove, setRemove] = useState<string | null>(null)
  const [assign, setAssign] = useState(false)
  const close = () => setEditor(false)
  const noun = role === 'customer' ? 'customer' : 'manager'
  const submit = useSubmit(send, close)
  const submitAssignment = useSubmit(send, () => setAssign(false))
  const active = data.users.filter(u => u.role === role && u.active)
  const results = data.users.filter(u => u.role === role && (u.name + ' ' + u.email).toLowerCase().includes(query.trim().toLowerCase()))
  const plots = new Map(data.plots.map(p => [p.id, p]))
  const allocations = activeAllocations(data)
  return (
    <>
      <PageHead
        eyebrow={role === 'customer' ? 'Accounts · Customers' : 'Accounts · Field team'}
        title={role === 'customer' ? 'Customers' : 'Field team'}
        description={role === 'customer' ? 'Create customer access and review their estate arrangements.' : 'Manage field manager access and assign responsibility plot by plot.'}
        action={<button className="btn btn-primary" type="button" onClick={() => { setAssign(false); setEditor(true) }}><UserRoundPlus size={17} /> {role === 'customer' ? 'New customer' : 'New manager'}</button>}
      />
      {editor && (
        <Editor title={role === 'customer' ? 'New customer account' : 'New manager account'} description="Use a fictional name and email in this demo. Share temporary credentials privately." onClose={close}>
          <form onSubmit={e => void submit(e, f => ({ action: 'user.create', name: getText(f, 'name'), email: getText(f, 'email'), role, password: String(f.get('password') ?? '') }), role === 'customer' ? 'Customer created.' : 'Field manager created.')}>
            <div className="form-grid">
              <label className="field">Full name<input name="name" type="text" maxLength={120} placeholder="e.g. Amara Example" required autoComplete="off" /></label>
              <label className="field">Email address<input name="email" type="email" maxLength={254} placeholder="amara@example.test" required autoComplete="off" /></label>
              <label className="field">Temporary password<input name="password" type="password" minLength={12} maxLength={128} placeholder="At least 12 characters" autoComplete="new-password" required /></label>
            </div>
            <Actions busy={busy} onCancel={close} label={role === 'customer' ? 'Create customer' : 'Create manager'} />
          </form>
        </Editor>
      )}
      {role === 'manager' && assign && (
        <Editor title="Plot assignment" description="A field manager can record activity only on assigned plots." onClose={() => setAssign(false)}>
          <form onSubmit={e => void submitAssignment(e, f => ({ action: 'assignment.set', managerId: getText(f,'manager'), plotId: getText(f,'plot'), assigned: true }), 'Plot assigned to field manager.')}>
            <div className="form-grid">
              <label className="field">Manager<select aria-label="Manager" name="manager" required defaultValue=""><option value="" disabled>Choose a manager</option>{active.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
              <label className="field">Plot<select aria-label="Plot" name="plot" required defaultValue=""><option value="" disabled>Choose a plot</option>{data.plots.map(p => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></label>
            </div>
            <Actions busy={busy} onCancel={() => setAssign(false)} label="Save assignment" />
          </form>
        </Editor>
      )}
      <section className="panel">
        <SectionHead title={role === 'customer' ? 'Customer directory' : 'Manager directory'} description={active.length + ' active ' + (active.length === 1 ? noun : noun + 's')} action={role === 'manager' ? <button className="btn btn-secondary" type="button" onClick={() => { setEditor(false); setAssign(true) }} disabled={!active.length || !data.plots.length}><Plus size={16} /> Assign plot</button> : undefined} />
        <div className="admin-filter">
          <label className="field">Find {role === 'customer' ? 'customers' : 'managers'}<input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search by name or email" /></label>
        </div>
        {results.length ? (
          <ul className="admin-directory">
            {results.map(u => {
              const access = role === 'customer'
                ? allocations.filter(a => a.customerId === u.id).map(a => ({ plotId: a.plotId, detail: arrangements[a.kind] }))
                : data.assignments.filter(a => a.managerId === u.id).map(a => ({ plotId: a.plotId, detail: 'Assigned plot' }))
              return <li className="admin-person-row" key={u.id}>
                <div className="admin-person"><span className="admin-avatar">{initials(u.name)}</span><div><strong>{u.name}</strong><span>{u.email}</span></div></div>
                <div className="admin-person-access">{access.length
                  ? access.map(a => <div key={a.plotId} className="admin-access-chip" title={a.detail}>{plots.get(a.plotId)?.code ?? 'Plot'}{role === 'manager' && <button type="button" disabled={busy} aria-label={'Remove assignment for ' + u.name + ' on ' + (plots.get(a.plotId)?.code ?? 'plot')} onClick={() => void send({ action: 'assignment.set', managerId: u.id, plotId: a.plotId, assigned: false }, 'Plot assignment removed.')}><X size={13} /></button>}</div>)
                  : <span className="admin-muted">{role === 'customer' ? 'No allocation' : 'No plots assigned'}</span>}</div>
                <div className="admin-person-status"><Pill tone={u.active ? 'green' : 'neutral'}>{u.active ? 'Active' : 'Suspended'}</Pill></div>
                <div className="admin-person-action">
                  {remove === u.id ? <span className="admin-row-controls"><button type="button" className="admin-text-action" onClick={() => setRemove(null)}>Cancel</button><button className="btn btn-secondary admin-danger" type="button" disabled={busy} onClick={async () => { if (await send({ action: 'user.active', userId: u.id, active: false }, 'Access suspended.')) setRemove(null) }}>Confirm suspension</button></span>
                    : <button className="btn btn-secondary" type="button" disabled={busy} onClick={() => u.active ? setRemove(u.id) : void send({ action: 'user.active', userId: u.id, active: true }, 'Access restored.')}>{u.active ? 'Suspend' : 'Restore access'}</button>}
                </div>
              </li>
            })}
          </ul>
        ) : <Empty title={query ? 'No matching accounts' : 'No ' + noun + ' accounts'} description={query ? 'Try a different name or email.' : 'Create a fictional account to grant access to this workspace.'} />}
      </section>
      {role === 'manager' && <p className="admin-footnote"><ShieldCheck size={16} /> Roles have fixed permissions in this prototype. Managers can be assigned to multiple plots. Suspended accounts cannot sign in or use an existing session.</p>}
    </>
  )
}

function Land({ data, send, busy }: PanelProps) {
  const [editor, setEditor] = useState<'farm' | 'plot' | 'allocate' | 'end' | null>(null)
  const [allocationId, setAllocationId] = useState('')
  const [farmFilter, setFarmFilter] = useState('')
  const close = () => setEditor(null)
  const submit = useSubmit(send, close)
  const farms = new Map(data.farms.map(f => [f.id, f]))
  const people = new Map(data.users.map(u => [u.id, u]))
  const day = today()
  const assignments = data.allocations.filter(a => !a.endDate || a.endDate > day)
  const allocated = new Map(assignments.map(a => [a.plotId, a]))
  const available = data.plots.filter(p => !allocated.has(p.id))
  const customers = data.users.filter(u => u.role === 'customer' && u.active)
  const plots = farmFilter ? data.plots.filter(p => p.farmId === farmFilter) : data.plots
  const target = assignments.find(a => a.id === allocationId)
  return (
    <>
      <PageHead eyebrow="Registry · Land" title="Land & plots" description="Manage farms, plot details and the arrangements attached to them." action={<button className="btn btn-primary" type="button" onClick={() => setEditor('allocate')} disabled={!available.length || !customers.length}><Plus size={17} /> Allocate plot</button>} />
      {editor === 'farm' && <Editor title="Create a farm" description="Locations in this prototype are fictional demonstration records." onClose={close}>
        <form onSubmit={e => void submit(e,f => ({ action: 'farm.create', name: getText(f,'name'), location: getText(f,'location'), description: getText(f,'description') }), 'Farm added.')}>
          <div className="form-grid">
            <label className="field">Farm name<input name="name" required maxLength={120} placeholder="e.g. East Creek Farm" /></label>
            <label className="field">Location<input name="location" required maxLength={160} placeholder="e.g. Demo estate, Ogun" /></label>
            <label className="field admin-full">Farm description<textarea name="description" rows={3} maxLength={1200} placeholder="Notes for the estate team" /></label>
          </div>
          <Actions busy={busy} onCancel={close} label="Create farm" />
        </form>
      </Editor>}
      {editor === 'plot' && <Editor title="Create a plot" description="Plots belong to a farm and use a unique code within the workspace." onClose={close}>
        <form onSubmit={e => void submit(e,f => ({ action: 'plot.create', farmId: getText(f,'farm'), code: getText(f,'code'), name: getText(f,'name'), areaHa: Number(getText(f,'area')), description: getText(f,'description') }), 'Plot added.')}>
          <div className="form-grid">
            <label className="field">Farm<select aria-label="Farm" name="farm" required defaultValue={farmFilter}><option value="" disabled>Choose a farm</option>{data.farms.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label>
            <label className="field">Plot code<input name="code" required maxLength={48} placeholder="e.g. EC-04" /></label>
            <label className="field">Plot name<input name="name" required maxLength={120} placeholder="e.g. Lower garden" /></label>
            <label className="field">Area (ha)<input name="area" required type="number" min="0.001" max="1000000" step="0.001" placeholder="0.50" /></label>
            <label className="field admin-full">Plot description<textarea name="description" rows={3} maxLength={1200} placeholder="Irrigation or access notes" /></label>
          </div>
          <Actions busy={busy} onCancel={close} label="Create plot" />
        </form>
      </Editor>}
      {editor === 'allocate' && <Editor title="New plot allocation" description="An allocation is a demo access record, not a land title." onClose={close}>
        <form onSubmit={e => void submit(e, f => ({ action: 'allocation.create', customerId: getText(f,'customer'), plotId: getText(f,'plot'), kind: getText(f,'kind') as Arrangement, startDate: getText(f,'start') }), 'Plot allocated.')}>
          <div className="form-grid">
            <label className="field">Customer<select aria-label="Customer" name="customer" required defaultValue=""><option value="" disabled>Choose a customer</option>{customers.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
            <label className="field">Plot<select aria-label="Plot" name="plot" required defaultValue=""><option value="" disabled>Choose an available plot</option>{available.map(p => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></label>
            <label className="field">Arrangement<select aria-label="Arrangement" name="kind" defaultValue="OWN_GROW" required>{(Object.keys(arrangements) as Arrangement[]).map(k => <option key={k} value={k}>{arrangements[k]}</option>)}</select></label>
            <label className="field">Start date<input name="start" type="date" required defaultValue={today()} /></label>
          </div>
          <Actions busy={busy} onCancel={close} label="Save allocation" />
        </form>
      </Editor>}
      {editor === 'end' && target && <Editor title="End plot allocation" description={'End this plot arrangement for ' + (people.get(target.customerId)?.name ?? 'this customer') + '.'} onClose={close}>
        <form onSubmit={e => void submit(e,f => ({ action: 'allocation.end', allocationId: target.id, endDate: getText(f,'end') }), 'Allocation ended.')}>
          <div className="form-grid"><label className="field">End date<input type="date" name="end" min={target.startDate} required defaultValue={target.startDate > day ? target.startDate : day} /></label></div>
          <Actions busy={busy} onCancel={close} label="Confirm end" />
        </form>
      </Editor>}
      <section className="panel">
        <SectionHead title="Plot register" description={plots.length + ' visible ' + (plots.length === 1 ? 'plot' : 'plots') + ' · ' + available.length + ' available across the estate'} action={<div className="admin-row-controls"><button className="btn btn-secondary" type="button" onClick={() => setEditor('farm')}><Plus size={16} /> New farm</button><button className="btn btn-secondary" type="button" disabled={!data.farms.length} onClick={() => setEditor('plot')}><Plus size={16} /> New plot</button></div>} />
        <div className="admin-filter"><label className="field">Farm filter<select aria-label="Farm filter" value={farmFilter} onChange={e => setFarmFilter(e.target.value)}><option value="">All farms</option>{data.farms.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label></div>
        {plots.length ? <div className="admin-plot-grid">
          {plots.map(p => {
            const a = allocated.get(p.id)
            return <article className="admin-plot" key={p.id}>
              <div className="admin-plot-head"><span className="admin-plot-badge"><Layers size={17} /> {p.code}</span><Pill tone={a ? 'green' : 'neutral'}>{a ? arrangements[a.kind] : 'Available'}</Pill></div>
              <h3>{p.name}</h3>
              <p>{farms.get(p.farmId)?.name ?? 'Farm'} · {numbers.format(p.areaHa)} ha</p>
              {p.description && <p className="admin-plot-description">{p.description}</p>}
              <div className="admin-plot-foot"><div><strong>{a ? people.get(a.customerId)?.name ?? 'Customer' : 'Unallocated'}</strong>{a && <small>{a.startDate > day ? "Scheduled from " : "Since "}{humanDate(a.startDate)}{a.endDate && " · Ends " + humanDate(a.endDate)}</small>}</div>{a && !a.endDate && <button className="admin-text-action" type="button" onClick={() => { setAllocationId(a.id); setEditor('end') }}>End allocation</button>}</div>
            </article>
          })}
        </div> : <Empty title="No plots in this view" description="Choose a different farm or create a plot to start allocating land." />}
      </section>
    </>
  )
}

const timelineLabels = {
  overdue: 'Overdue', scheduled: 'Within growing period', upcoming: 'Upcoming', unavailable: 'Dates needed', completed: 'Completed',
} as const
type TimelineState = keyof typeof timelineLabels
const timelinePriority: Record<TimelineState,number> = { overdue: 0, unavailable: 1, scheduled: 2, upcoming: 3, completed: 4 }
const assessmentFields = Object.keys(assessmentFieldLabels) as AssessmentField[]
const currentFirst = (a: Observation,b: Observation) => b.observedOn.localeCompare(a.observedOn) || b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id)
const assessmentTone = (condition: Assessment['overall']) => condition === 'good' ? 'green' : condition === 'fair' ? 'amber' : condition === 'poor' ? 'danger' : 'neutral'

function CycleTable({ data, cycles, stateFilter }: { data: Snapshot; cycles: Cycle[]; stateFilter: TimelineState | '' }) {
  const plots = new Map(data.plots.map(p => [p.id,p]))
  const observed = new Map<string,Observation[]>()
  for (const entry of [...data.observations].sort(currentFirst)) {
    const list = observed.get(entry.cycleId)
    if (list) list.push(entry)
    else observed.set(entry.cycleId,[entry])
  }
  const rows = cycles.map(cycle => ({ cycle, timeline: productionTimeline(cycle) }))
    .filter(({timeline}) => !stateFilter || timeline.state === stateFilter)
    .sort((a,b) => timelinePriority[a.timeline.state] - timelinePriority[b.timeline.state]
      || (b.timeline.overdueDays ?? 0) - (a.timeline.overdueDays ?? 0)
      || a.cycle.crop.localeCompare(b.cycle.crop))
  if (!rows.length) return <Empty title="No matching cycles" description="Change the farm or timeline status to see more production cycles." />
  return <ul className="admin-cycle-list">
    {rows.map(({cycle, timeline}) => {
      const history = observed.get(cycle.id) ?? []
      const stage = history.find(o => o.kind === 'stage')
      const assessment = history.find(o => o.kind === 'assessment')
      return <li key={cycle.id} data-schedule={timeline.state}>
        <header className="admin-cycle-head">
          <div><h3>{cycle.crop}</h3><p>{plots.get(cycle.plotId)?.code ?? 'Plot'} · {cycle.variety || 'Variety not set'}</p></div>
          {timeline.state === 'overdue' && <Pill tone="danger">Past estimated harvest</Pill>}
        </header>
        <div className="admin-cycle-body">
          <ProductionTimeline cycle={cycle} />
          <div className="admin-field-readings" role="group" aria-label={'Field observations for ' + cycle.crop}>
            <div>
              <span>Observed development stage</span>
              {stage ? <><strong>{stage.stageLabel}</strong><time dateTime={stage.observedOn}>{humanDate(stage.observedOn)}</time></>
                : <strong>No stage recorded</strong>}
            </div>
            <div>
              <span>Latest field assessment</span>
              {assessment ? <><Pill tone={assessmentTone(assessment.assessment.overall)}>{assessmentLabel('overall',assessment.assessment.overall)}</Pill><time dateTime={assessment.observedOn}>{humanDate(assessment.observedOn)}</time></>
                : <strong>Awaiting assessment</strong>}
            </div>
          </div>
        </div>
      </li>
    })}
  </ul>
}

function Observations({ rows, cycleName, plotName }: { rows: Observation[]; cycleName: Map<string,string>; plotName: Map<string,string> }) {
  if (!rows.length) return <Empty title="No observations in this view" description="Recorded stages and qualitative field checks will appear here." />
  return <ul className="admin-feed admin-observation-feed" aria-label="Recorded stage and assessment history">
    {[...rows].sort(currentFirst).map(entry => (
      <li key={entry.id}>
        <span className="admin-feed-icon" aria-hidden="true">{entry.kind === 'stage' ? <Sprout size={18} /> : <ClipboardList size={18} />}</span>
        <div className="admin-feed-copy">
          <strong>{entry.kind === 'stage' ? entry.stageLabel : 'Field condition assessment'}</strong>
          <span>{plotName.get(entry.plotId) ?? 'Plot'} · {cycleName.get(entry.cycleId) ?? 'Crop'} · {entry.actorName}</span>
          {entry.kind === 'assessment' && <>
            <dl className="admin-assessment-values">{assessmentFields.map(field => (
              <div key={field}><dt>{assessmentFieldLabels[field]}</dt><dd>{assessmentLabel(field,entry.assessment[field])}</dd></div>
            ))}</dl>
            {entry.assessment.recommendedActions && <p><b>Recommended actions:</b> {entry.assessment.recommendedActions}</p>}
          </>}
          {entry.notes && <p>{entry.notes}</p>}
          {entry.photoId && <a className="admin-text-action" href={'/api/photos/' + entry.photoId} target="_blank" rel="noreferrer"><Camera size={15} aria-hidden="true" /> View observation photo</a>}
        </div>
        <div className="admin-feed-label">
          <time dateTime={entry.observedOn}>{humanDate(entry.observedOn)}</time>
          <Pill tone={entry.customerVisible ? 'green' : 'neutral'}>{entry.customerVisible ? 'Shared' : 'Internal'}</Pill>
        </div>
      </li>
    ))}
  </ul>
}

function HarvestRevisions({ rows, cycleName, plotName }: { rows: ScheduleRevision[]; cycleName: Map<string,string>; plotName: Map<string,string> }) {
  if (!rows.length) return <Empty title="No estimate changes in this view" description="When the estimated harvest date changes, its previous date and the reason are recorded here." />
  return <ul className="admin-feed" aria-label="Estimated harvest date revision history">
    {[...rows].sort((a,b) => b.createdAt.localeCompare(a.createdAt)).map(change => (
      <li key={change.id}>
        <span className="admin-feed-icon" aria-hidden="true"><CalendarDays size={18} /></span>
        <div className="admin-feed-copy">
          <strong>{cycleName.get(change.cycleId) ?? 'Crop'} · {plotName.get(change.plotId) ?? 'Plot'}</strong>
          <span>{change.actorName}</span>
          <p><b>Previous:</b> {change.previousDate ? humanDate(change.previousDate) : 'Not set'} · <b>New:</b> {humanDate(change.newDate)}</p>
          <p><b>Reason:</b> {change.reason}</p>
        </div>
        <div className="admin-feed-label"><time dateTime={change.createdAt}>{dateTime.format(new Date(change.createdAt))}</time><Pill tone="neutral">Internal</Pill></div>
      </li>
    ))}
  </ul>
}

function Operations({ data, refresh, busy }: { data: Snapshot; refresh: () => Promise<boolean>; busy: boolean }) {
  const [farmId, setFarmId] = useState('')
  const [stateFilter, setStateFilter] = useState<TimelineState | ''>('')
  const [historyCycle, setHistoryCycle] = useState('')
  const plotIds = new Set(data.plots.filter(p => !farmId || p.farmId === farmId).map(p => p.id))
  const cycles = data.cycles.filter(c => plotIds.has(c.plotId))
  const logs = { ...data, activities: data.activities.filter(a => plotIds.has(a.plotId)) }
  const observations = data.observations.filter(o => plotIds.has(o.plotId))
  const singleHistory = cycles.some(c => c.id === historyCycle) ? historyCycle : ''
  const revisions = data.revisions.filter(r => plotIds.has(r.plotId) && (!singleHistory || r.cycleId === singleHistory))
  const expenses = data.expenses.filter(e => plotIds.has(e.plotId))
  const spend = expenses.reduce((sum, e) => sum + e.amountNgn, 0)
  const harvest = logs.activities.filter(a => a.kind === 'harvest')
  const totals = harvest.reduce((sum, a) => sum + (a.harvestKg ?? 0), 0)
  const cycleName = new Map(cycles.map(c => [c.id, c.crop]))
  const plotName = new Map(data.plots.map(p => [p.id, p.code]))
  const stateCounts = cycles.reduce<Record<TimelineState,number>>((counts,cycle) => {
    counts[productionTimeline(cycle).state]++
    return counts
  }, { upcoming:0, scheduled:0, overdue:0, completed:0, unavailable:0 })
  const expenseTotals = new Map<string, number>()
  for (const e of expenses) expenseTotals.set(e.category, (expenseTotals.get(e.category) ?? 0) + e.amountNgn)
  const categories = [...expenseTotals].sort((a,b) => b[1] - a[1])
  return (
    <>
      <PageHead eyebrow="Field desk · Monitoring" title="Farm operations" description="Track the growing calendar, review what the field team observed, and reconcile recorded inputs and harvests." action={<button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void refresh()}><RefreshCw size={16} /> {busy ? "Refreshing…" : "Refresh operations"}</button>} />
      <div className="panel admin-pane-filter"><label className="field">Farm filter<select aria-label="Farm filter" value={farmId} onChange={e => { setFarmId(e.target.value); setHistoryCycle('') }}><option value="">All farms</option>{data.farms.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label></div>
      <div className="metric-grid admin-metrics">
        <Metric label="Crop cycles" value={numbers.format(cycles.length)} detail={stateCounts.overdue + ' past estimated harvest'} icon={Sprout} />
        <Metric label="Field entries" value={numbers.format(logs.activities.length + observations.length)} detail={observations.length + ' stage and assessment entries'} icon={ActivityIcon} />
        <Metric label="Recorded expenses" value={currency.format(spend)} detail={expenses.length + ' input and expense entries'} icon={CircleDollarSign} />
        <Metric label="Recorded harvest" value={numbers.format(totals) + ' kg'} detail={harvest.length + ' harvest entries'} icon={Wheat} />
      </div>
      <section className="panel">
        <SectionHead title="Production timelines" description="Elapsed time tracks the schedule. Development stages reflect field observations, not time or predicted yield." />
        <div className="admin-schedule-controls">
          <label className="field">Timeline status<select aria-label="Timeline status" value={stateFilter} onChange={e => setStateFilter(e.target.value as TimelineState | '')}><option value="">All cycles</option>{(Object.keys(timelineLabels) as TimelineState[]).map(state => <option value={state} key={state}>{timelineLabels[state]} ({stateCounts[state]})</option>)}</select></label>
          <div className="admin-status-rollup" role="group" aria-label="Schedule summary">
            <Pill tone={stateCounts.overdue ? 'danger' : 'neutral'}>{stateCounts.overdue} overdue</Pill>
            <Pill tone={stateCounts.unavailable ? 'amber' : 'neutral'}>{stateCounts.unavailable} need dates</Pill>
            <Pill tone="green">{stateCounts.completed} completed</Pill>
          </div>
        </div>
        <CycleTable data={data} cycles={cycles} stateFilter={stateFilter} />
      </section>
      <section className="panel">
        <SectionHead title="Observation history" description="Dated stages and qualitative field assessments. Not sensor or lab measurements." />
        <div className="admin-filter admin-observation-filter"><label className="field">History cycle<select aria-label="History cycle" value={singleHistory} onChange={e => setHistoryCycle(e.target.value)}><option value="">All cycles</option>{cycles.map(c => <option key={c.id} value={c.id}>{c.crop} · {plotName.get(c.plotId) ?? 'Plot'} · {humanDate(c.startDate)}</option>)}</select></label></div>
        <Observations rows={observations.filter(o => !singleHistory || o.cycleId === singleHistory)} cycleName={cycleName} plotName={plotName} />
      </section>
      <section className="panel">
        <SectionHead title="Harvest estimate history" description={singleHistory ? 'Staff-only revisions for the selected history cycle.' : 'Staff-only audit of previous dates, revised dates, and reasons.'} />
        <HarvestRevisions rows={revisions} cycleName={cycleName} plotName={plotName} />
      </section>
      <div className="admin-analytics">
        <section className="panel">
          <SectionHead title="Expense breakdown" description="Recorded NGN costs, grouped by category" />
          {categories.length ? <div className="admin-costs">{categories.map(([name, amount]) => <div key={name}><div><strong>{name}</strong><span>{currency.format(amount)}</span></div><div className="admin-plan-track" aria-hidden="true"><span data-plan="GROW" style={{width: (spend ? amount / spend * 100 : 0) + '%'}} /></div></div>)}</div> : <Empty title="No recorded expenses" description="Input costs logged by field managers will appear here." />}
          {expenses.length > 0 && <ul className="admin-compact-list" aria-label="Latest expense entries">{newest(expenses).slice(0,6).map(e => <li key={e.id}><div><strong>{e.label}</strong><span>{e.category} · {humanDate(e.date)}</span></div><b>{currency.format(e.amountNgn)}</b></li>)}</ul>}
        </section>
        <section className="panel">
          <SectionHead title="Harvest ledger" description="Actual recorded weights only" />
          {harvest.length > 0 ? <ul className="admin-compact-list">{newest(harvest).map(a => <li key={a.id}><div><strong>{cycleName.get(a.cycleId) ?? 'Crop'} · {a.title}</strong><span>{humanDate(a.date)}</span></div><b>{numbers.format(a.harvestKg ?? 0)} kg</b></li>)}</ul> : <Empty title="No harvest entries" description="Harvest weights appear here once recorded by the team." />}
        </section>
      </div>
      <section className="panel"><SectionHead title="Field activity ledger" description="Customer-visible and internal items are clearly separated." /><ActivityRows data={logs} /></section>
    </>
  )
}

function Reports({ data, send, busy }: PanelProps) {
  const [editor, setEditor] = useState(false)
  const [customer, setCustomer] = useState('')
  const close = () => setEditor(false)
  const submit = useSubmit(send, close)
  const allocations = activeAllocations(data)
  const availableCustomers = data.users.filter(u => u.role === 'customer' && u.active && allocations.some(a => a.customerId === u.id))
  const availablePlots = data.plots.filter(p => allocations.some(a => a.plotId === p.id && a.customerId === customer))
  const people = new Map(data.users.map(u => [u.id,u]))
  const plots = new Map(data.plots.map(p => [p.id,p]))
  const reports = [...data.reports].sort((a,b) => b.generatedAt.localeCompare(a.generatedAt))
  return (
    <>
      <PageHead eyebrow="Reporting · Customer transparency" title="Farm reports" description="Generate a dated PDF snapshot for a customer and their allocated plot." action={<button className="btn btn-primary" type="button" disabled={!availableCustomers.length} onClick={() => setEditor(true)}><Plus size={17} /> New report</button>} />
      {editor && <Editor title="New customer report" description="Snapshots include authorized, customer-visible data. Internal notes and expenses are excluded." onClose={close}>
        <form onSubmit={e => void submit(e, f => ({ action: 'report.generate', customerId: customer, plotId: getText(f,'plot'), title: getText(f,'title') }), 'Report generated and available to the customer.')}>
          <div className="form-grid">
            <label className="field">Customer<select aria-label="Customer" name="customer" value={customer} onChange={e => setCustomer(e.target.value)} required><option value="" disabled>Choose a customer</option>{availableCustomers.map(u => <option value={u.id} key={u.id}>{u.name}</option>)}</select></label>
            <label className="field">Plot<select aria-label="Plot" key={customer} name="plot" required defaultValue="" disabled={!availablePlots.length}><option value="" disabled>Choose an allocated plot</option>{availablePlots.map(p => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></label>
            <label className="field admin-full">Report title<input name="title" required maxLength={160} placeholder="e.g. December production update" /></label>
          </div>
          <Actions busy={busy} onCancel={close} label="Generate report" />
        </form>
      </Editor>}
      <section className="panel">
        <SectionHead title="Generated reports" description="Each PDF preserves the information present when it was generated." />
        {reports.length ? <ul className="admin-directory">{reports.map(r => <li className="admin-report-row" key={r.id}>
          <span className="admin-feed-icon"><FileText size={20} /></span>
          <div><strong>{r.title}</strong><span>{people.get(r.customerId)?.name ?? 'Customer'} · {plots.get(r.plotId)?.code ?? 'Plot'} · {humanDate(r.generatedAt)}</span></div>
          <a className="btn btn-secondary" href={'/api/reports/' + r.id} download aria-label={'Download PDF: ' + r.title}><ArrowDownToLine size={17} /> Download PDF</a>
        </li>)}</ul> : <Empty title="No reports generated" description={availableCustomers.length ? 'Create a first report for a customer’s plot.' : 'Allocate a plot to an active customer before generating a report.'} />}
      </section>
      <p className="admin-footnote"><Check size={16} /> Reports use demonstration data and do not represent yields, returns or legal title.</p>
    </>
  )
}

function AuditLog({ data }: { data: Snapshot }) {
  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase()
  const friendlyAction = (action: string) => action.replaceAll(/[._-]/g, ' ')
  const rows = [...data.audit].sort((a,b) => b.createdAt.localeCompare(a.createdAt)).filter(a => [friendlyAction(a.action), a.actorName, a.detail].join(' ').toLowerCase().includes(q))
  return (
    <>
      <PageHead eyebrow="Access · Accountability" title="Audit log" description="Review recorded changes to the estate and who made them." />
      <section className="panel">
        <SectionHead title="Workspace events" description="Entries are read-only in this portal. Timestamps use West Africa Time." />
        <div className="admin-filter"><label className="field">Find events<input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search actor, action or record" /></label></div>
        {rows.length ? <ul className="admin-feed">{rows.map(a => <li key={a.id}><span className="admin-feed-icon"><CalendarDays size={18} /></span><div className="admin-feed-copy"><strong className="admin-audit-action">{friendlyAction(a.action)}</strong><span>{a.actorName}</span><p>{a.detail}</p></div><div className="admin-feed-label"><time dateTime={a.createdAt}>{dateTime.format(new Date(a.createdAt))}</time></div></li>)}</ul> : <Empty title={query ? 'No matching events' : 'No events recorded'} description={query ? 'Try a shorter action or actor name.' : 'Changes to records and access will appear here.'} />}
      </section>
    </>
  )
}

export default function AdminPortal({ initial }: { initial: Snapshot }) {
  const [tab, setTab] = useState('overview')
  const [feedbackTab, setFeedbackTab] = useState('')
  const { data, send, error, busy, notice, refresh } = usePortal(initial)
  const navigate = (target: string) => {
    if (target !== tab) setFeedbackTab('')
    setTab(target)
    window.scrollTo({top: 0})
  }
  const sendInView: Send = (command, success) => {
    setFeedbackTab(tab)
    return send(command, success)
  }
  const refreshInView = () => {
    setFeedbackTab(tab)
    return refresh()
  }
  const props = { data, send: sendInView, busy }
  return (
    <PortalShell brand={data.branding} user={data.me} tabs={nav} active={tab} onNavigate={navigate}>
      <div className="admin stack">
        {feedbackTab === tab && <Feedback error={error} notice={notice} />}
        {tab === 'overview' && <Overview data={data} go={navigate} />}
        {tab === 'customers' && <People key="customers" {...props} role="customer" />}
        {tab === 'land' && <Land {...props} />}
        {tab === 'team' && <People key="team" {...props} role="manager" />}
        {tab === 'operations' && <Operations data={data} refresh={refreshInView} busy={busy} />}
        {tab === 'reports' && <Reports {...props} />}
        {tab === 'audit' && <AuditLog data={data} />}
      </div>
    </PortalShell>
  )
}
