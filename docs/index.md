---
title: Jalwa
slug: /
sidebar_position: 1
---

# Jalwa

Jalwa is a messaging app for schools and other organisations. The app keeps its data in a database on the phone, so it works on a poor connection or none at all. PowerSync copies changes between that database and Postgres.

This repository holds the backend and, later, the Expo app.

## Sections

- [Getting started](getting-started/local-development.md) runs the backend on your machine.
- [Architecture](architecture/overview.md) describes how the backend is built.
- [Contributing](contributing/conventions.md) covers code style, tests and commits.
- [Self-hosting](self-hosting/overview.md) deploys Jalwa on your own servers.
- [Plans](plans/backend-rewrite-plan.md) holds the design written before the code.

## Writing these docs

Each page is Markdown with front matter, so a static site generator such as Docusaurus can serve the folder as it is. Links between pages are relative paths to the `.md` file.
