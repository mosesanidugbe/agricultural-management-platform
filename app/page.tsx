import SignIn from '@/components/SignIn'
import AdminPortal from '@/components/AdminPortal'
import ManagerPortal from '@/components/ManagerPortal'
import CustomerPortal from '@/components/CustomerPortal'
import { principal } from '@/lib/auth'
import { branding,demoMode,DEMO_PASSWORD } from '@/lib/config'
import { getSnapshot } from '@/lib/store'
export const dynamic='force-dynamic'
export default async function Home(){
  const brand=branding()
  try{
    const user=await principal()
    if(!user)return <SignIn brand={brand} demoPassword={demoMode()?DEMO_PASSWORD:undefined}/>
    const initial=await getSnapshot(user,brand)
    return user.role==='admin'?<AdminPortal initial={initial}/>:user.role==='manager'?<ManagerPortal initial={initial}/>:<CustomerPortal initial={initial}/>
  } catch{return <SignIn brand={brand} demoPassword={demoMode()?DEMO_PASSWORD:undefined} error="The workspace is unavailable. Check the local database and try again."/>}
}
