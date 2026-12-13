'use client'

import Image from 'next/image'
import { ArrowDownToLine, ArrowRight, ArrowUpRight, Bell, Camera, Check, ClipboardList, Droplets, FileText, FlaskConical, House, Layers3, Leaf, MapPin, RefreshCw, ScanLine, Sprout, UserRound, Wheat } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { activityKinds, arrangements, assessmentFieldLabels, assessmentLabel, type Activity, type ActivityKind, type Allocation, type Assessment, type AssessmentField, type Cycle, type Observation, type Snapshot } from '../lib/contracts'
import { ResponsiveFilters } from './motion'
import { Empty, Feedback, Metric, PageHead, Pill, PortalShell, SectionHead, usePortal } from './ui'
import { CropCycleBadge, ProductionTimeline } from './ProductionTimeline'
import './customer.css'

const tabs = [
  { id: 'overview', label: 'Overview', icon: House },
  { id: 'plots', label: 'My plots', icon: Layers3 },
  { id: 'updates', label: 'Farm updates', icon: ClipboardList },
  { id: 'reports', label: 'Reports', icon: FileText },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'profile', label: 'Profile', icon: UserRound },
]

const activityIcons = {
  planting: Sprout,
  irrigation: Droplets,
  fertilization: FlaskConical,
  harvest: Wheat,
  incident: ScanLine,
  observation: Leaf,
}
const arrangementDetails = {
  OWN: 'Land allocation. Managed production is not included in this sample arrangement.',
  GROW: 'Managed production access. This does not represent land ownership.',
  OWN_GROW: 'Land allocation and managed production in one arrangement.',
}
const dates = new Intl.DateTimeFormat('en-NG', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Africa/Lagos' })
const units = new Intl.NumberFormat('en-NG', { maximumFractionDigits: 3 })
const dateLabel = (input: string) => {
  const date = new Date(input)
  return Number.isFinite(date.getTime()) ? dates.format(date) : 'Date not recorded'
}
const areas = (value: number) => units.format(value) + ' ha'
const kilograms = (value: number) => units.format(value) + ' kg'
const assessmentFields = Object.keys(assessmentFieldLabels) as AssessmentField[]

type JournalEntry = { source: 'activity'; record: Activity } | { source: 'observation'; record: Observation }
type JournalKind = ActivityKind | 'stage_observation' | 'field_assessment'

function sharedObservations(data: Snapshot) {
  const managedCycles = new Set(data.cycles.map(cycle => cycle.id))
  return data.observations.filter(item => item.customerVisible && managedCycles.has(item.cycleId))
    .sort((a, b) => b.observedOn.localeCompare(a.observedOn) || b.createdAt.localeCompare(a.createdAt))
}

function journalKind(entry: JournalEntry): JournalKind {
  return entry.source === 'activity' ? entry.record.kind : entry.record.kind === 'stage' ? 'stage_observation' : 'field_assessment'
}
const journalLabels: Record<JournalKind, string> = {
  ...activityKinds,
  stage_observation: 'Development stage',
  field_assessment: 'Field assessment',
}
const journalIcons = { ...activityIcons, stage_observation: Sprout, field_assessment: ClipboardList }
const journalDate = (entry: JournalEntry) => entry.source === 'activity' ? entry.record.date : entry.record.observedOn

function journalEntries(data: Snapshot): JournalEntry[] {
  const entries: JournalEntry[] = [
    ...sharedObservations(data).map(record => ({ source: 'observation' as const, record })),
    ...data.activities.filter(record => record.customerVisible).map(record => ({ source: 'activity' as const, record })),
  ]
  return entries.sort((a, b) => journalDate(b).localeCompare(journalDate(a)))
}

function ConditionDetails({ assessment }: { assessment: Assessment }) {
  return <div className="cust-condition">
    <p className="cust-qualitative">Qualitative field observations, not measured readings.</p>
    <dl className="cust-condition-grid">
      {assessmentFields.map(field => <div key={field}>
        <dt>{assessmentFieldLabels[field]}</dt>
        <dd className={assessment[field] === 'not_assessed' ? 'cust-unassessed' : undefined}>{assessmentLabel(field, assessment[field])}</dd>
      </div>)}
    </dl>
    {assessment.recommendedActions && <div className="cust-condition-action"><strong>Recommended actions</strong><p>{assessment.recommendedActions}</p></div>}
  </div>
}

function CropTimelineCard({ cycle, observations, plotCode, compact = false }: { cycle: Cycle; observations: Observation[]; plotCode?: string; compact?: boolean }) {
  const stage = observations.find(item => item.cycleId === cycle.id && item.kind === 'stage')
  const assessment = observations.find(item => item.cycleId === cycle.id && item.kind === 'assessment')
  return (
    <article className="cust-crop">
      <div className="cust-crop-top">
        <div className="cust-crop-icon"><Sprout size={18} aria-hidden="true" /></div>
        <div className="cust-crop-name">
          <h3>{cycle.crop}</h3>
          <p>{[cycle.variety, plotCode].filter(Boolean).join(' · ') || 'Crop cycle'}</p>
        </div>
        <CropCycleBadge cycle={cycle} />
      </div>
      <div className="cust-crop-timeline"><ProductionTimeline cycle={cycle} compact={compact} /></div>
      <div className="cust-observed-stage">
        <span>Latest shared development stage</span>
        {stage && stage.kind === 'stage' ? <div>
          <strong>{stage.stageLabel}</strong>
          <time dateTime={stage.observedOn}>Observed {dateLabel(stage.observedOn)}</time>
        </div> : <p>No stage shared yet.</p>}
      </div>
      {!compact && assessment && assessment.kind === 'assessment' &&
        <details className="cust-condition-fold">
          <summary>Latest field assessment <time dateTime={assessment.observedOn}>{dateLabel(assessment.observedOn)}</time></summary>
          {assessment.notes && <p className="cust-note">{assessment.notes}</p>}
          <ConditionDetails assessment={assessment.assessment} />
        </details>}
    </article>
  )
}

function Timeline({ events, data, compact = false }: { events: JournalEntry[]; data: Snapshot; compact?: boolean }) {
  if (!events.length) return <Empty title="No farm updates to show" description="When a field manager shares an update on an eligible plot, it will appear here." />
  return (
    <ul className={'cust-timeline ' + (compact ? 'cust-timeline-compact' : '')} aria-label="Recorded farm activities">
      {events.map(entry => {
        const record = entry.record
        const kind = journalKind(entry)
        const Icon = journalIcons[kind]
        const plot = data.plots.find(item => item.id === record.plotId)
        const cycle = data.cycles.find(item => item.id === record.cycleId)
        const date = journalDate(entry)
        const title = entry.source === 'activity' ? entry.record.title : entry.record.kind === 'stage' ? entry.record.stageLabel : 'Field condition assessment'
        const assessment = entry.source === 'observation' && entry.record.kind === 'assessment' ? entry.record.assessment : null
        const harvestKg = entry.source === 'activity' && entry.record.kind === 'harvest' ? entry.record.harvestKg : null
        return (
          <li key={entry.source + ':' + record.id}>
            <span className="cust-timeline-icon"><Icon size={17} aria-hidden="true" /></span>
            <article className="cust-activity">
              <div className="cust-activity-head">
                <div>
                  <div className="cust-activity-meta">
                    <span>{journalLabels[kind]}</span>
                    {plot && <span>{plot.code}</span>}
                    {cycle && !compact && <span>{cycle.crop}</span>}
                  </div>
                  <h3>{title}</h3>
                </div>
                <time dateTime={date}>{dateLabel(date)}</time>
              </div>
              {record.notes && <p className="cust-note">{record.notes}</p>}
              {assessment && (compact
                ? <p className="cust-note">Overall crop condition: {assessmentLabel('overall', assessment.overall)}.</p>
                : <ConditionDetails assessment={assessment} />)}
              {harvestKg !== null && <span className="cust-harvest-tag"><Wheat size={15} aria-hidden="true" /> {kilograms(harvestKg)} recorded harvest</span>}
              {record.photoId && (
                compact ? (
                  <a className="cust-photo-tag" href={'/api/photos/' + record.photoId} target="_blank" rel="noreferrer">
                    <Camera size={15} aria-hidden="true" /> View progress photo <ArrowUpRight size={14} aria-hidden="true" />
                  </a>
                ) : <ProgressPhoto photoId={record.photoId} title={title} />
              )}
            </article>
          </li>
        )
      })}
    </ul>
  )
}

function ProgressPhoto({ photoId, title }: { photoId: string; title: string }) {
  const [failed, setFailed] = useState(false)
  const href = '/api/photos/' + photoId
  return (
    <figure className="cust-photo">
      {failed ? (
        <div className="cust-photo-error"><Camera size={25} aria-hidden="true" /> <span>This photo couldn’t be displayed.</span></div>
      ) : (
        <Image src={href} alt={'Progress photo: ' + title} width={860} height={500} unoptimized onError={() => setFailed(true)} />
      )}
      <figcaption><span><Camera size={15} aria-hidden="true" /> Progress photo</span><a href={href} target="_blank" rel="noreferrer">Open full-size photo <ArrowUpRight size={14} aria-hidden="true" /></a></figcaption>
    </figure>
  )
}

function PlotRecord({ allocation, data }: { allocation: Allocation; data: Snapshot }) {
  const plot = data.plots.find(item => item.id === allocation.plotId)
  const farm = plot && data.farms.find(item => item.id === plot.farmId)
  if (!plot) return null
  const cycles = data.cycles.filter(record => record.plotId === plot.id && allocation.kind !== 'OWN')
  const observations = sharedObservations(data)
  return (
    <article className="panel cust-plot">
      <div className="cust-plot-head">
        <div className="cust-plot-icon"><Layers3 size={22} aria-hidden="true" /></div>
        <div>
          <p className="cust-kicker">{plot.code} · {areas(plot.areaHa)}</p>
          <h2>{plot.name}</h2>
          {farm && <p><MapPin size={14} aria-hidden="true" />{farm.name}{farm.location ? ', ' + farm.location : ''}</p>}
        </div>
        <Pill tone={allocation.kind === 'OWN' ? 'neutral' : 'green'}>{arrangements[allocation.kind]}</Pill>
      </div>
      {plot.description && <p className="cust-note">{plot.description}</p>}
      <div className="cust-arrangement">
        <strong>{arrangements[allocation.kind]} arrangement</strong>
        <span>{arrangementDetails[allocation.kind]}</span>
        <p><span>From {dateLabel(allocation.startDate)}</span>{allocation.endDate && <span>Ends {dateLabel(allocation.endDate)}</span>}</p>
      </div>
      {cycles.length > 0 && <div className="cust-cycle-list">
        {cycles.map(item => <CropTimelineCard key={item.id} cycle={item} observations={observations} />)}
      </div>}
      {allocation.kind !== 'OWN' && cycles.length === 0 && <p className="cust-note">No managed crop cycles have been recorded for this allocation yet.</p>}
    </article>
  )
}

function CustomerOverview({ data, onNavigate }: { data: Snapshot; onNavigate: (tab: string) => void }) {
  const updates = journalEntries(data)
  const cycles = data.cycles.filter(item => item.status === 'active')
  const openCycles = data.cycles.filter(item => item.status !== 'completed').sort((a, b) => Number(b.status === 'active') - Number(a.status === 'active'))
  const observations = sharedObservations(data)
  const first = data.me.name.trim().split(/\s+/)[0] || 'there'
  const harvest = data.activities.filter(activity => activity.customerVisible && activity.kind === 'harvest' && activity.harvestKg !== null)
  const total = harvest.reduce((sum, activity) => sum + (activity.harvestKg ?? 0), 0)
  return (
    <>
      <header className="cust-hero">
        <div className="cust-hero-copy">
          <p className="cust-kicker"><span /> Your estate records</p>
          <h1>Welcome back,<br /><em>{first}.</em></h1>
          <p>See what’s growing, what’s been done, and which records are ready to download.</p>
          <button className="cust-hero-link" type="button" onClick={() => onNavigate('updates')}>See farm updates <ArrowUpRight size={16} aria-hidden="true" /></button>
        </div>
      </header>
      <div className="metric-grid cust-metrics" aria-label="Farm summary">
        <Metric label="Plot allocations" value={data.allocations.length} detail="Associated with your account" icon={Layers3} />
        <Metric label="Active crop cycles" value={cycles.length} detail="Managed production in progress" icon={Sprout} />
        <Metric label="Recorded harvest" value={harvest.length ? kilograms(total) : '—'} detail={harvest.length ? harvest.length + (harvest.length === 1 ? ' harvest entry' : ' harvest entries') : 'No harvest entries yet'} icon={Wheat} />
      </div>
      <div className="cust-overview-grid">
        <section className="panel cust-overview-panel">
          <SectionHead title="Latest from the field" description="Recent updates shared by your field team." action={<button className="cust-text-button" type="button" onClick={() => onNavigate('updates')}>View timeline <ArrowRight size={16} aria-hidden="true" /></button>} />
          <Timeline events={updates.slice(0, 3)} data={data} compact />
        </section>
        <aside className="panel cust-overview-panel">
          <SectionHead title="Crop schedules" description="Expected growing periods and field observations are tracked separately." action={<button className="cust-text-button" type="button" onClick={() => onNavigate('plots')}>My plots <ArrowRight size={15} aria-hidden="true" /></button>} />
          {openCycles.length === 0 ? <Empty title="No open crop cycles" description="New managed cycles will appear here after they’re started." /> : (
            <div className="cust-cycle-list">{openCycles.slice(0, 3).map(cycle => <CropTimelineCard key={cycle.id} cycle={cycle} observations={observations} compact plotCode={data.plots.find(p => p.id === cycle.plotId)?.code} />)}</div>
          )}
        </aside>
      </div>
    </>
  )
}

function FarmUpdates({ data, busy, refresh }: { data: Snapshot; busy: boolean; refresh: () => void }) {
  const [plot, setPlot] = useState('')
  const [kind, setKind] = useState<JournalKind | ''>('')
  const [media, setMedia] = useState(false)
  const entries = journalEntries(data).filter(entry => (!plot || entry.record.plotId === plot) && (!kind || journalKind(entry) === kind) && (!media || entry.record.photoId))
  const harvests = entries.flatMap(entry => entry.source === 'activity' && entry.record.kind === 'harvest' && entry.record.harvestKg !== null ? [entry.record.harvestKg] : [])
  return (
    <>
      <PageHead eyebrow="Field journal" title="Farm updates" description="Activity, observed stages, field assessments, and photographs shared with your account." action={<button type="button" className="btn btn-secondary" onClick={refresh} disabled={busy}><RefreshCw size={16} aria-hidden="true" /> {busy ? 'Refreshing…' : 'Refresh updates'}</button>} />
      <section className="panel cust-updates">
        <ResponsiveFilters label="Filter updates" className="cust-filter-row" count={Number(Boolean(plot))+Number(Boolean(kind))+Number(media)}>
          <label className="field"><span>Plot</span><select aria-label="Plot" value={plot} onChange={event => setPlot(event.target.value)}><option value="">All plots</option>{data.plots.map(item => <option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}</select></label>
          <label className="field"><span>Update type</span><select aria-label="Update type" value={kind} onChange={event => setKind(event.target.value as JournalKind | '')}><option value="">All update types</option>{Object.entries(journalLabels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
          <label className="cust-check"><input type="checkbox" checked={media} onChange={event => setMedia(event.target.checked)} /> With photos only</label>
        </ResponsiveFilters>
        <div className="cust-updates-summary">
          <span aria-live="polite">{entries.length} {entries.length === 1 ? 'update' : 'updates'}</span>
          {harvests.length > 0 && <span><Wheat size={15} aria-hidden="true" /> {kilograms(harvests.reduce((sum, weight) => sum + weight, 0))} recorded harvest in this view</span>}
        </div>
        {entries.length === 0 && (plot || kind || media) ? <Empty title="No updates match these filters" description="Try selecting a different plot or activity type." /> : <Timeline data={data} events={entries} />}
      </section>
    </>
  )
}

export default function CustomerPortal({ initial }: { initial: Snapshot }) {
  const { data, send, refresh, error, busy, notice } = usePortal(initial)
  const [tab, setTab] = useState('overview')
  const unread = data.notifications.filter(item => !item.read)
  const reports = [...data.reports].sort((a, b) => b.generatedAt.localeCompare(a.generatedAt))

  function navigate(next: string) {
    setTab(next)
    window.scrollTo(0, 0)
    window.requestAnimationFrame(() => document.getElementById('main-content')?.focus({ preventScroll: true }))
  }

  async function updateProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = new FormData(event.currentTarget).get('name')?.toString().trim() ?? ''
    await send({ action: 'profile.update', name }, 'Profile updated.')
  }

  return (
    <PortalShell brand={data.branding} user={data.me} tabs={tabs} active={tab} onNavigate={navigate} unreadCount={unread.length}>
      <div className="stack customer-ui">
        <Feedback error={error} notice={notice} />
        {tab === 'overview' && <CustomerOverview data={data} onNavigate={navigate} />}
        {tab === 'plots' && <>
          <PageHead eyebrow="Your arrangements" title="My plots" description="The land and managed production records assigned to your account." />
          {data.allocations.length === 0 && <div className="panel cust-overview-panel"><Empty title="No plots assigned yet" description="When management adds an allocation to your account, you’ll see its details here." /></div>}
          <div className="cust-plots">{data.allocations.map(allocation => <PlotRecord key={allocation.id} allocation={allocation} data={data} />)}</div>
          <p className="cust-footnote">Demonstration records only. Plot allocations are not proof of land title.</p>
        </>}
        {tab === 'updates' && <FarmUpdates data={data} busy={busy} refresh={() => { void refresh() }} />}
        {tab === 'reports' && <>
          <PageHead eyebrow="Estate documents" title="Reports" description="Download the farm reports management has generated for your eligible plots." action={<button type="button" className="btn btn-secondary" onClick={() => { void refresh() }} disabled={busy}><RefreshCw size={16} aria-hidden="true" /> {busy ? 'Refreshing…' : 'Refresh reports'}</button>} />
          <section className="panel cust-report-list" aria-label="Available farm reports">
            {reports.length === 0 ? <Empty title="No reports available" description="When management publishes a report for your account, a PDF will appear here." /> : (
              <ul>{reports.map(report => {
                const plot = data.plots.find(item => item.id === report.plotId)
                return <li key={report.id}>
                  <div className="cust-list-icon"><FileText size={21} aria-hidden="true" /></div>
                  <div className="cust-list-copy"><h2>{report.title}</h2><p>{plot?.code && plot.code + ' · '}{dateLabel(report.generatedAt)}</p></div>
                  <a className="btn btn-secondary" href={'/api/reports/' + report.id} aria-label={'Download PDF: ' + report.title}><ArrowDownToLine size={16} aria-hidden="true" /> Download PDF</a>
                </li>
              })}</ul>
            )}
          </section>
          <p className="cust-footnote">Each report is a snapshot. Later field updates won’t change a previously generated PDF.</p>
        </>}
        {tab === 'notifications' && <>
          <PageHead eyebrow="Activity inbox" title="Notifications" description="See new field updates and reports shared with your account." action={<Pill tone={unread.length ? 'amber' : 'neutral'}>{unread.length} unread</Pill>} />
          <section className="panel cust-report-list motion-notifications" aria-label="Account notifications">
            {data.notifications.length === 0 ? <Empty title="You’re all caught up" description="New notifications will show here when records are shared with your account." /> : (
              <ul>{[...data.notifications].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(item => <li key={item.id}>
                <div className={'cust-list-icon ' + (!item.read ? 'cust-list-icon-unread' : '')}><Bell size={20} aria-hidden="true" /></div>
                <div className="cust-list-copy"><h2>{item.title}</h2><p>{item.detail}</p><time dateTime={item.createdAt}>{dateLabel(item.createdAt)}</time></div>
                {item.read ? <Pill tone="neutral"><Check size={14} aria-hidden="true" /> Read</Pill> : <button type="button" className="btn btn-secondary" disabled={busy} aria-label={'Mark as read: ' + item.title} onClick={() => { void send({ action: 'notification.read', notificationId: item.id }, 'Notification marked as read.') }}>Mark as read</button>}
              </li>)}</ul>
            )}
          </section>
        </>}
        {tab === 'profile' && <>
          <PageHead eyebrow="Account settings" title="Profile" description="Manage your display name. Plot allocations and sign-in details are managed by the estate administrator." />
          <section className="panel cust-profile">
            <SectionHead title="Your account" description="These details apply only to this demonstration workspace." />
            <form className="stack" onSubmit={updateProfile} key={data.me.name}>
              <label className="field"><span>Display name</span><input name="name" required maxLength={120} defaultValue={data.me.name} autoComplete="name" /></label>
              <label className="field"><span>Sign-in email</span><input type="email" readOnly value={data.me.email} /></label>
              <div className="controls"><button className="btn btn-primary" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save profile'}</button></div>
            </form>
          </section>
        </>}
      </div>
    </PortalShell>
  )
}
