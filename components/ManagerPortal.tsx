'use client'

import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import {
  ArrowRight, CalendarDays, Camera, Check,
  ClipboardList, Droplet, Flag, Grid2X2, Leaf, MapPin, NotebookPen,
  Package, Plus, Sprout, Wheat, X,
} from 'lucide-react'
import { activityKinds, stages, type Activity, type ActivityInput, type ActivityKind, type Cycle, type CycleStatus, type Plot, type Snapshot, type Stage, type Task } from '../lib/contracts'
import { Empty, Feedback, Metric, PageHead, Pill, PortalShell, SectionHead, usePortal } from './ui'
import './manager.css'

const tabs = [
  { id: 'field', label: 'Field desk', icon: Grid2X2 },
  { id: 'cycles', label: 'Crop cycles', icon: Sprout },
  { id: 'activity', label: 'Activity log', icon: NotebookPen },
  { id: 'work', label: 'Tasks & inputs', icon: ClipboardList },
]
const kindIcons = { planting: Sprout, irrigation: Droplet, fertilization: Leaf, harvest: Wheat, incident: Flag, observation: NotebookPen }
const statusLabels = { planned: 'Planned', active: 'Active', completed: 'Completed' }
const ngn = new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', maximumFractionDigits: 0 })
const shortNumber = new Intl.NumberFormat('en-NG', { maximumFractionDigits: 2 })
const dateFmt = new Intl.DateTimeFormat('en-NG', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const longDateFmt = new Intl.DateTimeFormat('en-NG', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Africa/Lagos' })
const maxPhoto = 5 * 1024 * 1024

function today() {
  const values = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Africa/Lagos' }).formatToParts()
  return ['year', 'month', 'day'].map((type) => values.find((item) => item.type === type)?.value).join('-')
}

function stamp(date: string | null | undefined) {
  return date ? dateFmt.format(new Date(date.slice(0, 10) + 'T12:00:00Z')) : 'Not set'
}

function value(data: FormData, key: string) {
  return String(data.get(key) ?? '').trim()
}

function Field({ children, label, full, hint }: { children: ReactNode; label: string; full?: boolean; hint?: string }) {
  return <label className={'field fm-field' + (full ? ' fm-full' : '')}>
    <span>{label}</span>
    {children}
    {hint ? <small>{hint}</small> : null}
  </label>
}

function Editor({ title, description, children, onClose }: { title: string; description?: string; children: ReactNode; onClose: () => void }) {
  return <section className="panel fm-editor" aria-label={title}>
    <div className="fm-editor-head">
      <SectionHead title={title} description={description} />
      <button className="fm-icon-btn" type="button" onClick={onClose} aria-label={'Close ' + title.toLowerCase()}><X size={19} /></button>
    </div>
    {children}
  </section>
}

function FormButtons({ submit, busy, onCancel }: { submit: string; busy: boolean; onCancel: () => void }) {
  return <div className="fm-form-actions">
    <button type="submit" className="btn btn-primary" disabled={busy}><Check size={17} aria-hidden="true" />{busy ? 'Saving…' : submit}</button>
    <button type="button" className="btn btn-secondary" disabled={busy} onClick={onCancel}>Cancel</button>
  </div>
}

function PlotSelect({ plots, first }: { plots: Plot[]; first?: string }) {
  return <select aria-label="Assigned plot" name="plotId" required defaultValue={first ?? (plots.length === 1 ? plots[0].id : '')}>
    <option value="" disabled>Choose an assigned plot</option>
    {plots.map((plot) => <option key={plot.id} value={plot.id}>{plot.code} · {plot.name}</option>)}
  </select>
}

function CycleSelect({ cycles, plots, first }: { cycles: Cycle[]; plots: Plot[]; first?: string }) {
  return <select aria-label="Crop cycle" name="cycleId" required defaultValue={first ?? (cycles.length === 1 ? cycles[0].id : '')}>
    <option value="" disabled>Choose a crop cycle</option>
    {cycles.map((cycle) => <option key={cycle.id} value={cycle.id}>
      {cycle.crop} · {plots.find((plot) => plot.id === cycle.plotId)?.code ?? 'Plot'}
    </option>)}
  </select>
}

function StageSelect({ value: initial }: { value: Stage }) {
  return <select aria-label="Growth stage" name="stage" required defaultValue={initial}>{stages.map((stage) => <option key={stage}>{stage}</option>)}</select>
}

function FieldPlotArt() {
  return <svg aria-hidden="true" className="fm-hero-art" viewBox="0 0 510 310" fill="none">
    <defs>
      <pattern id="field-ledger-dots" width="15" height="15" patternUnits="userSpaceOnUse">
        <circle cx="3" cy="3" r="1" fill="#b7cbbb" opacity=".26" />
      </pattern>
    </defs>
    <circle cx="361" cy="149" r="144" stroke="#87a693" opacity=".28" />
    <circle cx="361" cy="149" r="126" stroke="#87a693" strokeDasharray="1 8" opacity=".5" />
    <path d="M104 163 259 57 473 131 333 255 104 163Z" fill="url(#field-ledger-dots)" stroke="#98b6a4" strokeOpacity=".7" />
    <path d="m124 170 154-107m-129 117L301 72m-129 118L325 80m-130 119L350 89m-132 118L375 97m-134 120L399 106m-136 120L424 114m-137 121L450 123" stroke="#94b39e" strokeOpacity=".57" />
    <path d="m186 106 216 82m-138-74 145 55m-230-27 72 28" stroke="#a9bfae" strokeOpacity=".32" strokeDasharray="4 5" />
    <path d="m240 217 159-111 25 8-159 112Z" fill="#b4cebb" fillOpacity=".16" stroke="#a9c9b6" strokeWidth="1.2" />
    <circle cx="344" cy="148" r="6" fill="#ecd99c" />
    <circle cx="344" cy="148" r="12" stroke="#ecd99c" opacity=".6" />
    <path d="M344 148v-26l31-25" stroke="#ecd99c" strokeOpacity=".78" />
    <path d="M109 113h20m-10-10v20m330 101h20m-10-10v20M221 45h20m-10-10v20" stroke="#a9bfae" strokeOpacity=".49" />
    <text x="378" y="99" fontSize="10" letterSpacing="2.7" fontFamily="monospace" fill="#dfd49f">FIELD RECORD</text>
    <text x="286" y="277" fontSize="10" letterSpacing="2.9" fontFamily="monospace" fill="#c0d7c6">PLOT / CYCLE / LOG</text>
  </svg>
}

function CycleProgress({ cycle }: { cycle: Cycle }) {
  return <div className="fm-progress">
    <div className="fm-progress-label"><span>{cycle.stage}</span><strong>{cycle.progress}% logged</strong></div>
    <progress value={cycle.progress} max={100} aria-label={cycle.crop + ' progress'}>{cycle.progress}%</progress>
  </div>
}

function CycleItem({ cycle, plot, onOpen, onLog }: { cycle: Cycle; plot?: Plot; onOpen: () => void; onLog?: () => void }) {
  const tone = cycle.status === 'active' ? 'green' : cycle.status === 'planned' ? 'amber' : 'neutral'
  return <article className="fm-cycle-card">
    <div className="fm-cycle-heading">
      <span className="fm-glyph"><Sprout size={19} aria-hidden="true" /></span>
      <div className="fm-cycle-caption"><strong>{cycle.crop}</strong><small>{plot?.code ?? 'Plot'}{cycle.variety ? ' · ' + cycle.variety : ''}</small></div>
      <Pill tone={tone}>{statusLabels[cycle.status]}</Pill>
    </div>
    <CycleProgress cycle={cycle} />
    <div className="fm-cycle-foot">
      <span><CalendarDays size={15} aria-hidden="true" /> Target {stamp(cycle.targetDate)}</span>
      <div className="fm-inline-actions">
        {onLog ? <button type="button" className="fm-text-link" onClick={onLog}>Log activity</button> : null}
        <button type="button" className="fm-text-link" onClick={onOpen} aria-label={'Update ' + cycle.crop + ' cycle'}>Update <ArrowRight size={14} aria-hidden="true" /></button>
      </div>
    </div>
  </article>
}

function TaskItem({ task, plot, busy, onToggle }: { task: Task; plot?: Plot; busy: boolean; onToggle: () => void }) {
  return <li className={'fm-task' + (task.complete ? ' fm-task-complete' : '')}>
    <button type="button" className="fm-task-button" aria-label={(task.complete ? 'Reopen ' : 'Complete ') + task.title}
      onClick={onToggle} disabled={busy}>{task.complete ? <Check size={17} aria-hidden="true" /> : <span />}</button>
    <div><strong>{task.title}</strong><small>{plot?.code ?? 'Plot'} · {stamp(task.dueDate)}</small></div>
  </li>
}

function ActivityRow({ entry, plot, cycle }: { entry: Activity; plot?: Plot; cycle?: Cycle }) {
  const Icon = kindIcons[entry.kind]
  return <article className="fm-entry">
    <span className={'fm-glyph fm-glyph-' + entry.kind}><Icon size={18} aria-hidden="true" /></span>
    <div className="fm-entry-content">
      <p className="fm-entry-kicker">{activityKinds[entry.kind]} <span aria-hidden="true">·</span> {plot?.code ?? 'Plot'}</p>
      <h3>{entry.title}</h3>
      <p className="fm-entry-context">{stamp(entry.date)}{cycle ? ' · ' + cycle.crop : ''} · {entry.actorName}</p>
      {entry.notes ? <p className="fm-entry-note">{entry.notes}</p> : null}
      {entry.harvestKg !== null ? <p className="fm-entry-weight"><Wheat size={15} aria-hidden="true" /> {shortNumber.format(entry.harvestKg)} kg harvested</p> : null}
      <Pill tone={entry.customerVisible ? 'green' : 'neutral'}>{entry.customerVisible ? 'Shared with customer' : 'Internal only'}</Pill>
    </div>
    {entry.photoId ? <a className="fm-entry-photo" href={'/api/photos/' + entry.photoId} aria-label={'Open progress photo for ' + entry.title}>
      {/* Private images need the browser's current session cookie; do not use an image optimizer. */}
      <img src={'/api/photos/' + entry.photoId} alt="" loading="lazy" />
      <Camera size={16} aria-hidden="true" />
    </a> : null}
  </article>
}

type Portal = ReturnType<typeof usePortal>

function NewCycle({ data, portal, plotId, onClose }: { data: Snapshot; portal: Portal; plotId?: string; onClose: () => void }) {
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const ok = await portal.send({
      action: 'cycle.create',
      plotId: value(fields, 'plotId'),
      crop: value(fields, 'crop'),
      variety: value(fields, 'variety'),
      startDate: value(fields, 'startDate'),
      targetDate: value(fields, 'targetDate') || undefined,
      stage: value(fields, 'stage') as Stage,
    }, 'Crop cycle created.')
    if (ok) onClose()
  }
  return <Editor title="Start a crop cycle" description="Add the crop and record the expected season on an assigned plot." onClose={onClose}>
    <form onSubmit={submit} className="stack">
      <div className="form-grid">
        <Field label="Assigned plot" full><PlotSelect plots={data.plots} first={plotId} /></Field>
        <Field label="Crop"><input name="crop" placeholder="e.g. Tomatoes" required maxLength={80} /></Field>
        <Field label="Variety" hint="Optional"><input aria-label="Variety" name="variety" placeholder="e.g. Roma VF" maxLength={80} /></Field>
        <Field label="Start date"><input name="startDate" type="date" required defaultValue={today()} /></Field>
        <Field label="Target harvest date" hint="Optional, an estimate only"><input aria-label="Target harvest date" name="targetDate" type="date" /></Field>
        <Field label="Growth stage"><StageSelect value="Planting" /></Field>
      </div>
      <Feedback error={portal.error} />
      <FormButtons submit="Create cycle" busy={portal.busy} onCancel={onClose} />
    </form>
  </Editor>
}

function UpdateCycle({ cycle, portal, onClose }: { cycle: Cycle; portal: Portal; onClose: () => void }) {
  const [status, setStatus] = useState(cycle.status)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const ok = await portal.send({
      action: 'cycle.update', cycleId: cycle.id,
      status, stage: value(fields, 'stage') as Stage,
      progress: status === 'completed' ? 100 : Number(value(fields, 'progress')),
    }, 'Crop progress updated.')
    if (ok) onClose()
  }
  return <Editor title={'Update ' + cycle.crop + ' cycle'} description="Progress is a field estimate, not a prediction of yield." onClose={onClose}>
    <form className="stack" onSubmit={submit}>
      <div className="form-grid">
        <Field label="Growth stage"><StageSelect value={cycle.stage} /></Field>
        <Field label="Cycle status"><select aria-label="Cycle status" name="status" value={status} onChange={(event) => setStatus(event.target.value as CycleStatus)}>
          {Object.entries(statusLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select></Field>
        <Field label="Progress (%)" hint={status === 'completed' ? 'Completed cycles are recorded at 100%.' : 'From 0 to 100.'}>
          <input aria-label="Progress (%)" name="progress" type="number" min={0} max={100} step={1} defaultValue={cycle.progress} disabled={status === 'completed'} required />
        </Field>
      </div>
      <Feedback error={portal.error} />
      <FormButtons submit="Save cycle progress" busy={portal.busy} onCancel={onClose} />
    </form>
  </Editor>
}

function NewActivity({ data, portal, cycleId, onClose }: { data: Snapshot; portal: Portal; cycleId?: string; onClose: () => void }) {
  const [kind, setKind] = useState<ActivityKind>('observation')
  const [shared, setShared] = useState(true)
  const [photo, setPhoto] = useState<File | undefined>()
  const [localError, setLocalError] = useState('')
  const [preview, setPreview] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!photo) return
    const url = URL.createObjectURL(photo)
    // Keep the preview private to this browser until the form is saved.
    const id = setTimeout(() => setPreview(url), 0)
    return () => { clearTimeout(id); URL.revokeObjectURL(url) }
  }, [photo])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (localError) return
    const fields = new FormData(event.currentTarget)
    const input: ActivityInput = {
      cycleId: value(fields, 'cycleId'), kind, date: value(fields, 'date'), title: value(fields, 'title'),
      notes: value(fields, 'notes'), customerVisible: shared,
      ...(kind === 'harvest' ? { harvestKg: Number(value(fields, 'weight')) } : {}),
    }
    if (await portal.upload(input, photo)) onClose()
  }
  return <Editor title="Log a field activity" description="Record what happened on the plot. Choose whether to share the update with its eligible customer." onClose={onClose}>
    <form className="stack" onSubmit={submit}>
      <div className="form-grid">
        <Field label="Crop cycle"><CycleSelect cycles={data.cycles} plots={data.plots} first={cycleId} /></Field>
        <Field label="Activity type"><select aria-label="Activity type" name="kind" value={kind} onChange={(event) => {
          const next = event.target.value as ActivityKind
          setKind(next)
          setShared(next !== 'incident')
        }}>
          {Object.entries(activityKinds).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select></Field>
        <Field label="Activity date"><input name="date" type="date" required defaultValue={today()} /></Field>
        {kind === 'harvest' ? <Field label="Harvest weight (kg)"><input name="weight" type="number" min=".01" step=".01" required placeholder="e.g. 18.50" /></Field> : null}
        <Field label="Activity title" full><input name="title" required maxLength={120} placeholder={kind === 'incident' ? 'e.g. Inspect leaves for signs of pest damage' : 'e.g. Morning drip irrigation complete'} /></Field>
        <Field label="Field notes" full hint={kind === 'incident' ? 'Describe observations and the follow-up needed. Incidents are internal by default.' : 'Optional. Note quantities, observations, and any follow-up.'}>
          <textarea aria-label="Field notes" name="notes" rows={3} maxLength={1200} placeholder="What should the next field visit know?" />
        </Field>
        <div className="fm-photo-area fm-full">
          <label className="fm-photo-select">
            <span className="fm-glyph"><Camera size={20} aria-hidden="true" /></span>
            <span><strong>Progress photo</strong><small id="progress-photo-help">Optional · JPEG, PNG or WebP · up to 5 MB</small></span>
            <input ref={fileInput} name="photo" type="file" aria-label="Progress photo" aria-describedby="progress-photo-help" accept="image/jpeg,image/png,image/webp" onChange={(event) => {
              const next = event.target.files?.[0]
              setPreview('')
              if (next && next.size > maxPhoto) { setPhoto(undefined); setLocalError('Choose an image no larger than 5 MB.'); return }
              if (next && !['image/jpeg', 'image/png', 'image/webp'].includes(next.type)) {
                setPhoto(undefined); setLocalError('Choose a JPEG, PNG or WebP image.'); return
              }
              setPhoto(next)
              setLocalError('')
            }} />
          </label>
          {photo && preview ? <div className="fm-photo-preview">
            <img src={preview} alt="Selected progress photograph" />
            <span>{photo.name}</span>
          </div> : null}
          {photo || localError ? <button className="fm-text-link" type="button" onClick={() => {
            if (fileInput.current) fileInput.current.value = ''
            setPhoto(undefined)
            setPreview('')
            setLocalError('')
          }}><X size={15} aria-hidden="true" /> Remove photo</button> : null}
        </div>
        <label className="fm-visibility fm-full">
          <input type="checkbox" name="shared" checked={shared} onChange={(event) => setShared(event.target.checked)} />
          <span><strong>Share with customer</strong><small>Shared entries may appear in their timeline and farm report.</small></span>
        </label>
      </div>
      {localError ? <div className="fm-inline-error" role="alert">{localError}</div> : <Feedback error={portal.error} />}
      <FormButtons submit="Save activity" busy={portal.busy || Boolean(localError)} onCancel={onClose} />
    </form>
  </Editor>
}

