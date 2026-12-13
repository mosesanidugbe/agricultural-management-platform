'use client'

import { preparePhoto } from '@/lib/prepare-photo'
import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import {
  ArrowRight, CalendarDays, Camera, Check,
  ClipboardList, Droplet, Flag, Grid2X2, Leaf, MapPin, NotebookPen,
  Plus, Sprout, Wheat, X,
} from 'lucide-react'
import {
  activityKinds, assessmentChoices, assessmentFieldLabels, assessmentLabel, inputUnits, unassessed,
  type Activity, type ActivityInput, type ActivityKind, type Assessment, type AssessmentField,
  type Cycle, type InputKind, type InputUnit, type Observation, type ObservationInput, type Plot, type ScheduleRevision, type Snapshot, type Task,
} from '../lib/contracts'
import { stagesForCrop } from '../lib/crop-stages'
import { farmToday } from '../lib/production-timeline'
import { InputLedger } from './InputLedger'
import { CropCycleBadge, ProductionTimeline } from './ProductionTimeline'
import { ResponsiveFilters } from './motion'
import { Empty, Feedback, Metric, PageHead, Pill, PortalShell, SectionHead, usePortal } from './ui'
import './manager.css'

const tabs = [
  { id: 'field', label: 'Field desk', icon: Grid2X2 },
  { id: 'cycles', label: 'Crop cycles', icon: Sprout },
  { id: 'activity', label: 'Activity log', icon: NotebookPen },
  { id: 'work', label: 'Tasks & inputs', icon: ClipboardList },
]
const kindIcons = { planting: Sprout, irrigation: Droplet, fertilization: Leaf, harvest: Wheat, incident: Flag, observation: NotebookPen }
const shortNumber = new Intl.NumberFormat('en-NG', { maximumFractionDigits: 2 })
const dateFmt = new Intl.DateTimeFormat('en-NG', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const longDateFmt = new Intl.DateTimeFormat('en-NG', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Africa/Lagos' })

const today = farmToday
const assessmentFields = Object.keys(assessmentChoices) as AssessmentField[]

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

function Editor({ title, description, children, onClose, badge }: { title: string; description?: string; children: ReactNode; onClose: () => void; badge?: ReactNode }) {
  const anchor = useRef<HTMLElement>(null)
  useEffect(() => {
    anchor.current?.scrollIntoView({ block: 'start', behavior: 'instant' })
    anchor.current?.focus({ preventScroll: true })
  }, [])
  return <section className="panel fm-editor" aria-label={title} ref={anchor} tabIndex={-1}>
    <header className="fm-editor-head">
      <SectionHead title={title} description={description} />
      <div className="fm-editor-tools">
        {badge}
        <button className="fm-icon-btn" type="button" onClick={onClose} aria-label={'Close ' + title.toLowerCase()}><X size={19} /></button>
      </div>
    </header>
    {children}
  </section>
}

function FormButtons({ submit, busy, disabled, onCancel }: { submit: string; busy: boolean; disabled?: boolean; onCancel: () => void }) {
  return <div className="fm-form-actions">
    <button type="submit" className="btn btn-primary" disabled={busy || disabled}><Check size={17} aria-hidden="true" />{busy ? 'Saving…' : submit}</button>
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

function historyFor(events: Observation[], cycleId: string) {
  return events.filter((event) => event.cycleId === cycleId)
    .sort((a, b) => b.observedOn.localeCompare(a.observedOn) || b.createdAt.localeCompare(a.createdAt))
}

function CycleItem({ cycle, plot, observations, onOpen, onLog }: { cycle: Cycle; plot?: Plot; observations: Observation[]; onOpen: () => void; onLog?: () => void }) {
  const stage = historyFor(observations, cycle.id).find((event) => event.kind === 'stage')
  return <article className="fm-cycle-card">
    <div className="fm-cycle-heading">
      <span className="fm-glyph"><Sprout size={19} aria-hidden="true" /></span>
      <div className="fm-cycle-caption"><strong>{cycle.crop}</strong><small>{plot?.code ?? 'Plot'}{cycle.variety ? ' · ' + cycle.variety : ''}</small></div>
      <CropCycleBadge cycle={cycle} />
    </div>
    <div className="fm-cycle-timeline"><ProductionTimeline cycle={cycle} compact /></div>
    <div className="fm-stage-current">
      <span><Leaf size={15} aria-hidden="true" /> Observed stage</span>
      <strong>{stage?.stageLabel ?? 'Not observed yet'}</strong>
      {stage ? <time dateTime={stage.observedOn}>{stamp(stage.observedOn)}</time> : null}
    </div>
    <div className="fm-cycle-foot">
      <div className="fm-inline-actions">
        {onLog ? <button type="button" className="fm-text-link" onClick={onLog}>Log activity</button> : null}
        <button type="button" className="fm-text-link" onClick={onOpen} aria-label={'Open ' + cycle.crop + ' cycle'}>Cycle details <ArrowRight size={14} aria-hidden="true" /></button>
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
      plantingDate: value(fields, 'plantingDate') || undefined,
    }, 'Crop cycle created.')
    if (ok) onClose()
  }
  return <Editor title="Start a crop cycle" description="Add a season record. Enter a planting date only once planting has taken place." onClose={onClose}>
    <form onSubmit={submit} className="stack">
      <div className="form-grid">
        <Field label="Assigned plot" full><PlotSelect plots={data.plots} first={plotId} /></Field>
        <Field label="Crop"><input name="crop" placeholder="e.g. Tomatoes" required maxLength={80} /></Field>
        <Field label="Variety" hint="Optional"><input aria-label="Variety" name="variety" placeholder="e.g. Roma VF" maxLength={80} /></Field>
        <Field label="Start date" hint="Start of the cycle record, including preparation."><input aria-label="Start date" name="startDate" type="date" required defaultValue={today()} /></Field>
        <Field label="Actual planting date" hint="Leave blank if planting hasn’t happened."><input aria-label="Actual planting date" name="plantingDate" type="date" max={today()} /></Field>
        <Field label="Estimated harvest date" hint="Optional. This is a planning date, not a prediction."><input aria-label="Estimated harvest date" name="targetDate" type="date" /></Field>
      </div>
      <Feedback error={portal.error} />
      <FormButtons submit="Create cycle" busy={portal.busy} onCancel={onClose} />
    </form>
  </Editor>
}

