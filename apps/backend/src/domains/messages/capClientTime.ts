/**
 * A device's clock can be wrong. Its time counts for no later than when the backend received the write, so a clock
 * set in the future cannot put a message after ones written since.
 */
const capClientTime = (clientTime: Date, receivedAt: Date): Date =>
  clientTime.getTime() > receivedAt.getTime() ? receivedAt : clientTime

export default capClientTime
