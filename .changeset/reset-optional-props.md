---
"nitro-webview": patch
---

Fix an error when an optional prop such as `userAgent` or `scrollEnabled` changes to `undefined` or is no longer passed. The prop now returns to its default. On iOS, settings that apply only before the first load still need a new `key`.
