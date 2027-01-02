# @nitro-webview/react-native

## 1.0.0-next.6

### Minor Changes

- 02be6aa: Add the `allowFileAccess` prop for Android and turn file access off by default. WebViews no longer open `file://` URLs unless you set `allowFileAccess` to `true`. App assets (`file:///android_asset/`), file inputs, and downloads work without it. iOS ignores the prop. This also applies to `@nitro-webview/nitro-ui`.

### Patch Changes

- d27fa7b: The React Native and NitroUI packages now share the native code that passes props, events and commands to the WebView. The JavaScript API and the behavior do not change. This also applies to `@nitro-webview/nitro-ui`.
- 04bd6d0: The device tests in this repository no longer fail when DNS is slow or Android takes long to write a crash dump. The package code did not change.
- 2e6e460: Moved the Android cookie code to its own file. The API and the behavior do not change. This also applies to `@nitro-webview/nitro-ui`.

## 1.0.0-next.5

### Minor Changes

- 802f54b: Add `npx -p @nitro-webview/react-native nitro-webview check`, which lists `onMessage` handlers that do not check the sender, and a skill for coding agents.
- dccd037: `onShouldStartLoadWithRequest` now blocks the navigation when the handler throws or returns a rejected Promise, on iOS and Android. On Android, it also blocks the navigation when the handler cannot be called. Before, these navigations were allowed. This includes a handler passed to `createOriginWhitelistGuard` or `wrapWithOriginWhitelist`. To keep the old behavior, catch the error and return `true`. This also applies to `@nitro-webview/nitro-ui`.
- dccd037: `onShouldStartLoadWithRequest` now opens the page only when the final value is `true`, on iOS and Android. The final value is what the handler returns, or what its Promise resolves to. Any other value, such as `undefined` from a handler without a `return`, blocks the navigation. Before, a value that was not a boolean allowed it. Return `true` on every path that should open the page. This also applies to `@nitro-webview/nitro-ui`.
- 9ba50fb: Removed the exports that the documentation marked as internal: the page bridge script helpers, `createLoadStartDispatcher`, `createLoadDispatcher`, `createLoadEndDispatcher`, `sourceToCommand`, `normalizeHtmlSource`, and their types, and the `BlobDownloadRequest` and `BlobDownloadResult` types. The component did not need them, and its behavior is unchanged. The migration guide lists what to use instead. This also applies to `@nitro-webview/nitro-ui`.

### Patch Changes

- ce281f5: The default Android `minSdkVersion` of the library is now 24 instead of 23. React Native already requires 24, so apps do not need to change anything.
- On Android, a navigation that `onShouldStartLoadWithRequest` allows late now opens only while the page that asked is still active, and it starts from that page. This also applies to `@nitro-webview/nitro-ui`.
- On Android, `setCookie` now rejects a cookie whose name, value, domain, or path contains `;` or a control character. Before, text after `;` could set another attribute, such as the domain. This also applies to `@nitro-webview/nitro-ui`.
- On iOS, `onShouldStartLoadWithRequest` now runs once for a `target="_blank"` link when `onOpenWindow` is not set. Before, it ran twice when it allowed the link. This also applies to `@nitro-webview/nitro-ui`.
- 31f3f7a: iOS now rejects an `allowedMessageOrigins` entry whose host has non-ASCII characters and whose port is empty or too large, such as `https://bücher.example:99999999999999999999`. Before, the entry was read as `https://bücher.example` without a port. As with any other invalid entry, `onError` reports it and no message is delivered. This also applies to `@nitro-webview/nitro-ui`.
- **After you update, store your `httpOnly` cookies again with `setCookie`.** Cookies that an older version stored on iOS stay readable by JavaScript in the page until then. A page that already read the old value can keep it, so also open a new WebView, for example with a new `key`. On iOS, `setCookie` now stores `httpOnly: true`. Before, the flag was dropped. `setCookie` rejects an `httpOnly` cookie that iOS cannot store as given, for example when the name or value contains `;`. iOS can still shorten a far `expires` date. To replace an `httpOnly` cookie on iOS, pass `httpOnly: true` again; without it, `setCookie` now fails. This also applies to `@nitro-webview/nitro-ui`.
- 5ee5553: The device tests in this repository now use only the simulator or device that you name. The package code did not change.
- 21cf03b: Removed native code that nothing calls. The JavaScript API and the behavior do not change. In Kotlin, `HybridNitroWebView.bindHostActivity`, `HybridNitroWebView.handleFileChooserActivityResult`, `WebViewEngine.bindHostActivity`, `NitroWebChromeClient.hostActivity` and the `NitroWebChromeClient(context, hostActivity)` constructor are gone. This also applies to `@nitro-webview/nitro-ui`.
- Removing the `onShouldStartLoadWithRequest` handler now cancels navigations that still wait for its answer, on iOS and Android. Before, a late `true` could still open them. This also applies to `@nitro-webview/nitro-ui`.
- `source.uri` no longer accepts `javascript:` URLs. The WebView keeps its page and calls `onError`. Before, the URL ran as a script in the current page. To run a script from the app, use `injectJavaScript` or `evaluateJavaScript`. This also applies to `@nitro-webview/nitro-ui`.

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
