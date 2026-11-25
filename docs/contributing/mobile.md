---
title: Mobile conventions
sidebar_position: 3
---

# Mobile conventions

The rules every screen in `apps/mobile` follows, on top of the repository's [conventions](conventions.md).

## Building a feature

One feature at a time, and a feature is done only when it has all of these:

1. **The screens**, copied from the chosen variation in the prototype (`prototype` branch, `prototypes/mobile`), with the in-memory data swapped for the shared queries, hooks and writes. Keep the gestures, sheets and timings that took work to get right.
2. **Vitest tests** for its logic: formatting, grouping, dates, anything with a branch. Put logic that the web client could use in `@jalwa/client` and test it there.
3. **A Maestro flow** that signs in as a seeded person and walks the feature, run on the iPhone simulator and the Android emulator.
4. **A look on real screens:** both platforms, light and dark, a phone and the unfolded Pixel Fold.
5. **Developer docs** in `docs/` and **a help article** in `help/`, with the questions people are likely to ask added to `help/faq.md`. See [Writing help articles](help-articles.md).

## Native packages

Add them with `npx expo install <package>` in `apps/mobile`, which picks the version that matches the SDK. Then build again with `npx expo run:ios` and `run:android`: a package with native code does nothing until the app is rebuilt.

## Writing a Maestro flow

Flows live in `apps/mobile/.maestro/`, one file per feature, named after it, such as `sign-in.yaml`.

- **Find controls by `testID`**, in kebab case and named after what the control does, such as `sign-in-email` or `room-row-7b-parents`. Text changes; ids don't. Give every control a flow touches a `testID`, and an accessibility label where it has no visible text.
- **Sign in as a seeded person.** The E2E seeder makes the same people every run; [Testing](testing.md#seeding-for-the-apps-end-to-end-tests) lists them. Seed before a run, since the seeder dates messages relative to now.
- **Run it on both platforms** before calling the feature done.
- **Take screenshots for the help article** with `takeScreenshot` at the moments the article describes, as `takeScreenshot: help/images/<article-slug>-<step>`. Maestro saves them in its own output folder; `npm run e2e -w @jalwa/mobile` copies them into `help/images/`.
- **Submit forms with the keyboard** (`pressKey: Enter`) when the keyboard covers the button, and dismiss system prompts such as iOS's Save Password with an `optional: true` tap.

## Learned the hard way

From the prototype. Keep this list current when something new bites.

- A scroll view inside an `@expo/ui` bottom sheet must not set `nestedScrollEnabled` on Android: a quick flick hands its leftover speed to the Material sheet, which closes.
- On Android, `FieldGroup` styles only a direct `ListItem` child as a full row. Settings switches and pickers are therefore `ListItem`s there: a switch in the trailing slot with the row `toggleable`, and a picker's current choice as supporting text with its menu opening under it.
- iOS cannot present a sheet while another sheet or a menu is still going away. The next one waits about 400 ms.
- Date wheels tell their parent the picked row only once they are still. Reporting rows mid-fling makes the parent's answer arrive late and pull the wheel back.
- Count days in calendar days, not 24-hour steps, or "Today" and "Tomorrow" go wrong on the two clock-change days.
- Use Legend List for every long list, never FlashList, with one shared swipe row whose gestures never clash with scrolling.
- A tap Maestro reports done that changes nothing is often a development warning's toast over the bottom of the screen. Fix the warning, and run flows with `EXPO_PUBLIC_E2E=1` (see [Running the app](../getting-started/mobile.md)).
- After a long-press, `waitForAnimationToEnd` before tapping what it opened, as iOS ignores taps while a modal is still coming in.
- Scroll to something in a room with `scrollUntilVisible` and `centerElement: true`. An element at the top edge can sit under the pinned bar, where a tap lands on the bar instead.
- A flow can rely on the seeded data as it is, since `npm run e2e` reseeds before each flow.
- Release builds embed their JavaScript, so a change needs a new build, not a Metro reload. A release APK for every processor is about 90 MB; one for arm64 alone is about 30 MB.
- Hermes, the app's JavaScript engine, lacks some newer array methods: `toSorted`, `toReversed`, `toSpliced`, `with`, `findLast` and `findLastIndex`. ESLint refuses them in `apps/mobile` and `packages/`, which the app runs. Copy the array and sort the copy instead. Hermes also has no `Symbol.asyncIterator`, so read PowerSync's iterators with `next()` rather than `for await`.
- Use one copy of React across the repository. React Native refuses to run when `react` and its own renderer differ even by a patch version, so the root `package.json` pins `react` and `react-dom` to the version the Expo SDK ships, with `overrides`. Move them with the SDK.
