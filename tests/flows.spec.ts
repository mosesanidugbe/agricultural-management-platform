import { expect,test,type BrowserContext,type Page } from '@playwright/test'
import { mkdir } from 'node:fs/promises'
import { PDFDocument } from 'pdf-lib'
import type { ActivityInput,Command,Snapshot } from '../lib/contracts'
import { DEMO_ACCOUNTS, LOCAL_DEMO_PASSWORD, seedPasswords } from '../lib/config'
import { hostedPilot } from '../lib/pilot'
import { useSeedSession } from './support/seed-session'
import { farmToday } from '../lib/production-timeline'

const origin=process.env.APP_ORIGIN||'http://127.0.0.1:3000'
const headers={Origin:origin,'X-Farm-Request':'1'}
const today=()=>farmToday()
const testPass='Fictional-Test-2026!'
const pilotPasswords=hostedPilot()?seedPasswords():[]
const seededPassword=(email:string)=>hostedPilot()?pilotPasswords[DEMO_ACCOUNTS.findIndex(a=>a.email===email)]:LOCAL_DEMO_PASSWORD
const label=(p:Page,text:string)=>p.getByLabel(text,{exact:true})
const b=(p:Page,name:string|RegExp)=>p.getByRole('button',{name,exact:true})
async function nav(page:Page,name:string){
  const menu=page.locator('[aria-controls="workspace-menu"]')
  const mobile=await menu.isVisible()
  if(mobile&&await menu.getAttribute('aria-expanded')==='false')await menu.click()
  const item=page.getByRole('navigation',{name:'Portal navigation'}).getByRole('button',{name,exact:true})
  await item.click()
  if(mobile)await expect(menu).toHaveAttribute('aria-expanded','false')
  else await expect(item).toHaveAttribute('aria-current','page')
}
async function uiLogin(page:Page,email:string,password=seededPassword(email),temporary=false){
  await page.goto('/')
  await label(page,'Email address').fill(email)
  await label(page,'Password').fill(password)
  await b(page,'Sign in').click()
  if(temporary){
    await expect(page.getByRole('heading',{name:'Change password'})).toBeVisible()
    await label(page,'Current password').fill(password)
    await label(page,'New password').fill(testPass+'-chosen')
    await label(page,'Confirm new password').fill(testPass+'-chosen')
    await b(page,'Change password').click()
    await page.getByRole('link',{name:'Back to sign in'}).click()
    await uiLogin(page,email,testPass+'-chosen')
  }
  await expect(b(page,/^Open account menu/)).toBeVisible()

}
async function state(c:BrowserContext):Promise<Snapshot>{
  const r=await c.request.get('/api/state')
  expect(r.ok(),await r.text()).toBeTruthy()
  return r.json()
}
async function apiLogin(c:BrowserContext,email:string,password=seededPassword(email)){
  const r=await c.request.post('/api/auth/login',{headers,data:{email,password}})
  expect(r.ok(),await r.text()).toBe(true)
}
async function command(c:BrowserContext,data:Command){return c.request.post('/api/commands',{headers,data})}

