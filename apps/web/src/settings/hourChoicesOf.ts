// Hours from 00:00 to 23:00, for quiet hours, as the phone offers them
const HOURS = Array.from({ length: 24 }, (_, hour) => `${String(hour).padStart(2, '0')}:00`)

// The hours, with a time set elsewhere, such as 22:30, so it still shows
const hourChoicesOf = (time: string | null) =>
  (time && !HOURS.includes(time) ? [...HOURS, time].toSorted() : HOURS).map((hour) => ({ value: hour, label: hour }))

export default hourChoicesOf