type PhotoSelection = { file?: File; url?: string; error?: string; pending?: boolean }

function PhotoPicker({ selection, onChange, label }: { selection: PhotoSelection; onChange: (selection: PhotoSelection) => void; label: string }) {
  const help = useId()
  const input = useRef<HTMLInputElement>(null)
  const sequence = useRef(0)
  useEffect(() => () => { sequence.current++ }, [])
  useEffect(() => {
    return () => { if (selection.url) URL.revokeObjectURL(selection.url) }
  }, [selection.url])
  return <div className="fm-photo-area fm-full">
    <label className="fm-photo-select">
      <span className="fm-glyph"><Camera size={20} aria-hidden="true" /></span>
      <span><strong>{label}</strong><small id={help}>Optional · JPEG, PNG or WebP · large photos resized before upload</small></span>
      <input ref={input} type="file" aria-label={label} aria-describedby={help} accept="image/jpeg,image/png,image/webp"
        onChange={(event) => {
          const file = event.target.files?.[0]
          const attempt = ++sequence.current
          if (!file) return onChange({})
          onChange({ pending: true })
          void preparePhoto(file).then(prepared => {
            if (attempt === sequence.current) onChange({ file: prepared, url: URL.createObjectURL(prepared) })
          }, error => {
            if (attempt === sequence.current) onChange({ error: error instanceof Error ? error.message : 'This photo could not be prepared.' })
          })
        }} />
    </label>
    {selection.file && selection.url ? <div className="fm-photo-preview">
      <img src={selection.url} alt="Selected photograph" /><span>{selection.file.name}</span>
    </div> : null}
    {selection.pending ? <small role="status">Preparing photo…</small> : null}
    {selection.error ? <div className="fm-inline-error" role="alert">{selection.error}</div> : null}
    {selection.file || selection.error || selection.pending ? <button className="fm-text-link" type="button" onClick={() => {
      sequence.current++
      if (input.current) input.current.value = ''
      onChange({})
    }}><X size={15} aria-hidden="true" /> Remove photo</button> : null}
  </div>
}