test('administrator allocates land, manager logs an authenticated photo, customer sees it, admin generates a real PDF',async({browser})=>{
  const admin=await browser.newContext(), field=await browser.newContext({viewport:{width:390,height:844}}), customer=await browser.newContext()
  const a=await admin.newPage(), f=await field.newPage(), c=await customer.newPage()
  const suffix=Date.now().toString(36)
  const email='new-farmer-'+suffix+'@demo.example',customerName='Ada Field '+suffix, crop='Test tomato '+suffix
  const update='Field progress '+suffix, title='Plot report '+suffix
  await uiLogin(a,'admin@demo.example')
  await nav(a,'Customers')
  await b(a,'New customer').click()
  await label(a,'Full name').fill(customerName)
  await label(a,'Email address').fill(email)
  await label(a,'Temporary password').fill(testPass)
  await b(a,'Create customer').click()
  await expect(a.getByText(customerName,{exact:true})).toBeVisible()
  const plot=(await state(admin)).plots.find(p=>p.code==='NR-04')!
  const owner=(await state(admin)).users.find(u=>u.email===email)!
  await nav(a,'Land & plots')
  await b(a,'Allocate plot').click()
  await label(a,'Customer').selectOption(owner.id)
  await label(a,'Plot').selectOption(plot.id)
  await label(a,'Arrangement').selectOption('OWN_GROW')
  await label(a,'Start date').fill(today())
  await b(a,'Save allocation').click()
  await expect.poll(async()=>(await state(admin)).allocations.some(g=>g.customerId===owner.id&&g.plotId===plot.id)).toBe(true)

  await uiLogin(f,'manager@demo.example')
  await b(f,'Start a cycle').click()
  await label(f,'Assigned plot').selectOption(plot.id)
  await label(f,'Crop').fill(crop)
  await label(f,'Variety').fill('Roma trial')
  await label(f,'Start date').fill(today())
  await b(f,'Create cycle').click()
  await expect.poll(async()=>(await state(field)).cycles.some(c=>c.crop===crop)).toBeTruthy()
  const cycle=(await state(field)).cycles.find(x=>x.crop===crop)!
  await nav(f,'Activity log')
  await b(f,'Log activity').click()
  await label(f,'Crop cycle').selectOption(cycle.id)
  await label(f,'Activity type').selectOption('observation')
  await label(f,'Activity date').fill(today())
  await label(f,'Activity title').fill(update)
  await label(f,'Field notes').fill('Fictional field walk. New growth visible across the east beds.')
  await label(f,'Progress photo').setInputFiles('assets/seed-growth.jpg')
  await b(f,'Save activity').click()
  await expect.poll(async()=>(await state(field)).activities.find(x=>x.title===update)?.photoId).toBeTruthy()
  await f.reload()
  await expect(b(f,/^Open account menu/)).toBeVisible()
  const entry=(await state(field)).activities.find(x=>x.title===update)!
  expect(entry.customerVisible).toBe(true)

  await uiLogin(c,email,testPass,true)
  await nav(c,'Farm updates')
  await expect(c.getByRole('heading',{name:update,exact:true})).toBeVisible()
  const picture=c.getByRole('img',{name:'Progress photo: '+update})
  await expect(picture).toBeVisible()
  await expect.poll(()=>picture.evaluate((img:HTMLImageElement)=>img.naturalWidth)).toBeGreaterThan(300)
  expect((await state(customer)).plots.map(p=>p.code)).toEqual(['NR-04'])
  expect((await state(customer)).inputMovements).toHaveLength(0)
  await nav(a,'Operations')
  await b(a,'Refresh operations').click()
  await expect(a.getByText(update,{exact:true})).toBeVisible()
  await nav(a,'Reports')
  await b(a,'New report').click()
  await label(a,'Customer').selectOption(owner.id)
  await label(a,'Plot').selectOption(plot.id)
  await label(a,'Report title').fill(title)
  await b(a,'Generate report').click()
  await expect(a.getByRole('link',{name:'Download PDF: '+title})).toBeVisible()
  await c.reload()
  await expect(b(c,/^Open account menu/)).toBeVisible()
  await nav(c,'Reports')
  const link=c.getByRole('link',{name:'Download PDF: '+title})
  const href=(await link.getAttribute('href'))!
  const result=await customer.request.get(href)
  expect(result.headers()['content-type']).toContain('application/pdf')
  const pdf=await PDFDocument.load(await result.body())
  expect(pdf.getTitle()).toBe(title)
  expect(pdf.getPageCount()).toBeGreaterThan(0)
  const [download]=await Promise.all([c.waitForEvent('download'),link.click()])
  expect(download.suggestedFilename()).toMatch(/^farm-report-.+\.pdf$/)
  await nav(c,'Notifications')
  await expect(c.getByText('Farm report ready',{exact:true})).toBeVisible()

  const stranger=await browser.newContext()
  await apiLogin(stranger,'other-customer@demo.example')
  expect((await stranger.request.get(href)).status()).toBe(404)
  expect((await stranger.request.get('/api/photos/'+entry.photoId)).status()).toBe(404)
  await Promise.all([admin.close(),field.close(),customer.close(),stranger.close()])
})

