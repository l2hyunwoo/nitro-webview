---
"@nitro-webview/react-native": patch
---

On Android, `target="_blank"` links and `window.open()` now open in the same view when `onOpenWindow` is not set, as documented. Before, nothing opened. `onShouldStartLoadWithRequest` runs once for these URLs, and `false` blocks them. This also applies to `@nitro-webview/nitro-ui`.
