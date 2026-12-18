---
title: Room details
sidebar_position: 35
---

# Room details

Tapping a room's picture and name in its header opens `RoomDetails` (`src/roomDetails/RoomDetails.tsx`) over the room, which keeps its place, scroll and draft beneath. It works the same beside the list on a wide screen. Back closes it; Android's back closes an open sheet first, then the media page, then the details.

It is a settings-like screen, so it uses the platform's own controls through `SettingsView` (`src/components/SettingsView.tsx`): SwiftUI's grouped list on iPhone and Jetpack Compose on Android, from expo-ui's universal `FieldGroup`, `ListItem`, `Switch` and `Picker`. Rows are switches, pickers, or links with a detail. On Android, switches and pickers are `ListItem`s too, so the whole row takes the tap (`toggleRowModifiers`) and a picker's menu opens under its row (`NativePickerRow.android.tsx`).

## Sections

- **The room:** its picture, name, description and labels, and for those who can add people (`room.add_member`), when it was made and by whom (`roomMadeWordsOf`, from `user_room.created_at` and `created_by_user_id`, which the projection copies once from `app.room`). Room labels change through `nextLabelIdsOf`, so turning on another from a group that takes one replaces the first, which the backend would refuse to keep both of.
- **Your settings**, for members: what to be told about, mute, pin and hide. They write to `room_preference` on the phone, as the room list's swipes and long-press do (`useRoomActions`, with the same choices from `mutes.ts`).
- **In this room:** photos, files and voice notes, pinned messages, and the room's open tasks (`selectOpenRoomTasks`, through `useRoomExtras`), the soonest due first. A pinned message or a task closes the details and goes to it in the room.
- **Room**, for those with `room.edit`: name and description, who can post, hiding members from each other while only admins post, forwarding, how long messages last, and, with `room.delete`, a day the whole room is deleted on. Each change is a `PATCH /rooms/:id`. Messages lasting a set time turns forwarding off. A support room has neither of the last two, as the backend refuses them.
- **Labels**, for those with `room.label`: the room's labels, as switches (`PUT /rooms/:id/labels`). Each change sends the whole list as last set here, not as last synced, so two quick changes both stick.
- **Members:** room admins first, then by name, the first 50 and then Show all, as a school-wide room has thousands. For those with `room.add_member`: Add people, from everyone this phone knows in the workspace; someone added leaves the list at once. Bring in everyone with a label is for workspace admins (`label.manage`), as it changes who the label reaches. Both ask whether people see messages from before they joined. Each member's row says why they are here, from `GET /rooms/:id/member-sources` (`@jalwa/client/whyHereOf`, shared with the web app), coming with a label first, as they leave only when the label comes off. In a room that hides its members (`user_room.members_hidden`), someone who can't add people sees the section as Admins, with a footer saying why, and the room's header drops its member count. A member who has never signed in says so (`room_member.has_signed_in`). For those who send invites (`member.invite`), a section under the members lists the invites waiting to bring someone in, from `GET /rooms/:id/invites`, which the web app shows the same way. Tapping a member offers See their status, which opens their page in People for those with `member.list` (workspace admins), Make room admin or Stop being one (`room.set_admin`) and Remove or Remove without trace (`room.remove_member`, the second with `?quiet=true`, which writes no "left" line and takes away their "joined" lines), which shows only for someone added or who wrote there (`isRemovableAlone`), as the backend refuses it for anyone who came with a label, the workspace or a link.
- **Leave room**, for members with `room.leave`, after a confirmation. Once left, the room closes, back to the list.

A refused change, such as removing someone who came with a label, shows the backend's reason in an alert.

## Photos, files and voice notes

`RoomMedia` shows the room's attachments on the phone, the newest first, under three chips: photos and videos as a grid that opens the full-screen viewer, files as rows that open the system's preview, and voice notes with their player. Only what has synced shows, as with everything on the phone.

## Flows

`.maestro/room-details.yaml` opens the details as Tara, a room admin, with when the room was made, its media pages and a pinned message, makes someone a room admin, then back on the list finds Message the admins, as Tara has never used it. `.maestro/hidden-members.yaml` opens 7B Parents as Priya, a parent: the seed hides its members, so its header has no count and its details list only the admins.
