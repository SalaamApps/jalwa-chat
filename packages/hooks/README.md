# @jalwa/hooks

React hooks that keep the shared queries in `@jalwa/client` live, for the web client and the Expo app. Each reads the device database from PowerSync's context, so wrap the app in `PowerSyncContext`.

Import a hook by its path, such as `@jalwa/hooks/useRoomList`.
