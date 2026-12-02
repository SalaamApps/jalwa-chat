---
title: Safety
sidebar_position: 8
---

# Safety

## Word filter

Each organisation's owners keep a list of words their organisation does not allow. The backend replaces each one with asterisks before it writes a message or an edit:

```text
How rude of them  →  How **** of them
```

- Matching is by whole word, ignoring case and accents. `Rude`, `RÚDE` and `rude` all match `rude`, and `rudely` does not.
- A word is a run of letters, numbers and apostrophes, so punctuation around a word stays.
- The censored text is what every device gets, the sender's included. The original text is stored nowhere, neither in the message nor in the archive.
- Messages already sent are not checked again when the list changes.
- The list lives only on the backend, in `app.blocked_word_list`. No device holds it, so nobody can read the words out of the app, and changing them needs no app release.

| Route                                  | Who may call it | What it does                                                                                    |
| -------------------------------------- | --------------- | ----------------------------------------------------------------------------------------------- |
| `GET /organisations/:id/blocked-words` | Owners          | Returns `{ "words": [...] }`.                                                                   |
| `PUT /organisations/:id/blocked-words` | Owners          | Replaces the list. Each entry is one word of up to 50 characters, and a list holds up to 1,000. |

The audit log records how many words the list has after each change, never the words. Owners edit the list in the app under Organisation; see [Admin](mobile/admin.md#organisation).
