---
title: Share into Jalwa
sidebar_position: 41
---

# Share into Jalwa

Photos, videos, files, text and links shared from another app, such as Photos or Safari, go into a room. The app handles it all; there is no view of its own in the share sheet.

## How it arrives

`expo-share-intent` adds an iOS share extension and Android's `SEND` and `SEND_MULTIPLE` intent filters (its options are in `app.json`). On iPhone, the extension saves what was shared in the App Group `group.com.jalwachat.ios`, the same one the [notification service extension](notifications.md) uses, then opens the app with a `jalwa://` link; on Android, the intent opens the app directly. `ShareIntentProvider`, at the very top of `src/app/_layout.tsx` as the package asks, reads it and keeps it, with `resetOnBackground` off, so Face ID asking for an account's lock, or a call coming in, doesn't drop it; the share screen uses it or drops it. `src/app/+native-intent.tsx` sends the extension's link to the rooms rather than to a route that doesn't exist.

It accepts up to 10 photos, videos or files, the most one message holds, and any text or link. The Xcode target can't share the app's name, so it's called Jalwa Share; `plugins/withShareExtensionDisplayName.js` sets the name the share sheet shows back to Jalwa. That plugin is listed before `expo-share-intent` in `app.json`, as a later plugin's Xcode project step runs first.

## Choosing where it goes

`ShareOpener` sits beside `PushOpener` in the tabs' layout, inside the signed-in screens, so it opens `/share` only once an account is open and unlocked. It opens it once for each share, so leaving by a swipe doesn't open it again, and with `navigate` rather than `push`, as the share can change twice before the route does and a second screen would stack. Leaving the share screen, by Back, a swipe or Android's back, drops the share, except when it's left to switch account. `ShareScreen` (`src/share/`) shows:

- What is shared, in a few words (`sharedSummaryOf`): "1 photo", "2 photos, 1 video and a message", "A link".
- **Send as**, when the phone has several accounts. Choosing another switches to it, which asks for its lock if it has one, as switching anywhere does; the signed-in screens start again in that account and `ShareOpener` opens the share screen again there. So nothing reaches a locked account without its lock.
- The workspaces, as chips, when there are several.
- The rooms, as on the room list (recent first, hidden ones only when searched for), leaving out rooms where you can't post, and rooms in an organisation where you can't send files when there are files.

`sharedContentOf` turns what was shared into picked files, the same shape the attach menu gives, and text: the shared text, or the link alone when that's all there is.

## Into the room

Picking a room opens it with `router.replace`, so Back goes to the rooms rather than the share screen, and clears the shared content.

What was shared waits in `pendingShare.ts`, held for one account and room, so no other sees it, and listened to (`usePendingShare`), so a room already open takes it as well as one opening. The share screen goes there with `router.dismissTo`, which goes back to the room when it's open under the share screen and opens it otherwise, so one room is never open twice.

- **Files**: `RoomScreen` takes them and opens them on its own send screen (`SendFilesScreen`) with the shared text as the caption. Sending goes through `sendFiles`, as photos picked in the room do, so it works offline and uploads later. Once they're sent or set aside, `discardSharedFiles` deletes the copies the iOS extension left in the App Group, as nothing else does; `sendFiles` has copied them where they wait to upload by then.
- **Text alone**: the room's `Composer` adds it after what's written (`withSharedText`), once its draft is in. A thread's composer never takes it.

A file that comes without a name or type, as from some Android apps, is named from its path and sent as a plain file.

Nothing is sent without the person tapping Send.

## Not yet

- Android's share intent is untested until the Android pass, and its copies of shared files, in the app's cache, are left for the system to clear.
- Universal links, so invite and message links open the app, come after the first build.

## Testing it

`tests/sharedContent.test.ts` covers the conversion and the wording. `.maestro/share.yaml` adds a photo to the Simulator's library with `addMedia`, shares it from Photos to Jalwa, picks Football club and sends it with a caption, taking the help picture `share-to`.
