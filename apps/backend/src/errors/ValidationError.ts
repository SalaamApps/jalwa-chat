import AppError from './AppError.ts'

export type ValidationIssue = {
  path: string
  message: string
}

class ValidationError extends AppError {
  readonly issues: ValidationIssue[]

  constructor(issues: ValidationIssue[]) {
    super('validation_failed', 'Some of the details sent are not valid.')
    this.issues = issues
  }
}

export default ValidationError
