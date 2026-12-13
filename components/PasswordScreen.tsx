'use client'

import Link from 'next/link'
import { ArrowLeft, ArrowRight, KeyRound, Mail, ShieldCheck } from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import type { Branding } from '@/lib/contracts'
import {
  PASSWORD_MIN_LENGTH, PASSWORD_MAX_LENGTH, RECOVERY_ACK, RECOVERY_INVALID,
  RECOVERY_TOKEN_PATTERN, RECOVERY_UNAVAILABLE,
} from '@/lib/recovery-policy'
import { BrandMark, Feedback, request } from './ui'

type Mode = 'change' | 'forgot' | 'reset'
const copy = {
  change: { title: 'Change password', description: 'Choose a new password to keep your workspace account secure.', action: 'Change password' },
  forgot: { title: 'Forgot your password?', description: 'Enter the email registered to your Field Atlas account.', action: 'Send reset link' },
  reset: { title: 'Set a new password', description: 'Choose a password you haven’t used for this account.', action: 'Reset password' },
}
type Props = { brand: Branding; mode: Mode; forced?: boolean; recoveryEnabled?: boolean }

export default function PasswordScreen({ brand, mode, forced = false, recoveryEnabled = false }: Props) {
  const readLink = useRef(false)
  const [token, setToken] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const { title, description, action } = copy[mode]

  useEffect(() => {
    if (mode !== 'reset' || readLink.current) return
    readLink.current = true
    const fragment = window.location.hash.slice(1)
    const incoming = new URLSearchParams(fragment).get('token') ?? ''
    setToken(RECOVERY_TOKEN_PATTERN.test(incoming) ? incoming : '')
    if (fragment) window.history.replaceState(window.history.state, '', window.location.pathname)
  }, [mode])

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy || done) return
    const formElement = e.currentTarget
    const form = new FormData(formElement)
    const value = (name: string) => String(form.get(name) ?? '')
    const newPassword = value('newPassword'), confirmation = value('confirmation')
    if (mode !== 'forgot' && newPassword !== confirmation) {
      setError('Passwords do not match.')
      return
    }
    const payload = mode === 'change' ? { currentPassword: value('currentPassword'), newPassword, confirmation }
      : mode === 'reset' ? { token, newPassword, confirmation } : { email: value('email') }
    const endpoint = mode === 'change' ? 'change-password' : mode === 'reset' ? 'reset-password' : 'forgot-password'
    setBusy(true)
    setError('')
    try {
      await request('/api/auth/' + endpoint, { method: 'POST', body: JSON.stringify(payload) })
      formElement.reset()
      setDone(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That request could not be completed. Try again.')
    } finally {
      setBusy(false)
    }
  }

  async function signOut() {
    setLeaving(true)
    setError('')
    try {
      await request('/api/auth/logout', { method: 'POST' })
      window.location.assign('/')
    } catch {
      setError('Could not sign out. Try again.')
      setLeaving(false)
    }
  }

  const disabled = mode === 'forgot' && !recoveryEnabled
  const invalidLink = mode === 'reset' && token === ''
  const securityIcon = mode === 'forgot' ? <Mail size={27} aria-hidden="true" /> : <KeyRound size={27} aria-hidden="true" />
  return <main className="sign-page account-page" style={{ '--brand': brand.accent } as CSSProperties}>
    <header className="sign-header"><BrandMark brand={brand}/><span className="demo-badge"><i/>{brand.demoLabel}</span></header>
    <div className="account-layout">
      <section className="sign-panel account-panel" aria-labelledby="account-title">
        <div className="account-emblem">{securityIcon}</div>
        <p className="eyebrow"><i/>ACCOUNT SECURITY</p>
        <h1 id="account-title">{title}</h1>
        <p className="muted">{forced ? 'Your administrator issued a temporary password. Change it before opening your portal.' : mode === 'forgot'
          ? 'Enter the email registered to your ' + brand.name + ' account.' : description}</p>
        <Feedback error={error || (invalidLink ? RECOVERY_INVALID : disabled ? RECOVERY_UNAVAILABLE : '')}
          notice={done ? (mode === 'forgot' ? RECOVERY_ACK : 'Your password is updated. Sign in again with your new password.') : ''}/>
        {!done && !disabled && !invalidLink && (mode !== 'reset' || token !== null) && <form className="sign-form" onSubmit={e => void submit(e)}>
          {mode === 'forgot' ? <label className="field">Email address
            <input name="email" type="email" autoComplete="username" maxLength={254} required placeholder="you@example.com"/>
          </label> : <>
            {mode === 'change' && <label className="field">Current password
              <input name="currentPassword" type="password" autoComplete="current-password" maxLength={PASSWORD_MAX_LENGTH} required/>
            </label>}
            <label className="field">New password
              <input name="newPassword" type="password" autoComplete="new-password" minLength={PASSWORD_MIN_LENGTH} maxLength={PASSWORD_MAX_LENGTH} aria-describedby="password-hint" required/>
            </label>
            <small className="muted password-hint" id="password-hint">Use at least 12 characters. A long passphrase works well.</small>
            <label className="field">Confirm new password
              <input name="confirmation" type="password" autoComplete="new-password" maxLength={PASSWORD_MAX_LENGTH} required/>
            </label>
          </>}
          <button className="btn btn-primary sign-button" type="submit" disabled={busy}>{busy ? 'Working…' : action}<ArrowRight size={17} aria-hidden="true"/></button>
        </form>}
        <div className="account-links">
          {forced && !done
            ? <button className="account-link" type="button" onClick={() => void signOut()} disabled={leaving}>{leaving ? 'Signing out…' : 'Sign out'}</button>
            : <a className="account-link" href="/"><ArrowLeft size={16} aria-hidden="true"/>{mode === 'change' && !done ? 'Back to workspace' : 'Back to sign in'}</a>}
          {mode === 'reset' && !done && <Link className="account-link" href="/forgot-password">Request a new link</Link>}
        </div>
      </section>
      <div className="account-note"><ShieldCheck size={16} aria-hidden="true"/> Private workspace access</div>
    </div>
    <footer className="sign-footer">Unofficial private prototype · Fictional demonstration data</footer>
  </main>
}