test('authentication, role boundaries, photo validation and assignment checks',async({browser})=>{
  const admin=await browser.newContext(), manager=await browser.newContext(), customer=await browser.newContext(), anon=await browser.newContext()
  expect((await anon.request.get('/api/state')).status()).toBe(401)
  expect((await anon.request.post('/api/auth/login',{headers,data:{email:'manager@demo.example',password:'invalid-sample'}})).status()).toBe(401)
  const sessionRes=await admin.request.post('/api/auth/login',{headers,data:{email:'admin@demo.example',password:seededPassword('admin@demo.example')}})
  expect(sessionRes.status()).toBe(200)
  expect(sessionRes.headers()['set-cookie']).toMatch(/HttpOnly.*SameSite=strict/i)
  await apiLogin(manager,'manager@demo.example')
  await apiLogin(customer,'customer@demo.example')
  const all=await state(admin), desk=await state(manager), mine=await state(customer)
  const foreign=all.plots.find(p=>p.code==='CV-01')!
  const internal=all.activities.find(x=>x.kind==='incident')!
  const own=all.plots.find(p=>p.code==='NR-03')!
  const validCycle=desk.cycles[0]
  expect(desk.plots.some(x=>x.id===foreign.id)).toBe(false)
  expect(mine.activities.some(x=>x.id===internal.id)).toBe(false)
  expect(mine.cycles.some(x=>x.plotId===own.id)).toBe(false)
  expect(mine.audit).toHaveLength(0)
  expect(mine.users.map(u=>u.id)).toEqual([mine.me.id])
  expect((await command(customer,{action:'farm.create',name:'Forbidden',location:'Demo',description:''})).status()).toBe(403)
  expect((await command(manager,{action:'cycle.create',crop:'Cassava',variety:'',plotId:foreign.id,startDate:today()})).status()).toBe(404)
  expect((await admin.request.post('/api/commands',{headers:{...headers,Origin:'https://example.invalid'},data:{action:'profile.update',name:'Wrong origin'}})).status()).toBe(403)
  const Activity:ActivityInput={cycleId:validCycle.id,kind:'observation',date:today(),title:'Invalid image attempt',notes:'Demonstration test',customerVisible:true}
  const invalid=await manager.request.post('/api/activity',{headers,multipart:{activity:JSON.stringify(Activity),photo:{name:'not-an-image.jpg',mimeType:'image/jpeg',buffer:Buffer.from('This synthetic file is not JPEG.')}}})
  expect(invalid.status()).toBe(422)
  expect((await state(manager)).activities.some(x=>x.title===Activity.title)).toBe(false)
  const photo = mine.activities.find(x=>x.photoId)!
  expect((await anon.request.get('/api/photos/'+photo.photoId)).status()).toBe(401)
  const share = await customer.request.get('/api/photos/'+photo.photoId)
  expect(share.headers()['cache-control']).toContain('no-store')
  expect(share.headers()['content-type']).toBe('image/jpeg')
  await manager.request.post('/api/auth/logout',{headers})
  expect((await manager.request.get('/api/state')).status()).toBe(401)
  await Promise.all([admin.close(),manager.close(),customer.close(),anon.close()])
})

test('each role fits desktop and phone layouts and renders its dedicated home',async({browser})=>{
  const save=process.env.CAPTURE_SCREENSHOTS==='1'
  if(save)await mkdir('artifacts/screens',{recursive:true})
  for(const role of ['admin','manager','customer'] as const){
    const context=await browser.newContext()
    await useSeedSession(context,role+'@demo.example')
    const page=await context.newPage(), errors:string[]=[]
    page.on('pageerror',e=>errors.push(e.message))
    for(const [name,width,height] of [['desktop',1440,1110],['mobile',390,844],['narrow',320,740]] as const){
      await page.setViewportSize({width,height});await page.goto('/')
      await expect(page.getByRole('heading',{level:1}).first()).toBeVisible()
      await expect(b(page,/^Open account menu/)).toBeVisible()
      await b(page,/^Open account menu/).click()
      await expect(page.getByRole('link',{name:'Change password'})).toBeVisible()
      await expect(b(page,'Sign out')).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(b(page,/^Open account menu/)).toBeFocused()
      await page.evaluate(()=>document.fonts.ready)
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),role+' at '+width).toBe(true)
      if(save&&name!=='narrow')await page.screenshot({path:'artifacts/screens/'+role+'-'+name+'.png',fullPage:name==='desktop',animations:'disabled'})
    }
    expect(errors).toEqual([])
    await context.close()
  }
})

