import { after, NextResponse } from 'next/server'
import { ZodError } from 'zod'
import { appOrigin,branding } from '@/lib/config'
import { hostedPilot } from '@/lib/pilot'
import { clearSessionCookie,hashPassword,login,logout,requireCredentialSession,requirePrincipal } from '@/lib/auth'
import { allowRecoveryConfirmation,allowRecoveryRequest,changeAccountPassword,resetAccountPassword,sendPasswordRecovery } from '@/lib/account-security'
import { recoveryMailConfig,resendRecovery } from '@/lib/recovery-email'
import { changePasswordSchema,recoveryRequestSchema,resetPasswordSchema,RECOVERY_ACK,RECOVERY_UNAVAILABLE } from '@/lib/recovery-policy'
import { StoreError } from '@/lib/db'
import { addActivity, addObservation, assertFieldCycle, getPhoto, getReport, getSnapshot, runCommand } from '@/lib/store'
import { activitySchema,commandSchema,id,loginSchema,observationSchema } from '@/lib/validation'
import { readLimited,sanitizePhoto } from '@/lib/media'
import { MAX_PHOTO_REQUEST_BYTES, PHOTO_SIZE_ERROR } from '@/lib/upload-limits'
import { renderReport } from '@/lib/pdf'

export const dynamic='force-dynamic'
export const runtime='nodejs'
type Context={params:Promise<{path:string[]}>}
const noStore={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}
const json=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{...noStore,...(status===429?{'Retry-After':'900'}:{})}})
function checkMutation(request:Request) {
  const site=request.headers.get('sec-fetch-site')
  if(request.headers.get('origin')!==appOrigin()||request.headers.get('x-farm-request')!=='1'||(site!==null && site!=='same-origin')){
    throw new StoreError(403,'Open the workspace in its own tab to make changes.')
  }
}
async function readJson(request:Request) {
  if(!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')??''))throw new StoreError(415,'Send JSON for this request.')
  try {return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await readLimited(request,24576))) as unknown}
  catch(error){if(error instanceof StoreError)throw error;throw new StoreError(400,'The request could not be read.')}
}
function fieldForm(text:FormDataEntryValue|null){
  if(typeof text!=='string')throw new StoreError(400,'Missing field record details.')
  try{return JSON.parse(text) as unknown}catch{throw new StoreError(400,'The field record could not be read.')}
}
async function handle(request:Request,{params}:Context) {
  try {
    if(hostedPilot())appOrigin() // Fail closed with missing or insecure configuration.
    const parts=(await params).path
    const key=parts.join('/')
    if(request.method==='POST'){
      checkMutation(request)
      if(key==='auth/login'){const data=loginSchema.parse(await readJson(request));await login(data.email,data.password);return json({ok:true})}
      if(key==='auth/logout'){await logout();return json({ok:true})}
      if(key==='auth/change-password'){
        const session=await requireCredentialSession()
        const data=changePasswordSchema.parse(await readJson(request))
        await changeAccountPassword(session,data.currentPassword,data.newPassword)
        await clearSessionCookie()
        return json({ok:true})
      }
      if(key==='auth/forgot-password'){
        const mail=recoveryMailConfig()
        if(!mail)throw new StoreError(503,RECOVERY_UNAVAILABLE)
        const {email}=recoveryRequestSchema.parse(await readJson(request))
        // Account lookup and provider calls happen after the identical public response.
        if(await allowRecoveryRequest(email)){
          after(async ()=>{
            try { await sendPasswordRecovery(email,resendRecovery(mail)) }
            catch { console.error('Could not complete the password recovery request.') }
          })
        }
        return json({message:RECOVERY_ACK},202)
      }
      if(key==='auth/reset-password'){
        const data=resetPasswordSchema.parse(await readJson(request))
        if(!await allowRecoveryConfirmation(data.token))throw new StoreError(429,'Too many attempts. Try again in 15 minutes.')
        await resetAccountPassword(data.token,data.newPassword)
        return json({ok:true})
      }
      const u=await requirePrincipal()
      if(key==='commands'){
        const command=commandSchema.parse(await readJson(request))
        if(command.action==='user.create'&&u.role!=='admin')throw new StoreError(403,'Administrator access is required.')
        const pass=command.action==='user.create' ? await hashPassword(command.password):undefined
        await runCommand(u,command,pass)
        return json(await getSnapshot(u,branding()))
      }
      if(key==='activity'||key==='observations'){
        if(u.role!=='manager'&&u.role!=='admin')throw new StoreError(403,'Field access is required.')
        const type=request.headers.get('content-type')??''
        if(!/^multipart\/form-data;/i.test(type))throw new StoreError(415,'Send activity details and a supported photo.')
        const bytes=await readLimited(request,MAX_PHOTO_REQUEST_BYTES,PHOTO_SIZE_ERROR)
        const copy=new Request(request.url,{method:'POST',headers:{'content-type':type},body:bytes})
        const form=await copy.formData().catch(()=>{throw new StoreError(400,'The activity upload could not be read.')})
        const parsed=key==='observations'?observationSchema.parse(fieldForm(form.get('observation'))):activitySchema.parse(fieldForm(form.get('activity')))
        const photo=form.get('photo')
        if(photo!==null && !(photo instanceof File))throw new StoreError(400,'Attach a supported image file.')
        await assertFieldCycle(u,parsed.cycleId)
        const image=photo instanceof File ? await sanitizePhoto(photo):undefined
        if('observedOn' in parsed)await addObservation(u,parsed,image)
        else await addActivity(u,parsed,image)
        return json(await getSnapshot(u,branding()),201)
      }
    }
    if(request.method==='GET'){
      const u=await requirePrincipal()
      if(key==='state')return json(await getSnapshot(u,branding()))
      if(parts.length===2&&parts[0]==='photos'){
        const photo=await getPhoto(u,id.parse(parts[1]))
        return new Response(new Uint8Array(photo.bytes),{headers:{...noStore,'Content-Type':'image/jpeg','Content-Disposition':'inline','Content-Security-Policy':"default-src 'none'; sandbox"}})
      }
      if(parts.length===2&&parts[0]==='reports'){
        const report=await getReport(u,id.parse(parts[1]))
        const bytes=await renderReport(report,branding())
        return new Response(new Uint8Array(bytes),{headers:{...noStore,'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="farm-report-'+report.report.id.slice(0,8)+'.pdf"'}})
      }
    }
    return json({error:'That page does not exist.'},404)
  } catch(error) {
    if(error instanceof StoreError)return json({error:error.message},error.status)
    if(error instanceof ZodError){const issue=error.issues[0];return json({error:(issue.path.length?String(issue.path.at(-1))+': ':'')+issue.message},400)}
    console.error('Farm API operation failed',error instanceof Error?error.name:'unexpected')
    return json({error:'The workspace could not complete that request. Try again.'},503)
  }
}
export {handle as GET,handle as POST}
