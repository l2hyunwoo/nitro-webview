---
"@nitro-webview/react-native": patch
---

On Android System WebViews without `DOCUMENT_START_SCRIPT`, `injectedJavaScriptBeforeContentLoaded` now runs once on every page, and `onNavigationStateChange` reports `history.pushState` and `history.replaceState`. On old versions such as WebView 53 and 58, neither worked. This also applies to `@nitro-webview/nitro-ui`.
