import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import sharp from 'sharp'
import { PDFDocument } from 'pdf-lib'
import { hashPassword,verifyPassword } from '../lib/password'
import { activitySchema,commandSchema } from '../lib/validation'
import { sanitizePhoto,readLimited } from '../lib/media'
import { renderReport } from '../lib/pdf'
import { branding } from '../lib/config'
const id='179a3908-1cc5-4b3f-a715-7dfe5d198a26'

test('password hashes use different salts and reject incorrect or malformed credentials',async()=>{
  const one=await hashPassword('Fictional-password-42'), two=await hashPassword('Fictional-password-42')
  assert.notEqual(one,two)
  assert.equal(await verifyPassword('Fictional-password-42',one),true)
  assert.equal(await verifyPassword('Wrong-password-28',one),false)
  assert.equal(await verifyPassword('Fictional-password-42','not-a-hash'),false)
})
test('command validation rejects unknown fields, short passwords, and unsupported roles',()=>{
  const input={action:'user.create',name:'Fictional User',email:'customer@demo.example',role:'customer',password:'Fictional-Sample-42'}
  assert(commandSchema.safeParse(input).success)
  assert(!commandSchema.safeParse({...input,admin:true}).success)
  assert(!commandSchema.safeParse({...input,role:'admin'}).success)
  assert(!commandSchema.safeParse({...input,password:'short'}).success)
})
test('harvest records must have positive weight and valid dates',()=>{
  const input={cycleId:id,kind:'harvest',date:'2026-11-30',title:'Sample harvest',notes:'',customerVisible:true}
  assert(!activitySchema.safeParse(input).success)
  assert(!activitySchema.safeParse({...input,harvestKg:0}).success)
  assert(!activitySchema.safeParse({...input,harvestKg:54,date:'2026-11-31'}).success)
  assert(activitySchema.safeParse({...input,harvestKg:54}).success)
})
test('photo decoding enforces content, dimensions, and strips original metadata',async()=>{
  const jpg=await sharp({create:{width:1600,height:900,channels:3,background:'#549e6e'}}).jpeg().withMetadata().toBuffer()
  const result=await sanitizePhoto(new File([new Uint8Array(jpg)],'crop.jpg',{type:'image/jpeg'}))
  assert.equal(result.width,1280)
  assert.equal((await sharp(result.bytes).metadata()).exif,undefined)
  const good=await readFile(new URL('../assets/seed-growth.jpg',import.meta.url))
  await assert.rejects(sanitizePhoto(new File([new Uint8Array(good)],'crop.png',{type:'image/png'})),{status:415})
  await assert.rejects(sanitizePhoto(new File(['<svg xmlns="http://www.w3.org/2000/svg"></svg>'],'fake.svg',{type:'image/svg+xml'})),{status:415})
})
test('bounded body reader refuses oversized bodies even without Content-Length',async()=>{
  const body=new ReadableStream({start(controller){controller.enqueue(new Uint8Array(21));controller.close()}})
  const request=new Request('http://localhost/api/activity',{method:'POST',body,duplex:'half'} as RequestInit)
  await assert.rejects(readLimited(request,20),{status:413})
})
test('report renderer creates a multi-page valid PDF from a large snapshot',async()=>{
  const data={report:{id,customerId:id,plotId:id,title:'Fictional field report',generatedAt:'2026-11-28T12:00:00.000Z'},customerName:'Sample Customer',farmName:'Sample Farm',plotCode:'NR-01',plotName:'North Block',areaHa:1,kind:'OWN_GROW' as const,cycles:[],activities:Array.from({length:60},()=>({id,plotId:id,cycleId:id,kind:'observation' as const,date:'2026-11-28',title:'Field report sample',notes:'Fictional activity. '.repeat(28),customerVisible:true,harvestKg:null,photoId:null,actorName:'Field team'}))}
  const doc=await PDFDocument.load(await renderReport(data,branding()))
  assert.equal(doc.getTitle(),'Fictional field report')
  assert(doc.getPageCount()>2)
})
