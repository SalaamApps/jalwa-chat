import { z } from 'zod'

import defineJobKind from '../JobKind.ts'

const sendEmailJob = defineJobKind({
  name: 'send_email',
  lane: 'urgent',
  schema: z.object({ to: z.email(), subject: z.string().min(1), text: z.string().min(1) }),
  maxAttempts: 8,
  leaseMs: 60 * 1000, // 1 min
  backoffMs: (attempts) => Math.min(2 ** attempts * 30 * 1000, 60 * 60 * 1000), // 1 min, 2, 4... up to 1 hour
  run: async ({ mailer }, email) => {
    await mailer.send(email)
  },
})

export default sendEmailJob
