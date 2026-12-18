import AppError from './AppError.ts'

class OtherOrganisationError extends AppError {
  override readonly status = 409

  constructor(message = 'They are in another organisation too, so only they can change their name.') {
    super('other_organisation', message)
  }
}

export default OtherOrganisationError
