---
title: Search
sidebar_position: 36
---

# Search

The Rooms tab's search finds rooms, people and messages in the open workspace, on the phone, so it works offline. `RoomsWithSearch` (`src/search/RoomsWithSearch.tsx`) decides what the tab shows:

- **Nothing typed:** the rooms, with the person's recent searches above them while the search is focused.
- **Words:** the rooms whose names have them, as before, then, below, the people whose names have them and the messages that do (`SearchResults`).
- **A filter with no words**, such as after tapping a person: that filter's messages alone.

## Messages: full-text search

Messages are found with SQLite's FTS5, which `package.json` turns on in OP-SQLite's build (`"op-sqlite": { "fts5": true }`), alongside SQLCipher. The index follows PowerSync's own guide (`messageSearchSetupOf` in `packages/client/src/messageSearch.ts`):

- `message_search` is an FTS5 table of each message's text, keyed by the rowid of the row in `ps_data__message`, where PowerSync keeps the messages as JSON (`POWERSYNC_MESSAGES`). Accents and case fold away, so "cafe" finds "Café". `@` and `-` are part of a word, so a mention, such as `<@3fa8…>` or `<@all>`, is one word starting with `@`, which typed words never match; so is a hyphened word, so "off" doesn't find "kick-off".
- Triggers on `ps_data__message` add each message as it syncs or is written, and follow edits and deletes made on the phone. Sync writes a changed row with `REPLACE INTO`, which gives it a new rowid and fires no delete trigger, so the old words stay under the old rowid. A search joins back to the row by rowid and id together, so they never match.
- `setupMessageSearch` (`src/search/setupMessageSearch.ts`) creates it when an account's database opens, before anything reads it, fills it the first time, and empties and fills it again when its count has drifted from the messages', as those old rows do. A failure is caught, so the app still opens, and search says it isn't working.

What is typed becomes an FTS5 query by `ftsQueryOf` once typing pauses for 200 ms and there are two letters, as one matches nearly every message: each word a quoted prefix, every one needed, so results come while typing and punctuation can't break the query. `selectMessageSearch` joins the matches to the messages and their rooms, leaving out deleted ones, other workspaces and people the person hid, picks the newest up to its `limit`, then works out a `snippet` of the matched words for those alone, which the app draws in bold. Mentions show as names. `useMessageSearch` keeps the results live. Messages that are tasks come from the same query with `areTasks`, so a run of newer messages never pushes them out.

A poll's question isn't in the index, which holds messages' text alone, so it's matched as it is, with every word anywhere in it.

Mentions are indexed as written, by the person's id, so searching a name finds the person rather than the messages that mention them.

## Files

`selectFileSearch` (`packages/client/src/fileSearch.ts`) finds files by their own name, then those on messages whose text has the words, the newest first in each, and says which is which (`is_name_match`). A voice note's name is the app's own, so it doesn't count. With no words it gives every file the filters pass. File names aren't in the index either, so they're matched like a poll's question; only A to Z ignore case there, and accents count.

## What a search can be narrowed by

`MessageSearch` takes each filter on its own or with others, for messages and files alike: who sent it, the room, the rooms' label, when it was sent, what it has (`SearchHas`: photos and videos, files, voice notes, links or a poll), and only messages that mention the person or that they saved (`SearchOnly`). A mention is their own token, `@all` or `@important` from someone else, looked for in the text.

## Filters

Chips above the messages narrow them: **In a room** and **From someone**, each picked from a sheet; **Photos**, **Files** and **Voice notes**, messages with that kind of attachment; and each room label, messages in rooms with it. Tapping a person in the results clears the words and shows everything they sent, as their name was how to find them, not a word in their messages. Changing workspace, or leaving the tab, clears the filters. Hidden people are left out of People and From someone.

## Hashtags

A tag in a message, such as `#volcano`, is drawn like a link (`MessageText`, from the pieces `formattedPiecesOf` gives). Tapping it, or the bubble's screen reader action for it, takes the Rooms tab to a search for the tag in that room. `RoomScreen` navigates to `/` with `search`, `inRoom` and `askedAt` params, the last so the same tag tapped again searches again, and `RoomsWithSearch` applies them once, as the words and the **In a room** chip, then clears them, so coming back to the tab later doesn't search again. A search narrowed to one room shows its messages alone, without the rooms and people.

The index drops the `#`, so the word alone would find `volcano` too. `ftsQueryOf` keeps each word's `#`, and `selectMessageSearch` reads the tags back from the query and keeps only messages whose text has each one. So `#volcano` finds the messages with the tag, and `volcano` finds those and the rest. A typed tag works as a prefix, like any word, and its case is ignored, though only for A to Z, as SQLite's `lower()` folds no other letters.

## Opening a result

A message opens its room at it (`useOpenRoom` with a place), highlighted, or its thread for a reply. The jump scrolls once the list has drawn and again once rows have found their heights, as a room just opened at a message still has estimated ones; the second is called off if the reader scrolls first.

## Recent searches

The last eight searches that opened something, newest first, are kept for each account in secure storage, as they can say what someone was looking for (`useRecentSearches`). Signing out deletes them with the account's database. Tapping one searches it again; Clear forgets them.

Lists keep taps while the keyboard is up (`keyboardShouldPersistTaps`), so a tap on a result, a chip or a recent search acts at once rather than only putting the keyboard away.
