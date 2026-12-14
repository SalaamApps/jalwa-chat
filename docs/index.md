---
title: Jalwa
slug: /
sidebar_position: 1
---

# Jalwa

Jalwa is a messaging app for schools and other organisations. The app keeps its data in a database on the phone, so it works on a poor connection or none at all. PowerSync copies changes between that database and Postgres.

This repository holds the backend, the Expo app for iPhone and Android, and the code they share.

## Sections

- [Getting started](getting-started/local-development.md) runs the backend on your machine, and [the mobile app](getting-started/mobile.md) on a simulator.
- [Architecture](architecture/overview.md) describes how the backend is built, [the mobile app](architecture/mobile/overview.md) how the app is, and [the web app](architecture/web/overview.md) how the web app is.
- [Contributing](contributing/conventions.md) covers code style, tests and commits, [mobile conventions](contributing/mobile.md) and [writing help articles](contributing/help-articles.md).
- [Self-hosting](self-hosting/overview.md) deploys Jalwa on your own servers.

## Writing these docs

Each page is Markdown with front matter, so a static site generator such as Docusaurus can serve the folder as it is. Links between pages are relative paths to the `.md` file.

Help articles for the people using the app live apart from these docs, in `help/` at the root of the repository.