test('crop cards show one status in the header and none in the timeline across all three portals',async({browser})=>{
  const cases=[
    {role:'customer',tab:'My plots',card:'.cust-crop',header:'.cust-crop-top'},
    {role:'manager',tab:'Crop cycles',card:'.fm-cycle-card',header:'.fm-cycle-heading'},
    {role:'admin',tab:'Operations',card:'.admin-cycle-list > li',header:'.admin-cycle-head'},
  ]
  for(const {role,tab,card,header} of cases){
    const context=await browser.newContext({viewport:{width:390,height:844}})
    const page=await context.newPage()
    await useSeedSession(context,role+'@demo.example')
    await page.goto('/')
    await expect(b(page,/^Open account menu/)).toBeVisible()
    await nav(page,tab)
    for(const width of [320,1440]){
      await page.setViewportSize({width,height:950})
      for(const [crop,status] of [['Tomatoes (next sowing)','Upcoming'],['Tomatoes','Within estimated window'],['Maize','Overdue'],['Sweet peppers','Completed']]){
        const cycle=page.locator(card).filter({has:page.getByText(crop,{exact:true})})
        await expect(cycle.getByTestId('crop-cycle-badge')).toHaveCount(1)
        await expect(cycle.locator(header).getByTestId('crop-cycle-badge')).toHaveText(status)
        const timeline=cycle.getByRole('region',{name:'Production timeline: '+crop,exact:true})
        await expect(timeline.getByTestId('crop-cycle-badge')).toHaveCount(0)
        await expect(timeline.locator('.production-status')).toHaveCount(0)
      }
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
    }
    await context.close()
  }
})

