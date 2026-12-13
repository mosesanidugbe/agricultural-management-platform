import PasswordScreen from '@/components/PasswordScreen'
import { branding } from '@/lib/config'

export const dynamic = 'force-dynamic'

export default function ResetPasswordPage() {
  return <PasswordScreen brand={branding()} mode="reset"/>
}
