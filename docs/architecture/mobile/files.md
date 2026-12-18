---
title: Photos and files
sidebar_position: 33
---

# Photos and files

A message can carry up to 10 photos, videos and files, each up to 100 MB. The rules and the backend's side are in [Files](../files.md). This page covers the app: picking, sending while offline, uploading, and showing them.

## Picking

The composer's paperclip opens `AttachmentSheet` (`src/attachments/AttachmentSheet.tsx`), as in WhatsApp: Gallery, File, Poll and Task along the top, then a camera tile and the newest photos and videos. Tapping photos picks up to ten, numbered in the order picked, and **Add** takes them to the send screen. A thread's sheet has no Poll or Task, since they would go to the room. Photos, files and the camera are offered only to those who may upload (`file.upload`), as the backend gives nobody else an upload URL.

- **The grid** reads the library with `expo-media-library`'s `Query` (`useRecentMedia`), asking for access the first time the sheet opens. On iPhone it draws `ph://` addresses, which `expo-image` loads as thumbnails without exporting the originals. With iOS's limited access a **Manage** link opens the system's picker to choose more. With access refused, a line points to Settings. The permission is read again each time the sheet opens and each time the app comes back to the front, so a change made in Settings or in the system's prompt shows at once. The sheet asks at most once each time it opens, as two requests at once can make Android report the second as refused for good.
- **The camera tile** shows what the camera sees once Jalwa may use it; the sheet never asks for the camera itself.
- **Gallery** opens the system picker (`expo-image-picker`), up to ten in the order chosen.
- **File** opens the system's file picker (`File.pickFileAsync` from `expo-file-system`).
- **The camera** (`CameraScreen`), from the tile or the composer's camera button, takes a photo on a tap and a video while the shutter is held. Holding switches `CameraView` to video mode, waits for it to reconfigure, records, and stops when let go, when the screen closes, or at 10 minutes or 100 MB. Letting go while it gets ready records nothing. It asks for the microphone on opening, since a prompt during a hold would lose the finger lifting; without it, videos have no sound and the screen says so. Screen readers start and stop a video with an action on the shutter. It has flip, flash and the newest photos along the bottom, shown only if Jalwa may already see the library.

`SendFilesScreen` shows each one to look at or remove, a caption, and **HD** when there are photos. The pencil opens `ImageEditor` on a still photo, with Crop, Pen and Blur, which replaces the picked file with the edited one.

### The photo editor

`ImageEditor` draws with `@shopify/react-native-skia`, a native module, so it needs a build that has it; the fingerprint runtime version keeps an update with it from older builds. `loadForEditing` first turns the photo the way it is seen and caps it at 4096 px on its long side with `expo-image-manipulator`, by its size once turned rather than the picker's, keeping a PNG as a PNG until then, as a phone's own files can be turned by a tag that Skia would ignore. Edits are kept in the photo's pixels (`@jalwa/client/imageEdits`), so they don't depend on the screen: pen strokes, blurred boxes and the crop, the last of which counts. A pan gesture makes each one, a box smaller than 8 px is taken as a slip, and Undo takes off the last. The screen and the saved file are drawn by the same `drawEdits`, on white, as a JPEG would turn a see-through part black, with blurs first (`drawOrderOf`) so a blur never smudges the pen: the screen from a picture of it, with the dark around the crop on top, and the file on a raster surface cut to the crop and encoded as a JPEG at 92 in the cache, the surface freed at once as it is the photo's size in memory, which then goes through the usual preparing (1600 px unless HD). What's picked waits in the room's or thread's draft until it's sent or the screen is closed, so it comes back after the app closes; see [the composer](composer.md#drafts).

## Sending

`sendFiles` (`src/attachments/sendFiles.ts`) writes one message with the caption as its text:

1. Each photo becomes a JPEG, so every phone and browser shows it, at most 1600 px on its long side unless HD (`shrunkSizeOf`). A GIF stays as it is. iPhone photos are often HEIC, which the web can't show. Any other image, such as an SVG or TIFF, or a photo that can't be read, goes as a file (`isShownImage`).
2. Each file is copied into the account's pending folder (`Paths.document/pending-files/<userId>/<fileId>`), under the id it will have in storage. Documents, not the cache, so the system never clears one still to go. The copy's size is checked again, as the picker doesn't always know it: an empty file, or one over 100 MB, stops the send with a message (`FileProblemError`), as the backend would refuse its upload URL.
3. A photo gets a ThumbHash (`Image.generateThumbhashAsync`) and is written into `expo-image`'s cache under its file id, so its sender sees it at once and never downloads it.
4. A `pending_file` row for each, a local-only table, then the message and its attachment rows in one transaction (`postMessage`). If anything fails, the copies and rows are removed, so nothing is left to upload. Send takes one tap at a time.

Videos have no ThumbHash yet, so their tiles are plain until they load.

## Uploading

`useFileUploads`, mounted once inside the account's database (`FileUploads` in `(app)/_layout.tsx`), sends pending files one at a time, oldest first: `POST /files` with the file's id for a signed URL, then the bytes with `File.upload`. It runs when a file is added, when the app comes back to the front, and 30 seconds after a failure. A file that's sent moves to the download cache, so its sender opens it without downloading it.

Meanwhile the message's attachment rows wait in the upload queue: the backend answers `file_not_uploaded` and PowerSync sends the batch again later. So the message shows the clock tick until its files are there, then one tick. Offline, a server error or `429` waits for the next try (`isPassingFailure`); any other refusal, by the backend or by storage, gives the file up. Its message is then refused an hour after its upload URL was asked for (`file_never_uploaded`), and shows as not sent; meanwhile the person's later writes wait behind it. A file whose upload URL was never given waits up to a week from its message (see [Files](../files.md)), which the checks above keep from happening.

Signing out deletes the account's pending files with its database, and at launch any left by another account.

## Showing

`MessageAttachments` draws a message's photos and videos as an album (`albumLayoutOf`): one at its own shape, kept between upright and wide; two side by side; three as one large beside two; four or more as a square of four, the last saying how many more. Videos show their length. Files are rows with their name and size; tapping one downloads it to the cache (`downloadFile`) and opens the system's preview (`File.preview`), which can share or save it. Voice notes have their own player; see [Voice notes](voice-notes.md).

Images come from `useFileSource`: the image cache under the file's id if the phone has it, else a download URL from `GET /files/:id/download-url`, cached under the same id, since the URL changes each time. URLs are kept 4 minutes of their 5. The ThumbHash shows until the image loads, and offline with nothing cached; an image that couldn't load tries again when the app comes back to the front. Downloads land under a temporary name and take their own once whole.

The album sits inside the message's one element for screen readers, which reads "Photo, Photo" and offers **Open the photos and videos** and **Open** each file as actions.

Tapping a tile opens `MediaViewer`: the message's photos and videos full screen, swiping between them, with **Save to Photos** (`MediaLibrary.Asset.create`, asking to add only) and **Share** (`expo-sharing`). Photos zoom with a pinch on iPhone; videos play with the system's controls (`expo-video`).

## Permissions

`app.json` sets the words iOS shows when it asks: photos, adding to photos, the camera and the microphone, through the `expo-camera`, `expo-media-library` and `expo-image-picker` plugins.