test('manager observes maize on mobile, revises with a reason, and customers see the time and observation separately',async({browser})=>{
  const manager=await browser.newContext({viewport:{width:390,height:844}}), customer=await browser.newContext(),
    other=await browser.newContext(), admin=await browser.newContext()
  const m=await manager.newPage(), c=await customer.newPage(), a=await admin.newPage()
  await uiLogin(m,'manager@demo.example')
  const desk=await state(manager), maize=desk.cycles.find(x=>x.crop==='Maize')!
  const original=desk.observations.find(x=>x.cycleId===maize.id&&x.kind==='stage')!
  expect(original.stageLabel).toBe('Maturity')
  await nav(m,'Crop cycles')
  await b(m,'Open Maize cycle').click()
  const details=m.getByRole('region',{name:'Maize cycle details',exact:true})
  const timeline=details.getByRole('region',{name:'Production timeline: Maize',exact:true})
  const badge=details.getByTestId('crop-cycle-badge')
  await expect(badge).toHaveCount(1)
  await expect(details.locator('.fm-editor-head').getByTestId('crop-cycle-badge')).toHaveText('Overdue')
  await expect(timeline.getByText(/Estimated harvest date passed 3 days ago/)).toBeVisible()
  await expect(timeline.getByTestId('crop-cycle-badge')).toHaveCount(0)
  await expect(timeline.getByRole('progressbar',{name:'Expected growing period elapsed'})).toHaveAttribute('value','100')
  await b(m,'Record development stage').click()
  await label(m,'Observed stage').selectOption('harvesting')
  await label(m,'Observation date').fill(today())
  await label(m,'Observation notes').fill('Hand picking observed in the marked rows.')
  await label(m,'Supporting photo').setInputFiles('assets/seed-growth.jpg')
  await label(m,'Share observation with customer').check()
  await b(m,'Save stage observation').click()
  await expect.poll(async()=>(await state(manager)).observations.find(x=>x.notes==='Hand picking observed in the marked rows.')?.photoId).toBeTruthy()
  await b(m,'Record field assessment').click()
  await label(m,'Overall crop condition').selectOption('fair')
  await label(m,'Additional observations').fill('Private staff walkthrough: verify irrigation schedule.')
  await label(m,'Recommended actions').fill('Review the supply schedule.')
  await label(m,'Supporting photo').setInputFiles('assets/seed-field.jpg')
  await expect(label(m,'Share observation with customer')).not.toBeChecked()
  await b(m,'Save field assessment').click()
  await expect.poll(async()=>(await state(manager)).observations.some(x=>x.notes.includes('Private staff walkthrough'))).toBe(true)

  await b(m,'Revise harvest estimate').click()
  const next=farmToday(new Date(Date.now()+9*86400000))
  await label(m,'Estimated harvest date').fill(next)
  await label(m,'Reason for revision').fill('Illustrative staffing change delayed the harvest window.')
  await b(m,'Save harvest estimate').click()
  await expect(badge).toHaveText('Within estimated window')
  const staff=await state(manager)
  const shared=staff.observations.find(x=>x.notes==='Hand picking observed in the marked rows.')!
  const privateAssessment=staff.observations.find(x=>x.notes.includes('Private staff walkthrough'))!
  expect(privateAssessment.customerVisible).toBe(false)
  expect(privateAssessment.assessment?.soilMoisture).toBe('not_assessed')
  expect(staff.revisions.find(x=>x.cycleId===maize.id)).toMatchObject({previousDate:maize.targetDate,newDate:next,reason:'Illustrative staffing change delayed the harvest window.'})
  expect(staff.observations.find(x=>x.cycleId===maize.id&&x.kind==='stage')).toMatchObject({id:shared.id,stageLabel:'Harvesting'})
  await uiLogin(c,'customer@demo.example')
  await nav(c,'Farm updates')
  await expect(c.getByRole('heading',{name:'Harvesting',exact:true}).first()).toBeVisible()
  await expect(c.getByText('Hand picking observed in the marked rows.',{exact:true})).toBeVisible()
  await expect(c.getByText(/Private staff walkthrough/)).toHaveCount(0)
  expect((await state(customer)).revisions).toEqual([])
  expect((await customer.request.get('/api/photos/'+shared.photoId)).status()).toBe(200)
  expect((await customer.request.get('/api/photos/'+privateAssessment.photoId)).status()).toBe(404)
  await apiLogin(other,'other-customer@demo.example')
  expect((await other.request.get('/api/photos/'+shared.photoId)).status()).toBe(404)
  await uiLogin(a,'admin@demo.example')
  await nav(a,'Operations')
  await expect(a.getByText('Reason: Illustrative staffing change delayed the harvest window.',{exact:true})).toBeVisible()
  await b(m,'Record completion').click()
  await label(m,'Actual completion date').fill(today())
  await b(m,'Save completion').click()
  await expect(badge).toHaveText('Completed')
  await expect(timeline.getByText('Actual growing duration',{exact:true})).toBeVisible()
  expect((await state(manager)).cycles.find(x=>x.id===maize.id)?.completedDate).toBe(today())
  await nav(a,'Reports')
  await b(a,'New report').click()
  const plot=staff.plots.find(x=>x.id===maize.plotId)!
  const customerId=(await state(customer)).me.id
  await label(a,'Customer').selectOption(customerId)
  await label(a,'Plot').selectOption(plot.id)
  await label(a,'Report title').fill('Maize production timeline')
  await b(a,'Generate report').click()
  const link=a.getByRole('link',{name:'Download PDF: Maize production timeline'})
  const pdf=await customer.request.get((await link.getAttribute('href'))!)
  expect(pdf.status()).toBe(200)
  expect((await PDFDocument.load(await pdf.body())).getTitle()).toBe('Maize production timeline')
  await Promise.all([manager.close(),customer.close(),other.close(),admin.close()])
})

