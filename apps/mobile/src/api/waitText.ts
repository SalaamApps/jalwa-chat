// How long to wait, in words: "45 seconds", "1 minute", "3 minutes". Minutes round up, so the wait is never shorter
const waitText = (seconds: number): string => {
  if (seconds < 60) return seconds === 1 ? '1 second' : `${seconds} seconds`

  const minutes = Math.ceil(seconds / 60)
  return minutes === 1 ? '1 minute' : `${minutes} minutes`
}

export default waitText
