import type { z } from 'zod'

import type { JobLane } from '../database/types.ts'
import type { JobContext } from './JobContext.ts'

export type JobKind<Schema extends z.ZodType = z.ZodType> = {
  name: string
  lane: JobLane
  // Checked when the job is added and again when it runs
  schema: Schema
  maxAttempts: number
  // How long a run may take before another worker may pick the job up
  leaseMs: number
  backoffMs: (attempts: number) => number
  // Raises an alert when it fails for good, for jobs that change who can read what
  alertOnFailure?: boolean
  // Set for a job that runs for ever at this interval. Its one row is moved on after each run rather than deleted.
  everyMs?: number
  run: (context: JobContext, payload: z.infer<Schema>) => Promise<void>
}

// Infers the payload type from the schema, so a kind's run function is typed by its own schema
const defineJobKind = <Schema extends z.ZodType>(kind: JobKind<Schema>): JobKind<Schema> => kind

export default defineJobKind
