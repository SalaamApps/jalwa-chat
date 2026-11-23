# @jalwa/hooks

React hooks that keep the shared queries in `@jalwa/client` live, for the web client and the Expo app. Each reads the device database from PowerSync's context, so wrap the app in `PowerSyncContext`. Each gives `isLoading` and `error` besides its rows.

| Hook                | Gives                                                                                                    |
| ------------------- | -------------------------------------------------------------------------------------------------------- |
| `useRoomList`       | The person's rooms in a workspace: settings, unread count, @ mention and the last message. Pinned first. |
| `useSupportInbox`   | A workspace's support conversations for its admins, waiting first.                                       |
| `useRoomMessages`   | A room's newest messages and its events, a page at a time, with `loadOlder`.                             |
| `useThreadMessages` | A thread's first message and its replies, or one person's private thread on a task.                      |
| `useTasks`          | Tasks asked of the person and the accounts they look after, and those they sent.                         |
| `useRoomReactions`  | A room's reactions, by message.                                                                          |
| `useRoomPolls`      | A room's polls by message, with vote counts and the person's choice.                                     |
| `usePinnedMessages` | A room's pinned messages, the latest pinned first, and their ids.                                        |
| `useSavedMessages`  | The person's saved messages with any reminder, the latest first, and a lookup by message.                |

Import a hook by its path, such as `@jalwa/hooks/useRoomList`.
