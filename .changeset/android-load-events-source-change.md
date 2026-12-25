---
"nitro-webview": patch
---

On Android, when `source` changes while a page loads, the new page now emits `onLoadStart`, `onLoad`, and `onLoadEnd` once each, in this order. The interrupted page's events no longer use the new page's URL.
