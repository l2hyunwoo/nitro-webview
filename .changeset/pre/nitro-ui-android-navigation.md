---
"@nitro-webview/react-native": patch
---

`@nitro-webview/nitro-ui`: on Android, `onShouldStartLoadWithRequest` and `createOriginWhitelistGuard` now block navigations. The WebView no longer stops the main thread for 250 ms per navigation. If the answer comes later, the WebView cancels the navigation and opens the URL again when the answer is `true`.
