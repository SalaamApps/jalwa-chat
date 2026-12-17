---
title: Starting out
sidebar_position: 23
---

# Starting out

What someone sees between signing in and their rooms, in `src/start/`.

## The gate

`StartGate` sits inside the signed-in layout, `src/app/(app)/_layout.tsx`, after the first sync. It decides from synced rows, so it works offline, with `startStepOf`, which `tests/startStepOf.test.ts` covers. It shows nothing until both the profile and the memberships have been read, so no step flashes past:

Before all of these, and before the account's database opens, `PendingStepGate` shows the step the backend asks for first (see [Steps first](../authentication.md#steps-first)), as it refuses syncing until then: someone signed in with a sign-in slip's password chooses their own on `PasswordScreen`. That comes from `GET /me` (`user.mustChangePassword`, see [People](../people.md)), not a synced row, so it needs the server. The web app's `AppGate` shows `ChoosePasswordScreen` the same way. `.maestro/choose-password.yaml` signs in from a slip's link, since typing the password makes iOS offer to save it in a sheet Maestro can't dismiss. Before that, someone who asked to delete their account and signed in within the 30 days sees `KeepAccountScreen` (`user.deletionDueAt`, see [Deleting an account](../authentication.md#deleting-an-account)), as does the web app. `.maestro/delete-account.yaml` deletes Mo's account with the emailed code, signs in again and keeps it, taking the help pictures `delete-account` and `keep-account`.

1. **No name yet:** `NameScreen`. Someone who signs in with an email address that has no account gets a new account with no name, and everyone sees a name beside their messages, so it comes before anything else. Managed accounts are never asked: their organisation sets their name, and the backend refuses a change from the account itself. The name comes from `user_profile` through `useUserProfile`, and whether the account is managed from `useIsManagedAccount`.
2. **A managed account's first time on this phone:** `SafetyScreen`, a few lines on staying safe, such as keeping the password to itself and telling an adult it trusts when something worries it. Google Play's Families policy asks for this before a child can share anything, and managed accounts are how children use Jalwa. Signing in with a password, which only managed accounts have, stores `jalwa.seenSafety.<userId>` as `false` in secure storage, and **I understand** makes it `true`, so it shows once per account on each phone. Until then, a reply from a notification isn't sent, and says to open Jalwa. The gate shows nothing while the value is read.
3. **No workspace yet:** `StartScreen`. It lists the person's invites from `pending_invite` (`usePendingInvites`), each with **Join**, which calls `POST /invites/:id/accept`. With none, it says which address to ask for an invite to. Where the server allows it, **Start a new organisation** opens `CreateOrganisation`, which calls `POST /organisations` with the phone's time zone for the first workspace.
4. **Otherwise** the app itself.

Joining or starting an organisation needs no navigation: the new `workspace_member` row syncs, `useActor` sees a workspace, and the gate lets the person through.

## Names that never sync

Organisation and workspace names are not in the device database, so the app asks `GET /me` for them when the session starts. `StartGate` asks again whenever the person's memberships change afterwards, with `useMembershipKey`, as the web app does, so joining or starting an organisation needs no extra call. `StartScreen` asks once more if `me` is missing, since a weak connection at launch would otherwise hide **Start a new organisation**. `GET /me` also says `canCreateOrganisation`, which is true when the server runs with `SIGNUP=open`; the app only offers a new organisation then.

## Forms

These screens and the sign-in screen use `FormScreen` from `src/components/`: the logo, a title and a sentence, then the form, scrolling above the keyboard. Fields are `TextField`s driven by `react-hook-form`, errors are an `ErrorText` under the form, and `useAction` runs the request.

- A field's `returnKeyType` is `next` when another follows and `done` or `go` on the last, whose `onSubmitEditing` submits. `TextField` takes a `ref`, so Next can move the focus.
- A form that fails its own checks says what is missing with `fail` from `useAction`, rather than doing nothing.

`handleFrom` suggests an organisation's handle from its name until the person edits the handle, and `inviteSummary` writes the line under an invite. Both are tested in `tests/`.