function ObservationForm({ cycle, kind, portal, onDone, onCancel }: {
  cycle: Cycle; kind: ObservationInput['kind']; portal: Portal; onDone: () => void; onCancel: () => void
}) {
  const [photo, setPhoto] = useState<PhotoSelection>({})
  const isStage = kind === 'stage'
  const options = stagesForCrop(cycle.crop)
  const recommended = 'Recommended actions'
  const latestObservationDate = cycle.completedDate ?? today()
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (photo.error || photo.pending) return
    const fields = new FormData(event.currentTarget)
    const common = {
      cycleId: cycle.id, observedOn: value(fields, 'observedOn'), notes: value(fields, 'notes'),
      customerVisible: fields.has('customerVisible'),
    }
    let entry: ObservationInput
    if (isStage) {
      entry = { ...common, kind: 'stage', stageKey: value(fields, 'stageKey') }
    } else {
      const assessment = { ...unassessed, recommendedActions: value(fields, 'recommendedActions') }
      for (const key of assessmentFields) Object.assign(assessment, { [key]: value(fields, key) })
      entry = { ...common, kind: 'assessment', assessment }
    }
    if (await portal.observe(entry, photo.file)) onDone()
  }
  const notesLabel = isStage ? 'Observation notes' : 'Additional observations'
  return <section className="fm-detail-box fm-subeditor" aria-label={isStage ? 'Development stage entry' : 'Field assessment entry'}>
    <SectionHead title={isStage ? 'Record a development stage' : 'Record field conditions'}
      description={isStage
        ? 'Choose the stage you actually observed. The calendar will never select it for you.'
        : 'Describe what you saw in the field. These ratings are qualitative observations, not measurements.'} />
    <form className="stack" onSubmit={submit}>
      <div className="form-grid">
        <Field label="Observation date"><input aria-label="Observation date" name="observedOn" type="date" min={cycle.startDate} max={latestObservationDate} defaultValue={latestObservationDate} required /></Field>
        {isStage ? <Field label="Observed stage">
          <select aria-label="Observed stage" name="stageKey" defaultValue="" required>
            <option value="" disabled>Select a stage for {cycle.crop}</option>
            {options.map(({ key, label }) => <option key={key} value={key}>{label}</option>)}
          </select>
        </Field> : assessmentFields.map((key) => <Field key={key} label={assessmentFieldLabels[key]}>
          <select aria-label={assessmentFieldLabels[key]} name={key} defaultValue="not_assessed">
            {Object.entries(assessmentChoices[key]).map(([choice, label]) => <option key={choice} value={choice}>{label}</option>)}
          </select>
        </Field>)}
        <Field label={notesLabel} full hint={isStage ? 'Optional. Note where you observed it and any variation across the plot.' : 'Optional. Record context for the conditions you observed.'}>
          <textarea aria-label={notesLabel} name="notes" rows={3} maxLength={2400}
            placeholder={isStage ? 'e.g. Silks were visible in the south rows.' : 'e.g. Lower rows stayed wet after yesterday’s rain.'} />
        </Field>
        {!isStage ? <Field label={recommended} full>
          <textarea aria-label={recommended} name="recommendedActions" rows={3} maxLength={1600}
            placeholder="e.g. Inspect the lower rows after drainage." />
        </Field> : null}
        <PhotoPicker label="Supporting photo" selection={photo} onChange={setPhoto} />
        <label className="fm-visibility fm-full">
          <input type="checkbox" name="customerVisible" aria-label="Share observation with customer" defaultChecked={isStage} />
          <span><strong>Share observation with customer</strong><small>Shared entries and photos may appear in their timeline and farm report.</small></span>
        </label>
      </div>
      <Feedback error={portal.error} />
      <FormButtons submit={isStage ? 'Save stage observation' : 'Save field assessment'} busy={portal.busy || Boolean(photo.error || photo.pending)} onCancel={onCancel} />
    </form>
  </section>
}

