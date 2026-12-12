---
title: Links and the sign-in slip QR
sidebar_position: 42
---

# Links and the sign-in slip QR

Four kinds of link open the app: a managed account's sign-in slip, an invite, a message, and a test version of the app. Their paths are in `APP_LINK_PATHS` (`packages/shared/src/appLinks.ts`), which the backend and the app share.

| Link        | Path                           | Opens                                                                                 |
| ----------- | ------------------------------ | ------------------------------------------------------------------------------------- |
| Slip        | `add-account#o=…&u=…&p=…`      | The username and password sign-in form, filled in, to check and sign in               |
| Invite      | `invite`                       | The app, where the invite waits once signed in with its address                       |
| Message     | `message/<roomId>/<messageId>` | The room at the message                                                               |
| Test update | `test-update/<channel>`        | The offer to switch to a channel's updates, as in [Updates](updates.md#test-channels) |

## Two kinds of address

- **The app's own scheme**, `jalwa://add-account#…`, opens the app where it's installed, and nothing where it isn't. It needs no setup, so it is what a development build and a server of its own use.
- **Universal links** on the hosted service's address, such as `https://go.jalwachat.com/add-account#…`, open the app where it's installed and a page saying to install it where it isn't. The app opens only the addresses it was built with, so these work for the hosted service, not a server of its own.

The address comes from `EXPO_PUBLIC_LINK_URL` in the app (`src/links.ts`), `LINK_URL` on the backend, and `VITE_LINK_URL` in the web test client; each falls back to `jalwa://`. When `EXPO_PUBLIC_LINK_URL` is an `https` address, `app.config.js` adds its host as an associated domain on iPhone and a verified App Link on Android.

The backend (`src/http/routes/appLinks.ts`) serves what lets its address open the app: `/.well-known/apple-app-site-association` from `APNS_TEAM_ID` and `APNS_BUNDLE_ID`, and `/.well-known/assetlinks.json` from `ANDROID_PACKAGE` and `ANDROID_CERT_SHA256`, which also shares passwords saved for the address with the app, each a 404 when unset; and a short page at each path for a link opened in a browser. The page is never cached or named as a referrer, and drops what's after the `#` from the address and the browser's history, as a slip's password sits there. Opened in a browser, the link may still be in the history of that device until then.

## The slip's QR

The QR on a slip holds the slip's link (`slipLinkOf`), with the organisation, username and password after `#`, which browsers never send to a server, so they stay out of logs if it opens in a browser. It is as secret as the printed password, no more. `qrModulesOf` turns it into squares with `qrcode-generator`, at medium error correction so a creased slip still scans; the app draws them as views (`QrCode`) and the web as an SVG.

- The app's slip sheet (`SlipSheet`), after Make an account or Reset password, shows it under the details; Share or print adds the link to the text.
- The web shows it on the slip in People and on each slip an import makes.

Scanned with the phone's camera, the link opens the app. `+native-intent.tsx` asks `linkTargetOf` (`src/links.ts`, tested in `tests/links.test.ts`) where a link goes. A slip is read only from the app's scheme or the service's own address, so another site's link can't fill in someone else's details; `+native-intent.tsx` holds it (`heldSlip.ts`) and opens `/add-account`; signed out, that route is guarded, so the sign-in screen shows instead. Either way `SignIn` opens the slip's form filled in, saying to check the details, then sign in. The slip stays held until it's used, set aside with Cancel or by switching to email, or a second after the last form showing it goes, by a swipe or otherwise; the second covers the screen mounting more than once as it opens. So its password never fills a later sign-in. The form's **Scan the QR on your slip** opens the camera (`SlipScanner`, `expo-camera`'s barcode scanning) and fills the form the same way, from the same trusted addresses; a QR that isn't a slip says so. Each time it opens, the same slip can be scanned again.

## Message links

**Copy link**, among a message's actions in a room (not in a thread, which can be private), copies `messageLinkOf(LINK_URL, …)`. Opened, `+native-intent.tsx` turns it into `/room/<roomId>?messageId=…`, which opens the room at the message, as a tapped push does. Someone who isn't in the room sees that it isn't on their phone. A link opens in the account open now; signed out, it's lost once signed in, so it needs opening again.

## Invite links

With `LINK_URL` set, an invite's email ends with a link to `invite`, which opens the app. The invite itself is found by signing in with the address it was sent to, as before.

## Testing it

`packages/shared/tests/appLinks.test.ts` and `signInSlips.test.ts` cover the links and the QR; `apps/backend/tests/e2e/appLinks.test.ts` the association files and pages. `.maestro/slip-link.yaml` opens a slip link on a fresh install and signs in with it. Universal links themselves need the hosted service's address, a signed build and a real phone.
