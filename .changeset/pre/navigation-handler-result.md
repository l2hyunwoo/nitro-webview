---
"@nitro-webview/react-native": minor
---

`onShouldStartLoadWithRequest` now opens the page only when the final value is `true`, on iOS and Android. The final value is what the handler returns, or what its Promise resolves to. Any other value, such as `undefined` from a handler without a `return`, blocks the navigation. Before, a value that was not a boolean allowed it. Return `true` on every path that should open the page. This also applies to `@nitro-webview/nitro-ui`.
