import type { z } from 'zod'

import AppError from './AppError.ts'

export type ValidationIssue = {
  path: string
  message: string
}

class ValidationError extends AppError {
  override readonly status = 422
  readonly issues: ValidationIssue[]

  constructor(issues: ValidationIssue[]) {
    super('validation_failed', 'Some of the details sent are not valid.')
    this.issues = issues
  }

  // Names each field that failed a schema check
  static fromZodError = (error: z.ZodError) =>
    new ValidationError(error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })))
}

export default ValidationError
