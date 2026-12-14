---
title: Testing
sidebar_position: 47
---

# Testing

Vitest for the app’s own logic, Playwright flows in three browsers, and the web app as the other person in the phone app’s tests.

## Its own unit tests

Vitest covers the web app's own logic in `apps/web/tests`: the activity log's words, bulk changes split into parts of `BULK_CHANGE_PEOPLE_MAX`, the search's address, the accounts kept in the browser, and small helpers such as handles, emoji, quiet hours and times. Times run in London's zone, so its clock change is covered. Logic both apps share lives in `@jalwa/client`, with its own tests.

```sh
npm run test -w @jalwa/web
```

## Its own end-to-end tests

Playwright flows in `apps/web/e2e` drive the app in Chromium, WebKit and Firefox against a running stack: signing in, the shell's addresses, signing out every tab, deleting the database, adding and switching accounts, the lock and the idle lock, the manage pages, and a room: sending, editing, files, polls, threads, ticks between two people, changing it and who is in it from its details, search, the room switcher and its keys, ↑ to edit, markup in people's text, axe in both modes, Saved, Tasks, Scheduled and Settings, and a phone-sized screen. Each flow signs up new people through Mailpit, so it never needs the seeder and never touches another flow's rows.

```sh
docker compose up -d --build --wait
npx playwright install chromium webkit firefox
npm run test:e2e -w @jalwa/web -- --project=chromium
```

`E2E_API_URL` and `E2E_MAILPIT_URL` point the flows at a backend and a Mailpit on other ports. The dev server Playwright starts is built against `E2E_API_URL`. CI runs each browser in its own job.

### Browsers

The app is for the latest two versions of Chrome, Edge, Safari and Firefox, and Chromebooks. Playwright ships the newest engine of each, so the flows cover the latest version: Chromium for Chrome, Edge and Chromebooks, and WebKit for Safari. Older versions, a real Chromebook and Safari itself are checked by hand before a release.

- **WebKit** runs each flow in a browser profile kept on disk (`e2e/test.ts`, with `openOtherPerson` for a second person's own profile), as its throwaway profiles behave like Safari's private windows and keep no files. Those kept profiles share one private file system, so one flow's sweep at start could delete another's database: the project runs one flow at a time.
- **Firefox** from Playwright doesn't start on macOS 27. There it runs in Docker, on the host's network, against a backend and dev server running on the Mac:

  ```sh
  # Once: an image with Playwright's Firefox
  printf 'FROM node:24-bookworm-slim\nRUN npx -y playwright@1.66.0 install --with-deps firefox\n' | docker build -t jalwa-pw-firefox -
  # With the backend on :3000 and `npm run dev -w @jalwa/web` on :5173
  docker run --rm --network host -v "$PWD":/repo -w /repo/apps/web jalwa-pw-firefox npx playwright test --project=firefox --workers=2
  ```

`e2e/privateWindow.spec.ts` runs in WebKit's throwaway profile on purpose, to check what a private window shows (see [Private windows](accounts-and-lock.md#private-windows)).

## With the mobile app's end-to-end tests

The web app plays the other person in a test of the mobile app. [Seed](../../contributing/testing.md#seeding-for-the-apps-end-to-end-tests) the stack, sign in on the phone as one seeded person and on the web as another, and they can chat, send and hand in tasks, and review them. For example, Ali signs in on the phone with `greenfield`, `ali` and the seeded password. Tara signs in on the web as `teacher@jalwa.test` and sends a hand-in task, which Ali hands in with a photo.
