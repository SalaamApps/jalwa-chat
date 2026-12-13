const HOUR_MS = 60 * 60 * 1000

// Calendar days from now's day to time's, not 24-hour steps, as a day around a clock change is 23 or 25 hours long
const daysFrom = (now: Date, time: Date) =>
  Math.round(
    (new Date(time.getFullYear(), time.getMonth(), time.getDate()).getTime() -
      new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) /
      (24 * HOUR_MS),
  )

export default daysFrom
