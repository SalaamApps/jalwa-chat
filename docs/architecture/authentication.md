---
title: Authentication
sidebar_position: 2
---

# Authentication

People with an email address sign in with a six-digit code sent to it. The backend then gives the app a session token, which the app sends on every request as `Authorization: Bearer <token>`.

## Signing in

1. The app sends `POST /auth/sign-in-code` with `{ "email": "jane@example.com" }`. The backend emails a code and answers `204`. It answers the same way whether or not the address has an account, so the response does not reveal who uses Jalwa.
2. The person types the code. The app sends `POST /auth/sign-in` with the address and the code.
3. The backend answers with `{ "token": "...", "user": { ... } }`. If the address has no account yet, this makes one.

`POST /auth/sign-out` ends the session whose token the request carries. Other sessions of the same account carry on.

`GET /me` returns the signed-in account.

## Codes

- A code lasts 10 minutes and works once.
- Asking for a new code leaves earlier ones working until they expire. Otherwise anyone could cancel another person's code by asking for a new one for their address.
- The database stores an HMAC-SHA256 of the code keyed by `SECRET_KEY`, never the code. A plain hash of a six-digit number is reversed in moments, so a copy of the database without the key reveals no code.

## Sessions

The token is 32 random bytes. The database stores only its SHA-256 hash, so a copy of the database cannot be used to sign in. A session lasts until it is signed out or the account is deleted. It has no maximum age, since a phone may be offline for months and its data is wiped only when the backend says the session ended. `POST /auth/sign-out-others` ends every other session of the account, for someone who thinks one was taken. Ended sessions are removed a month later. `last_used_at` records when the token was last used, to the nearest minute.

## Rate limits

| Limit             | Per       | Allowed             |
| ----------------- | --------- | ------------------- |
| Asking for a code | Address   | 5 every 15 mins     |
| Asking for a code | Client IP | 200 every 15 mins   |
| Asking for a code | Client IP | 1,000 a day         |
| Signing in        | Address   | 10 every 15 mins    |
| Signing in        | Address   | 30 a day            |
| Signing in        | Client IP | 1,500 every 15 mins |

Every sign-in attempt counts towards the address's limits, right or wrong, before the code is checked. Someone guessing can also ask for codes, so a guess may match any of about 4 live codes. With 30 attempts a day, the chance of guessing into an address is about 1 in 8,000 a day. The person also receives every code the guesser asks for, so a long run of guessing shows up in their inbox.

The limits per IP are high because a school's staff and pupils often share one public address, and a whole year group may sign in during one lesson. Signing in with a managed account's password has the same limit per IP, and 10 every 15 minutes per account. The limits per address are what stop guessing. The daily limit on asking for codes stops one client sending enough email to get the server's email account blocked.

A request over a limit gets `429` with a `Retry-After` header in seconds. The limits are constants in `apps/backend/src/limits.ts`.

Counts live in `app.rate_limit`, an unlogged Postgres table. Counting writes nothing to the WAL. A crash empties the table, which resets the counts.

Behind a proxy, set `TRUSTED_PROXY_COUNT` to the number of proxies in front of the backend: `1` behind Coolify's proxy, `2` with a CDN such as Cloudflare in front of that. Each proxy appends the address it received the request from to `X-Forwarded-For`, so the backend reads the entry that many places from the right. Entries further left came from the client and can be forged.

With `TRUSTED_PROXY_COUNT=0`, the default, the backend ignores the header and uses the address of the connection. Behind a proxy that is the proxy's own address, so every client would share one limit.

## Errors

Every error response has the same shape:

```json
{ "error": { "code": "invalid_sign_in_code", "message": "That code is wrong or has expired. Ask for a new one." } }
```

`code` is stable, and the app can act on it. `message` is a sentence the app can show. A failed schema check has the code `validation_failed`, status `422`, and lists each field in `issues`.

A request body over 1 MB gets `413` with the code `request_too_large`, before the backend reads it. An upload batch may be up to 8 MB.

## Deleting an account

Both app stores expect people to be able to delete their account in the app. `DELETE /me` deletes the signed-in email account:

- It leaves every organisation and workspace, as if an admin had removed it. Its linked accounts leave the same rooms.
- Every session ends.
- Its email address, name and title are removed, and its address is free for a new account.
- Copies of its name are removed from member rows and forwarded copies, so old messages show "Deleted user". The messages stay, and the admin archive keeps what it holds.
- Its personal settings, saved and scheduled messages, rejected writes, read cursors and hidden people go.

Two cases are refused:

- A managed account belongs to its organisation. It gets `403` with the code `managed_account`: "Your organisation manages this account. Ask an admin to delete it."
- The last owner of an organisation gets `409` with the code `last_owner`: "Make someone else an owner first." Owners are admins of every workspace, so this also keeps every workspace with an admin.

## Changing a name

`PUT /me/profile` with `{ "name": "Samira Khan", "preferredName": "Sam", "title": "Nurse" }` changes what the signed-in account goes by. Each field is optional, and `preferredName` or `title` set to `null` clears it. The person's profile row and their member rows in every room change at once, so others see the new name. Forwarded copies keep the name they were sent with.

A managed account gets `403` with the code `managed_account`, since its organisation sets its name. Its admins change it with [`PUT /organisations/:id/members/:userId/profile`](people.md#managed-accounts).

## Changing an email address

Someone signed in with email moves their account to a new address in two steps, with the same kind of code that signs people in:

1. `POST /me/email/code` with `{ "email": "new@example.com" }` emails a code to the new address.
2. `PUT /me/email` with `{ "email": "new@example.com", "code": "123456" }` checks it and moves the account.

- Guesses count towards the new address's sign-in limits, and asking for codes towards the person's own.
- An address another account has answers `409` with `email_taken`. A managed account has no address and answers `403` with `managed_account`.
- The old address gets an email saying the address changed, so a stolen session cannot take an account quietly.
- Their own profile row changes at once. Invites to the new address become theirs to accept, and those to the old one stop showing.
