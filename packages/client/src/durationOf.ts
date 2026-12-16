/** How long a room keeps its messages, in words: a whole number of days as days, as rooms are usually set to a week. */
const durationOf = (hours: number) => {
  if (hours % 24 !== 0) return hours === 1 ? '1 hour' : `${hours} hours`
  return hours === 24 ? '1 day' : `${hours / 24} days`
}

export default durationOf
