---
title: Labels
sidebar_position: 5.5
---

# Labels

Labels organise rooms and people. A room's labels sort the room list. A person's labels show beside their name and can fill rooms. Only admins make or apply labels. Rooms have no colour or icon of their own: a room shows its labels, and an emoji in a label's name does an icon's job.

## Groups and labels

| Table                      | What it is                                                                                                                    |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `sync.label_group`         | A group such as "Branch" or "Role", for rooms or for people. `selection` is `one` or `many` labels per room or person.        |
| `sync.label`               | A label such as "North", in a group or standing alone, with an optional `color`. `audience` is `everyone` or `admins`.        |
| `app.person_label_setting` | For labels for people: `shown_beside_name`. In a table of its own, so no column on `label` means something for one kind only. |

Both belong to a workspace, or to the whole organisation when `workspace_id` is empty. Owners make the organisation's labels (`label.manage_organisation`), and workspace admins their workspace's (`label.manage`). A label in a group belongs where its group does.

A label for admins only never reaches a member's device, so it can hold something like Free school meals.

Archiving a label takes it off lists and pickers and keeps everything it fills.

`DELETE /labels/:id` deletes a label nothing uses, such as one made by mistake: on nobody, on no room, filling no room, and given by no pending invite. Anything else is refused with `409 label_in_use`, since deleting it would change who is in which room, and archiving is the way to retire it. `DELETE /labels/groups/:id` deletes a group that holds no labels, archived ones included, and that no workspace groups its room list by, or answers `409 label_group_in_use`. People's own groupings and chips may still name a deleted label or group, and apps leave out ids they do not hold.

## Labels on rooms

`PUT /rooms/:id/labels` sets a room's labels, in `app.room_label`. Workspace admins may use any label, and a room's own admins those for everyone (`room.label`). A room admin's change keeps the labels for admins only that the room already has, since they cannot see them.

Each person's room list entry carries the room's labels they may see in `user_room.label_ids`: labels for everyone, and for people who run the workspace those for admins only too. A room's labels never change who can read it.

## Labels on people

`PUT /workspaces/:id/members/:userId/labels` sets a person's labels as seen from that workspace: its own labels for people and the organisation's. Workspace admins only.

- Labels for everyone with `shown_beside_name` are copied onto the person's member rows, in `room_member.label_ids`, in the order of their groups and then their own. The app shows two and "+1" for the rest.
- Labels for admins only go in `sync.admin_person_label`, one row per workspace the person is in, so each workspace's admins see only their own people's.
- The People screen reads each person's labels over HTTP.

When someone leaves a workspace, its own labels on them go. When they leave the organisation, all its labels on them go, so coming back gives them only what they are given again.

## Labels that fill rooms

`POST /rooms/:id/person-labels` adds a label for people to a room, in `app.room_person_label`. Everyone who has it is a member, now and as people get it, with a `label` source naming the label. Workspace admins only, since it changes who is in the room.

- It carries one choice of history for everyone: `full`, or `from_joining`, recorded for each person with the period current when they get the label.
- It fills a room only with people in the room's workspace, so an organisation's label never brings anyone in from another workspace. Someone who joins the workspace later is added to its rooms then.
- A label is a unit. Nobody in a room through a label can be removed alone. Taking the label away, or taking it off the room, takes them out unless they are there another way.

`syncPersonLabelRooms` brings a person's label sources in step with their labels, and `DELETE /rooms/:id/person-labels/:labelId` takes a label off a room.

## Grouping the room list

`PUT /workspaces/:id/default-grouping` sets up to three room label groups the workspace's room list is grouped by. It is copied onto each person's `workspace_member.default_grouping`, so it reaches their devices with their membership. Each person can choose their own in `user_preference.grouping_group_ids`, and keep labels as chips in `chip_label_ids`.

## Changing a label

Renaming a label rewrites one row. A change to who sees it, whether it shows beside names, its order, its group, or whether it is archived changes its copies too. The `refresh_label_copies` job brings them in step, a batch of people or one room at a time.

`GET /labels/:id` gives one label to those who may change it, with `shown_beside_name`, which never syncs, for the form that edits it.

`PATCH /labels/:id` with `groupId` moves a label into a group, or out of one with `null`. The group must be for the same kind of thing and of the same workspace, or of the whole organisation when the label is, so a move never changes who may see or apply the label. A move into a group that takes one label keeps what rooms and people already have, and the rule applies to their next change.

## How labels reach devices

| Stream                      | Sends                                                                                                                     | Buckets              |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| `label_definitions`         | Each workspace's groups, labels for everyone, and views shared with everyone                                              | One per workspace    |
| `organisation_labels`       | The organisation's groups and labels for everyone                                                                         | One per organisation |
| `admin_state`               | For people who run a workspace: its labels for admins only, who has them, views shared with admins, and the support inbox | One per workspace    |
| `admin_organisation_labels` | The organisation's labels for admins only, for anyone who runs one of its workspaces                                      | One per organisation |

Saved views, in `sync.view`, are in the sync config from the start and built after launch. A private view comes through `my_state`.
