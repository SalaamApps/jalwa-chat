import { describe, expect, it } from 'vitest'

import messageActionsOf from '../src/messageActionsOf.ts'

const CONTEXT = {
  isMine: false,
  hasText: true,
  isPollTaskOrEvent: false,
  isForward: false,
  isPinned: false,
  isSaved: false,
  hasReminder: false,
  canPost: true,
  canMakeTask: false,
  canPin: false,
  seesReceipts: true,
  canDeleteAny: false,
  canDeleteOwn: true,
  allowsForwarding: true,
  isAuthorAdmin: false,
  isInThread: false,
}

const idsOf = (context: Partial<typeof CONTEXT>) => messageActionsOf({ ...CONTEXT, ...context }).map(({ id }) => id)

describe('messageActionsOf', () => {
  it("should offer a member someone else's message to reply to, copy, link to, save, mark unread, forward, select, look into, report and hide", () => {
    expect(idsOf({})).toEqual([
      'thread',
      'quote',
      'copy',
      'link',
      'save',
      'remind',
      'unread',
      'forward',
      'select',
      'info',
      'report',
      'hide',
    ])
  })

  it('should offer someone who sends tasks to make one from a message, but not from a poll, a task, a thread or where they may not post', () => {
    expect(idsOf({ canMakeTask: true })).toContain('task')
    expect(idsOf({ canMakeTask: true, isPollTaskOrEvent: true })).not.toContain('task')
    expect(idsOf({ canMakeTask: true, isInThread: true })).not.toContain('task')
    // The task is a new message, so it needs a room the person may post in
    expect(idsOf({ canMakeTask: true, canPost: false })).not.toContain('task')
  })

  it('should offer a message with a reminder no Save, as it is in Reminders rather than Saved', () => {
    const actions = messageActionsOf({ ...CONTEXT, hasReminder: true })
    expect(actions.map(({ id }) => id)).not.toContain('save')
    expect(actions.find(({ id }) => id === 'remind')?.label).toBe('Change reminder')
  })

  it('should offer their own message to edit, look into and delete', () => {
    expect(idsOf({ isMine: true })).toEqual([
      'thread',
      'quote',
      'copy',
      'link',
      'edit',
      'save',
      'remind',
      'forward',
      'select',
      'info',
      'delete',
    ])
  })

  it("should offer someone else's message's info to anyone who gets the room's receipts", () => {
    expect(idsOf({})).toContain('info')
    expect(idsOf({ seesReceipts: false })).not.toContain('info')
    expect(idsOf({ isMine: true, seesReceipts: false })).toContain('info')
  })

  it('should give admins pin and delete, and keep polls, tasks and admins from what they may not have', () => {
    expect(idsOf({ canPin: true, canDeleteAny: true, isAuthorAdmin: true })).toEqual([
      'thread',
      'quote',
      'copy',
      'link',
      'save',
      'remind',
      'unread',
      'forward',
      'select',
      'pin',
      'info',
      'report',
      'delete',
    ])
    expect(idsOf({ isMine: true, isForward: true })).not.toContain('edit')
    expect(idsOf({ isMine: true, canDeleteOwn: false })).not.toContain('delete')
    expect(idsOf({ isMine: true, isPollTaskOrEvent: true, canPost: false, allowsForwarding: false })).toEqual([
      'copy',
      'link',
      'save',
      'remind',
      'info',
      'delete',
    ])
  })

  it('should keep replies to the thread inside one, with no quoting or link, as a thread can be private', () => {
    expect(idsOf({ isInThread: true })).not.toContain('thread')
    expect(idsOf({ isInThread: true })).not.toContain('quote')
    expect(idsOf({ isInThread: true })).not.toContain('link')
    expect(idsOf({ isInThread: true })).not.toContain('select')
    expect(idsOf({ isInThread: true })).not.toContain('unread')
  })
})
