---
title: Files
sidebar_position: 9
---

# Files

Files live in any S3-compatible storage. The database records each file and who uploaded it. The bytes go straight from the device to storage through signed URLs, never through the backend.

## Uploading a file

A device writes a message and its files in one local transaction, possibly while offline. So the device makes each file's id, and the bytes and the rows travel separately:

1. The device asks for an upload URL with `POST /files` and `{ fileId, organisationId, contentType, sizeBytes }`. The backend records who asked in `app.file_upload` and answers with a URL signed for that size and type, valid for 5 minutes. Storage refuses a body of another size or type.
2. The device uploads the bytes with `PUT` to that URL.
3. The device's attachment row arrives, through an upload or `POST /messages/:id/attachments`. The backend reads the file's size from storage, writes `app.stored_file`, and writes the attachment with the size from storage and the type the URL was signed for. Nothing the device claims about the file counts.

If the attachment row arrives before the file has finished uploading, it fails with `file_not_uploaded`. Over HTTP that answers `409`. The upload layer tries it again later rather than rejecting it.

The phone writes a message and its attachment rows before it asks for their upload URLs, since it may be offline then. So an attachment whose file nobody has asked an upload URL for yet waits the same way, until a week after its message was written (`FILE_REQUEST_WAIT_MS`), when it fails with `file_never_uploaded`. A file someone else asked for is refused at once with `file_not_yours`.

An hour after the device first asked for the upload URL, a file that has still not arrived fails with `file_never_uploaded` instead, and the upload layer rejects the write. The device may have given up on the file, and the rest of its queue would otherwise wait behind it. The limit is `FILE_UPLOAD_WAIT_MS` in `apps/backend/src/limits.ts`.

## Rules

- A file is at most 100 MB, and a message has at most 10 files.
- Only the person who asked for the upload URL may attach the file, and only to their own message. Anyone else gets `file_not_yours`.
- A file is attached once. A second attachment naming it gets `file_already_attached`. Forwarding, which shares a file between messages, is the one exception. The same file on the same message again counts as a replay.
- Once a file is attached, its id gets no new upload URL, so its bytes cannot be replaced. Asking again before then, with the same type and size, gives a fresh URL. A different type or size gets `id_conflict`.
- An attachment's `position` runs from 0 to 9. A unique index on `(message_id, position)` holds a message to 10 files.
- A file found over the limit in storage is deleted.
- A person may ask for 300 upload URLs an hour.

## Previews

The device works out two things before it uploads, so the app can draw a file before downloading it:

- `thumbhash`: a [ThumbHash](https://evanw.github.io/thumbhash/) of a photo, or of a video's first frame, in base64. The app shows it blurred while the file loads.
- `waveform`: up to 128 peaks of a voice note, each from 0 to 255, drawn as its bars.

Both are only for looks, so the backend checks their shape and nothing else. A forwarded copy keeps them.

## Downloading a file

`GET /files/:id/download-url` answers with a URL valid for 5 minutes, after the same check as reading the message the file is attached to. The download is served with the type the file was uploaded as, and as an attachment with its name, so a browser saves it rather than showing it. Anyone may upload a file of any type, so this is what keeps a page sent as a file from running when its link is opened, and `tests/integration/infra/storage.test.ts` checks it. Photos, video and sound still show in the apps, which load them into an image or a player rather than opening the link. The links point at storage's own address, never the web app's, so a file there could reach none of the web app's data in any case. They carry no `nosniff` header: signed links go to the storage service's API address, where R2 can't add headers, and the attachment rule makes the header unneeded. Someone who cannot read that room gets `404`, as if the file did not exist.

## Deleting

Deleting a message deletes its attachment rows, so its files leave every device. The files stay in storage, and the archived revision lists their ids in `stored_file_ids`, so admins can still see them. A background job removes files that were uploaded and never attached. When the archive's retention ends, the `expire_archive` job removes the archived revisions and takes each file they pointed at out of storage, once no attachment and no other revision points at it. The file's `stored_file` row is marked `deleted_at`, so usage stops counting it, and it can never be attached again.

## Storage usage

`app.stored_file` holds one row per file in storage, with its organisation and the size read from storage. An organisation's usage is the sum of its rows where `deleted_at` is empty.

## Configuration

| Setting                | Meaning                                                                                            |
| ---------------------- | -------------------------------------------------------------------------------------------------- |
| `S3_ENDPOINT`          | Where the backend reaches storage. Leave unset for AWS S3.                                         |
| `S3_PUBLIC_ENDPOINT`   | Where devices reach storage, if different. A signed URL names the host it was signed for.          |
| `S3_REGION`            | The region. Defaults to `us-east-1`.                                                               |
| `S3_BUCKET`            | The bucket.                                                                                        |
| `S3_ACCESS_KEY_ID`     | The access key.                                                                                    |
| `S3_SECRET_ACCESS_KEY` | The secret key.                                                                                    |
| `S3_FORCE_PATH_STYLE`  | `true` puts the bucket in the URL path, which most S3-compatible servers need. Defaults to `true`. |
| `S3_CREATE_BUCKET`     | `true` creates the bucket on start if it is missing. For local development.                        |

Files are stored under `organisations/<organisationId>/files/<fileId>`.

Locally, Compose runs [RustFS](https://rustfs.com), an S3-compatible server, at http://localhost:9000, with its console at http://localhost:9001.
