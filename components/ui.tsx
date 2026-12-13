'use client'
import type { CSSProperties,ReactNode } from 'react'
import { useRef,useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { ArrowUpRight, CircleAlert, Check, ChevronDown, KeyRound, Leaf, LogOut, Sprout, type LucideIcon } from 'lucide-react'
import type { ActivityInput,Branding,Command,ObservationInput,Person,Role,Snapshot } from '@/lib/contracts'
export const roleLabels:Record<Role,string>={admin:'Administration',manager:'Field manager',customer:'Customer portal'}
export type Tab={id:string;label:string;icon:LucideIcon}
export function BrandMark({brand}:{brand:Branding}){return <div className="brand-lockup"><span className="brand-mark" aria-hidden="true"><Sprout size={25} strokeWidth={1.65}/></span><div><strong>{brand.name}</strong><small>{brand.descriptor}</small></div></div>}
export function PortalShell({brand,user,tabs,active,onNavigate,children}:{brand:Branding;user:Person;tabs:Tab[];active:string;onNavigate:(id:string)=>void;children:ReactNode}){
  const router=useRouter(), [signingOut,setSigningOut]=useState(false), [logoutError,setLogoutError]=useState(''),[navOpen,setNavOpen]=useState(false)
  const main=useRef<HTMLElement>(null)
  const choose=(id:string)=>{onNavigate(id);setNavOpen(false);window.scrollTo(0,0);requestAnimationFrame(()=>main.current?.focus({preventScroll:true}))}
  async function signOut(){
    setLogoutError('');setSigningOut(true)
    try {await request('/api/auth/logout',{method:'POST'});router.refresh()}catch(err){setLogoutError(err instanceof Error?err.message:'Could not sign out.')}finally{setSigningOut(false)}
  }
  return <div className="estate-shell" style={{'--brand':brand.accent} as CSSProperties}>
    <a className="skip-link" href="#main-content">Skip to main content</a>
    <aside className="estate-sidebar">
      <BrandMark brand={brand}/>
      <button type="button" className="menu-toggle" aria-expanded={navOpen} aria-controls="workspace-menu" onClick={()=>setNavOpen(!navOpen)}>{tabs.find(x=>x.id===active)?.label ?? 'Navigation'} <ChevronDown size={18}/></button>
      <div className={'estate-navgroup'+(navOpen?' nav-open':'')} id="workspace-menu">
        <span className="side-label">{roleLabels[user.role]}</span>
        <nav aria-label="Portal navigation">
          {tabs.map(({id,label,icon:Icon})=><button key={id} type="button" aria-current={active===id?'page':undefined} onClick={()=>choose(id)}><Icon size={17} aria-hidden="true"/><span>{label}</span></button>)}
        </nav>
      </div>
      <div className="sidebar-foot">
        <div className="side-stamp"><Leaf aria-hidden="true" size={17}/><div><strong>Private demonstration</strong><small>Fictional records only</small></div></div>
        <div className="side-profile"><span aria-hidden="true" className="avatar">{user.name.split(/\s+/).map(x=>x[0]).slice(0,2).join('')}</span><div><strong>{user.name}</strong><small>{roleLabels[user.role]}</small></div></div>
      </div>
    </aside>
    <div className="estate-work">
      <header className="estate-topbar"><div className="breadcrumb"><span>{roleLabels[user.role]}</span><i aria-hidden="true">/</i><strong>{tabs.find(x=>x.id===active)?.label}</strong></div><div className="top-actions"><span className="demo-badge"><i/>{brand.demoLabel}</span><Link href="/account/password" className="btn btn-quiet account-action" aria-label="Change password" title="Change password"><KeyRound size={16} aria-hidden="true"/><span>Password</span></Link><button type="button" className="btn btn-quiet logout" onClick={()=>void signOut()} disabled={signingOut} aria-label="Sign out"><LogOut size={16} aria-hidden="true"/><span>{signingOut?'Signing out…':'Sign out'}</span></button></div></header>
      <main className="estate-main" id="main-content" tabIndex={-1} ref={main}>
        {logoutError&&<Feedback error={logoutError}/>}
        {children}
        <footer className="estate-footer"><span>Fictional data · Unofficial private prototype</span><span>{brand.name} <ArrowUpRight size={13} aria-hidden="true"/></span></footer>
      </main>
    </div>
  </div>
}
export function PageHead({eyebrow,title,description,action}:{eyebrow:string;title:string;description:string;action?:ReactNode}){
  return <header className="page-head"><div><p className="eyebrow"><i/>{eyebrow}</p><h1>{title}</h1><p className="lede">{description}</p></div>{action&&<div className="page-action">{action}</div>}</header>
}
export function Metric({label,value,detail,icon:Icon}:{label:string;value:ReactNode;detail?:string;icon?:LucideIcon}){
  return <article className="metric"><div className="metric-top"><span>{label}</span>{Icon&&<span className="metric-icon"><Icon size={17} aria-hidden="true"/></span>}</div><strong>{value}</strong>{detail&&<p>{detail}</p>}</article>
}
export function Pill({children,tone='green'}:{children:ReactNode;tone?:'green'|'amber'|'neutral'|'danger'}){
  return <span className={'pill pill-'+tone}><i aria-hidden="true"/>{children}</span>
}
export function SectionHead({title,description,action}:{title:string;description?:string;action?:ReactNode}){
  return <div className="section-head"><div><h2>{title}</h2>{description&&<p>{description}</p>}</div>{action}</div>
}
export function Feedback({error,notice}:{error?:string|null;notice?:string|null}){
  if(!error&&!notice)return null
  return <div className={'feedback '+(error?'feedback-error':'feedback-success')} role={error?'alert':'status'}>{error?<CircleAlert size={18} aria-hidden="true"/>:<Check size={18} aria-hidden="true"/>}<span>{error||notice}</span></div>
}
export function Empty({title,description}:{title:string;description?:string}){
  return <div className="empty-state"><span className="empty-icon"><Sprout size={23} aria-hidden="true"/></span><strong>{title}</strong>{description&&<p>{description}</p>}</div>
}
export async function request<T>(url:string,init?:RequestInit):Promise<T>{
  const headers=new Headers(init?.headers)
  if(init?.method==='POST'){headers.set('X-Farm-Request','1');if(!(init.body instanceof FormData))headers.set('Content-Type','application/json')}
  const response=await fetch(url,{...init,headers,cache:'no-store'})
  const out=await response.json().catch(()=>({error:'The workspace could not complete this request.'}))
  if(response.status===413 && init?.body instanceof FormData)throw new Error('The upload is too large. Try a smaller JPEG.')
  if(!response.ok)throw new Error(out.error || 'The workspace could not complete this request.')
  return out as T
}
export function usePortal(initial:Snapshot){
  const [data,setData]=useState(initial),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),locked=useRef(false)
  async function run(load:()=>Promise<Snapshot>,success:string){
    if(locked.current)return false
    locked.current=true;setBusy(true);setError('');setNotice('')
    try{setData(await load());if(success)setNotice(success);return true}
    catch(e){setError(e instanceof Error?e.message:'Try again.');return false}
    finally{locked.current=false;setBusy(false)}
  }
  return {data,error,notice,busy,
    refresh:()=>run(()=>request<Snapshot>('/api/state'),'Workspace refreshed.'),
    send:(command:Command,success='Changes saved.')=>run(()=>request<Snapshot>('/api/commands',{method:'POST',body:JSON.stringify(command)}),success),
    observe:(observation:ObservationInput,photo?:File)=>run(()=>{
      const body=new FormData();body.set('observation',JSON.stringify(observation));if(photo)body.set('photo',photo)
      return request<Snapshot>('/api/observations',{method:'POST',body})
    },observation.kind==='stage'?'Development stage observed.':'Field assessment saved.'),
    upload:(activity:ActivityInput,photo?:File)=>run(()=>{
      const body=new FormData();body.set('activity',JSON.stringify(activity));if(photo)body.set('photo',photo)
      return request<Snapshot>('/api/activity',{method:'POST',body})
    },'Field activity saved.'),
  }
}