type CycleAction = 'stage' | 'assessment' | 'planting' | 'estimate' | 'completion'

function ScheduleForm({ cycle, kind, portal, onDone, onCancel }: {
  cycle: Cycle; kind: Exclude<CycleAction, 'stage' | 'assessment'>; portal: Portal; onDone: () => void; onCancel: () => void
}) {
  const planting = kind === 'planting'
  const estimate = kind === 'estimate'
  const label = planting ? 'Actual planting date' : estimate ? 'Estimated harvest date' : 'Actual completion date'
  const submitLabel = planting ? 'Save planting date' : estimate ? 'Save harvest estimate' : 'Save completion'
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const date = value(fields, 'date')
    const ok = planting
      ? await portal.send({ action: 'cycle.planting', cycleId: cycle.id, plantingDate: date }, 'Actual planting date saved.')
      : estimate
        ? await portal.send({ action: 'cycle.estimate', cycleId: cycle.id, targetDate: date, reason: value(fields, 'reason') }, 'Estimated harvest date revised.')
        : await portal.send({ action: 'cycle.complete', cycleId: cycle.id, completedDate: date }, 'Actual completion recorded.')
    if (ok) onDone()
  }
  return <section className="fm-detail-box fm-subeditor" aria-label={label + ' entry'}>
    <SectionHead title={planting ? 'Record the planting date' : estimate ? 'Revise the harvest estimate' : 'Record actual completion'}
      description={planting
        ? 'Use the actual date the crop was planted, not the start of land preparation.'
        : estimate
          ? 'This updates the production timeline. The previous estimate, reason and editor stay in the staff record.'
          : 'Use the actual date that the cycle finished. This freezes its calendar duration without making a maturity assessment.'} />
    <form className="stack" onSubmit={submit}>
      <div className="form-grid">
        <Field label={label} full>
          <input type="date" name="date" aria-label={label} required min={kind === 'completion' ? cycle.plantingDate ?? undefined : cycle.startDate}
            max={estimate ? undefined : today()}
            defaultValue={planting ? cycle.plantingDate ?? '' : estimate ? cycle.targetDate ?? '' : cycle.completedDate ?? ''} />
        </Field>
        {estimate ? <Field label="Reason for revision" full>
          <textarea aria-label="Reason for revision" name="reason" rows={3} maxLength={500} required
            placeholder="e.g. Planting was staggered after heavy rain." />
        </Field> : null}
      </div>
      <Feedback error={portal.error} />
      <FormButtons submit={submitLabel} busy={portal.busy} onCancel={onCancel} />
    </form>
  </section>
}

function AssessmentDetails({ assessment }: { assessment: Assessment }) {
  return <>
    <p className="fm-history-qualitative">Field observations, not measurements</p>
    <dl className="fm-assessment-values">{assessmentFields.map((key) => <div key={key}>
      <dt>{assessmentFieldLabels[key]}</dt><dd>{assessmentLabel(key, assessment[key])}</dd>
    </div>)}</dl>
    {assessment.recommendedActions ? <p className="fm-entry-note"><strong>Recommended actions: </strong>{assessment.recommendedActions}</p> : null}
  </>
}

function ObservationRow({ entry }: { entry: Observation }) {
  const title = entry.kind === 'stage' ? entry.stageLabel : 'Field assessment'
  return <li className="fm-history-row">
    <div className="fm-history-header">
      <div><p className="fm-entry-kicker">{entry.kind === 'stage' ? 'Development stage' : 'Crop condition'}</p><h3>{title}</h3></div>
      <Pill tone={entry.customerVisible ? 'green' : 'neutral'}>{entry.customerVisible ? 'Shared with customer' : 'Internal only'}</Pill>
    </div>
    <p className="fm-entry-context"><time dateTime={entry.observedOn}>{stamp(entry.observedOn)}</time> · {entry.actorName}</p>
    {entry.notes ? <p className="fm-entry-note">{entry.notes}</p> : null}
    {entry.kind === 'assessment' ? <AssessmentDetails assessment={entry.assessment} /> : null}
    {entry.photoId ? <a className="fm-history-photo" href={'/api/photos/' + entry.photoId} target="_blank" rel="noopener noreferrer">
      <img src={'/api/photos/' + entry.photoId} alt={'Supporting photograph: ' + title} loading="lazy" />
      <span><Camera size={15} aria-hidden="true" /> Open supporting photo <ArrowRight size={14} aria-hidden="true" /></span>
    </a> : null}
  </li>
}

