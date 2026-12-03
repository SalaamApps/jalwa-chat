---
title: Structure and navigation
sidebar_position: 24
---

# Structure and navigation

The app is four tabs, the same header on each, and screens pushed over them. On a wide screen the list and the open room sit side by side.

## Routes

Expo Router turns the files in `src/app/` into routes:

| Route                      | What it is                                                                                             |
| -------------------------- | ------------------------------------------------------------------------------------------------------ |
| `_layout.tsx`              | The root stack. Signed out, only `sign-in` exists; signed in, only `(app)`, behind the account's lock. |
| `sign-in.tsx`              | Signing in. See [Signing in](sign-in.md).                                                              |
| `(app)/_layout.tsx`        | Every signed-in screen: the account's database, the start gate and the workspace, then a stack.        |
| `(app)/add-account.tsx`    | Another account on the phone, as a modal. See [Accounts and app lock](accounts-and-app-lock.md).       |
| `(app)/(tabs)/_layout.tsx` | The four tabs, in the platform's own tab bar.                                                          |
| `(app)/(tabs)/index.tsx` … | Rooms, Tasks, Reminders and Saved.                                                                     |
| `(app)/room/[roomId].tsx`  | A room, pushed over the tabs on a phone. On a wide screen it opens beside the list instead.            |
| `(app)/search.tsx`         | The search, pushed over the tabs or a room on a phone. On a wide screen it opens over the list.        |

Screens pushed over the tabs, such as a room, go beside `(tabs)` in `(app)/`. Groups in brackets add no part to the URL, so the Rooms tab is `/` and Tasks is `/tasks`.

## The tabs

Rooms, Tasks, Reminders and Saved, in that order, from `TABS` in `src/shell/tabs.ts`. There is no You tab: your accounts, settings and, for admins, the admin screens are under your avatar in the header.

`(tabs)/_layout.tsx` uses `NativeTabs` from `expo-router/native-tabs`: `UITabBarController` on iPhone, with Liquid Glass on iOS 26, and the Material 3 navigation bar on Android. Each tab's icon is its SF Symbol and Material Symbol pair from `Icon.tsx`. The Rooms tab shows how many rooms have something unread in the open workspace, Tasks how many tasks wait on the person, and Reminders how many reminders are due, in every workspace (`useTabBadges`). See [Tasks, Reminders and Saved](lists.md).

## The tab header

Every tab is a `TabScreen` (`src/shell/TabScreen.tsx`): the shared `TabHeader` over the tab's list. The header is outside the list, so it stays put while the list scrolls. It holds:

- **The workspace's avatar**, a rounded square, on the left. With more than one workspace it opens `WorkspaceSheet`, which lists every workspace by organisation with its unread rooms and mentions. `WorkspaceProvider` reads these once with `useWorkspaceUnread`, for the sheet, the dot and the Rooms badge. Muted rooms don't count: the query gives each unread room with its `muted_until`, and `workspaceUnreadOf` checks it against the clock, again when the next mute runs out. A dot on the avatar says another workspace has unread rooms.
- **Search**, a button drawn as a search box. It opens the one search of the whole workspace, the same from every tab. See [Search](search.md).
- **Your avatar**, which opens `AccountSheet`: who you are, the account switcher, New room, Manage people and Reported messages for those allowed (see [Admin](admin.md)), Scheduled messages, Settings and Sign out.

Avatars are initials, tinted, from `Avatar.tsx`: a circle for people and rooms, a rounded square for workspaces. There are no profile photos.

## The workspace

Rooms belong to a workspace, so the app shows one at a time. `WorkspaceProvider` in `src/workspace/WorkspaceContext.tsx` holds it:

- Which workspaces the person is in comes from their synced `workspace_member` rows, through `useActor`, so it works offline.
- Their names come from `GET /me`, which the session keeps in `me-<userId>.json` in the app's documents, since names never sync and the app must show them offline. It holds names and the person's email, and is deleted on sign-out with the account's database. At launch, any other account's file left by an interrupted sign-out is deleted too.
- The chosen workspace is remembered for each account, under `jalwa.workspace.<userId>` in secure storage. A workspace the person has left falls back to their first.

Screens read it with `useWorkspace()`.

## Wide screens

On a screen at least 700 points wide, which means a tablet, an open foldable or a phone on its side, `SplitView` (`src/shell/SplitView.tsx`) puts the tab's list in a sidebar on the left, up to 360 points or 40% of the width, with the tabs under it (`SidebarTabBar`). The open room fills the right: `useOpenRoom()` opens a room there on a wide screen, and pushes `room/[roomId]` on a phone. It can open a room at a message, and in its thread (`RoomPlace`), as the Tasks, Reminders and Saved tabs do: on a phone these go as the route's `messageId`, `threadRootId` and `threadUserId` params, and beside the list a room opened at a message starts afresh, so opening the same room again at another message goes there. A room in another workspace switches to that workspace first. See [The room list](room-list.md). The native tab bar is hidden, so it doesn't run under the room. Folding the phone or turning it upright brings the phone layout back, since `useIsWide` follows the window's size. The search opens over the list in the sidebar, with the tabs still under it, and leaves the open room as it is. Both layouts render the same view tree, so turning the screen keeps the list's scroll position and any open sheet.

## Adding a tab's screen

1. Put its list in a component and wrap it in `TabScreen`: `<TabScreen><MyList /></TabScreen>`. If the search looks for what the tab lists, pass that kind as `searchFirst`.
2. Read the workspace with `useWorkspace()` and the person with `useSession()`, and data through `@jalwa/hooks`.
3. Give its controls `testID`s and add its steps to a Maestro flow.
