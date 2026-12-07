---
title: Releases
sidebar_position: 5
---

# Releases

The backend and the app have version numbers of their own, as each ships on its own schedule. A version is a git tag, and pushing one makes a GitHub release.

| Tag              | Covers                                                  | Its release notes list commits that changed    |
| ---------------- | ------------------------------------------------------- | ---------------------------------------------- |
| `backend-v1.2.0` | The backend and PowerSync, which always deploy together | `apps/backend`, `packages/shared`, `powersync` |
| `mobile-v1.2.0`  | The app, as built for the stores                        | `apps/mobile`, `packages`                      |

PowerSync has no version of its own, as its sync config reads the tables the backend's migrations make, and each backend deploy is followed by PowerSync's, so the two only work as a pair.

## Version numbers

- **Major**, such as `2.0.0`, when someone running their own server must do something before or after updating, which the release notes say.
- **Minor**, such as `1.3.0`, for something new.
- **Patch**, such as `1.2.1`, for fixes only.

The app's version is `version` in `apps/mobile/app.json`, which the stores show. Raise it before a store build, and tag the commit the build was made from. Over-the-air updates keep the version they were published on, as people see it with the update beside it. The backend has no version in its code; the tag is its version.

A new app version needs no newer backend than the one out when it was tagged, so the newest backend always works with the newest app. Older apps keep working with newer backends, as people update late.

## Tagging

From `main`, once its checks have passed:

```sh
git tag backend-v1.2.0
git push origin backend-v1.2.0
```

The **Release** workflow makes the release, with each commit subject since the last tag of that kind as a line. Edit the notes on GitHub afterwards to add anything someone running their own server must do. The first tag of each kind says only that it is the first release.
