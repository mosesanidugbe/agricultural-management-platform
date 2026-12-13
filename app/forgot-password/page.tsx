import PasswordScreen from '@/components/PasswordScreen'
import { branding } from '@/lib/config'
import { recoveryMailConfig } from '@/lib/recovery-email'

export const dynamic = 'force-dynamic'

export default function ForgotPasswordPage() {
  return <PasswordScreen brand={branding()} mode="forgot" recoveryEnabled={Boolean(recoveryMailConfig())}/>
}
