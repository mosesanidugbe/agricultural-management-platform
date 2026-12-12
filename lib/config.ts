import type { Branding } from './contracts'
import { configuredOrigin, hostedPilot, isLoopback } from './pilot'

function label(key:string, fallback:string, n:number) {
  return (process.env[key]?.trim() || fallback).slice(0,n)
}
export function branding():Branding {
  const accent=process.env.FARM_BRAND_ACCENT ?? ''
  return {name:label('FARM_BRAND_NAME','Field Atlas',75), initials:label('FARM_BRAND_INITIALS','FA',4),
    descriptor:label('FARM_BRAND_DESCRIPTOR','Estate operations',75), accent:/^#[0-9a-f]{6}$/i.test(accent)?accent:'#245642',demoLabel:'Private prototype'}
}
export const LOCAL_DEMO_PASSWORD='FieldDemo-128!'
export const DEMO_ACCOUNTS=[
  {email:'admin@demo.example',name:'Remi Balogun',role:'admin',secret:'PILOT_ADMIN_PASSWORD'},
  {email:'manager@demo.example',name:'Mara Adeyemi',role:'manager',secret:'PILOT_MANAGER_PASSWORD'},
  {email:'customer@demo.example',name:'Tara Okoye',role:'customer',secret:'PILOT_CUSTOMER_PASSWORD'},
  {email:'other-manager@demo.example',name:'Sam Bello',role:'manager',secret:'PILOT_OTHER_MANAGER_PASSWORD'},
  {email:'other-customer@demo.example',name:'Ife Ojo',role:'customer',secret:'PILOT_OTHER_CUSTOMER_PASSWORD'},
] as const
export const demoMode=()=>process.env.DEMO_MODE==='1'
export const orgSlug=()=>process.env.FARM_ORG_SLUG?.trim() || 'demo'
export const appOrigin=configuredOrigin

export function localDemoPassword() {
  if (hostedPilot() || !demoMode()) return undefined
  const db=URL.parse(process.env.DATABASE_URL ?? '')
  return db && isLoopback(db.hostname) && isLoopback(new URL(appOrigin()).hostname) ? LOCAL_DEMO_PASSWORD : undefined
}

export function seedPasswords() {
  if (!hostedPilot()) {
    const local=localDemoPassword()
    if (!local) throw new Error('Default demo credentials are only for a loopback workspace and database.')
    return DEMO_ACCOUNTS.map(()=>local)
  }
  const passwords=DEMO_ACCOUNTS.map(({secret})=>{
    const value=process.env[secret]
    if (!value || value.length<24 || value.length>128 || /\s/.test(value) || value===LOCAL_DEMO_PASSWORD) {
      throw new Error('Set '+secret+' to a unique randomly generated password (24–128 non-space characters).')
    }
    return value
  })
  if (new Set(passwords).size!==passwords.length) throw new Error('Use a different password for every pilot account.')
  return passwords
}
