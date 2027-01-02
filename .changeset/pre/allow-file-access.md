---
"@nitro-webview/react-native": minor
---

Add the `allowFileAccess` prop for Android and turn file access off by default. WebViews no longer open `file://` URLs unless you set `allowFileAccess` to `true`. App assets (`file:///android_asset/`), file inputs, and downloads work without it. iOS ignores the prop. This also applies to `@nitro-webview/nitro-ui`.
