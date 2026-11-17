/**
 * The Monday that starts the week of a time, in UTC, as `YYYY-MM-DD`. Every synced row carries one, so a stream that
 * limits a device to recent weeks needs no rewrite of old rows.
 */
const getWeek = (time: Date): string => {
  const daysSinceMonday = (time.getUTCDay() + 6) % 7
  const monday = new Date(Date.UTC(time.getUTCFullYear(), time.getUTCMonth(), time.getUTCDate() - daysSinceMonday))
  return monday.toISOString().slice(0, 10)
}

export default getWeek
