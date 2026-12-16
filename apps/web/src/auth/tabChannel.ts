// What the tabs of this browser tell each other about unlocking, as each keeps its unlock proof to itself
export type TabMessage =
  | { type: 'proof-wanted'; userId: string }
  | { type: 'proof'; userId: string; unlockProof: string }
  | { type: 'locked'; userId: string }

const CHANNEL_NAME = 'jalwa'
// How long a new tab waits for another to share its proof before asking for the passcode
const PROOF_WAIT_MS = 300

const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(CHANNEL_NAME)

export const tellTabs = (message: TabMessage) => {
  channel?.postMessage(message)
}

export const listenToTabs = (handle: (message: TabMessage) => void) => {
  const handleMessage = (event: MessageEvent<TabMessage>) => {
    handle(event.data)
  }
  channel?.addEventListener('message', handleMessage)
  return () => {
    channel?.removeEventListener('message', handleMessage)
  }
}

// Asks the other tabs for the account's unlock proof, so opening a tab doesn't ask for the passcode again
export const askTabsForProof = (userId: string) =>
  new Promise<string | null>((resolve) => {
    const timer = setTimeout(() => {
      stop()
      resolve(null)
    }, PROOF_WAIT_MS)
    const stop = listenToTabs((message) => {
      if (message.type !== 'proof' || message.userId !== userId) return
      clearTimeout(timer)
      stop()
      resolve(message.unlockProof)
    })
    tellTabs({ type: 'proof-wanted', userId })
  })
