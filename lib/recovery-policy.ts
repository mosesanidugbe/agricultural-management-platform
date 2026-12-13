import { z } from 'zod'

export const RECOVERY_MINUTES = 30
export const PASSWORD_MIN_LENGTH = 12
export const PASSWORD_MAX_LENGTH = 128
export const RECOVERY_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/
export const RECOVERY_ACK = 'If an active account matches that email, a reset link will arrive shortly. Check your spam folder too.'
export const RECOVERY_INVALID = 'This reset link is invalid or expired. Request a new one.'
export const RECOVERY_UNAVAILABLE = 'Email recovery is not configured for this workspace. Contact your workspace administrator.'

const passwordPair = {
  newPassword: z.string().min(PASSWORD_MIN_LENGTH, 'Use at least 12 characters.').max(PASSWORD_MAX_LENGTH),
  confirmation: z.string().max(PASSWORD_MAX_LENGTH),
}
const matches = (input: { newPassword: string; confirmation: string }) => input.newPassword === input.confirmation
const mismatch = { path: ['confirmation'], message: 'Passwords do not match.' }

export const recoveryRequestSchema = z.object({
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
}).strict()
export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(PASSWORD_MAX_LENGTH), ...passwordPair,
}).strict().refine(matches, mismatch)
export const resetPasswordSchema = z.object({
  token: z.string().regex(RECOVERY_TOKEN_PATTERN, RECOVERY_INVALID), ...passwordPair,
}).strict().refine(matches, mismatch)
