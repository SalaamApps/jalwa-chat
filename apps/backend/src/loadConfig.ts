import { z } from 'zod'

const ConfigSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.url(),
  // A long random string. Hashes sign-in codes, so a copy of the database alone cannot recover one.
  SECRET_KEY: z.string().min(32),
  SMTP_URL: z.url(),
  MAIL_FROM: z.string().min(1),
  // open: anyone signed in can create an organisation. closed: the route does not exist.
  SIGNUP: z.enum(['open', 'closed']).default('open'),
  // How many proxies in front of the backend add to X-Forwarded-For. 1 behind Coolify's proxy, 2 with a CDN in front of
  // that. 0 ignores the header, since a client can send it.
  TRUSTED_PROXY_COUNT: z.coerce.number().int().min(0).default(0),
})

export type Config = z.infer<typeof ConfigSchema>

/**
 * Reads and checks the settings from the environment. Every difference
 * between deployments is listed here.
 */
const loadConfig = (env: NodeJS.ProcessEnv = process.env): Config => {
  const result = ConfigSchema.safeParse(env)
  if (result.success) return result.data

  const problems = result.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('\n')
  throw new Error(`Invalid environment:\n${problems}`)
}

export default loadConfig
