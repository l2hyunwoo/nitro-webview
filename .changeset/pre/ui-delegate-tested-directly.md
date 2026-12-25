---
"@nitro-webview/react-native": patch
---

On iOS, move the UI delegate out of the engine so that unit tests run the library's own page dialog and new-window code. Behavior does not change. This also applies to `@nitro-webview/nitro-ui`.