function ExpenseForm({ data, portal, onClose }: { data: Snapshot; portal: Portal; onClose: () => void }) {
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const ok = await portal.send({
      action: 'expense.add', cycleId: value(fields, 'cycleId'), date: value(fields, 'date'),
      label: value(fields, 'label'), category: value(fields, 'category'), amountNgn: Number(value(fields, 'amount')),
    }, 'Farm input or expense recorded.')
    if (ok) onClose()
  }
  return <Editor title="Record an input or expense" description="Track farm inputs and internal costs. No payments are made from this form." onClose={onClose}>
    <form className="stack" onSubmit={submit}>
      <div className="form-grid">
        <Field label="Crop cycle"><CycleSelect cycles={data.cycles} plots={data.plots} /></Field>
        <Field label="Expense date"><input type="date" name="date" required defaultValue={today()} /></Field>
        <Field label="Input or expense" full><input name="label" required maxLength={120} placeholder="e.g. Seedling trays, 4 packs" /></Field>
        <Field label="Category"><select aria-label="Category" name="category" required>
          <option>Seeds and seedlings</option><option>Fertilizer and inputs</option><option>Irrigation</option><option>Labour</option><option>Tools and supplies</option><option>Other</option>
        </select></Field>
        <Field label="Amount (NGN)"><input name="amount" type="number" min=".01" max="1000000000" step=".01" required placeholder="e.g. 4500" /></Field>
      </div>
      <Feedback error={portal.error} />
      <FormButtons submit="Record expense" busy={portal.busy} onCancel={onClose} />
    </form>
  </Editor>
}

