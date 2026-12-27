---
"@nitro-webview/react-native": minor
---

Removed the exports that the documentation marked as internal: the page bridge script helpers, `createLoadStartDispatcher`, `createLoadDispatcher`, `createLoadEndDispatcher`, `sourceToCommand`, `normalizeHtmlSource`, and their types, and the `BlobDownloadRequest` and `BlobDownloadResult` types. The component did not need them, and its behavior is unchanged. The migration guide lists what to use instead. This also applies to `@nitro-webview/nitro-ui`.
