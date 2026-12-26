---
"@nitro-webview/react-native": patch
---

On iOS, `onShouldStartLoadWithRequest` now runs once for a `target="_blank"` link when `onOpenWindow` is not set. Before, it ran twice when it allowed the link. This also applies to `@nitro-webview/nitro-ui`.
