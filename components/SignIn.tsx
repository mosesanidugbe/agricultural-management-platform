'use client'
import { useState,type FormEvent,type CSSProperties } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { ArrowRight, BadgeCheck, Eye, EyeOff, Layers3, ShieldCheck, Sprout, UsersRound } from 'lucide-react'
import type { Branding } from '@/lib/contracts'
import { BrandMark,Feedback,request } from './ui'

const demoChoices=[{role:'Administrator',name:'Operations & land',icon:Layers3,email:'admin@demo.example'},
  {role:'Farm manager',name:'Cycles & field logs',icon:Sprout,email:'manager@demo.example'},
  {role:'Customer',name:'Plots & farm updates',icon:UsersRound,email:'customer@demo.example'}]
export default function SignIn({brand,demoPassword,error:initialError=''}:{brand:Branding;demoPassword?:string;error?:string}){
  const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[visible,setVisible]=useState(false)
  const [error,setError]=useState(initialError),[busy,setBusy]=useState(false),router=useRouter()
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();setBusy(true);setError('')
    try{await request('/api/auth/login',{method:'POST',body:JSON.stringify({email,password})});router.refresh()}
    catch(e){setError(e instanceof Error?e.message:'Sign-in could not be completed.')}
    finally{setBusy(false)}
  }
  return <main className="sign-page" style={{'--brand':brand.accent} as CSSProperties}>
    <header className="sign-header"><BrandMark brand={brand}/><span className="demo-badge"><i/>Private prototype</span></header>
    <div className="sign-layout">
      <section className="sign-story">
        <div className="sign-story-content"><p className="eyebrow"><i/>THE ESTATE WORKSPACE</p><h1>From the field<br/>to the <em>record.</em></h1>
        <p>Keep plots, planting records and customer updates in one place.</p></div>
        <img src="/field-ledger.svg" alt="" className="sign-art"/>
        <div className="sign-story-note"><span><BadgeCheck size={17}/></span><div><strong>Three portals. One farm record.</strong><small>Land, field operations and customer reporting</small></div></div>
      </section>
      <section className="sign-panel" aria-labelledby="sign-title">
        <p className="eyebrow"><i/>ACCOUNT ACCESS</p><h2 id="sign-title">Sign in</h2><p className="muted">Use the account for your role.</p>
        <Feedback error={error}/>
        <form className="sign-form" onSubmit={event=>void submit(event)}>
          <label className="field">Email address<input type="email" autoComplete="username" required value={email} placeholder="you@example.com" onChange={e=>setEmail(e.target.value)}/></label>
          <label className="field">Password<span className="password-box"><input type={visible?'text':'password'} autoComplete="current-password" required value={password} placeholder="Enter your password" onChange={e=>setPassword(e.target.value)}/><button type="button" aria-label={visible?'Hide password':'Show password'} onClick={()=>setVisible(!visible)}>{visible?<EyeOff size={18}/>:<Eye size={18}/>}</button></span></label>
          <Link className="account-link forgot-link" href="/forgot-password">Forgot password?</Link>
          <button className="btn btn-primary sign-button" type="submit" disabled={busy}>{busy?'Signing in…':'Sign in'}<ArrowRight size={17}/></button>
        </form>
        {demoPassword&&<div className="demo-accounts"><p className="eyebrow">FILL A DEMO ACCOUNT</p>
          <div className="demo-choices">{demoChoices.map(({role,name,email,icon:Icon})=><button type="button" key={role} onClick={()=>{setEmail(email);setPassword(demoPassword);setError('')}}><Icon size={17} aria-hidden="true"/><span><strong>{role}</strong><small>{name}</small></span></button>)}</div>
          <p><ShieldCheck size={15}/> Fictional accounts. No production access.</p>
        </div>}
      </section>
    </div>
    <footer className="sign-footer">Unofficial private prototype · Fictional demonstration data</footer>
  </main>
}
