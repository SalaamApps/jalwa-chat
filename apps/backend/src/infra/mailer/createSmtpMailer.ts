import nodemailer from 'nodemailer'

import type { Mailer } from './Mailer.ts'

type CreateSmtpMailerOptions = {
  smtpUrl: string
  from: string
  // Where replies go, when the sender is an address nobody reads
  replyTo?: string
}

const createSmtpMailer = ({ smtpUrl, from, replyTo }: CreateSmtpMailerOptions): Mailer => {
  const transport = nodemailer.createTransport(smtpUrl)

  return {
    send: async ({ to, subject, text }) => {
      await transport.sendMail({ from, replyTo, to, subject, text })
    },
  }
}

export default createSmtpMailer
