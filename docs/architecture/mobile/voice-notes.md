---
title: Voice notes
sidebar_position: 34
---

# Voice notes

A voice note is an `audio` attachment, sent like any file ([Photos and files](files.md)): copied to the pending folder, written with its message, and uploaded when the phone is online. It carries its length (`duration_ms`) and a `waveform` of up to 128 peaks, from 0 to 255, so its bars draw before it downloads.

Recording and playing use [react-native-audio-api](https://docs.swmansion.com/react-native-audio-api/), with [react-native-audio-worklets](https://www.npmjs.com/package/react-native-audio-worklets) for the live bars.

## Recording

`useVoiceRecorder` (`src/voice/useVoiceRecorder.ts`) records with `AudioRecorder`:

- **AAC in an M4A file**, mono, at the library's low preset (22.05 kHz, 48 kbit/s), which is plenty for speech and keeps a minute under half a megabyte.
- **Echo cancellation, noise suppression and gain control** from the platform: Apple's voice processing (`iosVoiceProcessing`) on iPhone, and the `voiceCommunication` input on Android. So a note recorded with something playing nearby, or on speaker, sounds clean.
- **Live bars off the JS thread.** The recorder feeds a `WorkletAudioContext`, resumed so its clock runs, where a `WorkletNode` hands each buffer to a worklet on the UI runtime. That worklet works out the buffer's peak and writes it to Reanimated shared values: `recent`, the latest 32 peaks the recording strip draws, and `peaks`, every one so far. The bars' animated styles read `recent`, so they move without the JS thread taking part. The meter goes through a silent gain node to the output, as the graph runs only what reaches it.
- **The saved waveform** is `waveformOf(peaks)`: 64 groups, each its loudest, scaled so the loudest is 255.

The audio session is `playAndRecord` with the speaker while recording, and back to `playback` after, whatever happens. Recording stops any note playing, so it isn't heard in the new one.

A start is tracked with the person's intent: letting go while the microphone prompt is up, or while the recorder starts, means it never starts, or stops at once, so the microphone is never left on with nobody holding it. A call, a recorder error, or the app leaving the front pauses the note, so it never records silence or runs on unseen; Carry on picks it up. A note sends itself at 30 minutes (`MAX_NOTE_MS`), which also bounds the peaks kept. The recorder's file is deleted once the note is copied to send, or thrown away, so a private note never stays in the cache.

## The microphone

While the composer's field is empty, the microphone takes Send's place, as in WhatsApp (`MicButton`, `RecordingStrip` and `useVoiceRecording` in `src/voice/VoiceRecording.tsx`):

- **Hold to record, let go to send.** The hold is one pan gesture that activates after 180 ms (`activateAfterLongPress`), racing a tap, so letting go never also counts as a tap, and it can't clash with the room's swipes.
- **Slide left to cancel.** Past 110 points the note is thrown away; "Slide to cancel" fades as the finger goes.
- **Slide up to lock.** Past 80 points it keeps recording with the finger lifted. Locked shows Delete, Pause or Carry on, the live bars, and Send in the microphone's place.
- **A tap** shows "Hold to record, let go to send", as a stray tap is the commonest slip on a microphone. A screen reader's double tap records hands free, as it can't hold.
- **A touch the system takes**, such as for a call or a notification, throws the note away rather than sending half of it.
- A note under 0.7 seconds is taken as a slip and not sent. Leaving the room mid-note throws it away. A note that can't be sent, such as with the phone full, says so.

The microphone is asked for on the first recording. Refused, an alert points to Settings.

## Playing

`VoicePlayerProvider` (`src/voice/VoicePlayerContext.tsx`), around every signed-in screen, holds one `<Audio>` element, so one note plays at a time and keeps playing after the person scrolls away or leaves the room. Each note downloads once into the file cache (`downloadFile`), so it plays again offline; the person's own note still waiting to upload plays from where it waits. Each play is numbered, so a slow download for an earlier tap never plays over the note tapped since. Playing a note queues the room's later ones, leaving out deleted messages (`voiceQueueOf`), which play by themselves after it, as in WhatsApp. When the last ends or the player closes, its `AudioContext` is suspended, so the system stops the output and music the note interrupted can carry on.

The provider gives two contexts: actions (`useVoicePlayerActions`), the same functions for as long as the app runs, for the room and composer, so they never redraw for a note playing; and state (`useVoicePlayer`), for the note's own view and the mini player. The `<Audio>` element's source and callbacks are kept steady, as a new source reloads the file and a new position callback restarts its tracking.

`VoiceNoteView`, in the message, has play and pause, the bars filling as it plays, and the speed, 1×, 1.5× or 2×, with the pitch kept, while it's the one playing. Tapping the bars of the note playing goes to that point; tapping another note's bars plays it. Progress is a shared value, so the bars fill on the UI thread; the time shown changes once a second.

`MiniPlayer` shows the note playing under the header of every tab and room, though not over a thread, which has its own header: play and pause, whose it is, the time, the speed and stop. Beside the list on a wide screen, only the tab's shows.

The note sits inside its message's one element for screen readers, which play it with the message's **Play the voice note** action.

## Native set-up

`app.json` adds the `react-native-audio-api` plugin with the microphone's wording, and without background audio, which Apple allows only for apps whose main job is sound playing in the background. So on iOS a note pauses when the app goes to the background, as the system would silence it there anyway. It asks for no Android foreground service, as nothing starts one; a note recording pauses when the app leaves the front instead, as Android gives a backgrounded recording silence without a microphone service. `react-native-audio-worklets`' podspec still checks `RCT_NEW_ARCH_ENABLED`, which React Native 0.88 no longer sets as the New Architecture is always on, so `plugins/withNewArchFlag.js` sets it at the top of the Podfile.
