---
title: Search
sidebar_position: 36
---

# Search

One search covers the open workspace, whichever tab it is opened from: rooms, people, tasks, messages and files. It runs on the phone, so it works offline. `SearchScreen` (`src/search/SearchScreen.tsx`) is the whole of it.

## Where it opens

`useOpenSearch()` in `SplitView` opens it, with what to start from (`AskedSearch`: words, a room to look in, and the kind of result to put first):

- **The box in every tab's header** is a button that opens it. From Tasks, tasks come first (`searchFirst` on `TabScreen`).
- **The search button in a room's header** opens it with that room as a filter. A thread has none.
- **A tapped hashtag** opens it with the tag and the room. See [Hashtags](#hashtags).

On a phone it is its own route, `(app)/search.tsx`, pushed over the tabs or the room, so going back from a result returns to what it found. On a wide screen it opens over the list in the sidebar, and results open in the room beside it.

A room under the pushed search is still mounted, but marks nothing read until it shows again. See [Reading a room](room.md).

## Before typing

`SearchStart` shows shortcuts to photos, files, voice notes, links, polls and mentions, each of which turns on that filter, then the [recent searches](#recent-searches), then every tag in use, A to Z, each a search for itself (see [Hashtags](#hashtags)). A kind's tab with nothing typed lists all there is of that kind.

## Results

`useSearchResults` (in `@jalwa/hooks`) gathers them and `searchItemsOf` turns them into the list's rows. Both, and the word, filter and suggestion helpers below, are in the shared packages, as the web app searches the same way:

- **Rooms and people** match by name as each letter is typed: every word typed must be somewhere in it (`searchWords.ts`). Rooms include hidden ones, as the way back to one, and holding a room opens its actions. People leave out the person and anyone they hid. Tapping someone clears the words and shows everything they sent, as their name was how to find them, not a word in their messages.
- **Tasks, messages and files** come from the queries below once typing pauses for 200 ms and there are two letters, as one matches nearly every message. Among the newest, open tasks come before finished ones, and each shows when it is due and how far along it is (`taskSummaryOf`).

Each kind has a tab with its count, "50+" once there is a full page of them. **All** shows three of each kind with **See all**, or everything when only one kind has any. Under All, a search with words leaves out files whose own name doesn't have them, as the messages they are on are there already, and one for photos, files or voice notes shows those alone. Reaching the end of a kind shown whole asks for 50 more.

Messages are newest first, drawn like the room list: the room, who wrote it, two lines of text (`resultTextOf`) and the time, with the matched words in bold (`MarkedText`). One the person saved has a bookmark, or an alarm clock while its reminder waits, rather than a tab of its own. Photos and videos are a grid of `PhotoTile`s, shared with a room's media.

`useQuery` keeps the last rows while a changed query runs, so results don't flash between letters, and "Nothing for…" waits until every query has settled.

## Messages: full-text search

Messages are found with SQLite's FTS5, which `package.json` turns on in OP-SQLite's build (`"op-sqlite": { "fts5": true }`), alongside SQLCipher. The index follows PowerSync's own guide (`messageSearchSetupOf` in `packages/client/src/messageSearch.ts`):

- `message_search` is an FTS5 table of each message's text, keyed by the rowid of the row in `ps_data__message`, where PowerSync keeps the messages as JSON (`POWERSYNC_MESSAGES`). Accents and case fold away, so "cafe" finds "Café". `@` and `-` are part of a word, so a mention, such as `<@3fa8…>` or `<@all>`, is one word starting with `@`, which typed words never match; so is a hyphened word, so "off" doesn't find "kick-off".
- Triggers on `ps_data__message` add each message as it syncs or is written, and follow edits and deletes made on the phone. Sync writes a changed row with `REPLACE INTO`, which gives it a new rowid and fires no delete trigger, so the old words stay under the old rowid. A search joins back to the row by rowid and id together, so they never match.
- `setupMessageSearch` (`@jalwa/client/setupMessageSearch`, shared with the web app) creates it when an account's database opens, before anything reads it, fills it the first time, and empties and fills it again when its count has drifted from the messages', as those old rows do. A failure is caught, so the app still opens, and search says it isn't working.

What is typed becomes an FTS5 query by `ftsQueryOf`: each word a quoted prefix, every one needed, so results come while typing and punctuation can't break the query. `selectMessageSearch` joins the matches to the messages and their rooms, leaving out deleted ones, other workspaces and people the person hid, picks the newest up to its `limit`, then works out a `snippet` of the matched words for those alone, which the app draws in bold. Mentions show as names. `useMessageSearch` keeps the results live. Messages that are tasks come from the same query with `areTasks`, so a run of newer messages never pushes them out.

A poll's question isn't in the index, which holds messages' text alone, so it's matched as it is, with every word anywhere in it.

Mentions are indexed as written, by the person's id, so searching a name finds the person rather than the messages that mention them.

## Files

`selectFileSearch` (`packages/client/src/fileSearch.ts`) finds files by their own name, then those on messages whose text has the words, the newest first in each, and says which is which (`is_name_match`). A voice note's name is the app's own, so it doesn't count. With no words it gives every file the filters pass. File names aren't in the index either, so they're matched like a poll's question; only A to Z ignore case there, and accents count.

## What a search can be narrowed by

`MessageSearch` takes each filter on its own or with others, for messages and files alike: who sent it, the room, the rooms' label, when it was sent, what it has (`SearchHas`: photos and videos, files, voice notes, links or a poll), and only messages that mention the person or that they saved (`SearchOnly`). A mention is their own token, `@all` or `@important` from someone else, looked for in the text.

## Filters

`SearchFilters` (`@jalwa/client/searchFilters`) holds one choice of each: who sent it, the room, what it has, the date, the rooms' label, and only mentions or saved messages, which leaves out those with a reminder. They combine. All of them are behind one button in the search field (`SearchFiltersSheet`), which shows how many are on, and each one on is a chip above the results that takes it off. The results follow each choice under the sheet.

A date is kept as what it means (`today`, `last7`, or a month such as `2026-11`), and `dateRangeOf` works out its start and end in the phone's time zone, so a recent search for today is always about today.

Any filter but a label is about messages, so rooms step aside, and any filter at all leaves out people.

### Names and dates as filters

`suggestionsOf` reads the last three, two and one words typed and offers the filters they could start: a person, a date, what a message has, or a room. "volc tar" offers **From Tara Thompson**. It takes at least three letters, offers four at most, and never one of a kind already on. Tapping one takes those words out. While the words find nothing but a suggestion could explain the end of them, the results stay on the words before it, so typing a name doesn't empty the list.

There are no typed shortcuts such as `from:`.

## Hashtags

A tag in a message, such as `#volcano`, is drawn like a link (`MessageText`, from the pieces `formattedPiecesOf` gives). Tapping it, or the bubble's screen reader action for it, opens the search for the tag in that room. The keyboard stays down, so its results come first. Taking the room's chip off searches every room.

With nothing typed, `SearchStart` lists every tag in the workspace's recent messages, A to Z, from `useWorkspaceTags` in `@jalwa/hooks`, the same tags that typing a # in a message suggests (`useTagSuggestions`, from the newest 200 messages with a #). Tapping one searches the whole workspace for it. The web app's search page lists them the same way. `.maestro/hashtags.yaml` ends there, taking the help picture `search-tags`.

The index drops the `#`, so the word alone would find `volcano` too. `ftsQueryOf` keeps each word's `#`, and `selectMessageSearch` reads the tags back from the query and keeps only messages whose text has each one. So `#volcano` finds the messages with the tag, and `volcano` finds those and the rest. A typed tag works as a prefix, like any word, and its case is ignored, though only for A to Z, as SQLite's `lower()` folds no other letters.

## Opening a result

A message opens its room at it (`useOpenRoom` with a place), highlighted, or its thread for a reply. The jump scrolls once the list has drawn and again once rows have found their heights, as a room just opened at a message still has estimated ones; the second is called off if the reader scrolls first.

## Recent searches

The last five searches in each workspace, newest first, are kept for each account in secure storage, as they can say what someone was looking for (`useRecentSearches`). They never leave the phone, and signing out deletes them with the account's database.

- A search is remembered when it leads somewhere: opening a message, a room or a person. What is typed and given up isn't.
- One is the words with their filters, a room, or a person. Searching the same again, in any case, moves it to the top.
- One whose room, person or label is no longer on the phone, or whose person is hidden, isn't shown.
- The cross beside one forgets it, and **Clear** forgets this workspace's.

Lists keep taps while the keyboard is up (`keyboardShouldPersistTaps`), so a tap on a result, a chip or a recent search acts at once rather than only putting the keyboard away.

## Testing it

`.maestro/search.yaml` walks the search as Tara: words, a suggestion, a shortcut, the filters, each tab, a person, recent searches, tasks first from the Tasks tab, and a room's own search. It takes the help pictures `search`, `search-suggestion`, `search-filters` and `search-recent`. `.maestro/hashtags.yaml` taps a tag. `tests/search.test.ts` tests the plain functions, and `packages/client/tests/messageSearch.test.ts` the queries against a real database.
