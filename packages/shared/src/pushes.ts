// What a push is about: a new message, a reminder the person set on one, a nudge about an @important one they haven't
// read, a task due within a day, or one past due. A reminder's notification offers Snooze and Mark as done rather
// than Reply
export enum PushKind {
  message = 'message',
  reminder = 'reminder',
  important = 'important',
  due = 'due',
  overdue = 'overdue',
}

// What a phone shows when it can't fetch a push's text, or its account is locked. A string, as an app may be older than
// the backend's kinds
export const fallbackPushTextOf = (kind: string) => ({
  title: 'Jalwa',
  body: kind === (PushKind.message as string) ? 'New message' : 'Reminder',
})
