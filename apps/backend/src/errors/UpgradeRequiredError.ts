import AppError from './AppError.ts'

class UpgradeRequiredError extends AppError {
  override readonly status = 426

  constructor() {
    super('upgrade_required', 'This version of the app is too old. Update it to keep sending.')
  }
}

export default UpgradeRequiredError
