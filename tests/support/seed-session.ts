import type { Browser, BrowserContext } from '@playwright/test'
import { DEMO_ACCOUNTS, LOCAL_DEMO_PASSWORD, seedPasswords } from '../../lib/config'
import { hostedPilot } from '../../lib/pilot'

// Layout tests and record setup reuse a seeded session to stay within the
// real login rate limit. Tests revoking that session must log in independently.
const sessions = new WeakMap<Browser, Map<string, Promise<Awaited<ReturnType<BrowserContext['cookies']>>>>>()
const origin = process.env.APP_ORIGIN ?? 'http://127.0.0.1:3000'

export async function useSeedSession(context: BrowserContext, email: string) {
  const browser = context.browser()
  if (!browser) throw new Error('Seed session requires a browser context.')
  let cached = sessions.get(browser)
  if (!cached) { cached = new Map(); sessions.set(browser, cached) }
  if (!cached.has(email)) cached.set(email, (async () => {
    const fixture = await browser.newContext()
    try {
      const index = DEMO_ACCOUNTS.findIndex(account => account.email === email)
      if (index === -1) throw new Error('Only seeded accounts may use a shared layout session.')
      const password = hostedPilot() ? seedPasswords()[index] : LOCAL_DEMO_PASSWORD
      const response = await fixture.request.post(origin + '/api/auth/login', {
        headers: { Origin: origin, 'X-Farm-Request': '1' }, data: { email, password },
      })
      if (!response.ok()) throw new Error('Layout session failed: ' + response.status())
      return await fixture.cookies()
    } finally { await fixture.close() }
  })())
  await context.addCookies(await cached.get(email)!)
}
