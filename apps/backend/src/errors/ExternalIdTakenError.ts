import AppError from './AppError.ts'

// Another request made the organisation for this external id while this one was making it too
class ExternalIdTakenError extends AppError {
  override readonly status = 409

  constructor() {
    super('external_id_taken', 'An organisation was just made for that external id. Ask again to get it.')
  }
}

export default ExternalIdTakenError
