# nitro-webview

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
