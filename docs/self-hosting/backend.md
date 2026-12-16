---
title: The backend
sidebar_position: 3
---

# The backend

## Make the token key

The backend signs the tokens devices give PowerSync with an Ed25519 key. Make one on your own machine, from a clone of the repository:

```sh
npm install
npm run generate-powersync-key -w @jalwa/backend
```

It prints the private key as one line of JSON. Keep it secret. Anyone with it can sign in to PowerSync as any user.

## Deploy in Coolify

Add an application from the repository, with these build settings:

| Setting             | Value                      |
| ------------------- | -------------------------- |
| Build pack          | Dockerfile                 |
| Base directory      | `/`                        |
| Dockerfile location | `/apps/backend/Dockerfile` |
| Port                | `3000`                     |

Give it a domain, such as `https://api.example.com`. The image has a health check on `/health`, which answers once migrations have run and the database is reachable.

On every start, the backend runs any pending migrations, brings the PowerSync publication in step with the `sync` schema, and only then accepts requests. If a migration fails, the backend exits without serving anything, and its health check never passes. Coolify's rolling update then keeps the previous version running.

During a rolling update the previous version keeps serving against the migrated database for a moment, which is one reason migrations only add to the schema a running version reads.

## Environment

### Required

| Variable                | Example                                        | What it is                                                                                                           |
| ----------------------- | ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`              | `production`                                   | Set by the image.                                                                                                    |
| `DATABASE_URL`          | `postgres://postgres:...@<db host>:5432/jalwa` | The app database, as its owner. Use the internal URL Coolify shows for the database.                                 |
| `SECRET_KEY`            | 64 random characters                           | Hashes sign-in codes. At least 32 characters. Changing it makes codes already sent stop working.                     |
| `SMTP_URL`              | `smtps://user:pass@smtp.example.com:465`       | Where email is sent from.                                                                                            |
| `MAIL_FROM`             | `Jalwa <hello@example.com>`                    | The sender of every email.                                                                                           |
| `S3_BUCKET`             | `jalwa`                                        | The bucket for attachments. Create it first.                                                                         |
| `S3_ACCESS_KEY_ID`      |                                                | A key that can read and write the bucket.                                                                            |
| `S3_SECRET_ACCESS_KEY`  |                                                |                                                                                                                      |
| `POWERSYNC_URL`         | `https://sync.example.com`                     | PowerSync's public URL. The backend gives it to devices with each token.                                             |
| `POWERSYNC_PRIVATE_KEY` | `{"kty":"OKP",...}`                            | The key from [Make the token key](#make-the-token-key). Without it the backend starts, but no device syncs.          |
| `TRUSTED_PROXY_COUNT`   | `1`                                            | The proxies in front of the backend. `1` behind Coolify's proxy, `2` with [Cloudflare in front](#behind-cloudflare). |

`TRUSTED_PROXY_COUNT` decides which address in `X-Forwarded-For` is the client's, for rate limits. Left at `0`, every request counts as coming from the proxy, so one person's sign-in attempts can block everyone's.

### Behind Cloudflare

Coolify's proxy, Traefik, replaces `X-Forwarded-For` with the address that connected to it unless it trusts that address. Behind Cloudflare's proxy or a Cloudflare Tunnel, that is Cloudflare or the tunnel, so every request seems to come from one person, and they all share one limit on sign-in codes.

For a tunnel on the same server, add these to the `command` list in Coolify, under the server's Proxy page, and restart the proxy:

```yaml
- '--entrypoints.http.forwardedHeaders.trustedIPs=127.0.0.1/32,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16'
- '--entrypoints.https.forwardedHeaders.trustedIPs=127.0.0.1/32,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16'
```

With Cloudflare's proxy and no tunnel, list [Cloudflare's addresses](https://www.cloudflare.com/ips/) instead. Either way, set `TRUSTED_PROXY_COUNT` to `2`. Then sign in once and check that the address is your own:

```sql
SELECT key FROM app.rate_limit WHERE key LIKE 'sign_in_code:ip:%';
```

Cloudflare closes a WebSocket that has been quiet for about two minutes. The app's typing socket is often quiet, and connects again by itself. Messages come through PowerSync, whose connection is never quiet for that long.

### Storage other than AWS S3

| Variable              | Example                      | What it is                                                                              |
| --------------------- | ---------------------------- | --------------------------------------------------------------------------------------- |
| `S3_ENDPOINT`         | `http://<storage host>:9000` | Where the backend reaches the storage.                                                  |
| `S3_PUBLIC_ENDPOINT`  | `https://files.example.com`  | Where devices reach it, if not the same. Upload and download links are signed for this. |
| `S3_REGION`           | `auto`                       | Defaults to `us-east-1`.                                                                |
| `S3_FORCE_PATH_STYLE` | `true`                       | The default. Set `false` for services that want the bucket in the host name.            |

### Optional

| Variable                                                    | Default                        | What it does                                                                                                                                                                                                                                                                                   |
| ----------------------------------------------------------- | ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PORT`                                                      | `3000`                         |                                                                                                                                                                                                                                                                                                |
| `SIGNUP`                                                    | `open`                         | `closed` stops anyone creating an organisation, once yours exists.                                                                                                                                                                                                                             |
| `MIN_UPLOAD_SCHEMA_VERSION`                                 | `1`                            | Raise it to ask apps older than a version to update before they send anything more.                                                                                                                                                                                                            |
| `POWERSYNC_AUDIENCE`                                        | `powersync`                    | The audience in each token. Must match `client_auth.audience` in `powersync/service.yaml`.                                                                                                                                                                                                     |
| `S3_CREATE_BUCKET`                                          | `false`                        | Creates the bucket when the backend starts, and with `WEB_ORIGIN` lets the web app upload to it. For local development.                                                                                                                                                                        |
| `PROVISIONING_API_KEY`                                      | unset                          | For the hosted service only. Turns on the `/provisioning` routes.                                                                                                                                                                                                                              |
| `UPDATES_PUBLISH_KEY`                                       | unset                          | Lets you publish updates of the app to your server. See [Over-the-air updates](../architecture/updates.md).                                                                                                                                                                                    |
| `SUPPORT_EMAIL`                                             | unset                          | Your support address. Replies to the backend's emails go here, and so does a report about an organisation's only owner.                                                                                                                                                                        |
| `APNS_KEY`, `APNS_KEY_ID`, `APNS_TEAM_ID`, `APNS_BUNDLE_ID` | unset                          | Apple push credentials. Without them, iPhones get no pushes. See [Push notifications](../architecture/push.md#settings).                                                                                                                                                                       |
| `APNS_SANDBOX`                                              | `false`                        | Sends Apple pushes to development builds.                                                                                                                                                                                                                                                      |
| `FCM_SERVICE_ACCOUNT`                                       | unset                          | A Firebase service account's JSON key. Without it, Android phones get no pushes.                                                                                                                                                                                                               |
| `LINK_URL`                                                  | unset                          | The hosted service's address for links that open the app. A server of its own leaves it unset. See [Links](../architecture/mobile/links.md).                                                                                                                                                   |
| `WEB_ORIGIN`                                                | unset                          | The web app's address, such as `https://web.jalwachat.com`. Browsers may call the backend from there (CORS), and the page for an invite or message link opened without the phone app offers to open it in the web app. Unset, no browser page may call the backend. See [Web app](web-app.md). |
| `ANDROID_PACKAGE`, `ANDROID_CERT_SHA256`                    | `com.jalwachat.android`, unset | The Android app and its signing keys' fingerprints, for App Links on the hosted service.                                                                                                                                                                                                       |
| `ALERT_EMAIL`                                               | unset                          | Where operational alerts are emailed. Without it they are only logged, with `[ALERT]` in front.                                                                                                                                                                                                |

## Check it

```sh
curl https://api.example.com/health
curl https://api.example.com/sync/jwks.json
```

The second returns the public half of the token key, which PowerSync reads.
