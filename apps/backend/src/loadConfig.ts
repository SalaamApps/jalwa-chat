import { z } from 'zod'

const ConfigSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.url(),
  // A long random string. Hashes sign-in codes, so a copy of the database alone cannot recover one.
  SECRET_KEY: z.string().min(32),
  SMTP_URL: z.url(),
  MAIL_FROM: z.string().min(1),
  // Any S3-compatible storage. S3_ENDPOINT is where the backend reaches it, and S3_PUBLIC_ENDPOINT is where devices
  // do, since a signed URL names the host it was signed for. Both are left unset for AWS S3.
  S3_ENDPOINT: z.url().optional(),
  S3_PUBLIC_ENDPOINT: z.url().optional(),
  S3_REGION: z.string().min(1).default('us-east-1'),
  S3_BUCKET: z.string().min(1),
  S3_ACCESS_KEY_ID: z.string().min(1),
  S3_SECRET_ACCESS_KEY: z.string().min(1),
  // Most S3-compatible servers want the bucket in the path rather than the host name
  S3_FORCE_PATH_STYLE: z.stringbool().default(true),
  // Creates the bucket on start if it is missing. For local development.
  S3_CREATE_BUCKET: z.stringbool().default(false),
  // Where the app reaches PowerSync, given to it with each token
  POWERSYNC_URL: z.url().optional(),
  // An Ed25519 private key as a JWK, which signs the tokens devices give PowerSync. Make one with
  // `npm run generate-powersync-key -w @jalwa/backend`. PowerSync checks tokens against /sync/jwks.json.
  POWERSYNC_PRIVATE_KEY: z.string().min(1).optional(),
  POWERSYNC_AUDIENCE: z.string().min(1).default('powersync'),
  // The oldest upload schema the backend accepts. An app below it is asked to update and keeps its queue until then.
  MIN_UPLOAD_SCHEMA_VERSION: z.coerce.number().int().positive().default(1),
  // Apple push: the .p8 key's contents, its id, the team id and the app's bundle id. Without them, iPhones get no
  // pushes. APNS_SANDBOX sends to development builds.
  APNS_KEY: z.string().min(1).optional(),
  APNS_KEY_ID: z.string().min(1).optional(),
  APNS_TEAM_ID: z.string().min(1).optional(),
  APNS_BUNDLE_ID: z.string().min(1).optional(),
  APNS_SANDBOX: z.stringbool().default(false),
  // The hosted service's address for links that open the app, such as https://go.jalwachat.com: invite emails link to it,
  // and it serves the association files that let it open the app (APNS_TEAM_ID and APNS_BUNDLE_ID for iPhone,
  // ANDROID_PACKAGE and ANDROID_CERT_SHA256 for Android). A server of its own leaves it unset, as the app opens only
  // the addresses it was built with.
  LINK_URL: z.url().optional(),
  // The web app's address, such as https://web.jalwachat.com. It may call the backend from the browser (CORS), and the
  // page for a link opened where the phone app isn't offers to open it there. Unset, no browser page may call it. Kept
  // as its origin, so a trailing slash or path can't stop CORS matching
  WEB_ORIGIN: z
    .url()
    .transform((url) => new URL(url).origin)
    .optional(),
  ANDROID_PACKAGE: z.string().min(1).default('com.jalwachat.android'),
  // The SHA-256 fingerprints of the keys Android builds are signed with, comma separated
  ANDROID_CERT_SHA256: z.string().min(1).optional(),
  // Google push: a Firebase service account's JSON key. Without it, Android phones get no pushes.
  FCM_SERVICE_ACCOUNT: z.string().min(1).optional(),
  // Where operational alerts are emailed: drift the daily repair found, someone near the bucket limit, fast storage
  // growth, and a job that changes access failing for good. Without it they are only logged, with [ALERT] in front.
  ALERT_EMAIL: z.email().optional(),
  // Set on the hosted service only. Turns on the /provisioning routes, which accept this key and nothing else.
  PROVISIONING_API_KEY: z.string().min(32).optional(),
  // Turns on the routes that publish over-the-air updates of the app, which accept this key and nothing else. Phones
  // can always ask for updates, and are told there are none until one is published.
  UPDATES_PUBLISH_KEY: z.string().min(32).optional(),
  // Where replies to the backend's emails go, and a report about an organisation's only owner
  SUPPORT_EMAIL: z.email().optional(),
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
