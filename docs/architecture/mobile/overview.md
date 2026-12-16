---
title: Mobile app
sidebar_position: 20
---

# Mobile app

`apps/mobile` is an Expo app on the latest stable SDK, built with Expo Router. It reads and writes a database on the phone, which PowerSync keeps in step with the backend, so it works on a poor connection or none.

## Where things are

| Path              | What it holds                                                                                                    |
| ----------------- | ---------------------------------------------------------------------------------------------------------------- |
| `src/app/`        | Routes. Every file is a screen and every `_layout.tsx` a navigator. Signed-in screens live in the `(app)` group. |
| `src/api/`        | Calling the backend's HTTP routes. See [Signing in](sign-in.md).                                                 |
| `src/auth/`       | The session and signing in.                                                                                      |
| `src/sync/`       | The account's database on the phone and its sync. See [Data on the phone](data.md).                              |
| `src/shell/`      | The tabs, the tab header and the wide layout. See [Structure and navigation](navigation.md).                     |
| `src/workspace/`  | The workspace the app shows.                                                                                     |
| `src/start/`      | What comes before the app: a name, invites. See [Starting out](starting-out.md).                                 |
| `src/components/` | Components shared between screens.                                                                               |
| `src/theme/`      | Colours, through `useTheme`.                                                                                     |
| `assets/images/`  | The app icons and the splash image.                                                                              |
| `tests/`          | Vitest tests for the app's own logic.                                                                            |
| `.maestro/`       | Maestro flows that drive the app end to end.                                                                     |
| `modules/`        | The app's own native Expo modules, linked by Expo's autolinking, such as `secondary-click` for right-clicks.     |
| `app.json`        | The app's name, ids, icons and native config. `ios/` and `android/` come from it.                                |

Code that the web app could use too does not live here. Queries and writes go in `@jalwa/client` and their hooks in `@jalwa/hooks`, so both apps read the same rows. See [Client packages](../client-packages.md).

## The design it follows

The look and behaviour were chosen in a throwaway prototype, where each feature had several variations side by side. One was chosen for each. The app has only the chosen one, and the prototype isn't in this repository.

Some choices that shape every screen:

- **Platform first.** Native tabs, native sheets, SF Symbols on iPhone and Material Symbols on Android, and settings drawn with `@expo/ui` as SwiftUI and Jetpack Compose. The app should feel like it belongs on each phone, not like one design on both.
- **No emojis in the app's own words.** Icons and plain words instead, such as "Task:" and "Voice note · 0:12". Emojis appear only where people write them.
- **Light and dark follow the phone,** with indigo as the accent. There is no in-app appearance setting.
- **Wide screens get a sidebar.** On a tablet, an unfolded foldable or a phone on its side, the list stays on the left and the open room fills the right.

## Theme

`useTheme()` in `src/theme/useTheme.ts` returns the colours for the phone's current scheme. Screens take every colour from it rather than writing hex values, so light and dark both work.

## Icons

`<Icon name='send' />` from `src/components/Icon.tsx` draws an SF Symbol on iPhone and a Material Symbol on Android, through `expo-symbols`. Each name maps to one of each in `NATIVE_ICONS`; to use a new icon, add its pair there. The names follow Ionicons only because the prototype used them, so its screens copy over unchanged. An SF Symbol ending in `.fill` gets the filled Material font on Android, so a state such as saved or selected shows on both. The root layout loads both Material fonts at start-up, since `SymbolView` loads only the one an icon starts with.

## Sheets

`<Sheet visible onClose>` from `src/components/Sheet.tsx` is the platform's own bottom sheet, from `@expo/ui`: SwiftUI on iPhone and Material 3 on Android, as tall as its content. `SheetAction` is one tappable row of icon and label, for sheets that list actions. To open a sheet straight after another closes, call `afterSheetCloses(open)`: iOS refuses to present one while the last is still going away.

## Identity

The app is `com.jalwachat.ios` on iPhone, which the backend's `APNS_BUNDLE_ID` must match for pushes, and `com.jalwachat.android` on Android, the backend's `ANDROID_PACKAGE`. Its icons follow the system on iOS 18 and later: a light icon, a dark one with a transparent background, and a tinted one. Android gets an adaptive icon with a themed monochrome layer. The splash screen is the white mark on violet `#5636A8` in both light and dark, so it never flashes white.
