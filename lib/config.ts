import type { Branding } from './contracts'

function label(key:string, fallback:string, n:number) {
  return (process.env[key]?.trim() || fallback).slice(0,n)
}
export function branding():Branding {
  const accent=process.env.FARM_BRAND_ACCENT ?? ''
  return {name:label('FARM_BRAND_NAME','Field Atlas',75), initials:label('FARM_BRAND_INITIALS','FA',4),
    descriptor:label('FARM_BRAND_DESCRIPTOR','Estate operations',75), accent:/^#[0-9a-f]{6}$/i.test(accent)?accent:'#245642',demoLabel:'Private prototype'}
}
export const DEMO_PASSWORD='FieldDemo-128!'
export const DEMO_ACCOUNTS=[
  {email:'admin@demo.example',name:'Remi Balogun',role:'admin'},
  {email:'manager@demo.example',name:'Mara Adeyemi',role:'manager'},
  {email:'customer@demo.example',name:'Tara Okoye',role:'customer'},
  {email:'other-manager@demo.example',name:'Sam Bello',role:'manager'},
  {email:'other-customer@demo.example',name:'Ife Ojo',role:'customer'},
] as const
export const demoMode=()=>process.env.DEMO_MODE==='1'
export const orgSlug=()=>process.env.FARM_ORG_SLUG?.trim() || 'demo'
export const appOrigin=()=>new URL(process.env.APP_ORIGIN || 'http://127.0.0.1:3000').origin
