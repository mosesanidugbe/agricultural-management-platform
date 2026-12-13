import { expect, test, type BrowserContext } from '@playwright/test'
import { randomBytes } from 'node:crypto'
import { DEMO_ACCOUNTS, LOCAL_DEMO_PASSWORD, seedPasswords } from '../lib/config'
import { hostedPilot } from '../lib/pilot'
import type { Snapshot } from '../lib/contracts'

const origin = process.env.APP_ORIGIN ?? 'http://127.0.0.1:3000'
const headers = { Origin: origin, 'X-Farm-Request': '1' }
const password = 'Fictional initial password!'
const newPassword = 'My chosen fictional passphrase!'
const adminPassword = hostedPilot() ? seedPasswords()[DEMO_ACCOUNTS.findIndex(a => a.role === 'admin')] : LOCAL_DEMO_PASSWORD
const mailboxPort = process.env.TEST_RECOVERY_MAIL_PORT
const name = () => randomBytes(6).toString('hex')
const post = (c: BrowserContext, path: string, data: object) => c.request.post('/api/' + path, { headers, data })
const login = (c: BrowserContext, email: string, pass: string) => post(c, 'auth/login', { email, password: pass })
const change = (c: BrowserContext, currentPassword: string) =>
  post(c, 'auth/change-password', { currentPassword, newPassword, confirmation: newPassword })
const confirm = (c: BrowserContext, token: string) => post(c, 'auth/reset-password', { token, newPassword, confirmation: newPassword })

async function createCustomer(admin: BrowserContext) {
  const email = name() + '@demo.example'
  expect((await login(admin, 'admin@demo.example', adminPassword)).ok()).toBe(true)
  const response = await post(admin, 'commands', { action: 'user.create', email, name: 'Fictional recovery tester', role: 'customer', password })
  expect(response.ok(), await response.text()).toBe(true)
  const snapshot: Snapshot = await response.json()
  return { email, userId: snapshot.users.find(user => user.email === email)!.id }
}

async function mailbox(email: string) {
  if (!mailboxPort || !/^\d{4,5}$/.test(mailboxPort)) throw new Error('Set TEST_RECOVERY_MAIL_PORT for the loopback test inbox.')
  const response = await fetch('http://127.0.0.1:' + mailboxPort + '/?email=' + encodeURIComponent(email))
  return response.json() as Promise<{ subject: string; text: string; html: string }[]>
}

test('temporary password blocks portal reads and writes until an authenticated change', async ({ browser }) => {
  const admin = await browser.newContext(), customer = await browser.newContext({ viewport: { width: 360, height: 740 } })
  try {
    const { email, userId } = await createCustomer(admin)
    expect((await change(customer, password)).status()).toBe(401)
    expect((await login(customer, email, password)).ok()).toBe(true)
    expect((await customer.request.get('/api/state')).status()).toBe(403)
    expect((await post(customer, 'commands', { action: 'profile.update', name: 'Not allowed yet' })).status()).toBe(403)
    const page = await customer.newPage()
    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'Change password' })).toBeVisible()
    expect(await page.locator('body').evaluate(body => body.scrollWidth)).toBeLessThanOrEqual(360)
    expect((await change(customer, 'an incorrect password')).status()).toBe(400)
    expect((await post(customer, 'auth/change-password', { currentPassword: password, newPassword, confirmation: 'not the same' })).status()).toBe(400)
    await page.getByLabel('Current password', { exact: true }).fill(password)
    await page.getByLabel('New password', { exact: true }).fill(newPassword)
    await page.getByLabel('Confirm new password', { exact: true }).fill(newPassword)
    await page.getByRole('button', { name: 'Change password', exact: true }).click()
    await expect(page.getByRole('status')).toContainText('Your password is updated')
    expect((await customer.request.get('/api/state')).status()).toBe(401)
    expect((await login(customer, email, password)).status()).toBe(401)
    expect((await login(customer, email, newPassword)).ok()).toBe(true)
    const snapshot: Snapshot = await (await customer.request.get('/api/state')).json()
    expect(snapshot.me.id).toBe(userId)
    expect(snapshot.me.role).toBe('customer')
    await page.goto('/')
    await expect(page.getByRole('link', { name: 'Change password' })).toBeVisible()
    await page.getByRole('link', { name: 'Change password' }).click()
    await expect(page.getByRole('heading', { name: 'Change password' })).toBeVisible()
  } finally { await Promise.all([admin.close(), customer.close()]) }
})

