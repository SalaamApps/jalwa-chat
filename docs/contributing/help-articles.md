---
title: Writing help articles
sidebar_position: 4
---

# Writing help articles

`help/` holds the articles for the people who use the app: teachers, parents, pupils and admins. They will become a help centre. Developer docs stay in `docs/`.

## One article per task

Title each article the way someone would ask for help: "Sign in", "Hand in homework", "Switch to your child's account". Put it in the folder for its area:

| Folder                        | What goes there                                      |
| ----------------------------- | ---------------------------------------------------- |
| `help/getting-started/`       | Installing, signing in, invites                      |
| `help/accounts-and-app-lock/` | Several accounts on one phone, linked accounts, lock |
| `help/rooms/`                 | Finding, filtering, muting and hiding rooms          |
| `help/messages/`              | Writing, replying, reacting, files and voice notes   |
| `help/tasks-and-reminders/`   | Tasks, hand-ins, reminders and saved messages        |
| `help/notifications/`         | Notifications and quiet hours                        |
| `help/settings/`              | Profile, appearance and the rest of Settings         |
| `help/admin/`                 | People, labels and rooms, for admins                 |

Short answers go in `help/faq.md`, each linking to the article that explains more.

## Front matter

```yaml
---
title: Sign in
description: Sign in to Jalwa with your email address or the details on your sign-in slip.
audience: [everyone]
platforms: [ios, android]
related: [getting-started/accept-an-invite]
---
```

- `description`: one sentence, used for search.
- `audience`: any of `everyone`, `parents`, `staff`, `admins`.
- `platforms`: `ios`, `android` or both.
- `related`: other articles, by their path under `help/` without `.md`.

## How to write them

- Plain words. No internal terms such as workspace ids, sync, queues or uploads.
- Numbered steps, one action each.
- A note wherever the iPhone and Android differ.
- Say who can do it (everyone, room admins or workspace admins) and what the other people in the room see.
- Screenshots come from the feature's Maestro flow (`takeScreenshot`), saved in `help/images/`, so they stay current as the app changes.
- For each feature, write down the questions people will ask, such as why a hand-in was refused or why a notification didn't arrive, and answer them in the FAQ.
