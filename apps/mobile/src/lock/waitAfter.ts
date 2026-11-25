// Wrong passcodes allowed before each further try must wait
const FREE_TRIES = 5
const FIRST_WAIT_MS = 30_000
const LONGEST_WAIT_MS = 60 * 60_000

/**
 * How long the next try waits after this many wrong passcodes in a row: nothing for the first five, then 30 seconds,
 * doubling up to an hour, so guessing all million codes would take years.
 */
const waitAfter = (failures: number): number =>
  failures < FREE_TRIES ? 0 : Math.min(FIRST_WAIT_MS * 2 ** (failures - FREE_TRIES), LONGEST_WAIT_MS)

export default waitAfter
