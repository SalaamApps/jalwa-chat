import { z } from 'zod'

const ConfigSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.url(),
})

export type Config = z.infer<typeof ConfigSchema>

/**
 * Reads the settings from the environment. This is the only file that reads `process.env`, so every difference
 * between deployments is listed here.
 */
const loadConfig = (env: NodeJS.ProcessEnv = process.env): Config => {
  const result = ConfigSchema.safeParse(env)
  if (result.success) return result.data

  const problems = result.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('\n')
  throw new Error(`Invalid environment:\n${problems}`)
}

const config = loadConfig()

export { loadConfig }
export default config
