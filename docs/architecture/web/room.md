---
title: A room
sidebar_position: 43
---

# A room

A room, its threads and its details, as on the phone.

A room looks as it does on the phone: bubbles in runs, with the author's name in their colour at the top of a run and their avatar at its foot, the person's own on the right with their ticks, a line for each day and a "New messages" line where they stopped reading when the room opened. It reads through the same shared helpers as the phone (`timelineOf`, `tickOf`, `messageActionsOf`, `notSentOf` and the rest in `@jalwa/client`), so the two apps show and offer the same things.

- **Messages.** Hovering a message shows quick reactions, Reply, Reply in thread and its menu, which right-click opens too. The menu offers only what the person may do. Clicking a reply's quote, a pinned message or the mentions chip scrolls to the message, bringing in older pages until it is shown.
- **The composer.** Enter sends and Shift+Enter starts a new line. Typing @ offers the room's people and # the workspace's tags, picked with the arrow keys and Enter or Tab. Escape stops replying or editing. What is written stays as a draft on the device, as on the phone. Editing happens in the composer. The + menu adds photos or files, a poll, a task or a scheduled time.
- **Files.** Photos and files come from the + menu, a paste or a drop onto the room or a thread, up to 10 at once. They upload before the message is written, as a closed tab would lose files still waiting. Photos and videos show as an album that opens in a viewer, where the arrow keys move between them. A file just sent can take a moment to show, as its link works once its message reaches the backend.
- **Voice notes.** With the field empty, the microphone records one. The browser records `audio/mp4` where it can, which the phone plays, and WebM otherwise. Its waveform is read from the recording with `waveformOf`, as on the phone. An `AnalyserNode` on the microphone's stream is read on the clock's tick; while no sample reaches `SILENT_PEAK` for two seconds, the strip says "No sound. Check the microphone" and Send becomes **Send anyway**, as the web keeps no voice drafts to hold a silent note in. `e2e/voice.spec.ts` records from a silent file in Chrome. One note plays at a time, then the room's later ones. The note playing has the phone's speed button, which steps through 1×, 1.5× and 2× (`nextPlaybackRateOf` in `@jalwa/client`) and keeps the speed for the next note.
- **Not sent.** A message or edit the backend refused shows at the foot of the room with its reason, to copy, send again or delete.
- **Beside the room.** A thread, or a task's private thread with the bar that hands it in or approves it, opens beside the room, as do the room's details. Escape closes it.
- **Room details.** The phone's settings list, beside the room: the person's notification level, mute, pin and hide; the room's photos, files and voice notes, and its pinned messages, each a page of the panel. Admins change the name and description in a dialog, who can post, forwarding, auto-delete and the day the room goes, its labels, and who is in it, admins first and 50 at a time, with why each person is there (`whyHereOf` in `@jalwa/client`). A workspace admin adds from everyone in the workspace, read from the backend; a room admin from the people they share a room with. Someone who came with a label, the workspace or a link isn't offered for removal. Read receipts are in a message's info.
