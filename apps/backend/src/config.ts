import loadConfig from './loadConfig.ts'

// The settings for this process. Import this rather than reading `process.env`.
const config = loadConfig()

export default config
