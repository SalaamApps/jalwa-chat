/** A file's size as "512 bytes", "820 KB" or "4.2 MB". */
export const formatSize = (bytes: number) => {
  if (bytes < 1024) return `${bytes} bytes`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

/** A video's or voice note's length as "0:42" or "1:05:09". */
export const formatDuration = (durationMs: number) => {
  const seconds = Math.round(durationMs / 1000)
  const clock = `${Math.floor(seconds / 60) % 60}:${String(seconds % 60).padStart(2, '0')}`
  return seconds >= 3600 ? `${Math.floor(seconds / 3600)}:${clock.padStart(5, '0')}` : clock
}
