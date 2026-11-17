import type { Email, Mailer } from '../../src/infra/mailer/Mailer.ts'

export type RecordingMailer = Mailer & {
  sent: Email[]
  findLastTo: (to: string) => Email | undefined
}

// Keeps every email in memory instead of sending it, so a test can read the code it would have delivered
const createRecordingMailer = (): RecordingMailer => {
  const sent: Email[] = []

  return {
    sent,
    send: (email) => {
      sent.push(email)
      return Promise.resolve()
    },
    findLastTo: (to) => sent.findLast((email) => email.to === to),
  }
}

export default createRecordingMailer
