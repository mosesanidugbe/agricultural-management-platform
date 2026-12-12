import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {appOrigin,DEMO_ACCOUNTS,LOCAL_DEMO_PASSWORD,localDemoPassword,seedPasswords} from '../lib/config'
import {databaseOptions} from '../lib/pilot'
import {MAX_PHOTO_BYTES,MAX_PHOTO_REQUEST_BYTES} from '../lib/upload-limits'
import {readLimited,sanitizePhoto} from '../lib/media'
const keys=['VERCEL','FARM_HOSTED_PILOT','DEMO_MODE','APP_ORIGIN','DATABASE_URL','DATABASE_CA_BASE64',...DEMO_ACCOUNTS.map(a=>a.secret)]
function withEnv(values:Record<string,string>,check:()=>void) {
  const ambient=keys.map(k=>process.env[k])
  try{
    keys.forEach(k=>delete process.env[k])
    Object.assign(process.env,values)
    check()
  }finally{
    keys.forEach((k,i)=>{const v=ambient[i];if(v===undefined)delete process.env[k];else process.env[k]=v})
  }
}

test('hosted and Vercel modes require a configured canonical HTTPS origin',()=>{
  withEnv({VERCEL:'1'},()=>{
    assert.throws(appOrigin,/HTTPS/)
    for(const bad of ['http://pilot.example','https://pilot.example/path','https://pilot.example/','https://user@pilot.example','https://pilot.example?x=1']){
      process.env.APP_ORIGIN=bad
      assert.throws(appOrigin,/HTTPS/)
    }
    process.env.APP_ORIGIN='https://pilot.example'
    assert.equal(appOrigin(),'https://pilot.example')
  })
})

test('quick-fill and the local seed password are restricted to loopback',()=>{
  withEnv({DEMO_MODE:'1',DATABASE_URL:'postgres://localhost:5432/demo'},()=>{
    assert.equal(localDemoPassword(),LOCAL_DEMO_PASSWORD)
    process.env.APP_ORIGIN='https://pilot.example'
    assert.equal(localDemoPassword(),undefined)
    process.env.APP_ORIGIN='http://localhost:3000'
    process.env.DATABASE_URL='postgres://host.example/db'
    assert.equal(localDemoPassword(),undefined)
    assert.throws(()=>databaseOptions(process.env.DATABASE_URL!),/Remote databases require/)
    process.env.VERCEL='1'
    assert.equal(localDemoPassword(),undefined)
  })
})

test('hosted seeding never falls back to defaults and demands distinct passwords',()=>{
  withEnv({FARM_HOSTED_PILOT:'1',DEMO_MODE:'1'},()=>{
    assert.equal(localDemoPassword(),undefined)
    assert.throws(seedPasswords,/PILOT_ADMIN_PASSWORD/)
    const passwords=DEMO_ACCOUNTS.map(()=>randomBytes(22).toString('hex'))
    DEMO_ACCOUNTS.forEach((account,i)=>process.env[account.secret]=passwords[i])
    assert.deepEqual(seedPasswords(),passwords)
    process.env.PILOT_MANAGER_PASSWORD=passwords[0]
    assert.throws(seedPasswords,/different password/)
    process.env.PILOT_ADMIN_PASSWORD=LOCAL_DEMO_PASSWORD
    assert.throws(seedPasswords,/PILOT_ADMIN_PASSWORD/)
  })
})

test('Vercel requires a verified Supabase transaction-pooler URI and CA',()=>{
  withEnv({VERCEL:'1'},()=>{
    assert.throws(()=>databaseOptions('postgres://postgres.fake@aws-0-example.pooler.supabase.com:6543/postgres'),/restricted Field Atlas role/)
    const url='postgres://field_atlas_runtime.fixture@aws-0-example.pooler.supabase.com:6543/postgres'
    assert.throws(()=>databaseOptions(url+'?sslmode=no-verify'),/without query/)
    assert.throws(()=>databaseOptions(url.replace('6543','5432')),/transaction pooler/)
    assert.throws(()=>databaseOptions(url.replace('aws-0-example.pooler.supabase.com','db.example.com')),/transaction pooler/)
    assert.throws(()=>databaseOptions(url),/DATABASE_CA_BASE64/)
    process.env.DATABASE_CA_BASE64=Buffer.from('not-a-pem').toString('base64')
    assert.throws(()=>databaseOptions(url),/PEM certificate/)
  })
})

test('photo and multipart limits always leave space under 4.5 MB',async()=>{
  assert.equal(MAX_PHOTO_BYTES,4_194_304)
  assert.equal(MAX_PHOTO_REQUEST_BYTES,4_259_840)
  assert(MAX_PHOTO_REQUEST_BYTES<4_500_000)
  const bytes=new Uint8Array(MAX_PHOTO_REQUEST_BYTES)
  const request=new Request('http://localhost/api/activity',{method:'POST',body:bytes})
  assert.equal((await readLimited(request,MAX_PHOTO_REQUEST_BYTES)).byteLength,MAX_PHOTO_REQUEST_BYTES)
  const oversized=new Request('http://localhost/api/activity',{method:'POST',body:new Uint8Array(bytes.length+1)})
  await assert.rejects(readLimited(oversized,MAX_PHOTO_REQUEST_BYTES),{status:413})
  await assert.rejects(sanitizePhoto(new File([new Uint8Array(MAX_PHOTO_BYTES+1)],'large.jpg',{type:'image/jpeg'})),{status:413})
})
