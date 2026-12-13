import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { recoveryMessage } from '../lib/recovery-email'
import { changePasswordSchema, recoveryRequestSchema, resetPasswordSchema } from '../lib/recovery-policy'
import { digestSecret } from '../lib/account-security'
import { branding } from '../lib/config'

test('password inputs enforce bounds and exact confirmation, without trimming passwords', () => {
  const token = randomBytes(32).toString('base64url')
  const password = ' long local passphrase '
  const input = { token, newPassword: password, confirmation: password }
  assert.equal(resetPasswordSchema.parse(input).newPassword, password)
  assert.equal(resetPasswordSchema.safeParse({ ...input, token: token + '=' }).success, false)
  assert.equal(resetPasswordSchema.safeParse({ ...input, confirmation: password.trim() }).success, false)
  assert.equal(resetPasswordSchema.safeParse({ ...input, newPassword: 'short', confirmation: 'short' }).success, false)
  assert.equal(resetPasswordSchema.safeParse({ ...input, newPassword: 'x'.repeat(129), confirmation: 'x'.repeat(129) }).success, false)
  assert.equal(changePasswordSchema.safeParse({ newPassword: password, confirmation: password }).success, false)
  assert.equal(recoveryRequestSchema.parse({ email: ' CUSTOMER@DEMO.EXAMPLE ' }).email, 'customer@demo.example')
  assert.equal(recoveryRequestSchema.safeParse({ email: 'customer@demo.example', origin: 'https://bad.example' }).success, false)
})

test('branded recovery email uses canonical origin, a fragment, escaped branding, and an expiry notice', () => {
  const token = randomBytes(32).toString('base64url')
  const origin = 'https://farm.example'
  const mail = recoveryMessage(token, origin, { ...branding(), name: 'Field & <Atlas>' })
  const url = new URL(mail.text.match(/https:\/\/[^\s]+/)![0])
  assert.equal(url.origin, origin)
  assert.equal(url.pathname, '/reset-password')
  assert.equal(url.search, '')
  assert.equal(new URLSearchParams(url.hash.slice(1)).get('token'), token)
  assert.match(mail.html, /Field &amp; &lt;Atlas&gt;/)
  assert.match(mail.html, /30 minutes/)
  assert.match(mail.text, /only be used once/)
  assert.match(digestSecret(token), /^[a-f0-9]{64}$/)
  assert.notEqual(digestSecret(token), token)
})