function CycleHistory({ observations, revisions }: { observations: Observation[]; revisions: ScheduleRevision[] }) {
  return <div className="fm-cycle-history">
    <details className="fm-detail-box">
      <summary>Observation history <span className="fm-history-count">{observations.length}</span></summary>
      {observations.length ? <ol className="fm-history-list">{observations.map((entry) => <ObservationRow key={entry.id} entry={entry} />)}</ol>
        : <p className="fm-detail-empty">No development stage or field assessment recorded yet.</p>}
    </details>
    <details className="fm-detail-box">
      <summary>Harvest estimate revisions <span className="fm-history-count">{revisions.length}</span></summary>
      {revisions.length ? <ol className="fm-history-list">{revisions.map((entry) => <li className="fm-history-row" key={entry.id}>
        <h3>{stamp(entry.previousDate)} <span aria-label="changed to">→</span> {stamp(entry.newDate)}</h3>
        <p className="fm-entry-context"><time dateTime={entry.createdAt}>{stamp(entry.createdAt)}</time> · {entry.actorName}</p>
        <p className="fm-entry-note">{entry.reason}</p>
      </li>)}</ol> : <p className="fm-detail-empty">No harvest estimate revisions recorded yet.</p>}
    </details>
  </div>
}

function UpdateCycle({ cycle, portal, onClose }: { cycle: Cycle; portal: Portal; onClose: () => void }) {
  const [mode, setMode] = useState<CycleAction | null>(null)
  const editorAnchor = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (mode) {
      editorAnchor.current?.scrollIntoView({ block: 'start', behavior: 'instant' })
      editorAnchor.current?.focus({ preventScroll: true })
    }
  }, [mode])
  const observations = historyFor(portal.data.observations, cycle.id)
  const revisions = portal.data.revisions.filter((event) => event.cycleId === cycle.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const stage = observations.find((entry) => entry.kind === 'stage')
  const closed = cycle.status === 'completed' && Boolean(cycle.completedDate)
  const done = () => setMode(null)
  const choose = (next: CycleAction) => () => setMode(next)
  return <Editor title={cycle.crop + ' cycle details'} description="The timeline tracks time. Observations are recorded separately by the field team." onClose={onClose} badge={<CropCycleBadge cycle={cycle} />}>
    <div className="stack fm-cycle-details">
      {!mode ? <Feedback notice={portal.notice} /> : null}
      <div className="fm-detail-grid">
        <section className="fm-detail-box"><ProductionTimeline cycle={cycle} /></section>
        <section className="fm-detail-box">
          <SectionHead title="Observed development stage" />
          <p className="fm-detail-stage">{stage?.stageLabel ?? 'Not observed yet'}</p>
          <p className="fm-detail-empty">{stage ? 'Observed ' + stamp(stage.observedOn) : 'Record what you see in the field.'}</p>
          <div className="fm-detail-actions">
            <button className="btn btn-primary" type="button" onClick={choose('stage')}><Leaf size={16} aria-hidden="true" /> Record development stage</button>
            <button className="btn btn-secondary" type="button" onClick={choose('assessment')}><ClipboardList size={16} aria-hidden="true" /> Record field assessment</button>
          </div>
        </section>
      </div>
      {!closed ? <div className="fm-detail-box">
        <SectionHead title="Production dates" description="Keep actual dates separate from the harvest estimate." />
        <div className="fm-detail-actions">
          <button className="btn btn-secondary" type="button" onClick={choose('planting')}><Sprout size={16} aria-hidden="true" /> Record planting date</button>
          <button className="btn btn-secondary" type="button" onClick={choose('estimate')}><CalendarDays size={16} aria-hidden="true" /> Revise harvest estimate</button>
          <button className="btn btn-secondary" type="button" disabled={!cycle.plantingDate} onClick={choose('completion')}><Check size={16} aria-hidden="true" /> Record completion</button>
        </div>
        {!cycle.plantingDate ? <p className="fm-detail-empty fm-date-hint">Record an actual planting date before closing this cycle.</p> : null}
      </div> : null}
      {mode ? <div className="fm-editor-anchor" ref={editorAnchor} tabIndex={-1}>
        {mode === 'stage' || mode === 'assessment' ? <ObservationForm key={mode} kind={mode} cycle={cycle} portal={portal} onDone={done} onCancel={done} /> : null}
        {mode === 'planting' || mode === 'estimate' || mode === 'completion' ? <ScheduleForm key={mode} kind={mode} cycle={cycle} portal={portal} onDone={done} onCancel={done} /> : null}
      </div> : null}
      <CycleHistory observations={observations} revisions={revisions} />
    </div>
  </Editor>
}

