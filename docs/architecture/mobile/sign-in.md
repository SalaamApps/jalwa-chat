---
title: Signing in
sidebar_position: 21
---

# Signing in

How the app signs someone in, keeps their session, and talks to the backend. The backend's side is in [Authentication](../authentication.md).

## Talking to the backend

`request(path, { method, body, token })` in `src/api/request.ts` calls the backend at `EXPO_PUBLIC_API_URL`, set in `apps/mobile/.env` (copy `.env.example`). It defaults to `http://localhost:3000`, which reaches the Mac from the iOS simulator, and from the Android emulator after `adb reverse tcp:3000 tcp:3000`.

A refused request throws an `ApiError` with the backend's stable `code` and its `message`, a sentence the app can show as it is. A `429` carries `retryAfterSeconds` from the `Retry-After` header. When the backend can't be reached, the request takes longer than 20 seconds, or the connection drops mid-answer, the error has status `0` and the code `unreachable`. `toApiError` turns a response into the error, and is tested in `tests/toApiError.test.ts`.

Screens don't call `request` with a token themselves. Signed-in requests go through `useSession().request`, which adds the token and signs out when the backend answers `unauthenticated`. That answer is the only thing that ends a session on the phone: being offline, a timeout, a server error or another 401 such as a wrong password never does, since the phone may be offline for months and still has to work. `endsSession` makes that decision, and `tests/endsSession.test.ts` holds it. An answer only signs out if its token is still the one in use, so a slow reply after signing out and back in can't end the new session.

## Buttons that make a request

`useAction()` in `src/api/useAction.ts` runs a request for a button. It returns `busy` while the request runs and `error` with the sentence to show afterwards. After a `429` it counts down ("Too many tries. Try again in 45 seconds.") and sets `waiting`, which the screen uses to disable the button until the wait is over. `fail(message)` shows a problem found before any request, such as an empty field.

## The session

`SessionProvider` in `src/auth/SessionContext.tsx` holds the session and who it belongs to. A phone can hold several accounts; see [Accounts and app lock](accounts-and-app-lock.md).

- `session` is the open account's `{ token, userId }`, kept with every other account's in the phone's keychain or keystore with `expo-secure-store` (`src/auth/sessionStorage.ts`). It is never in plain storage.
- `me` is `GET /me`: the person's name and their organisations and workspaces, which never sync to the device database.
- `ready` stays false until the stored accounts have been read. The root layout keeps the splash screen up until then, so the sign-in screen never flashes for someone already signed in.
- `signIn(session)` stores it and opens it, and `signOut()` ends it on the server and forgets it on the phone, even if the server can't be reached, then opens the next account on the phone, if any.

## Routes

`src/app/_layout.tsx` guards the routes with `Stack.Protected`. Signed out, only `sign-in` exists; signed in, only the app's own screens do. Expo Router sends the person to the first screen they may see, so signing in or out moves them without any navigation code.

## The sign-in screen

`src/auth/SignIn.tsx`, shown by `src/app/sign-in.tsx` and, once someone is signed in, by Add an account, has two ways in, as the backend does:

- **Email and a code.** `POST /auth/sign-in-code`, then `POST /auth/sign-in`. The code field uses `textContentType='oneTimeCode'` and `autoComplete='one-time-code'`, so iOS offers the code from Mail above the keyboard and Android offers it from the SMS or email autofill services. Six digits sign in straight away. The address and when the code was sent are kept in secure storage while the code works (`isPendingSignInLive`), so someone who leaves to check their email comes back to the code step even if the phone closed the app.
- **A managed account.** The organisation's handle, the username and the password from a sign-in slip, to `POST /auth/sign-in-with-password`.

The code's length and lifetime come from `@jalwa/shared/limits`, the same constants the backend checks.

## Testing it

`.maestro/sign-in.yaml` signs in as `member@jalwa.test` with the code Mailpit caught, tries a wrong code, and signs in as the managed account `ali`. Other flows sign in through the subflows in `.maestro/subflows/`:

```yaml
- runFlow:
    file: subflows/signInWithEmail.yaml
    env:
      EMAIL: teacher@jalwa.test
```

`signInWithEmail` deletes the address's old emails in Mailpit first, so the code it reads is the one it asked for, and retries while the email is on its way. Both subflows start with `clearKeychain`, because on iOS the keychain outlives `clearState` and the app would otherwise open signed in from the last run.
