import {test,expect} from '@playwright/test'
import sharp from 'sharp'
import {randomBytes} from 'node:crypto'
import {hostedPilot} from '../lib/pilot'
import {LOCAL_DEMO_PASSWORD} from '../lib/config'
import {MAX_PHOTO_BYTES,MAX_PHOTO_REQUEST_BYTES} from '../lib/upload-limits'
import {farmToday} from '../lib/production-timeline'
import type {Snapshot} from '../lib/contracts'

test.skip(!hostedPilot(),'Hosted pilot rehearsal only')
const origin=process.env.APP_ORIGIN!
const mutation={Origin:origin,'X-Farm-Request':'1'}

test('HTTPS pilot has no quick-fill and uses secure host-only cookies and exact-origin mutations',async({page})=>{
  const signIn=await page.goto('/')
  expect(new URL(page.url()).protocol).toBe('https:')
  expect(signIn?.headers()['strict-transport-security']).toMatch(/max-age=\d+/)
  await expect(page.getByText('Fill a demo account',{exact:true})).toHaveCount(0)
  expect(await signIn?.text()).not.toContain(LOCAL_DEMO_PASSWORD)
  const login=(headers:Record<string,string>,password=process.env.PILOT_OTHER_CUSTOMER_PASSWORD!)=>page.request.post('/api/auth/login',{
    headers,data:{email:'other-customer@demo.example',password}
  })
  expect((await login({Origin:origin})).status()).toBe(403)
  expect((await login({...mutation,Origin:'null'})).status()).toBe(403)
  expect((await login({...mutation,Origin:'https://elsewhere.example'})).status()).toBe(403)
  expect((await login({...mutation,'Sec-Fetch-Site':'same-site'})).status()).toBe(403)
  expect((await login(mutation,LOCAL_DEMO_PASSWORD)).status()).toBe(401)
  const ok=await login(mutation)
  expect(ok.status()).toBe(200)
  const cookie=ok.headers()['set-cookie']
  expect(cookie).toMatch(/^__Host-field_atlas_session=/)
  for(const attr of ['HttpOnly','Secure','SameSite=strict','Path=/']) expect(cookie).toContain(attr)
  expect(cookie).not.toMatch(/;\s*Domain=/i)
  const state=await page.request.get('/api/state')
  expect(state.status()).toBe(200)
  expect(state.headers()['cache-control']).toBe('private, no-store')
  const logout=await page.request.post('/api/auth/logout',{headers:mutation})
  expect(logout.status()).toBe(200)
  expect(logout.headers()['set-cookie']).toContain('Max-Age=0')
  expect((await page.request.get('/api/state')).status()).toBe(401)
})

test('concurrent login requests share the persisted account throttle',async({request})=>{
  const email='limited-'+randomBytes(6).toString('hex')+'@demo.example'
  const attempt=()=>request.post('/api/auth/login',{headers:mutation,data:{email,password:randomBytes(16).toString('hex')}})
  const results=await Promise.all(Array.from({length:12},attempt))
  expect(results.filter(r=>r.status()===401)).toHaveLength(8)
  expect(results.filter(r=>r.status()===429)).toHaveLength(4)
  const limited=await attempt()
  expect(limited.status()).toBe(429)
  expect(limited.headers()['retry-after']).toBe('900')
})

test('mobile picker resizes a large valid image; server rejects an oversized raw upload',async({browser})=>{
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true})
  try{
    const page=await context.newPage()
    const signIn=await page.request.post('/api/auth/login',{headers:mutation,data:{email:'other-manager@demo.example',password:process.env.PILOT_OTHER_MANAGER_PASSWORD}})
    expect(signIn.status()).toBe(200)
    const state=await (await page.request.get('/api/state')).json() as Snapshot
    const cycle=state.cycles.find(c=>c.crop==='Cassava'&&c.status==='active')!
    expect(cycle).toBeDefined()
    const rejected=await page.request.post('/api/activity',{
      headers:{...mutation,'content-type':'multipart/form-data; boundary=fixture'},
      data:Buffer.alloc(MAX_PHOTO_REQUEST_BYTES+1)
    })
    expect(rejected.status()).toBe(413)
    expect(await rejected.json()).toHaveProperty('error',expect.stringContaining('smaller JPEG'))
    await page.goto('/')
    await page.locator('[aria-controls="workspace-menu"]').click()
    await page.getByRole('navigation',{name:'Portal navigation'}).getByRole('button',{name:'Activity log',exact:true}).click()
    await expect(page.getByRole('dialog',{name:'Workspace navigation'})).toBeHidden()
    await page.getByRole('button',{name:'Log activity',exact:true}).click()
    await page.getByLabel('Crop cycle',{exact:true}).selectOption(cycle.id)
    const title='Compressed field photo '+randomBytes(4).toString('hex')
    await page.getByLabel('Activity title',{exact:true}).fill(title)
    await page.getByLabel('Activity date',{exact:true}).fill(farmToday())
    const width=2200,height=1800
    const large=await sharp(randomBytes(width*height*3),{raw:{width,height,channels:3}}).png().toBuffer()
    expect(large.length).toBeGreaterThan(MAX_PHOTO_BYTES)
    await page.getByLabel('Progress photo',{exact:true}).setInputFiles({name:'large-phone.png',mimeType:'image/png',buffer:large})
    await expect(page.getByRole('img',{name:'Selected photograph'})).toBeVisible()
    await expect(page.getByText('large-phone.jpg',{exact:true})).toBeVisible()
    const uploading=page.waitForResponse(r=>r.url().endsWith('/api/activity')&&r.request().method()==='POST')
    await page.getByRole('button',{name:'Save activity',exact:true}).click()
    const response=await uploading
    expect(response.status(),await response.text()).toBe(201)
    // Chromium may omit multipart file bytes from its network event. A 201 from
    // the real handler proves its bounded body reader accepted the resized upload.
    const after=await response.json() as Snapshot
    const photo=after.activities.find(a=>a.title===title)?.photoId
    expect(photo).toBeTruthy()
    const image=await page.request.get('/api/photos/'+photo)
    expect(image.status()).toBe(200)
    expect(image.headers()['content-type']).toBe('image/jpeg')
    expect((await sharp(await image.body()).metadata()).width).toBeLessThanOrEqual(1280)
  }finally{await context.close()}
})
