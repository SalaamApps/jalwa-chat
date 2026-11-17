import nodemailer from 'nodemailer'

import type { Mailer } from './Mailer.ts'

type CreateSmtpMailerOptions = {
  smtpUrl: string
  from: string
}

const createSmtpMailer = ({ smtpUrl, from }: CreateSmtpMailerOptions): Mailer => {
  const transport = nodemailer.createTransport(smtpUrl)

  return {
    send: async ({ to, subject, text }) => {
      await transport.sendMail({ from, to, subject, text })
    },
  }
}

export default createSmtpMailer
