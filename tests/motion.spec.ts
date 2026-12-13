import { expect, test, type Page } from '@playwright/test'
import { DEMO_ACCOUNTS, LOCAL_DEMO_PASSWORD, seedPasswords } from '../lib/config'
import { hostedPilot } from '../lib/pilot'
import { useSeedSession } from './support/seed-session'
import type { Snapshot } from '../lib/contracts'

const origin = process.env.APP_ORIGIN ?? 'http://127.0.0.1:3000'
const accounts = hostedPilot() ? seedPasswords() : []
const nav = (page: Page) => page.getByRole('navigation', { name: 'Portal navigation' })
const openNav = (page: Page) => page.getByRole('button', { name: 'Open navigation', exact: true })
const account = (page: Page) => page.getByRole('button', { name: /^Open account menu/ })
const drawer = (page: Page) => page.getByRole('dialog', { name: 'Workspace navigation' })
const withoutOverflow = (page: Page) =>
  expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)

async function enter(page: Page, role: 'admin' | 'manager' | 'customer', isolated = false) {
  const email = role + '@demo.example'
  if (isolated) {
    const password = hostedPilot() ? accounts[DEMO_ACCOUNTS.findIndex(item => item.email === email)] : LOCAL_DEMO_PASSWORD
    const response = await page.request.post('/api/auth/login', { headers: { Origin: origin, 'X-Farm-Request': '1' }, data: { email, password } })
    expect(response.ok(), await response.text()).toBe(true)
  } else await useSeedSession(page.context(), email)
  await page.goto('/')
  await expect(account(page)).toBeVisible()
}

const roles = [
  { role: 'admin', destination: 'Land & plots', alternate: 'Operations', filter: 'Filter plots', field: 'Farm filter' },
  { role: 'manager', destination: 'Activity log', alternate: 'Crop cycles', filter: 'Filter activities', field: 'Filter by activity' },
  { role: 'customer', destination: 'Farm updates', alternate: 'My plots', filter: 'Filter updates', field: 'Update type' },
] as const

