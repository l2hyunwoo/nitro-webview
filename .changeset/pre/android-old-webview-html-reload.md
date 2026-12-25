---
"@nitro-webview/react-native": patch
---

On Android, `reload()` on an HTML `source` now emits `onLoadStart`, `onLoad`, and `onLoadEnd` and runs `injectedJavaScript` on old System WebViews. WebView 53 and 58 reload such a page without a start callback, and the library ignored the load. This also applies to `@nitro-webview/nitro-ui`.
