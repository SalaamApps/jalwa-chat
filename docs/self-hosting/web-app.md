---
title: The web app
sidebar_position: 5
---

# The web app

The web app is built into static files and served by Caddy from `apps/web/Dockerfile`. The browser calls the backend, PowerSync and file storage at their own addresses, so the container only serves files and sets security headers.

It is optional. Without it, only the phone app is used.

## Deploy in Coolify

Add another application from the repository:

| Setting             | Value                  |
| ------------------- | ---------------------- |
| Build pack          | Dockerfile             |
| Base directory      | `/`                    |
| Dockerfile location | `/apps/web/Dockerfile` |
| Port                | `8080`                 |

Give it a domain of its own, such as `https://web.example.com`, and set the backend's `WEB_ORIGIN` to it. Then redeploy the backend: until it names the web app's address, browsers refuse every call from it.

The image has a health check on `/health`.

## Build settings

The app's settings are fixed when it is built. In Coolify, set them as build variables, and redeploy after changing one.

| Variable             | Example                       | What it is                                                                                                                                                                                                                     |
| -------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `VITE_API_URL`       | `https://api.example.com`     | Required. The backend.                                                                                                                                                                                                         |
| `VITE_LINK_URL`      | `https://link.example.com`    | The backend's `LINK_URL`, for links to messages and invites. Unset, links use the phone app's `jalwa://` scheme.                                                                                                               |
| `VITE_SUPPORT_EMAIL` | `help@example.com`            | Where the app sends people for what it can't do, such as deleting a workspace. Unset, it names no address.                                                                                                                     |
| `VITE_BILLING_URL`   | `https://example.com/billing` | A subscription page, linked for owners. Leave it unset on a server of your own.                                                                                                                                                |
| `BUILD_ID`           | the commit                    | Tells one build from the next, so a tab left open across a deploy offers to reload. Unset, `SOURCE_COMMIT` stands in, which Coolify passes with Include Source Commit in Build turned on, and otherwise the time of the build. |

## Environment

These go into the Content Security Policy, which lists every address the app may reach.

| Variable        | Example                     | What it is                                                                                          |
| --------------- | --------------------------- | --------------------------------------------------------------------------------------------------- |
| `POWERSYNC_URL` | `https://sync.example.com`  | The backend's `POWERSYNC_URL`.                                                                      |
| `STORAGE_URL`   | `https://files.example.com` | Where browsers reach file storage: the backend's `S3_PUBLIC_ENDPOINT`, or the S3 URL of the bucket. |

The backend's address comes from `VITE_API_URL`. The container won't start without both variables. An address missing from the policy shows in the browser's console as a refused connection, and the app can't sync, upload or show photos.

## File storage

Browsers upload attachments straight to file storage and fetch photos from it, so the bucket must let the web app's address in with CORS. For Cloudflare R2, add this under the bucket's Settings, CORS policy:

```json
[
  {
    "AllowedOrigins": ["https://web.example.com"],
    "AllowedMethods": ["GET", "PUT"],
    "AllowedHeaders": ["content-type"],
    "MaxAgeSeconds": 3600
  }
]
```

Other S3 services take the same rule. In local development the backend adds it when it creates the bucket (`S3_CREATE_BUCKET`).

## What the container sends

- A Content Security Policy that runs only the app's own scripts and SQLite's WebAssembly, and lets the page connect only to the backend, PowerSync and storage.
- `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, and a `Permissions-Policy` that allows only the microphone, for voice notes.
- The page at every address, as the app reads the address itself. It and `version.json` are never cached. The built files, whose names change with each build, are cached for a year, and one gone since a deploy is a 404 rather than the page.

HTTPS and its HSTS header come from Coolify's proxy, as for the other services.
