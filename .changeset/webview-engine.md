---
'nitro-webview': patch
---

Move the native WebView logic into a host-neutral `WebViewEngine` on iOS and Android. The React Native view now forwards its props, events and methods to the engine. Behavior and the public API do not change.
