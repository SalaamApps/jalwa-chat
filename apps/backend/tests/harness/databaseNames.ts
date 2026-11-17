// One template per test project, so projects that run at once against the same server do not drop each other's.
export const getTemplateDatabaseName = (projectName: string): string => `jalwa_test_template_${projectName}`

export const withDatabaseName = (databaseUrl: string, databaseName: string): string => {
  const url = new URL(databaseUrl)
  url.pathname = `/${databaseName}`
  return url.toString()
}
