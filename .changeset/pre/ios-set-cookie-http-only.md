---
"@nitro-webview/react-native": patch
---

**After you update, store your `httpOnly` cookies again with `setCookie`.** Cookies that an older version stored on iOS stay readable by JavaScript in the page until then. A page that already read the old value can keep it, so also open a new WebView, for example with a new `key`. On iOS, `setCookie` now stores `httpOnly: true`. Before, the flag was dropped. `setCookie` rejects an `httpOnly` cookie that iOS cannot store as given, for example when the name or value contains `;`. iOS can still shorten a far `expires` date. To replace an `httpOnly` cookie on iOS, pass `httpOnly: true` again; without it, `setCookie` now fails. This also applies to `@nitro-webview/nitro-ui`.
