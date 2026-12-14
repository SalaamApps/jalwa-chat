---
title: Web app
sidebar_position: 2
---

# Web app

`apps/web` is Jalwa in the browser, for teachers on a computer and for admins, at web.jalwachat.com. Its chat follows the phone app's design and does what the phone does, and its manage pages are the strongest place to run a school: imports, bulk changes and the tables only a big screen suits. Several people can share one computer, each with their own account and passcode. [Self-hosting](../self-hosting/web-app.md) covers deploying it.

## Run it

Start the stack, then the app:

```sh
docker compose up -d --build --wait
npm run dev -w @jalwa/web
```

Open http://localhost:5173 and sign in with any email address. The code arrives in Mailpit at http://localhost:8025. To sign in as a second person, open a private window in Chrome or Firefox, or another browser. Safari's private windows keep no files, so the app won't open in one.

The app calls the backend at its own address, which lets it in because `compose.yaml` sets the backend's `WEB_ORIGIN` to `http://localhost:5173`. The backend also lets that address upload to local storage when it creates the bucket. For a backend on another port, copy `apps/web/.env.example` to `apps/web/.env.local` and set `VITE_API_URL`, and set that backend's `WEB_ORIGIN` to the app's address.

The dev server always runs on port 5173, as the backend lets in only one address.

## How it is built

[Web app](../architecture/web/overview.md) under Architecture has the rest: where the code is, [accounts and the lock](../architecture/web/accounts-and-lock.md), [addresses and keys](../architecture/web/navigation.md), [a room](../architecture/web/room.md), [search](../architecture/web/search.md), [managing a workspace](../architecture/web/manage.md), [safety and accessibility](../architecture/web/safety-and-accessibility.md), and [testing](../architecture/web/testing.md), which runs its unit tests and its flows in three browsers.
