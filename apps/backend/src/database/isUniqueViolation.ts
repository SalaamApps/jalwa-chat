const UNIQUE_VIOLATION = '23505'

// Whether Postgres refused a write because it broke the named unique index or constraint
const isUniqueViolation = (error: unknown, constraintName: string): boolean =>
  typeof error === 'object' &&
  error !== null &&
  'code' in error &&
  error.code === UNIQUE_VIOLATION &&
  'constraint' in error &&
  error.constraint === constraintName

export default isUniqueViolation