function NewActivity({ data, portal, cycleId, onClose }: { data: Snapshot; portal: Portal; cycleId?: string; onClose: () => void }) {
  const [kind, setKind] = useState<ActivityKind>('observation')
  const [shared, setShared] = useState(true)
  const [photo, setPhoto] = useState<PhotoSelection>({})

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (photo.error || photo.pending) return
    const fields = new FormData(event.currentTarget)
    const input: ActivityInput = {
      cycleId: value(fields, 'cycleId'), kind, date: value(fields, 'date'), title: value(fields, 'title'),
      notes: value(fields, 'notes'), customerVisible: shared,
      ...(kind === 'harvest' ? { harvestKg: Number(value(fields, 'weight')) } : {}),
    }
    if (await portal.upload(input, photo.file)) onClose()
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
        <PhotoPicker label="Progress photo" selection={photo} onChange={setPhoto} />
        <label className="fm-visibility fm-full">
          <input type="checkbox" name="shared" checked={shared} onChange={(event) => setShared(event.target.checked)} />
          <span><strong>Share with customer</strong><small>Shared entries may appear in their timeline and farm report.</small></span>
        </label>
      </div>
      <Feedback error={portal.error} />
      <FormButtons submit="Save activity" busy={portal.busy || Boolean(photo.error || photo.pending)} onCancel={onClose} />
    </form>
  </Editor>
}

