# nitro-webview

## 0.3.3

### Patch Changes

- 3a3ad6a: On Android, `setCookie` now rejects a cookie whose name, value, domain, or path contains `;` or a control character. Before, text after `;` could set another attribute, such as the domain.
- 3a3ad6a: **After you update, store your `httpOnly` cookies again with `setCookie`.** Cookies that an older version stored on iOS stay readable by JavaScript in the page until then. A page that already read the old value can keep it. For the default iOS store with sharing off, await `setCookie` and then remount with a new `key`. With `sharedCookiesEnabled`, each mount imports app cookies before the first load and can overwrite a replacement. Each `incognito` mount has a fresh store. In either case, mount a new view with `{ html: '<html></html>' }` as its `source`, wait for the placeholder's `onLoad`, then await `setCookie` on that view before switching its `source` to the authenticated URL without changing the key. On iOS, `setCookie` now stores `httpOnly: true`. Before, the flag was dropped. `setCookie` rejects an `httpOnly` cookie that iOS cannot store as given, for example when the name or value contains `;`. iOS can still shorten a far `expires` date. To replace an `httpOnly` cookie on iOS, pass `httpOnly: true` again; without it, `setCookie` now fails.
- 3a3ad6a: `source.uri` no longer accepts `javascript:` URLs. The WebView keeps its page and calls `onError`. Before, the URL ran as a script in the current page. To run a script from the app, use `injectJavaScript` or `evaluateJavaScript`.

## 0.3.2

### Patch Changes

- 2fdadc0: On Android, `reload()` on an HTML `source` now emits `onLoadStart`, `onLoad`, and `onLoadEnd` and runs `injectedJavaScript` on old System WebViews. WebView 53 and 58 reload such a page without a start callback, and the library ignored the load.
- 5e6bc07: On Android System WebViews without `DOCUMENT_START_SCRIPT`, `injectedJavaScriptBeforeContentLoaded` now runs once on every page, and `onNavigationStateChange` reports `history.pushState` and `history.replaceState`. On old versions such as WebView 53 and 58, neither worked.
- 0828e3c: Support React Native 0.89. The React Native peer range is now `>=0.88.0 <0.90.0`. Upgrade `react-native-nitro-modules` to 0.37.2 or later: the generated Android bindings now need it. On iOS, 0.x links through CocoaPods only: a new React Native 0.89 app uses Swift Package Manager by default, so create it with `--skip-spm` or run `npx react-native spm deinit` before `pod install`.

## 0.3.1

### Patch Changes

- 36bb1ce: On Android, when `source` changes while a page loads, the new page now emits `onLoadStart`, `onLoad`, and `onLoadEnd` once each, in this order. The interrupted page's events no longer use the new page's URL.
- 637d6ed: Parse navigation origins strictly in the origin whitelist helpers.

## 0.3.0

### Minor Changes

- 275e918: Upgrade the supported baseline to React Native 0.88 and Nitro Modules 0.37.1.

  This release changes the peer requirements to React Native `~0.88.0`, React `^19.3.0`, and `react-native-nitro-modules` `^0.37.1`. Upgrade these dependencies together before adopting this release.

  Regenerate the native bindings with Nitrogen 0.37.1, adapt the public ref types to React Native 0.88, and allow Android apps that use AGP 9 built-in Kotlin to build the library.

### Patch Changes

- 11fca12: Android: tidy the WebView host wrapper and resolve the fullscreen video Activity through the same lookup as file choosers and permission prompts. No behavior change.
- b5c3d0e: Move the native WebView logic into a host-neutral `WebViewEngine` on iOS and Android. The React Native view now forwards its props, events and methods to the engine. Behavior and the public API do not change.
