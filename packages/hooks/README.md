# @jalwa/hooks

React hooks that keep the shared queries in `@jalwa/client` live, for the web client and the Expo app. Each reads the device database from PowerSync's context, so wrap the app in `PowerSyncContext`. A hook over rows also gives `isLoading` and `error`. Writes are plain functions in `@jalwa/client/writes`, which take the database from `useClientDatabase`.

| Hook                   | Gives                                                                                                     |
| ---------------------- | --------------------------------------------------------------------------------------------------------- |
| `useClientDatabase`    | The device database as Kysely, for the queries and writes in `@jalwa/client`.                             |
| `useActor`             | The person's memberships as the backend checks permissions with, for `can` from `@jalwa/shared`.          |
| `useMembershipKey`     | A key that changes when the person joins or leaves an organisation or workspace.                          |
| `useIsManagedAccount`  | Whether an organisation manages the person's account, such as a child's.                                  |
| `usePendingInvites`    | The invites waiting on the person.                                                                        |
| `useRoomList`          | The person's rooms in a workspace: settings, unread count, @ mention and the last message. Pinned first.  |
| `useRoomGrouping`      | The labels the room list is grouped by. Sort rooms with `groupRoomsByLabel` from `@jalwa/client`.         |
| `useTasksWaitingCount` | How many open tasks wait on the person, for a badge.                                                      |
| `useSupportInbox`      | A workspace's support conversations for its admins, waiting first.                                        |
| `useRoomAndMembers`    | A room and its members, with a support conversation standing in for an admin's room.                      |
| `useRoomMessages`      | A room's newest messages and its events, a page at a time, with `loadOlder`.                              |
| `useThreadMessages`    | A thread's first message and its replies, or one person's private thread on a task.                       |
| `useMessage`           | One message by its id, such as one a link points to.                                                      |
| `useMarkRead`          | Moves the read cursor of a room or thread up to the newest message shown.                                 |
| `useRoomExtras`        | Everything hung off a room's messages, looked up by message: files, reactions, polls, tasks, pins, saves. |
| `useRoomReactions`     | A room's reactions, by message.                                                                           |
| `useRoomPolls`         | A room's polls by message, with vote counts and the person's choice.                                      |
| `usePinnedMessages`    | A room's pinned messages, the latest pinned first, and their ids.                                         |
| `useReadReceipts`      | How far each member of a room has read, subscribing to the room's receipts while it shows.                |
| `useRoomPreference`    | The person's own settings for a room.                                                                     |
| `useTasks`             | Tasks asked of the person and the accounts they look after, and those they sent.                          |
| `useSavedMessages`     | The person's saved messages with any reminder, the latest first, and a lookup by message.                 |
| `useScheduledMessages` | The person's messages waiting to be sent, the soonest first.                                              |
| `usePreferences`       | The person's preferences, with their quick reactions and room list grouping read from JSON.               |
| `useHiddenPeople`      | The people the person hid, and their ids.                                                                 |
| `useWriteRejections`   | The person's writes the backend refused.                                                                  |
| `useLabels`            | A workspace's labels and label groups, and the active labels for people and for rooms.                    |
| `useWorkspaceRooms`    | A workspace's rooms by name, to pick from in a form.                                                      |
| `useWorkspaceMember`   | The person's membership of a workspace, with its default room list grouping.                              |
| `useAdminWorkspace`    | Whether an admin's devices hold every room of a workspace.                                                |
| `usePeopleNames`       | Everyone's name the device knows in a workspace, and `nameOf`.                                            |
| `useMentionablePeople` | Who a message in a room can mention: its members, and in a support conversation every admin too.          |

Import a hook by its path, such as `@jalwa/hooks/useRoomList`.
