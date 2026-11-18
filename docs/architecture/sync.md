---
title: Syncing with PowerSync
sidebar_position: 15
---

# Syncing with PowerSync

PowerSync copies rows from the database's `sync` schema to each device and keeps them up to date. Devices read from their local copy. They write locally too, and the upload endpoint applies those writes on the server (see [The upload endpoint](./uploads.md)).

## Tokens

A device needs a token to connect to PowerSync. The backend signs it, and PowerSync checks it with the backend's public key.

1. The app calls `GET /sync/token` with its session token.
2. The backend returns a token signed with `POWERSYNC_PRIVATE_KEY`, when it expires, and the PowerSync URL:

   ```json
   { "token": "<JWT>", "expiresAt": "2026-11-18T10:05:00.000Z", "powerSyncUrl": "https://sync.example.com" }
   ```

3. The app connects to PowerSync with the token. PowerSync reads the public key from `GET /sync/jwks.json` and checks the signature, the audience and the expiry.

The token is an EdDSA (Ed25519) JWT. Its `sub` is the user id, which the sync streams use to pick the user's rows. `aud` is `POWERSYNC_AUDIENCE`, `powersync` by default.

A token lasts five minutes. The PowerSync SDK asks the app for a new one before the old one runs out, so a session that is signed out stops syncing within five minutes. Removing someone from a room takes effect at once, because the streams decide access from rows in the database, not from the token.

### Making the key

```sh
npm run generate-powersync-key -w @jalwa/backend
```

This prints a private key as a JWK with a `kid` that includes the date. Set it as `POWERSYNC_PRIVATE_KEY`. Keep it secret: anyone with it can sign tokens for any user.

Without the key, the backend still starts but logs a warning, and `/sync/token` and `/sync/jwks.json` return 404.

### Changing the key

Set a new `POWERSYNC_PRIVATE_KEY`, restart the backend, then restart PowerSync so it loads the new key set. Connections using a token signed with the old key fail their next check, and the app fetches a new token and reconnects.
