import type { Email, Mailer } from '../infra/mailer/Mailer.ts'

// An email that fails to send must not fail the request whose change already committed
const sendEmailSafely = async (mailer: Mailer, email: Email) => {
  try {
    await mailer.send(email)
  } catch (error) {
    console.error('[MAIL] Failed to send', { subject: email.subject }, error)
  }
}

export default sendEmailSafely