function InputForm({ mode, data, portal, onClose }: { mode: 'input' | 'movement'; data: Snapshot; portal: Portal; onClose: () => void }) {
  const availablePlots = mode === 'input' ? data.plots : data.plots.filter(plot => data.inputItems.some(item => item.plotId === plot.id))
  const [plotId, setPlotId] = useState(availablePlots.length === 1 ? availablePlots[0].id : '')
  const [itemId, setItemId] = useState('')
  const [kind, setKind] = useState<InputKind>('acquired')
  const items = data.inputItems.filter(item => item.plotId === plotId)
  const item = items.find(item => item.id === itemId)
  const cycles = data.cycles.filter(cycle => cycle.plotId === plotId)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const cycleId = value(fields, 'cycleId')
    const movement = { action: 'input.record' as const, plotId, itemId, date: value(fields, 'date'),
      quantity: Number(value(fields, 'quantity')), notes: value(fields, 'notes') }
    const ok = mode === 'input'
      ? await portal.send({ action: 'input.create', plotId, name: value(fields, 'name'), unit: value(fields, 'unit') as InputUnit }, 'Input added. Record what is on hand as an acquisition.')
      : await portal.send(kind === 'applied' ? { ...movement, kind, cycleId } : { ...movement, kind, ...(cycleId && { cycleId }) },
        kind === 'applied' ? 'Application recorded.' : 'Acquisition recorded.')
    if (ok) onClose()
  }
  return <Editor title={mode === 'input' ? 'Add input' : 'Record input movement'}
    description={mode === 'input' ? 'Create an inventory item with a consistent unit for this plot.' : 'Acquisitions add to stock. Applications record what was used on a crop cycle.'} onClose={onClose}>
    <form className="stack" onSubmit={submit}>
      <div className="form-grid">
        <Field label="Assigned plot"><select name="plotId" required value={plotId} onChange={event => { setPlotId(event.target.value); setItemId('') }}>
          <option value="" disabled>Choose an assigned plot</option>
          {availablePlots.map(plot => <option key={plot.id} value={plot.id}>{plot.code} · {plot.name}</option>)}
        </select></Field>
        {mode === 'input' ? <>
          <Field label="Unit"><select name="unit" required defaultValue=""><option value="" disabled>Choose a unit</option>
            {inputUnits.map(unit => <option key={unit}>{unit}</option>)}
          </select></Field>
          <Field label="Input name" full><input name="name" required maxLength={120} placeholder="e.g. Compost" /></Field>
        </> : <>
          <Field label="Movement type"><select value={kind} onChange={event => setKind(event.target.value as InputKind)}>
            <option value="acquired">Acquisition</option><option value="applied">Application</option>
          </select></Field>
          <Field label="Input"><select name="itemId" required value={itemId} disabled={!plotId} onChange={event => setItemId(event.target.value)}>
            <option value="" disabled>Choose an input</option>
            {items.map(input => <option key={input.id} value={input.id}>{input.name} ({input.unit})</option>)}
          </select></Field>
          <Field label="Quantity" hint={item ? item.onHand + ' ' + item.unit + ' currently on hand' : undefined}>
            <input name="quantity" type="number" inputMode="decimal" min=".001" max="1000000" step=".001" required />
          </Field>
          <Field label="Movement date"><input name="date" type="date" required defaultValue={today()} max={today()} /></Field>
          <Field label={kind === 'applied' ? 'Crop cycle' : 'Crop cycle (optional)'}>
            <select key={plotId + kind} name="cycleId" required={kind === 'applied'} disabled={!plotId || !cycles.length} defaultValue="">
              <option value="">{kind === 'applied' ? (cycles.length ? 'Choose a crop cycle' : 'No crop cycles on this plot') : 'No cycle specified'}</option>
              {cycles.map(cycle => <option key={cycle.id} value={cycle.id}>{cycle.crop} · {stamp(cycle.startDate)}</option>)}
            </select>
          </Field>
          <Field label="Notes (optional)" full><textarea name="notes" maxLength={500} rows={2} placeholder="e.g. Applied to the south beds" /></Field>
        </>}
      </div>
      <Feedback error={portal.error} />
      <FormButtons submit={mode === 'input' ? 'Save input' : 'Save movement'}
        busy={portal.busy} disabled={mode === 'movement' && (!item || (kind === 'applied' && !cycles.length))} onCancel={onClose} />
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
  | { type: 'input' | 'movement' }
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
            <SectionHead title="In the ground" description="Active timelines and development stages observed in the field."
              action={<button className="fm-text-link" type="button" onClick={() => navigate('cycles')}>All cycles <ArrowRight size={16} aria-hidden="true" /></button>} />
            <div className="fm-list">
              {active.length ? active.slice(0, 2).map((cycle) => <CycleItem key={cycle.id} cycle={cycle} plot={plotById.get(cycle.plotId)} observations={data.observations} onOpen={() => update(cycle.id)} />)
                : <Empty title="No active crop cycles" description="Start a cycle on an assigned plot to record production dates and observations." />}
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
        <PageHead eyebrow="Field ledger" title="Crop cycles" description="Track the production calendar and what you observe in the field."
          action={<button className="btn btn-primary" type="button" onClick={() => start()} disabled={!data.plots.length || busy}><Plus size={18} aria-hidden="true" /> Start a cycle</button>} />
        {editor?.type === 'cycle' ? <NewCycle key={editor.plotId ?? 'new'} data={data} portal={portal} plotId={editor.plotId} onClose={close} /> : null}
        {editingCycle ? <UpdateCycle key={editingCycle.id} cycle={editingCycle} portal={portal} onClose={close} /> : null}
        <section className="panel fm-pane">
          <SectionHead title="Season records" description={'Across ' + data.plots.length + ' assigned plot' + (data.plots.length === 1 ? '' : 's') + '.'} />
          {data.cycles.length ? <div className="fm-plot-grid">{data.cycles.map((cycle) => <CycleItem key={cycle.id} cycle={cycle} plot={plotById.get(cycle.plotId)} observations={data.observations} onOpen={() => update(cycle.id)} onLog={() => log(cycle.id)} />)}</div>
            : <Empty title="No crop cycles yet" description="Choose Start a cycle to create the first season record." />}
        </section>
      </> : null}
      {tab === 'activity' ? <>
        <PageHead eyebrow="Field ledger" title="Activity log" description="Record planting, water, inputs, harvests and field observations in one place."
          action={<button className="btn btn-primary" type="button" onClick={() => log()} disabled={!data.cycles.length || busy}><Plus size={18} aria-hidden="true" /> Log activity</button>} />
        {editor?.type === 'activity' ? <NewActivity key={editor.cycleId ?? 'new'} data={data} portal={portal} cycleId={editor.cycleId} onClose={close} /> : null}
        <section className="panel fm-pane">
          <SectionHead title="Recorded in the field" description={filteredActivities.length + ' ' + (filteredActivities.length === 1 ? 'entry' : 'entries')} />
          <ResponsiveFilters label="Filter activities" className="fm-filter" count={Number(filter!=='all')+Number(plotFilter!=='all')}>
            <Field label="Filter by activity"><select aria-label="Filter by activity" value={filter} onChange={(event) => setFilter(event.target.value as typeof filter)}>
              <option value="all">All activities</option>
              {Object.entries(activityKinds).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select></Field>
            <Field label="Filter by plot"><select aria-label="Filter by plot" value={plotFilter} onChange={(event) => setPlotFilter(event.target.value)}>
              <option value="all">All assigned plots</option>
              {data.plots.map((plot) => <option key={plot.id} value={plot.id}>{plot.code} · {plot.name}</option>)}
            </select></Field>
          </ResponsiveFilters>
          {filteredActivities.length ? <div className="fm-entries">
            {filteredActivities.map((entry) => <ActivityRow key={entry.id} entry={entry} plot={plotById.get(entry.plotId)} cycle={cycleById.get(entry.cycleId)} />)}
          </div> : <Empty title="No matching field entries" description={data.cycles.length ? 'Try another filter or log an activity to start the record.' : 'Start a crop cycle before logging activity.'} />}
        </section>
      </> : null}
      {tab === 'work' ? <>
        <PageHead eyebrow="Field ledger" title="Tasks & inputs" description="Plan next steps and keep an internal record of the resources used on your plots." />
        {editor?.type === 'task' ? <TaskForm data={data} portal={portal} onClose={close} /> : null}
        {editor?.type === 'input' || editor?.type === 'movement' ? <InputForm key={editor.type} mode={editor.type} data={data} portal={portal} onClose={close} /> : null}
        <div className="fm-overview fm-work">
          <section className="panel fm-pane">
            <SectionHead title="Field tasks" description={openTasks.length + ' open'}
              action={<button type="button" className="btn btn-secondary" disabled={!data.plots.length || busy} onClick={() => setEditor({ type: 'task' })}><Plus size={17} aria-hidden="true" /> Add task</button>} />
            {orderedTasks.length ? <ul className="fm-task-list">
              {orderedTasks.map((task) => <TaskItem key={task.id} task={task} plot={plotById.get(task.plotId)} busy={busy} onToggle={() => toggle(task)} />)}
            </ul> : <Empty title="No tasks yet" description="Add a task to track your next field action." />}
          </section>
          <section className="panel fm-pane">
            <SectionHead title="Inputs" description="Stock quantities and what was acquired or applied on each plot."
              action={<div className="input-actions">
                <button type="button" className="btn btn-secondary" disabled={!data.plots.length || busy} onClick={() => setEditor({ type: 'input' })}><Plus size={17} aria-hidden="true" /> Add input</button>
                <button type="button" className="btn btn-secondary" disabled={!data.inputItems.length || busy} onClick={() => setEditor({ type: 'movement' })}>Record movement</button>
              </div>} />
            <InputLedger data={data} />
          </section>
        </div>
      </> : null}
    </div>
  </PortalShell>
}
