---
title: Local development
sidebar_position: 1
---

# Local development

## Requirements

- Node.js, at the version in `.nvmrc`. With nvm, run `nvm install` in the repository root.
- Docker with Compose v2.20 or later.

## Install

```sh
nvm install
npm install
```

## Commands

Run these from the repository root.

| Command                | What it does                     |
| ---------------------- | -------------------------------- |
| `npm run lint`         | Runs ESLint over every package.  |
| `npm run format`       | Formats every file with Prettier |
| `npm run format:check` | Fails if a file is not formatted |
