import SignIn from '@/components/SignIn'
import AdminPortal from '@/components/AdminPortal'
import ManagerPortal from '@/components/ManagerPortal'
import CustomerPortal from '@/components/CustomerPortal'
import { principal } from '@/lib/auth'
import { appOrigin,branding,localDemoPassword } from '@/lib/config'
import { getSnapshot } from '@/lib/store'
export const dynamic='force-dynamic'
export default async function Home(){
  const brand=branding()
  try{
    appOrigin()
    const user=await principal()
    if(!user)return <SignIn brand={brand} demoPassword={localDemoPassword()}/>
    const initial=await getSnapshot(user,brand)
    return user.role==='admin'?<AdminPortal initial={initial}/>:user.role==='manager'?<ManagerPortal initial={initial}/>:<CustomerPortal initial={initial}/>
  } catch{return <SignIn brand={brand} error="The workspace is unavailable. Check the workspace configuration and try again."/>}
}
