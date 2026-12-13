import { redirect } from 'next/navigation'
import PasswordScreen from '@/components/PasswordScreen'
import { credentialSession } from '@/lib/auth'
import { branding } from '@/lib/config'

export const dynamic = 'force-dynamic'

export default async function AccountPasswordPage() {
  const session = await credentialSession()
  if (!session) redirect('/')
  return <PasswordScreen brand={branding()} mode="change" forced={session.mustChangePassword}/>
}
