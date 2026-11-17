---
title: Conventions
sidebar_position: 1
---

# Conventions

## TypeScript

The code is checked with TypeScript 7. ESLint's TypeScript plugin does not support version 7 yet, so the repository installs both:

- `@typescript/native` is TypeScript 7. Its `tsc` command type-checks the code.
- `typescript` is an alias for TypeScript 6. ESLint and other tools that load the TypeScript API import it under that name.

When typescript-eslint supports TypeScript 7, the alias can go.

## Formatting

Prettier formats every file: no semicolons, single quotes, trailing commas and a line width of 120. Run `npm run format` before committing.

## Commits

A commit subject is a short imperative phrase with no full stop, such as `Add rooms table`. Each commit makes one step.
