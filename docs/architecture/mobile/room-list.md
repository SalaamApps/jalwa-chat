---
title: The room list, lists and gestures
sidebar_position: 25
---

# The room list, lists and gestures

The Rooms tab is `RoomList` (`src/rooms/RoomList.tsx`). It shows the open workspace's rooms as a conversation list, as in WhatsApp, grouped by labels, with swipes and a long-press for what can be done to a room. Its rows use `SwipeRow`, which the [Tasks, Reminders and Saved](lists.md) lists use too.

## Where the data comes from

Screens write no SQL. Everything is a shared query and hook:

| What                           | From                                                                       |
| ------------------------------ | -------------------------------------------------------------------------- |
| The rooms, unread and previews | `useRoomList` (`selectRoomList`): pinned first, then the most recent       |
| Section labels                 | `useRoomGrouping`: the person's chosen label group, or the workspace's     |
| Label names and colours        | `useLabels`                                                                |
| Label chips above the list     | `usePreferences().chipLabelIds`                                            |
| Who wrote the last message     | `usePeopleNames`                                                           |
| The admins' support inbox      | `useSupportInbox`                                                          |
| The banners                    | PowerSync's `useStatus` (`syncBannerOf`) and `usePendingInvites`           |
| What a swipe or the sheet does | `useRoomActions`: `updateRoomPreference` and `markRead` in `@jalwa/client` |

Marking a room read moves the read cursor to `newest_seq`, the newest message the backend has, since the last message may be the person's own, still on its way without a seq.

Writes go to the phone's database first and sync when they can, so every action works offline.

## How a row reads

`RoomRow` shows, as chosen in the plan's decided design:

- The room's initials in a circle, tinted by its first label's colour.
- Its name, then small marks: a megaphone for a broadcast room (only admins post), a timer for auto-delete, a bell with a line through it while muted.
- When the last message came (`formatListTime`): the time today, "Yesterday", the weekday, then the date.
- "Sender: text" for the last message. `messagePreviewOf` in `@jalwa/client` turns it into one plain line: mentions as names, no formatting, and words for what isn't text: "Poll: …", "Task: …", "Voice note · 0:42", "File: …", "Photo". The app's own words never use emoji. Before anyone writes, the room's description shows.
- Up to two label chips and "+1", and "Deletes on 12 Dec" for a room that will be deleted.
- The unread count, grey while muted, with an @ beside it while an unread message mentions the person, everyone or is important. A room marked unread by hand shows a dot. A pinned room with nothing unread shows a pin.

- A flag while a task in the room waits on the person, one icon however many (`waiting_tasks` in `selectRoomList`): an open task asking them that they haven't answered or that was sent back since, or a hand-in they sent that waits for their review. It is grey, and red from two hours before the soonest task asking them is due (`isTaskDueSoon`); work waiting for their review is never late on their side. Tasks asking a linked account the person looks after don't count, as in the Tasks tab's number.

A mute that runs out turns its count back from grey, and a flag turns red, without waiting for the rows to change: `nextRoomListChangeOf` works out when the next of those comes and `useCallAt` from `@jalwa/hooks` wakes the list then. The web app's sidebar does the same.

## Sections and filters

`roomListItemsOf` (`@jalwa/client/roomListItemsOf`, shared with the web app) turns the rooms into the list's rows. It is a plain function with tests in `packages/client/tests/roomList.test.ts`.

