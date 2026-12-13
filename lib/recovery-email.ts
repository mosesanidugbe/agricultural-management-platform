import { z } from 'zod'
import { appOrigin, branding } from './config'
import { isLoopback } from './pilot'
import { RECOVERY_MINUTES } from './recovery-policy'

export function recoveryMailConfig() {
  const key = process.env.RESEND_API_KEY?.trim()
  const from = process.env.FARM_RECOVERY_FROM_EMAIL?.trim()
  if (!key || !from || !z.email().safeParse(from).success) return undefined
  const origin = new URL(appOrigin())
  if (origin.protocol !== 'https:' && !isLoopback(origin.hostname)) return undefined
  return { key, from }
}

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char] ?? char)

export function recoveryMessage(token: string, origin = appOrigin(), brand = branding()) {
  // A fragment is never included in the HTTP request or access logs.
  const link = new URL('/reset-password', origin)
  link.hash = new URLSearchParams({ token }).toString()
  const subject = 'Reset your ' + brand.name.replace(/[\r\n]+/g, ' ') + ' password'
  const text = [
    brand.name, '', 'We received a request to reset the password for your workspace account.',
    '', 'Reset your password: ' + link.href, '',
    'This link expires in ' + RECOVERY_MINUTES + ' minutes and can only be used once.',
    'If you didn’t request this, you can ignore this email. Your password won’t change.',
  ].join('\n')
  const name = escapeHtml(brand.name)
  const html = [
    '<!doctype html><html lang="en"><body style="margin:0;background:#f5f4eb;color:#20352c;font-family:Arial,sans-serif;">',
    '<div style="max-width:520px;margin:0 auto;padding:32px 16px;">',
    '<div style="background:#15372c;color:#fff;padding:23px 26px;border-radius:14px 14px 0 0;">',
    '<span style="font-family:Georgia,serif;font-size:26px;">' + name + '</span></div>',
    '<div style="background:#fff;border:1px solid #e1e4d7;padding:28px 26px;border-radius:0 0 14px 14px;line-height:1.55;">',
    '<p style="font-size:12px;letter-spacing:1.5px;color:#526b5c;margin:0;">ACCOUNT SECURITY</p>',
    '<h1 style="font-family:Georgia,serif;font-size:31px;line-height:1.15;margin:10px 0 16px;">Reset your password</h1>',
    '<p>We received a request to reset the password for your workspace account.</p>',
    '<p style="margin:24px 0;"><a href="' + escapeHtml(link.href) + '" style="display:inline-block;padding:13px 20px;background:#245642;color:#fff;border-radius:7px;text-decoration:none;font-weight:bold;">Reset password</a></p>',
    '<p>This link expires in <strong>' + RECOVERY_MINUTES + ' minutes</strong> and can only be used once.</p>',
    '<p style="color:#526b5c;">If you didn’t request this, you can ignore this email. Your password won’t change.</p>',
    '</div></div></body></html>',
  ].join('')
  return { subject, text, html }
}

export type RecoverySender = (recipient: string, token: string, key: string) => Promise<boolean>

export function resendRecovery(config: NonNullable<ReturnType<typeof recoveryMailConfig>>): RecoverySender {
  return async (recipient, token, key) => {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      redirect: 'error',
      headers: { Authorization: 'Bearer ' + config.key, 'Content-Type': 'application/json',
        'Idempotency-Key': 'field-atlas-recovery/' + key },
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
      body: JSON.stringify({ from: config.from, to: [recipient], ...recoveryMessage(token) }),
    })
    return response.ok
  }
}
