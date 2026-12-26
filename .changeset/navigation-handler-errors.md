---
"@nitro-webview/react-native": minor
---

`onShouldStartLoadWithRequest` now blocks the navigation when the handler throws or returns a rejected Promise, on iOS and Android. Before, the navigation was allowed. This includes a handler passed to `createOriginWhitelistGuard` or `wrapWithOriginWhitelist`. To keep the old behavior, catch the error and return `true`. This also applies to `@nitro-webview/nitro-ui`.