- **With no filter**, the rooms come in sections: Pinned, one per grouping label in order, Other rooms, Support (the person's own conversation with the admins), and Rooms you have not joined. A room with two of the grouping labels shows in both. Tapping a section's header folds it, and a folded section shows how many of its rooms are unread. Admins also get a Support inbox section, waiting conversations first.
- **The chips** are All, Unread, @ Mentions, then the room labels the person keeps as chips. Tapping the chosen chip again goes back to All. A chip gives one flat list, and its number is how many rooms that list holds, muted ones included.
- **Hidden rooms** are left out, with "Show 3 hidden" at the bottom. [Search](search.md) finds them too.
- **With no rooms at all**, the list says so, with a **New room** button for whoever may make rooms (`room.create`), as a new workspace's admin starts there.
- **Message the admins** at the bottom opens the person's support conversation, making it the first time (`POST /workspaces/:id/support`). It shows only while they have none and the workspace has it on (`support.open`).

Above the list, a banner says when the phone is offline or still getting messages, and another when invites are waiting. Tapping the invites banner opens a sheet of `InviteCard`s, the same as the start screen's.

## Opening a room

A row calls `useOpenRoom()` from `SplitView`. On a phone that pushes `room/[roomId]` (see [Reading a room](room.md)). On a wide screen it opens the room in the pane beside the list, and the row stays highlighted. Switching workspace closes it, since the room is no longer in the list.

## SwipeRow: gestures that don't clash

On a list row, one touch can start a scroll, a swipe, a tap, a long-press, or the system's back swipe. `SwipeRow` (`src/components/SwipeRow.tsx`) decides which before reacting, using react-native-gesture-handler and Reanimated. The rules came from clashes found in the prototypes:

- **Vertical movement wins.** The swipe starts only after 12 points of sideways travel, and fails once the finger moves 6 points up or down first. Then the list scrolls and the row does nothing.
- **No pressed state on touch-down.** The highlight waits 120 ms, as iOS table cells do, and is cancelled when a scroll or swipe starts. It runs on the UI thread from a shared value, so a scroll never waits on React.
- **Tap, long-press and swipe race,** in one competing gesture. A long-press fails once the finger moves 10 points, and a tap fails on any real movement.
- **A tap while the list is still scrolling only stops it.** It doesn't open the room. The touch that stops a fling ends just after the scroll does, so a tap within 150 ms of a scroll ending counts as stopping it too.
- **One row open at a time.** Starting a scroll or swiping another row closes the open one.
- **Swiping locks the list,** so a diagonal drag can't move both.
- **One haptic tap** when a swipe passes half the buttons' width, the point where letting go leaves the row open. A quick flick opens it too.

Put the list in a `SwipeListProvider` (`src/components/SwipeListContext.tsx`), spread its `listHandlers` onto the list, and pass `useListScrollEnabled()` as `scrollEnabled`.

### Right-click

With a mouse or trackpad, on an iPad, an Android tablet, a Chromebook or the iPhone app on a Mac, a right-click opens what a long-press opens, on a message and on a `SwipeRow`. Neither react-native-gesture-handler nor React Native's touches report the button on iOS, so a small local Expo module does: `SecondaryClickView` (`modules/secondary-click`) wraps the row and calls `onSecondaryClick`.

- **iOS** adds a `UITapGestureRecognizer` with `buttonMaskRequired = .secondary`, alongside the other gestures. UIKit reports mouse buttons only with `UIApplicationSupportsIndirectInputEvents` in `Info.plist`, set in `app.json`. With it, a mouse click is an indirect pointer touch, which the gesture handler's taps and long-presses still take, as they want the primary button.
- **Android** reads `ACTION_BUTTON_PRESS` with `BUTTON_SECONDARY` in `dispatchGenericMotionEvent`, which a mouse button press goes through before any touch.

The gesture handler's taps ignore any button but the primary one, so a right-click on a row never opens it. A React Native `Pressable` doesn't, so a row built on `Pressable`, such as a search result, has no right-click. The module is native, so changing it needs a new build of the app, not an update.

Screen readers can't swipe, so `SwipeRow` offers each swipe button, and the long-press, as an accessibility action on the row, and hides the buttons under it. Icons are always silent (`Icon.tsx`): the control around one carries the words.

On the room list, a swipe right shows Read (or Unread) and Pin, and a swipe left shows Mute (for 8 hours) and Hide. A long-press opens `RoomActionsSheet`: mark read or unread, pin, mute for 1 hour, 8 hours, until tomorrow morning or until turned back on, what to be notified about, and hide.

## Lists

Long lists use Legend List (`@legendapp/list`), not FlashList. The room list turns off `recycleItems`, since each row keeps its swipe offset; a recycled row would otherwise show another room half open. Rows are memoised, so the list re-rendering to lock its scroll during a swipe leaves them alone.

## Testing it

`.maestro/rooms.yaml` signs in as Mo and walks the list: sections and folding, chips, search finding a hidden room, the long-press sheet, a swipe, and opening a room. `packages/client/tests/roomList.test.ts` and `tests/syncBannerOf.test.ts` test the logic, and `packages/client/tests/messagePreviewOf.test.ts` the previews.
