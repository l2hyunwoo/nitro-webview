---
"@nitro-webview/react-native": patch
---

On Android, a navigation that `onShouldStartLoadWithRequest` allows late now opens only while the page that asked is still active, and it starts from that page. This also applies to `@nitro-webview/nitro-ui`.