test('server rejects false dates, inapplicable stages, blank reasons and unassigned observation or estimate edits',async({browser})=>{
  const manager=await browser.newContext(), stranger=await browser.newContext(), customer=await browser.newContext()
  await apiLogin(manager,'manager@demo.example')
  await apiLogin(stranger,'other-manager@demo.example')
  await apiLogin(customer,'customer@demo.example')
  const m=await state(manager), maize=m.cycles.find(x=>x.crop==='Maize')!
  const dateAfter=farmToday(new Date(Date.now()+86400000))
  const observation={kind:'stage',cycleId:maize.id,stageKey:'maturity',observedOn:today(),customerVisible:true,notes:'This write should fail.'}
  const post=(ctx:BrowserContext,override={})=>ctx.request.post('/api/observations',{headers,multipart:{observation:JSON.stringify({...observation,...override})}})
  // These use the seeded, still-open tomato cycle for chronology/validation independently of the maize browser test.
  const tomato=m.cycles.find(x=>x.crop==='Tomatoes')!
  expect((await post(customer)).status()).toBe(403)
  expect((await post(stranger)).status()).toBe(404)
  expect((await post(manager,{stageKey:'fruit-set'})).status()).toBe(400)
  expect((await post(manager,{cycleId:tomato.id,observedOn:dateAfter,stageKey:'flowering'})).status()).toBe(400)
  expect((await command(stranger,{action:'cycle.estimate',cycleId:tomato.id,targetDate:dateAfter,reason:'Not assigned'})).status()).toBe(404)
  expect((await command(customer,{action:'cycle.estimate',cycleId:tomato.id,targetDate:dateAfter,reason:'Not a manager'})).status()).toBe(403)
  expect((await command(manager,{action:'cycle.estimate',cycleId:tomato.id,targetDate:dateAfter,reason:'  '})).status()).toBe(400)
  expect((await command(manager,{action:'cycle.estimate',cycleId:tomato.id,targetDate:tomato.plantingDate!,reason:'Invalid zero growing days'})).status()).toBe(400)
  expect((await command(manager,{action:'cycle.planting',cycleId:tomato.id,plantingDate:dateAfter})).status()).toBe(400)
  expect((await command(manager,{action:'cycle.complete',cycleId:tomato.id,completedDate:dateAfter})).status()).toBe(400)
  const old=await manager.request.post('/api/commands',{headers,data:{action:'cycle.update',cycleId:tomato.id,stage:'Flowering',status:'active',progress:75}})
  expect(old.status()).toBe(400)
  expect((await state(manager)).cycles.every(x=>!('progress' in x)&&!('stage' in x))).toBe(true)
  await Promise.all([manager.close(),stranger.close(),customer.close()])
})

test('overlapping allocations conflict and a reassigned plot never carries a previous customer’s records',async({browser})=>{
  const admin=await browser.newContext(), first=await browser.newContext(), next=await browser.newContext()
  await apiLogin(admin,'admin@demo.example')
  await apiLogin(first,'customer@demo.example')
  await apiLogin(next,'other-customer@demo.example')
  const a=await state(admin), m=await state(first), n=await state(next)
  const plot=a.plots.find(p=>p.code==='NR-01')!
  const old=m.allocations.find(g=>g.plotId===plot.id)!
  const oldReport=m.reports.find(r=>r.plotId===plot.id)!
  const oldPhoto=m.activities.find(v=>v.plotId===plot.id&&v.photoId)!
  const conflicts=await command(admin,{action:'allocation.create',plotId:plot.id,customerId:n.me.id,kind:'GROW',startDate:today()})
  expect(conflicts.status()).toBe(409)
  expect((await command(admin,{action:'allocation.end',allocationId:old.id,endDate:today()})).ok()).toBe(true)
  expect((await command(admin,{action:'allocation.create',plotId:plot.id,customerId:n.me.id,kind:'GROW',startDate:today()})).ok()).toBe(true)
  const fresh=await state(next)
  expect(fresh.plots.some(p=>p.id===plot.id)).toBe(true)
  expect(fresh.cycles.some(c=>c.plotId===plot.id)).toBe(false)
  expect(fresh.activities.some(v=>v.plotId===plot.id)).toBe(false)
  for(const user of [first,next]){
    expect((await user.request.get('/api/reports/'+oldReport.id)).status()).toBe(404)
    expect((await user.request.get('/api/photos/'+oldPhoto.photoId)).status()).toBe(404)
  }
  expect((await command(admin,{action:'user.active',userId:n.me.id,active:false})).ok()).toBe(true)
  expect((await next.request.get('/api/state')).status()).toBe(401)
  expect((await command(admin,{action:'user.active',userId:n.me.id,active:true})).ok()).toBe(true)
  expect((await next.request.get('/api/state')).status()).toBe(401)
  await Promise.all([admin.close(),first.close(),next.close()])
})

