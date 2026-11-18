import type { JobLane } from '../database/types.ts'
import type { JobContext } from './JobContext.ts'
import runJobs from './runJobs.ts'

const POLL_INTERVAL_MS = 1000 // 1 sec
const JOBS_PER_TURN = 20

/**
 * Runs the worker loop inside the backend process: every second, each lane takes its due jobs separately, so a bulk
 * import never holds back an urgent email, and the daily repair never holds back an import. A lane with more due jobs than it took goes again at once. Returns a
 * function that stops the loop once its current turn ends.
 */
const startWorker = (context: JobContext) => {
  let stopping = false

  const runLane = async (lane: JobLane) => {
    while (!stopping) {
      try {
        const ran = await runJobs(context, { lane, limit: JOBS_PER_TURN })
        if (ran < JOBS_PER_TURN) await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS))
      } catch (error) {
        console.error(`[JOBS] The ${lane} lane failed to take jobs`, error)
        await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS))
      }
    }
  }

  const lanes = Promise.all([runLane('urgent'), runLane('bulk'), runLane('maintenance')])

  return async () => {
    stopping = true
    await lanes
  }
}

export default startWorker
