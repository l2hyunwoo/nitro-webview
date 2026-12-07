# @nitro-webview/react-native

## 1.0.0-next.2

### Patch Changes

- 2eaaf09: `@nitro-webview/nitro-ui`: on Android, a file input now offers to take a photo. The package adds its `FileProvider` and capture queries to the NitroUI runtime library, so the app merges them without extra setup.

## 1.0.0-next.1

### Minor Changes

- 9aac1d4: Publish the 1.x React Native package `@nitro-webview/react-native` under the `next` dist-tag. It runs on Nitro Modules 1.0 and keeps the `nitro-webview` 0.x public API. `callback()` is now deprecated and returns its argument: pass event handlers directly.

### Patch Changes

- 10fff10: Add `@nitro-webview/nitro-ui`, the NitroUI host package, released with the same 1.x version under the `next` dist-tag. On Android, fullscreen video now uses the current Activity, and the destroyed-WebView warning reads the app's debuggable flag instead of the library `BuildConfig`.

Entries before 2.0.0 are for the 1.x package, `nitro-webview`.
