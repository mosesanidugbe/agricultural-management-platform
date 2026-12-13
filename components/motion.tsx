'use client'

import { useEffect, useId, useRef, useState, useSyncExternalStore, type MouseEvent, type ReactNode } from 'react'
import { SlidersHorizontal, X } from 'lucide-react'

type Surface = 'drawer' | 'account' | 'sheet'
type Close = (after?: () => void) => void
const mobileViewport = '(max-width: 760px)'
const isMobile = () => window.matchMedia(mobileViewport).matches
const serverIsMobile = () => false
function subscribeViewport(update: () => void) {
  const query = window.matchMedia(mobileViewport)
  query.addEventListener('change', update)
  return () => query.removeEventListener('change', update)
}

/** Native modal supplies the top layer, inert background and keyboard focus containment. */
export function Overlay({
  surface, title, id, renderTrigger, children,
}: {
  surface: Surface
  title: string
  id?: string
  renderTrigger: (props: { id: string; open: boolean; show: (event: MouseEvent<HTMLButtonElement>) => void }) => ReactNode
  children: (close: Close) => ReactNode
}) {
  const uid = useId()
  const dialogId = id ?? uid
  const dialog = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLElement | null>(null)
  const closing = useRef(false)
  const afterClose = useRef<(() => void) | undefined>(undefined)
  const fallback = useRef<number | undefined>(undefined)
  const pointerOnBackdrop = useRef(false)
  const [open, setOpen] = useState(false)
  const [exiting, setExiting] = useState(false)

  function finish() {
    window.clearTimeout(fallback.current)
    if (!dialog.current?.open) return
    dialog.current.close()
    closing.current = false
    setOpen(false)
    setExiting(false)
    const next = afterClose.current
    afterClose.current = undefined
    if (next) next()
    else if (trigger.current?.getClientRects().length) trigger.current.focus({ preventScroll: true })
  }

  const close: Close = (after) => {
    if (!dialog.current?.open || closing.current) return
    afterClose.current = after
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      finish()
      return
    }
    closing.current = true
    setExiting(true)
    // Fallback for interrupted animations, including a viewport change during exit.
    fallback.current = window.setTimeout(finish, 400)
  }

  function show(event: MouseEvent<HTMLButtonElement>) {
    if (!dialog.current || dialog.current.open) return
    // Pointer activation does not necessarily focus a button (notably in Safari).
    trigger.current = event.currentTarget
    pointerOnBackdrop.current = false
    dialog.current.showModal()
    setOpen(true)
  }

  useEffect(() => {
    return () => window.clearTimeout(fallback.current)
  }, [])

  useEffect(() => {
    if (!open || surface === 'account') return
    const query = window.matchMedia(mobileViewport)
    const onChange = () => { if (!query.matches) finish() }
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  })

  return <>
    {renderTrigger({ id: dialogId, open, show })}
    <dialog
      ref={dialog} id={dialogId} aria-labelledby={uid + '-heading'}
      className={'motion-overlay motion-' + surface} data-exiting={exiting || undefined}
      onCancel={event => { event.preventDefault(); close() }}
      onPointerDown={event => { pointerOnBackdrop.current = event.target === event.currentTarget }}
      onClick={event => {
        if (pointerOnBackdrop.current && event.target === event.currentTarget) close()
        pointerOnBackdrop.current = false
      }}
      onAnimationEnd={event => {
        if (event.target === event.currentTarget && event.animationName.endsWith('-exit') && closing.current) finish()
      }}
    >
      <div className="overlay-inner">
        <div className="overlay-heading">
          <button type="button" className="chrome-button overlay-close" aria-label={surface === 'drawer' ? 'Close navigation' : 'Close ' + title.toLowerCase()} onClick={() => close()}>
            {surface === 'drawer' ? <Hamburger expanded /> : <X size={21} aria-hidden="true" />}
          </button>
          <h2 id={uid + '-heading'}>{title}</h2>
        </div>
        {children(close)}
      </div>
    </dialog>
  </>
}

export function Hamburger({ expanded }: { expanded: boolean }) {
  return <span className="hamburger" data-expanded={expanded || undefined} aria-hidden="true"><i /><i /><i /></span>
}

/** Keep desktop filters in context; show the same controlled fields in a phone sheet. */
export function ResponsiveFilters({
  label, className, count = 0, children,
}: { label: string; className?: string; count?: number; children: ReactNode }) {
  const mobile = useSyncExternalStore(subscribeViewport, isMobile, serverIsMobile)
  if (!mobile) return <div className={'desktop-filters ' + (className ?? '')}>{children}</div>
  return <div className="mobile-filters">
      <Overlay surface="sheet" title={label} renderTrigger={({ id, open, show }) =>
        <button type="button" className="btn btn-secondary filter-trigger" aria-haspopup="dialog" aria-controls={id} aria-expanded={open} onClick={show}>
          <SlidersHorizontal size={17} aria-hidden="true" /> {label}
          {count > 0 && <span className="filter-count" aria-label={count + ' active'}>{count}</span>}
        </button>
      }>
        {close => <div className="sheet-fields">
          {children}
          <button type="button" className="btn btn-primary" onClick={() => close()}>Show results</button>
        </div>}
      </Overlay>
  </div>
}
