---
"@nitro-webview/react-native": patch
---

Removing the `onShouldStartLoadWithRequest` handler now cancels navigations that still wait for its answer, on iOS and Android. Before, a late `true` could still open them. This also applies to `@nitro-webview/nitro-ui`.
