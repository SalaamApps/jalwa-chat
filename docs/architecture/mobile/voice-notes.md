---
title: Voice notes
sidebar_position: 34
---

# Voice notes

A voice note is an `audio` attachment, sent like any file ([Photos and files](files.md)): copied to the pending folder, written with its message, and uploaded when the phone is online. It carries its length (`duration_ms`) and a `waveform` of up to 128 peaks, from 0 to 255, so its bars draw before it downloads.

Recording and playing use [react-native-audio-api](https://docs.swmansion.com/react-native-audio-api/), with [react-native-audio-worklets](https://www.npmjs.com/package/react-native-audio-worklets) for the live bars.

## Recording

`useVoiceRecorder` (`src/voice/useVoiceRecorder.ts`) records with `AudioRecorder`:

- **Raw AAC (ADTS)**, mono, at the library's low preset (22.05 kHz, 48 kbit/s), which is plenty for speech and keeps a minute under half a megabyte. It's sent as `Voice note.aac`, `audio/aac`, which iPhone, Android and every major browser play. Unlike M4A, whose index is written only when recording stops, an ADTS file is a run of frames that each say how long they are, so one cut off by a dead battery plays up to where it stopped. Android writes it out each second (`androidFlushIntervalMs`). iOS reports no length for ADTS, so `adtsLengthOf` counts the frames instead, which is exact.
- **In the account's voice folder**, `Documents/pending-files/<userId>/voice/<time>.aac`, named before it starts so its draft can point at it while it records. Inside the pending folder, signing out deletes it with the account's other files.
- **Echo cancellation, noise suppression and gain control** from the platform: Apple's voice processing (`iosVoiceProcessing`) on iPhone, and the `voiceCommunication` input on Android. So a note recorded with something playing nearby, or on speaker, sounds clean.
- **Live bars off the JS thread.** The recorder feeds a `WorkletAudioContext`, resumed so its clock runs, where a `WorkletNode` hands each buffer to a worklet on the UI runtime. That worklet works out the buffer's peak and writes it to Reanimated shared values: `recent`, the latest 32 peaks the recording strip draws, `peaks`, every one so far, and `loudest`. The bars' animated styles read `recent`, so they move without the JS thread taking part. The meter goes through a silent gain node to the output, as the graph runs only what reaches it.
- **The saved waveform** is `waveformOf(peaks)` (`@jalwa/client/waveformOf`, shared with the web app): 64 groups, each its loudest, scaled so the loudest is 255.

The audio session is `playAndRecord` with the speaker while recording, and back to `playback` after, whatever happens. Recording stops any note playing, so it isn't heard in the new one.

A start is tracked with the person's intent: letting go while the microphone prompt is up, or while the recorder starts, means it never starts, or stops at once, so the microphone is never left on with nobody holding it. A call, a recorder error, or the app leaving the front pauses the note, so it never records silence or runs on unseen; Carry on picks it up. The screen is kept on (`expo-keep-awake`, tagged `voice-note`) while a note records and isn't paused, as a locked screen leaves the app and so pauses it. A note stops at 30 minutes (`MAX_NOTE_MS`), which also bounds the peaks kept, and waits in its draft. The recorder's file is deleted once the note is copied to send, or thrown away, so a private note never stays on the phone.

## One recorder for the app

`VoiceRecorderProvider` (`src/voice/VoiceRecorderContext.tsx`), around every signed-in screen beside the player, holds the one recorder, and which composer it records for (`RecordingTarget`: the draft's key, the room and its workspace). So a locked note carries on while the person reads another room. Each composer's `useVoiceRecording` shows the note only while it's that composer's; a hold in another composer meanwhile says to finish the first.

`RecordingBar` shows a note recording in another room under the header of every tab, search and room, like the mini player, though not over its own room or beside it on a wide screen: pause or carry on, stop to keep it in its draft, or tap to go back to the room. Its clock is `useRecordedMs`, which the recording strip uses too.

Sending, keeping and throwing away each go through `settle`, which stops the recorder and holds the note as its composer's until done, and a new note waits for it, so the file is never worked on twice.

## Drafts

The note is in its composer's draft (see [the composer](composer.md#drafts)) from the moment it starts, as `{ fileName, durationMs: null, waveform: null }`, and gets its length and waveform when it stops. Only the file's name is kept, never its path, which iOS can change when the app updates; `voiceFileOf` finds it again.

A note waits in the draft when it's stopped from the recording bar, reaches 30 minutes, fails to send, or its recorder goes with its account on switching or signing out. In the composer, `VoiceDraftStrip` takes the field's place: play it, through the player with the file's `uri`, delete it, after asking, or send it. A note the app never stopped, such as when the battery died or the system closed the app while paused, has no length: the strip works it out once with `adtsLengthOf`, cuts the file back to its last whole frame, and keeps it. A file that's gone, or holds no whole frame, leaves the draft.

At launch, the provider deletes any file in the voice folder that no draft names, such as one whose draft was cleared as the app closed.

## The microphone

While the composer's field is empty, the microphone takes Send's place, as in WhatsApp (`MicButton`, `RecordingStrip` and `useVoiceRecording` in `src/voice/VoiceRecording.tsx`):

- **Hold to record, let go to send.** The hold is one pan gesture that activates after 180 ms (`activateAfterLongPress`), racing a tap, so letting go never also counts as a tap, and it can't clash with the room's swipes.
- **Slide left to cancel.** Past 110 points the note is thrown away; "Slide to cancel" fades as the finger goes.
- **Slide up to lock.** Past 80 points it keeps recording with the finger lifted. Locked shows Delete, Pause or Carry on, the live bars, and Send in the microphone's place.
- **A tap** shows "Hold to record, let go to send", as a stray tap is the commonest slip on a microphone. A screen reader's double tap records hands free, as it can't hold.
- **A touch the system takes**, such as for a call or a notification, throws the note away rather than sending half of it.
- **Silence.** Silent notes went out unnoticed in the pilot. When `loudest` stays under `SILENT_PEAK` (0.01, from `@jalwa/client/waveformOf`, which speech is far above) for two seconds, the strip says "No sound. Check the microphone" in place of the bars or the cancel hint, mirrored to React state with `useAnimatedReaction`. A silent note isn't sent: `finish` asks `voiceNoteFateOf` (tested), which drops a slip, holds back a silent note and sends the rest, and keeps a silent one in its draft, to listen to and send anyway or delete, and says why. A note sent from its draft is sent as asked. The Simulator has no microphone, so this is checked on a phone.
- **Choose the microphone.** Locked, `MicrophoneButton` shows when `useAudioInput` (react-native-audio-api) lists more than one input, such as the phone's and a headset's, and opens `MicrophoneSheet`. `selectInput` moves the recording to it at once, in the same file. The list is read only while recording, as iOS lists inputs only in the `playAndRecord` session. The choice lasts while the phone keeps that route; the next note starts from the system's choice again.
- A note under 0.7 seconds is taken as a slip and not sent. Leaving the room while holding the microphone throws the note away; a locked note carries on. A note that can't be sent, such as with the phone full, says so, and waits in the draft.

The microphone is asked for on the first recording. Refused, an alert points to Settings.

## Playing

`VoicePlayerProvider` (`src/voice/VoicePlayerContext.tsx`), around every signed-in screen, holds one `<Audio>` element, so one note plays at a time and keeps playing after the person scrolls away or leaves the room. Each note downloads once into the file cache (`downloadFile`), so it plays again offline; the person's own note still waiting to upload plays from where it waits. Each play is numbered, so a slow download for an earlier tap never plays over the note tapped since. Playing a note queues the room's later ones, leaving out deleted messages (`@jalwa/client/voiceQueueOf`), which play by themselves after it, as in WhatsApp. When the last ends or the player closes, its `AudioContext` is suspended, so the system stops the output and music the note interrupted can carry on.

The provider gives two contexts: actions (`useVoicePlayerActions`), the same functions for as long as the app runs, for the room and composer, so they never redraw for a note playing; and state (`useVoicePlayer`), for the note's own view and the mini player. The `<Audio>` element's source and callbacks are kept steady, as a new source reloads the file and a new position callback restarts its tracking.

`VoiceNoteView`, in the message, has play and pause, the bars filling as it plays, and the speed, 1×, 1.5× or 2× (`nextPlaybackRateOf` in `@jalwa/client`, shared with the web), with the pitch kept, while it's the one playing. Tapping the bars of the note playing goes to that point; tapping another note's bars plays it. Progress is a shared value, so the bars fill on the UI thread; the time shown changes once a second.

`MiniPlayer` shows the note playing under the header of every tab and room, though not over a thread, which has its own header: play and pause, whose it is, the time, the speed and stop. Beside the list on a wide screen, only the tab's shows.

A note that replies to the person and that they haven't played has a row in `unheard_voice_note`, kept only while it waits. `VoiceNoteView` shows a dot beside its time, the message reads "not played yet" to screen readers, and the room list keeps its @ even once the room is read (`hasUnreadMention`). Starting a note, by a tap or from the queue, deletes its row (`markVoiceNoteHeard`). A note recorded while quoting a message replies to it, and the quote clears once it is sent.

The note sits inside its message's one element for screen readers, which play it with the message's **Play the voice note** action.

## Native set-up

`app.json` adds the `react-native-audio-api` plugin with the microphone's wording and background audio, so a note keeps playing with the screen locked. It asks for no Android foreground service, as nothing starts one; a note recording pauses when the app leaves the front instead, as Android gives a backgrounded recording silence without a microphone service. `react-native-audio-worklets`' podspec still checks `RCT_NEW_ARCH_ENABLED`, which React Native 0.88 no longer sets as the New Architecture is always on, so `plugins/withNewArchFlag.js` sets it at the top of the Podfile.

## Tests

`tests/adtsLengthOf.test.ts` checks a recording's length from its frames, and that a frame cut off part way, as by a dead battery, is left out. `tests/composerDraft.test.ts` reads a draft's voice note back. `.maestro/voice.yaml` plays a note; recording isn't tested there, as the Simulator has no microphone on the Mac that runs it.