function TaskForm({ data, portal, onClose }: { data: Snapshot; portal: Portal; onClose: () => void }) {
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const ok = await portal.send({
      action: 'task.create', plotId: value(fields, 'plotId'), title: value(fields, 'title'), dueDate: value(fields, 'dueDate'),
    }, 'Field task added.')
    if (ok) onClose()
  }
  return <Editor title="Add a field task" description="Keep the next action visible to the assigned team." onClose={onClose}>
    <form className="stack" onSubmit={submit}>
      <div className="form-grid">
        <Field label="Task title" full><input name="title" required maxLength={120} placeholder="e.g. Check irrigation lines" /></Field>
        <Field label="Assigned plot"><PlotSelect plots={data.plots} /></Field>
        <Field label="Due date"><input name="dueDate" type="date" required defaultValue={today()} /></Field>
      </div>
      <Feedback error={portal.error} />
      <FormButtons submit="Create task" busy={portal.busy} onCancel={onClose} />
    </form>
  </Editor>
}

type EditorState =
  | { type: 'cycle'; plotId?: string }
  | { type: 'update'; cycleId: string }
  | { type: 'activity'; cycleId?: string }
  | { type: 'task' }
  | { type: 'expense' }
  | null

export default function ManagerPortal({ initial }: { initial: Snapshot }) {
  const portal = usePortal(initial)
  const { data, busy, error, notice, send } = portal
  const [tab, setTab] = useState('field')
  const [editor, setEditor] = useState<EditorState>(null)
  const [filter, setFilter] = useState<'all' | ActivityKind>('all')
  const [plotFilter, setPlotFilter] = useState('all')
  const plotById = useMemo(() => new Map(data.plots.map((plot) => [plot.id, plot])), [data.plots])
  const farmById = useMemo(() => new Map(data.farms.map((farm) => [farm.id, farm])), [data.farms])
  const cycleById = useMemo(() => new Map(data.cycles.map((cycle) => [cycle.id, cycle])), [data.cycles])
  const active = data.cycles.filter((cycle) => cycle.status === 'active')
  const orderedTasks = [...data.tasks].sort((a, b) => Number(a.complete) - Number(b.complete) || a.dueDate.localeCompare(b.dueDate))
  const openTasks = orderedTasks.filter((task) => !task.complete)
  const filteredActivities = data.activities.filter((entry) => (filter === 'all' || entry.kind === filter) && (plotFilter === 'all' || plotFilter === entry.plotId))
  const total = data.expenses.reduce((amount, expense) => amount + expense.amountNgn, 0)

  function navigate(next: string) {
    setEditor(null)
    setTab(next)
  }
  const close = () => setEditor(null)
  const start = (plotId?: string) => { setTab('cycles'); setEditor({ type: 'cycle', plotId }) }
  const log = (cycleId?: string) => { setTab('activity'); setEditor({ type: 'activity', cycleId }) }
  const update = (cycleId: string) => { setTab('cycles'); setEditor({ type: 'update', cycleId }) }
  const toggle = (task: Task) => { void send({ action: 'task.toggle', taskId: task.id, complete: !task.complete }, task.complete ? 'Task reopened.' : 'Task marked complete.') }
  const editingCycle = editor?.type === 'update' ? cycleById.get(editor.cycleId) : undefined

  return <PortalShell brand={data.branding} user={data.me} tabs={tabs} active={tab} onNavigate={navigate}>
    <div className="fm-content stack">
      {!editor ? <Feedback error={error} notice={notice} /> : null}
      {tab === 'field' ? <>
        <section className="fm-hero">
          <FieldPlotArt />
          <div className="fm-hero-content">
            <div className="fm-hero-eyebrow"><span /> FIELD OPERATIONS <b aria-hidden="true">/</b> {longDateFmt.format(new Date())}</div>
            <h1>Field desk</h1>
            <p>Manage your assigned plots, record field work and leave a clear record of the season.</p>
            <div className="fm-hero-actions">
              <button className="btn fm-on-dark" type="button" onClick={() => log()} disabled={!data.cycles.length}><Plus size={18} aria-hidden="true" /> Log activity</button>
              <button className="btn fm-ghost" type="button" onClick={() => start()} disabled={!data.plots.length}><Sprout size={17} aria-hidden="true" /> Start a cycle</button>
            </div>
          </div>
        </section>
        <div className="metric-grid fm-metrics">
          <Metric label="Assigned plots" value={data.plots.length} detail="Available to your account" icon={MapPin} />
          <Metric label="Active crop cycles" value={active.length} detail="Currently in production" icon={Sprout} />
          <Metric label="Open tasks" value={openTasks.length} detail="Across your assigned plots" icon={ClipboardList} />
        </div>
        <div className="fm-overview">
          <section className="panel fm-pane">
            <SectionHead title="In the ground" description="Active crop cycles and recorded growth stages."
              action={<button className="fm-text-link" type="button" onClick={() => navigate('cycles')}>All cycles <ArrowRight size={16} aria-hidden="true" /></button>} />
            <div className="fm-list">
              {active.length ? active.slice(0, 2).map((cycle) => <CycleItem key={cycle.id} cycle={cycle} plot={plotById.get(cycle.plotId)} onOpen={() => update(cycle.id)} />)
                : <Empty title="No active crop cycles" description="Start a cycle from an assigned plot to track its progress." />}
            </div>
          </section>
          <section className="panel fm-pane">
            <SectionHead title="Next in the field" description="Open tasks in due-date order."
              action={<button className="fm-text-link" type="button" onClick={() => navigate('work')}>Task list <ArrowRight size={16} aria-hidden="true" /></button>} />
            {openTasks.length ? <ul className="fm-task-list">
              {openTasks.slice(0, 4).map((task) => <TaskItem key={task.id} task={task} plot={plotById.get(task.plotId)} busy={busy} onToggle={() => toggle(task)} />)}
            </ul> : <Empty title="You’re caught up" description="Any open field tasks will appear here." />}
          </section>
        </div>
        <section className="panel fm-pane">
          <SectionHead title="Assigned land" description="Only plots delegated to your account are shown." />
          {data.plots.length ? <div className="fm-plot-grid">{data.plots.map((plot) => {
            const farm = farmById.get(plot.farmId)
            const activeCount = active.filter((cycle) => cycle.plotId === plot.id).length
            return <article className="fm-plot" key={plot.id}>
              <div className="fm-plot-meta"><span className="fm-glyph"><MapPin size={19} aria-hidden="true" /></span><Pill>{plot.code}</Pill></div>
              <h3>{plot.name}</h3>
              <p>{farm?.name ?? 'Estate'}{farm?.location ? ' · ' + farm.location : ''}</p>
              {plot.description ? <p>{plot.description}</p> : null}
              <div className="fm-plot-foot"><span>{shortNumber.format(plot.areaHa)} ha · {activeCount} active</span>
                <button className="fm-text-link" type="button" aria-label={'Start a cycle on ' + plot.code} onClick={() => start(plot.id)}><Plus size={15} aria-hidden="true" /> New cycle</button></div>
            </article>
          })}</div> : <Empty title="No plots assigned" description="An administrator can add plots to your field workspace." />}
        </section>
      </> : null}
      {tab === 'cycles' ? <>
        <PageHead eyebrow="Field ledger" title="Crop cycles" description="Track what’s growing on each plot, from preparation to harvest."
          action={<button className="btn btn-primary" type="button" onClick={() => start()} disabled={!data.plots.length || busy}><Plus size={18} aria-hidden="true" /> Start a cycle</button>} />
        {editor?.type === 'cycle' ? <NewCycle key={editor.plotId ?? 'new'} data={data} portal={portal} plotId={editor.plotId} onClose={close} /> : null}
        {editingCycle ? <UpdateCycle key={editingCycle.id} cycle={editingCycle} portal={portal} onClose={close} /> : null}
        <section className="panel fm-pane">
          <SectionHead title="Season records" description={'Across ' + data.plots.length + ' assigned plot' + (data.plots.length === 1 ? '' : 's') + '.'} />
          {data.cycles.length ? <div className="fm-plot-grid">{data.cycles.map((cycle) => <CycleItem key={cycle.id} cycle={cycle} plot={plotById.get(cycle.plotId)} onOpen={() => update(cycle.id)} onLog={() => log(cycle.id)} />)}</div>
            : <Empty title="No crop cycles yet" description="Choose Start a cycle to create the first season record." />}
        </section>
      </> : null}
      {tab === 'activity' ? <>
        <PageHead eyebrow="Field ledger" title="Activity log" description="Record planting, water, inputs, harvests and field observations in one place."
          action={<button className="btn btn-primary" type="button" onClick={() => log()} disabled={!data.cycles.length || busy}><Plus size={18} aria-hidden="true" /> Log activity</button>} />
        {editor?.type === 'activity' ? <NewActivity key={editor.cycleId ?? 'new'} data={data} portal={portal} cycleId={editor.cycleId} onClose={close} /> : null}
        <section className="panel fm-pane">
          <SectionHead title="Recorded in the field" description={filteredActivities.length + ' ' + (filteredActivities.length === 1 ? 'entry' : 'entries')} />
          <div className="fm-filter">
            <Field label="Filter by activity"><select aria-label="Filter by activity" value={filter} onChange={(event) => setFilter(event.target.value as typeof filter)}>
              <option value="all">All activities</option>
              {Object.entries(activityKinds).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select></Field>
            <Field label="Filter by plot"><select aria-label="Filter by plot" value={plotFilter} onChange={(event) => setPlotFilter(event.target.value)}>
              <option value="all">All assigned plots</option>
              {data.plots.map((plot) => <option key={plot.id} value={plot.id}>{plot.code} · {plot.name}</option>)}
            </select></Field>
          </div>
          {filteredActivities.length ? <div className="fm-entries">
            {filteredActivities.map((entry) => <ActivityRow key={entry.id} entry={entry} plot={plotById.get(entry.plotId)} cycle={cycleById.get(entry.cycleId)} />)}
          </div> : <Empty title="No matching field entries" description={data.cycles.length ? 'Try another filter or log an activity to start the record.' : 'Start a crop cycle before logging activity.'} />}
        </section>
      </> : null}
      {tab === 'work' ? <>
        <PageHead eyebrow="Field ledger" title="Tasks & inputs" description="Plan next steps and keep an internal record of the resources used on your plots." />
        {editor?.type === 'task' ? <TaskForm data={data} portal={portal} onClose={close} /> : null}
        {editor?.type === 'expense' ? <ExpenseForm data={data} portal={portal} onClose={close} /> : null}
        <div className="fm-overview fm-work">
          <section className="panel fm-pane">
            <SectionHead title="Field tasks" description={openTasks.length + ' open'}
              action={<button type="button" className="btn btn-secondary" disabled={!data.plots.length || busy} onClick={() => setEditor({ type: 'task' })}><Plus size={17} aria-hidden="true" /> Add task</button>} />
            {orderedTasks.length ? <ul className="fm-task-list">
              {orderedTasks.map((task) => <TaskItem key={task.id} task={task} plot={plotById.get(task.plotId)} busy={busy} onToggle={() => toggle(task)} />)}
            </ul> : <Empty title="No tasks yet" description="Add a task to track your next field action." />}
          </section>
          <section className="panel fm-pane">
            <SectionHead title="Inputs & expenses" description="Internal records, not payments."
              action={<button type="button" className="btn btn-secondary" disabled={!data.cycles.length || busy} onClick={() => setEditor({ type: 'expense' })}><Plus size={17} aria-hidden="true" /> Add expense</button>} />
            <div className="fm-expense-total"><Package size={21} aria-hidden="true" /><span>Total recorded</span><strong>{ngn.format(total)}</strong></div>
            {data.expenses.length ? <ul className="fm-expense-list">
              {data.expenses.map((expense) => <li key={expense.id}><div><strong>{expense.label}</strong><small>{expense.category} · {plotById.get(expense.plotId)?.code ?? 'Plot'} · {stamp(expense.date)}</small></div>
                <b>{ngn.format(expense.amountNgn)}</b></li>)}
            </ul> : <Empty title="No expenses recorded" description="Add the first input or cost for an existing crop cycle." />}
          </section>
        </div>
      </> : null}
    </div>
  </PortalShell>
}
