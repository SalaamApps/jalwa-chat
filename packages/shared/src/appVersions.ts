/**
 * Orders two app versions such as `1.4.2` and `1.10.0` part by part, as numbers: negative when the first is older,
 * positive when newer, 0 when the same. A missing part counts as 0, and a part that isn't a number as 0 too.
 */
export const compareAppVersions = (first: string, second: string): number => {
  const firstParts = first.split('.').map((part) => Number.parseInt(part, 10) || 0)
  const secondParts = second.split('.').map((part) => Number.parseInt(part, 10) || 0)
  for (let index = 0; index < Math.max(firstParts.length, secondParts.length); index++) {
    const difference = (firstParts[index] ?? 0) - (secondParts[index] ?? 0)
    if (difference !== 0) return difference
  }
  return 0
}

// The newest of some app versions, or null for none
export const newestAppVersionOf = (versions: string[]): string | null =>
  versions.reduce<string | null>(
    (newest, version) => (newest === null || compareAppVersions(version, newest) > 0 ? version : newest),
    null,
  )
