---
"@nitro-webview/react-native": minor
---

On Android, `onShouldStartLoadWithRequest` now also blocks a navigation when the answer comes late. Before, a handler that waited for `setTimeout`, `fetch`, or native code always allowed the navigation after 250 ms, even when it returned `false`. Now the WebView cancels the navigation first and opens the URL again when the answer is `true`. A Promise that never settles keeps the page closed. A late answer for an iframe request blocks it. A `boolean` and an already settled Promise work as before.
