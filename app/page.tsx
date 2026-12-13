import SignIn from '@/components/SignIn'
import AdminPortal from '@/components/AdminPortal'
import ManagerPortal from '@/components/ManagerPortal'
import CustomerPortal from '@/components/CustomerPortal'
import { credentialSession } from '@/lib/auth'
import PasswordScreen from '@/components/PasswordScreen'
import { appOrigin,branding,localDemoPassword } from '@/lib/config'
import { getSnapshot } from '@/lib/store'
export const dynamic='force-dynamic'
export default async function Home(){
  const brand=branding()
  try{
    appOrigin()
    const user=await credentialSession()
    if(!user)return <SignIn brand={brand} demoPassword={localDemoPassword()}/>
    if(user.mustChangePassword)return <PasswordScreen brand={brand} mode="change" forced/>
    const initial=await getSnapshot({id:user.id,orgId:user.orgId,name:user.name,email:user.email,role:user.role,active:user.active},brand)
    return user.role==='admin'?<AdminPortal initial={initial}/>:user.role==='manager'?<ManagerPortal initial={initial}/>:<CustomerPortal initial={initial}/>
  } catch{return <SignIn brand={brand} error="The workspace is unavailable. Check the workspace configuration and try again."/>}
}
