---
title: Safety and accessibility
sidebar_position: 46
---

# Safety and accessibility

How the app keeps people’s text and files from running as code, and how it stays usable by keyboard and screen reader.

## What keeps it safe

- People's text is only ever React text, never HTML: nothing in `apps/web/src` sets `innerHTML`. Formatting comes from the shared rules in `packages/shared/src/formatting.ts`, and only text starting `http://` or `https://` becomes a link, which opens in a new tab with `rel='noopener noreferrer'`. So `javascript:` text stays text.
- Files download from storage rather than open, and storage's address is not the web app's (see [Files](../files.md#downloading-a-file)).
- The container's headers, its Content Security Policy above all, are in [the web app's hosting page](../../self-hosting/web-app.md#what-the-container-sends).
- `e2e/hostileText.spec.ts` sends markup and scripts as messages, a file name and a room name, and checks that they show as written and that none of them runs.

An attack on a running copy by someone outside the project is still to be booked before customers use it.

## Accessibility

The app aims at WCAG 2.2 level AA. `e2e/accessibility.spec.ts` runs [axe](https://github.com/dequelabs/axe-core) in light and dark mode on every page, a room with its details, a message's menu, a person's page, signing in, the account menu, the new room and passcode dialogs, and the lock screen. It waits for menus to finish fading in, as their colours are pale until then. With a menu or dialog open it leaves out `aria-hidden-focus`: Radix hides the page from screen readers and keeps focus inside, and axe can't see the second part.

- Colours that come from people's or labels' colours lean on the text colour, so any colour stays readable: initials take 35% of it on a solid wash (`InitialsAvatar`), and names over messages 70% of a person's colour (`readableColorOf`).
- The muted grey is `#62626e` in light mode, in step with the phone app's `textMuted`, so muted text passes on the sidebar's selected row.
- Controls that show on hover, such as a message's toolbar, also show when they get focus, and `e2e/keyboard.spec.ts` reaches a message's actions and picks one with keys alone. Radix gives every menu arrow keys and typing to jump to an item.
