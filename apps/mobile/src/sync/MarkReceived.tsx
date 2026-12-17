import useMarkReceived from '@jalwa/hooks/useMarkReceived'

// Tells the server what has reached the phone while the app runs, for the delivered ticks
const MarkReceived = ({ userId }: { userId: string }) => {
  useMarkReceived(userId)
  return null
}

export default MarkReceived
