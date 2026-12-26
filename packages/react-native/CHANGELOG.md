# @nitro-webview/react-native

## 1.0.0-next.5

### Patch Changes

- ce281f5: The default Android `minSdkVersion` of the library is now 24 instead of 23. React Native already requires 24, so apps do not need to change anything.

## 1.0.0-next.4

### Patch Changes

- 94a0200: On Android, `reload()` on an HTML `source` now emits `onLoadStart`, `onLoad`, and `onLoadEnd` and runs `injectedJavaScript` on old System WebViews. WebView 53 and 58 reload such a page without a start callback, and the library ignored the load. This also applies to `@nitro-webview/nitro-ui`.
- a5d0f3a: On Android System WebViews without `DOCUMENT_START_SCRIPT`, `injectedJavaScriptBeforeContentLoaded` now runs once on every page, and `onNavigationStateChange` reports `history.pushState` and `history.replaceState`. On old versions such as WebView 53 and 58, neither worked. This also applies to `@nitro-webview/nitro-ui`.
- 698ff03: Support React Native 0.89 and NitroUI 0.8. `@nitro-webview/react-native` now requires `react-native-nitro-modules` and `nitro-core` `1.0.0-nightly.145.g8bde43445887`; upgrade both together with this package. On Android, React Native 0.89 apps need a temporary Gradle setting, which the installation guide describes. `@nitro-webview/nitro-ui` stays on Nitro `1.0.0-alpha.nightly.137.gd4793c40b8b8`, the version that NitroUI pins, and accepts NitroUI `>=0.3.0 <0.9.0`.

## 1.0.0-next.3

### Minor Changes

- 8c49932: On Android, `onShouldStartLoadWithRequest` now also blocks a navigation when the answer comes late. Before, a handler that waited for `setTimeout`, `fetch`, or native code always allowed the navigation after 250 ms, even when it returned `false`. Now the WebView cancels the navigation first and opens the URL again when the answer is `true`. A Promise that never settles keeps the page closed. A late answer for an iframe request blocks it. A `boolean` and an already settled Promise work as before.

### Patch Changes

- a12dd40: `@nitro-webview/nitro-ui`: on Android, `onShouldStartLoadWithRequest` and `createOriginWhitelistGuard` now block navigations. The WebView no longer stops the main thread for 250 ms per navigation. If the answer comes later, the WebView cancels the navigation and opens the URL again when the answer is `true`.
- 25a7ade: Parse navigation origins strictly in the origin whitelist helpers.
- a7a53ee: On iOS, move the UI delegate out of the engine so that unit tests run the library's own page dialog and new-window code. Behavior does not change. This also applies to `@nitro-webview/nitro-ui`.

## 1.0.0-next.2

### Patch Changes

- afc5686: On Android, when `source` changes while a page loads, the new page now emits `onLoadStart`, `onLoad`, and `onLoadEnd` once each, in this order. The interrupted page's events no longer use the new page's URL. This also applies to `@nitro-webview/nitro-ui`.
- 04feb8f: On iOS, move the download, HTTP error, cache, cookie, and navigation request rules out of the engine so that unit tests run them directly. Behavior does not change. This also applies to `@nitro-webview/nitro-ui`.
- 2eaaf09: `@nitro-webview/nitro-ui`: on Android, a file input now offers to take a photo. The package adds its `FileProvider` and capture queries to the NitroUI runtime library, so the app merges them without extra setup.
- bb66570: Remove unused internal code, including the old Android message handler classes (`NitroWebViewMessageHandler`, `AndroidWebViewMessageSource`, and their helper types). They were undocumented and the library did not use them. This also applies to `@nitro-webview/nitro-ui`.

## 1.0.0-next.1

### Minor Changes

- 9aac1d4: Publish the 1.x React Native package `@nitro-webview/react-native` under the `next` dist-tag. It runs on Nitro Modules 1.0 and keeps the `nitro-webview` 0.x public API. `callback()` is now deprecated and returns its argument: pass event handlers directly.

### Patch Changes

- 10fff10: Add `@nitro-webview/nitro-ui`, the NitroUI host package, released with the same 1.x version under the `next` dist-tag. On Android, fullscreen video now uses the current Activity, and the destroyed-WebView warning reads the app's debuggable flag instead of the library `BuildConfig`.

Entries before 2.0.0 are for the 1.x package, `nitro-webview`.