for (const { role, destination, alternate, filter, field } of roles) {
  test(role + ': compact navigation, contextual filters and account controls fit phone, tablet and desktop', async ({ page }) => {
    const runtimeErrors: string[] = []
    page.on('pageerror', error => runtimeErrors.push(error.message))
    await page.setViewportSize({ width: 390, height: 844 })
    await enter(page, role)
    for (const width of [320, 360, 390, 430]) {
      await page.setViewportSize({ width, height: 740 })
      await expect(openNav(page)).toBeVisible()
      await withoutOverflow(page)
      const toggleSize = await openNav(page).boundingBox()
      expect(toggleSize?.width).toBeGreaterThanOrEqual(44)
      expect(toggleSize?.height).toBeGreaterThanOrEqual(44)
      await openNav(page).click()
      await expect(drawer(page)).toBeVisible()
      await expect(nav(page).locator('button[aria-current=page]')).toHaveCount(1)
      await nav(page).getByRole('button', { name: destination, exact: true }).click()
      await expect(drawer(page)).toBeHidden()
      await expect(page.locator('main')).toBeFocused()
      await withoutOverflow(page)
      await page.getByRole('button', { name: new RegExp('^' + filter) }).click()
      const sheet = page.getByRole('dialog', { name: filter })
      const select = sheet.getByRole('combobox', { name: field, exact: true })
      await expect(select).toBeVisible()
      await select.selectOption({ index: 1 })
      await sheet.getByRole('button', { name: 'Show results' }).click()
      await expect(sheet).toBeHidden()
      await expect(page.getByRole('button', { name: new RegExp('^' + filter) })).toBeFocused()
      await expect(page.getByRole('button', { name: new RegExp('^' + filter) })).toContainText('1')

      await openNav(page).click()
      await expect(nav(page).getByRole('button', { name: destination, exact: true })).toHaveAttribute('aria-current', 'page')
      await nav(page).getByRole('button', { name: alternate, exact: true }).click()
      await expect(drawer(page)).toBeHidden()
      await withoutOverflow(page)
    }
    for (const width of [768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      await expect(openNav(page)).toBeHidden()
      await expect(nav(page)).toBeVisible()
      await nav(page).getByRole('button', { name: destination, exact: true }).click()
      await expect(page.getByRole('combobox', { name: field, exact: true })).toBeVisible()
      await withoutOverflow(page)
      await account(page).click()
      const menu = page.getByRole('dialog', { name: 'Account', exact: true })
      await expect(menu.getByRole('link', { name: 'Change password' })).toBeVisible()
      await expect(menu.getByRole('button', { name: 'Sign out' })).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(account(page)).toBeFocused()
    }
    expect(runtimeErrors).toEqual([])
  })
}

test('drawer traps focus, animates open and shut, locks scroll without shifting page, and supports every dismissal', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 })
  await enter(page, 'manager')
  await page.evaluate(() => window.scrollTo({ top: 360, behavior: 'instant' }))
  const sample = () => page.evaluate(() => {
    const main = document.querySelector('main')!.getBoundingClientRect()
    return { scrollY, left: main.left, width: main.width, top: document.querySelector('header.estate-topbar')!.getBoundingClientRect().top }
  })
  const position = await sample()
  expect(position.scrollY).toBeGreaterThan(0)
  expect(position.top).toBe(0)
  await openNav(page).focus()
  await page.keyboard.press('Enter')
  await expect(drawer(page)).toHaveCSS('animation-duration', '0.3s')
  await expect(drawer(page).locator('.hamburger i').first()).toHaveCSS('animation-duration', '0.25s')
  await expect(drawer(page).getByRole('button', { name: 'Close navigation' })).toBeFocused()
  for (let index = 0; index < 12; index++) await page.keyboard.press(index < 9 ? 'Tab' : 'Shift+Tab')
  expect(await page.evaluate(() => document.activeElement?.closest('dialog')?.id)).toBe('workspace-menu')
  await page.mouse.move(380, 545)
  await page.mouse.wheel(0, 400)
  await expect.poll(sample).toEqual(position)
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflowY)).toBe('hidden')
  await page.keyboard.press('Escape')
  await expect(drawer(page)).toBeHidden()
  await expect(openNav(page)).toBeFocused()
  expect(await sample()).toEqual(position)

  await openNav(page).click()
  await page.mouse.click(380, 545)
  await expect(drawer(page)).toBeHidden()
  // Safari pointer activation can open a button without placing focus on it.
  await openNav(page).evaluate((button: HTMLButtonElement) => {
    (document.activeElement as HTMLElement | null)?.blur()
    button.click()
  })
  await drawer(page).getByRole('button', { name: 'Close navigation' }).click()
  await expect(drawer(page)).toBeHidden()
  await expect(openNav(page)).toBeFocused()
  await openNav(page).click()
  await page.setViewportSize({ width: 1024, height: 768 })
  await expect(drawer(page)).toBeHidden()
  await expect(nav(page)).toBeVisible()
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).overflowY)).not.toBe('hidden')
})

test('customer bell shows real unread state, updates after marking read, and leaves account sign out working', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await enter(page, 'customer', true)
  const data: Snapshot = await (await page.request.get('/api/state')).json()
  const count = data.notifications.filter(item => !item.read).length
  const bell = (unread: number) => page.getByRole('button', { name: 'Notifications, ' + unread + ' unread' })
  await bell(count).click()
  await expect(page.getByRole('heading', { name: 'Notifications', exact: true })).toBeVisible()
  if (count) {
    const item = data.notifications.find(n => !n.read)!
    await page.getByRole('button', { name: 'Mark as read: ' + item.title, exact: true }).first().click()
    await expect(bell(count - 1)).toBeVisible()
  }
  await account(page).click()
  await page.getByRole('button', { name: 'Sign out', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible()
  expect((await page.request.get('/api/state')).status()).toBe(401)
})

test('reduced motion stops movement and narrow login, recovery and account pages remain usable', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const width of [320, 360, 390, 430]) {
    await page.setViewportSize({ width, height: 740 })
    await page.goto('/')
    await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible()
    await expect(page.locator('.sign-layout')).toHaveCSS('animation-name', 'none')
    await withoutOverflow(page)
    await page.getByRole('link', { name: 'Forgot password?' }).click()
    await expect(page.getByRole('heading', { name: /password/i, level: 1 })).toBeVisible()
    await withoutOverflow(page)
  }
  await enter(page, 'manager')
  await expect(page.getByRole('button', { name: /Notifications/ })).toHaveCount(0)
  await openNav(page).click()
  await expect(drawer(page)).toHaveCSS('animation-name', 'none')
  await page.keyboard.press('Escape')
  await expect(openNav(page)).toBeFocused()
  await account(page).click()
  await page.getByRole('link', { name: 'Change password' }).click()
  await expect(page.getByRole('heading', { name: 'Change password', level: 1 })).toBeVisible()
  await withoutOverflow(page)
})
