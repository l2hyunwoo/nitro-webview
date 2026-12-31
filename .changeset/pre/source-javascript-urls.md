---
"@nitro-webview/react-native": patch
---

`source.uri` no longer accepts `javascript:` URLs. The WebView keeps its page and calls `onError`. Before, the URL ran as a script in the current page. To run a script from the app, use `injectJavaScript` or `evaluateJavaScript`. This also applies to `@nitro-webview/nitro-ui`.