test('email reset on mobile is non-enumerating, single-use, and revokes all sessions', async ({ browser }) => {
  test.skip(!mailboxPort, 'The loopback test inbox is required.')
  const admin = await browser.newContext(), first = await browser.newContext(), second = await browser.newContext()
  const outsider = await browser.newContext({ viewport: { width: 360, height: 740 } })
  try {
    const { email, userId } = await createCustomer(admin)
    for (const session of [first, second]) expect((await login(session, email, password)).ok()).toBe(true)
    const page = await outsider.newPage()
    await page.goto('/')
    await page.getByRole('link', { name: 'Forgot password?' }).click()
    await page.getByLabel('Email address', { exact: true }).fill(email)
    const pending = page.waitForResponse(r => r.url().endsWith('/api/auth/forgot-password'))
    await page.getByRole('button', { name: 'Send reset link' }).click()
    const response = await pending
    expect(response.status()).toBe(202)
    const known = await response.json()
    await expect(page.getByRole('status')).toContainText(known.message)
    const unknownEmail = name() + '@demo.example'
    const unknown = await post(outsider, 'auth/forgot-password', { email: unknownEmail })
    expect(unknown.status()).toBe(202)
    expect(await unknown.json()).toEqual(known)
    expect(await mailbox(unknownEmail)).toHaveLength(0)
    expect((await outsider.request.post('/api/auth/forgot-password', { headers: { ...headers, Origin: 'https://different.example' }, data: { email } })).status()).toBe(403)

    await expect.poll(async () => (await mailbox(email)).length).toBe(1)
    const [message] = await mailbox(email)
    expect(message.subject).toContain('Field Atlas')
    expect(message.html).toContain('30 minutes')
    const link = new URL(message.text.split('\n').find(line => line.startsWith('Reset your password: '))!.slice(21))
    expect(link.origin).toBe(origin)
    expect(link.search).toBe('')
    const token = new URLSearchParams(link.hash.slice(1)).get('token')!
    await page.goto(link.href)
    await expect(page.getByRole('heading', { name: 'Set a new password' })).toBeVisible()
    await expect(page).toHaveURL(origin + '/reset-password')
    expect(await page.locator('body').evaluate(body => body.scrollWidth)).toBeLessThanOrEqual(360)
    await page.getByLabel('New password', { exact: true }).fill(newPassword)
    await page.getByLabel('Confirm new password', { exact: true }).fill(newPassword)
    await page.getByRole('button', { name: 'Reset password' }).click()
    await expect(page.getByRole('status')).toContainText('Your password is updated')
    expect((await confirm(outsider, token)).status()).toBe(400)
    for (const session of [first, second]) expect((await session.request.get('/api/state')).status()).toBe(401)
    expect((await login(outsider, email, password)).status()).toBe(401)
    expect((await login(outsider, email, newPassword)).ok()).toBe(true)
    const snapshot: Snapshot = await (await outsider.request.get('/api/state')).json()
    expect(snapshot.me.id).toBe(userId)
    expect(snapshot.me.role).toBe('customer')
    expect(snapshot.audit).toHaveLength(0)
    const adminState: Snapshot = await (await admin.request.get('/api/state')).json()
    expect(adminState.audit.map(entry => entry.action)).toContain('auth.password.reset')
    expect(JSON.stringify(adminState.audit)).not.toContain(token)
    expect(JSON.stringify(adminState.audit)).not.toContain(newPassword)
  } finally { await Promise.all([admin.close(), first.close(), second.close(), outsider.close()]) }
})
