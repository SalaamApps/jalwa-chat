---
title: Addresses and keys
sidebar_position: 42
---

# Addresses and keys

Every page has an address, the keyboard reaches everything, and the layout stacks on a phone-sized screen.

## Addresses

Every page has its own address, so it can be bookmarked, reloaded or opened in another tab:

| Address                                                                          | Page                                                                         |
| -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `/sign-in`                                                                       | Signing in. `?redirect=` names the page to go on to.                         |
| `/add-account`                                                                   | Signing in another account beside those already here.                        |
| `/`                                                                              | The workspace last open, else the first, else `/start`.                      |
| `/start`, `/invite`                                                              | Invites to accept, or an organisation of your own.                           |
| `/message/:roomId/:messageId`                                                    | A link to a message, the same path the phone app opens. Goes on to the room. |
| `/w/:workspaceId`                                                                | A workspace, with nothing open beside the sidebar.                           |
| `/w/:workspaceId/rooms/:roomId?message=`                                         | A room, scrolled to a message when one is named.                             |
| `/w/:workspaceId/tasks`, `saved`, `scheduled`, `settings`                        | The person's own pages.                                                      |
| `/w/:workspaceId/manage/people?q=&show=&label=&health=&sort=`                    | Everyone in the workspace, searched and filtered as the address says.        |
| `/w/:workspaceId/manage/people/:userId`                                          | A person's own page.                                                         |
| `/w/:workspaceId/manage/labels`, `import`, `archive`, `settings`, `organisation` | The other manage pages.                                                      |

Opened signed out, any page goes to sign-in and back again after. The part after `#` stays behind, as a sign-in slip's link carries its password there.

## The keyboard

- **Ctrl+K**, or **⌘K** on a Mac, jumps to a room by name from anywhere in the workspace (`src/shell/RoomSwitcher.tsx`). Hidden rooms are there too, and the last choice searches everything for what was typed.
- **Alt+↑ and Alt+↓** open the room above or below in the sidebar's order, as in other chat apps. With no room open, Alt+↓ opens the first. They do nothing in a dialog, or in text of more than one line, where Option+↑ and Option+↓ move between paragraphs on a Mac.
- **↑** in an empty composer edits the person's newest message above it, as in Slack: in the room, or in the thread when typing there. When that message can't be edited, such as a photo without words, a poll, a task or a forwarded copy, ↑ does nothing rather than reach back to an older one. The rule is the message menu's Edit (`isEditable` in `messageActionsOf.ts`). With anything written, a file added or a reply being quoted, ↑ only moves in the text. Escape stops editing.
- **Escape** closes a thread or the room details, or a dialog, a menu or the room switcher.
- **Enter** sends and **Shift+Enter** starts a new line. See [A room](room.md).

## Phone-sized screens

Under 768 pixels wide (Tailwind's `md`), the app stacks rather than sits side by side. The sidebar is the workspace's first page (`/w/:workspaceId`), a room has a back arrow to it, and every other page has a menu button that opens the sidebar over it (`MenuButton`, with `openMenu` in `WorkspaceContext`). The menu closes on any link, and when the window grows past phone size. The sidebar is mounted only where it shows (`useIsPhone`), so its live queries never run twice. A thread or the room details cover the room, which is inert behind them. A room that isn't on the device has an All rooms button. The People, Rooms, invites and past imports tables drop their side columns and say the main ones under each name instead, so they read as lists. The import's preview of the lines keeps its columns and scrolls sideways. The phone app stays the place for chat; this is for checking something in a phone's browser.
