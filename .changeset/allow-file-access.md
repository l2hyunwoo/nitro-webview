---
"nitro-webview": minor
---

Add the `allowFileAccess` prop for Android. Set it to `false` to stop a WebView from opening `file://` URLs. The default stays `true`. App assets (`file:///android_asset/`), file inputs, and downloads work either way. iOS ignores the prop.
