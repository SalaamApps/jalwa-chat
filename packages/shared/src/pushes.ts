// What a push is about: a new message, a reminder the person set on one, a nudge about an @important one they haven't
// read, a task due within a day, one past due, or an event coming up. A reminder's notification offers Snooze and Mark as done rather
// than Reply
export enum PushKind {
  message = 'message',
  reminder = 'reminder',
  important = 'important',
  due = 'due',
  overdue = 'overdue',
  event = 'event',
  // A poll that asks the person to vote, before it closes
  vote = 'vote',
  // Someone wants their attention on a message of theirs, with its own vibration
  nudge = 'nudge',
}

// What a phone shows when it can't fetch a push's text, or its account is locked. A string, as an app may be older than
// the backend's kinds
export const fallbackPushTextOf = (kind: string) => ({
  title: 'Jalwa',
  body: kind === (PushKind.message as string) ? 'New message' : 'Reminder',
})
