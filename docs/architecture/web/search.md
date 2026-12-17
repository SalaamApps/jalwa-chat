---
title: Search
sidebar_position: 44
---

# Search

The phone’s global search, on a page of its own.

Search, at the top of the sidebar, is the phone's global search on a page of its own (`src/search/SearchPage.tsx`): rooms and people by name, and tasks, messages and files by their words, from what the browser has synced, so it works offline. It reads through the same shared pieces as the phone: `useSearchResults` in `@jalwa/hooks`, and `searchItemsOf`, `suggestionsOf`, `resultTextOf` and the filters in `@jalwa/client`. See [Search](../mobile/search.md) for how they find things.

- **Messages** are found with SQLite's FTS5, which PowerSync's web build has. `setupMessageSearch` makes and fills the index when the account's database opens, as on the phone.
- **The words, the kind and the filters live in the address** (`?q=volc&kind=files&room=…`), so a search can be bookmarked or sent, and Back returns to it. Typing replaces the address once it pauses, so the history doesn't fill with letters.
- **Filters** are pills under the box: From, In, Has, Date, Label and Only, with a searchable list for people and rooms. Names and dates typed are offered as filters, as on the phone, and a person's result shows everything they sent.
- **Ways in:** the sidebar's Search, the search button in a room's header, which starts in that room, and a clicked hashtag, which searches for the tag in its room. With nothing typed, the page lists every tag in use, A to Z (`useWorkspaceTags`), each a search for itself. A result opens its room at the message.
- **Not on the web:** the phone's recent searches, as a shared computer shouldn't keep what someone searched for.
