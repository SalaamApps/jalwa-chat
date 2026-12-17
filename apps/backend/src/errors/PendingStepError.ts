import type { PendingStep } from '../domains/accounts/findSessionByToken.ts'
import AppError from './AppError.ts'

const MESSAGES = {
  keep_account: 'You asked to delete your account. Keep it to carry on using Jalwa.',
  choose_password: 'Choose your own password first.',
} satisfies Record<PendingStep, string>

// The account has a step to take first, such as choosing its own password, and this request isn't it
class PendingStepError extends AppError {
  override readonly status = 403

  constructor(step: PendingStep) {
    super(step === 'keep_account' ? 'account_deletion_pending' : 'password_change_needed', MESSAGES[step])
  }
}

export default PendingStepError
