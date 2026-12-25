---
"@nitro-webview/react-native": patch
---

On iOS, move the download, HTTP error, cache, cookie, and navigation request rules out of the engine so that unit tests run them directly. Behavior does not change. This also applies to `@nitro-webview/nitro-ui`.