test('input quantities persist after mobile acquisition and application; admin can review them, customer cannot',async({browser})=>{
  const manager=await browser.newContext({viewport:{width:320,height:830}}), admin=await browser.newContext(), customer=await browser.newContext()
  const m=await manager.newPage(), a=await admin.newPage(), c=await customer.newPage()
  await uiLogin(m,'manager@demo.example')
  const select=(name:string)=>m.getByRole('combobox',{name,exact:true})
  const desk=await state(manager)
  const tomato=desk.cycles.find(x=>x.crop==='Tomatoes')!
  const itemName='Field test mulch'
  await nav(m,'Tasks & inputs')
  await expect(m.getByRole('heading',{name:'Inputs',exact:true})).toBeVisible()
  expect(await m.locator('main').innerText()).not.toMatch(/₦|\b(?:expenses?|NGN|prices?|budgets?)\b/i)
  await b(m,'Add input').click()
  await select('Assigned plot').selectOption(tomato.plotId)
  await select('Unit').selectOption('kg')
  await label(m,'Input name').fill(itemName)
  await b(m,'Save input').click()
  const inventory=m.getByRole('list',{name:'Input inventory'})
  const row=inventory.getByRole('listitem').filter({hasText:itemName})
  await expect(row.getByText('0 kg',{exact:true})).toBeVisible()
  const item=(await state(manager)).inputItems.find(x=>x.name===itemName)!
  async function movement(kind:'acquired'|'applied',quantity:string){
    await b(m,'Record movement').click()
    await select('Assigned plot').selectOption(tomato.plotId)
    await select('Movement type').selectOption(kind)
    await select('Input').selectOption(item.id)
    const amount=m.getByRole('spinbutton',{name:/Quantity/})
    await amount.fill(quantity)
    if(kind==='applied')await select('Crop cycle').selectOption(tomato.id)
    await b(m,'Save movement').click()
    await expect(m.getByRole('region',{name:'Record input movement'})).toHaveCount(0)
  }
  await movement('acquired','8.5')
  await expect(row.getByText('8.5 kg',{exact:true})).toBeVisible()
  await movement('applied','2.25')
  await expect(row.getByText('6.25 kg',{exact:true})).toBeVisible()
  await m.reload()
  await expect(b(m,/^Open account menu/)).toBeVisible()
  await nav(m,'Tasks & inputs')
  await expect(row.getByText('6.25 kg',{exact:true})).toBeVisible()
  expect(await m.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
  await uiLogin(a,'admin@demo.example')
  await nav(a,'Operations')
  await expect(a.getByRole('heading',{name:'Inputs',exact:true})).toBeVisible()
  const adminHistory=a.getByRole('list',{name:'Input history'})
  await expect(adminHistory.getByText('Applied · '+itemName,{exact:true})).toBeVisible()
  await expect(adminHistory.getByText('−2.25 kg',{exact:true})).toBeVisible()
  expect(await a.locator('main').innerText()).not.toMatch(/₦|\b(?:expenses?|NGN|prices?|budgets?)\b/i)
  expect((await state(admin)).inputMovements.find(record=>record.itemId===item.id&&record.kind==='applied')).toMatchObject({cycleId:tomato.id,quantity:2.25})
  const cedar=(await state(admin)).farms.find(farm=>farm.name==='Cedar Valley Farm')!
  await a.getByRole('combobox',{name:'Farm filter',exact:true}).selectOption(cedar.id)
  await expect(adminHistory.getByText('Applied · '+itemName,{exact:true})).toHaveCount(0)
  await uiLogin(c,'customer@demo.example')
  const customerData=await state(customer)
  expect(customerData.inputItems).toEqual([])
  expect(customerData.inputMovements).toEqual([])
  expect(customerData).not.toHaveProperty('expenses')
  await expect(c.getByRole('list',{name:'Input inventory'})).toHaveCount(0)
  expect(await c.locator('main').innerText()).not.toMatch(/₦|\b(?:expenses?|NGN|prices?|budgets?)\b/i)
  await Promise.all([manager.close(),admin.close(),customer.close()])
})

test('input write validation, assignments and concurrent stock protection are enforced on the server',async({browser})=>{
  const manager=await browser.newContext(), other=await browser.newContext(), customer=await browser.newContext(), admin=await browser.newContext()
  await Promise.all([apiLogin(other,'other-manager@demo.example'),apiLogin(customer,'customer@demo.example'),apiLogin(admin,'admin@demo.example')])
  const estate=await state(admin), tomato=estate.cycles.find(x=>x.crop==='Tomatoes')!, pepper=estate.cycles.find(x=>x.crop==='Habanero peppers')!
  const email='stock-check-manager@demo.example'
  const createdManager=await command(admin,{action:'user.create',role:'manager',email,name:'Stock Check Manager',password:testPass})
  expect(createdManager.ok(),await createdManager.text()).toBe(true)
  const managerId=((await createdManager.json()) as Snapshot).users.find(user=>user.email===email)!.id
  expect((await command(admin,{action:'assignment.set',managerId,plotId:tomato.plotId,assigned:true})).ok()).toBe(true)
  await apiLogin(manager,email,testPass)
  expect((await manager.request.get('/api/state')).status()).toBe(403)
  const changed=await manager.request.post('/api/auth/change-password',{headers,data:{currentPassword:testPass,newPassword:testPass+'-chosen',confirmation:testPass+'-chosen'}})
  expect(changed.ok(),await changed.text()).toBe(true)
  await apiLogin(manager,email,testPass+'-chosen')
  const def={action:'input.create',plotId:tomato.plotId,name:'Stock check seed',unit:'kg'} as const
  expect((await command(customer,def)).status()).toBe(403)
  expect((await command(other,def)).status()).toBe(404)
  const created=await command(manager,def)
  expect(created.ok(),await created.text()).toBe(true)
  const itemId=((await created.json()) as Snapshot).inputItems.find(item=>item.name===def.name)!.id
  expect((await command(manager,{...def,name:'stock check seed'})).status()).toBe(409)
  const receiptDay=farmToday(new Date(Date.now()-2*86400000))
  const dayBefore=farmToday(new Date(Date.now()-3*86400000))
  const movement={action:'input.record',plotId:tomato.plotId,itemId,date:receiptDay,quantity:5,notes:''} as const
  const apply={...movement,kind:'applied',cycleId:tomato.id,quantity:4,date:today()} as const
  const acquire={...movement,kind:'acquired'} as const
  expect((await command(manager,apply)).status()).toBe(409)
  expect((await command(manager,acquire)).ok()).toBe(true)
  const raw=(data:Record<string,unknown>)=>manager.request.post('/api/commands',{headers,data})
  for(const quantity of [0,-10,1.0001,1_000_001])expect((await raw({...acquire,quantity})).status()).toBe(400)
  expect((await raw({...acquire,amountNgn:100})).status()).toBe(400)
  expect((await raw({action:'expense.add',cycleId:tomato.id,date:today(),label:'Old entry',category:'Other',amountNgn:100})).status()).toBe(400)
  expect((await raw({...apply,cycleId:undefined})).status()).toBe(400)
  expect((await command(manager,{...acquire,date:farmToday(new Date(Date.now()+86400000))})).status()).toBe(400)
  expect((await command(manager,{...apply,cycleId:pepper.id})).status()).toBe(404)
  expect((await command(manager,{...apply,date:dayBefore})).status()).toBe(409)
  expect((await command(customer,apply)).status()).toBe(403)
  expect((await command(other,apply)).status()).toBe(404)
  expect((await state(other)).inputItems.some(x=>x.id===itemId)).toBe(false)
  const outcomes=await Promise.all([command(manager,apply),command(manager,apply)])
  expect(outcomes.map(response=>response.status()).sort()).toEqual([200,409])
  // Enough on the day of this backdated entry, but not enough for the later use as well.
  expect((await command(manager,{...apply,date:receiptDay,quantity:2})).status()).toBe(409)
  expect((await state(manager)).inputItems.find(item=>item.id===itemId)?.onHand).toBe(1)
  expect((await state(admin)).inputMovements.filter(row=>row.itemId===itemId)).toHaveLength(2)
  expect((await state(admin)).audit.filter(entry=>entry.action==='input.record'&&entry.detail.includes(def.name))).toHaveLength(2)
  expect((await command(admin,{action:'assignment.set',managerId,plotId:tomato.plotId,assigned:false})).ok()).toBe(true)
  expect((await state(manager)).inputItems.some(item=>item.id===itemId)).toBe(false)
  expect((await command(manager,acquire)).status()).toBe(404)
  await Promise.all([manager.close(),other.close(),customer.close(),admin.close()])
})
