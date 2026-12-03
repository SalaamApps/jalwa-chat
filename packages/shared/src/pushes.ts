// What a push is about: a new message, a reminder of one, or a task due within a day
export enum PushKind {
  message = 'message',
  reminder = 'reminder',
  due = 'due',
}

// What a phone shows when it can't fetch a push's text, or its account is locked. A string, as an app may be older than
// the backend's kinds
export const fallbackPushTextOf = (kind: string) => ({
  title: 'Jalwa',
  body: kind === (PushKind.message as string) ? 'New message' : 'Reminder',
})
