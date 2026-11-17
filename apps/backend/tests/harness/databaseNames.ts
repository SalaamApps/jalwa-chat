export const TEMPLATE_DATABASE_NAME = 'jalwa_test_template'

export const withDatabaseName = (databaseUrl: string, databaseName: string): string => {
  const url = new URL(databaseUrl)
  url.pathname = `/${databaseName}`
  return url.toString()
}
