---
"nitro-webview": minor
---

**Check your navigation handler before you upgrade.** `onShouldStartLoadWithRequest` now opens the page only when the final value is `true`, on iOS and Android. The final value is what the handler returns, or what its Promise resolves to.

These navigations were allowed before and are now blocked:

- The handler returns a value that is not a boolean, such as `undefined` from a handler without a `return`.
- The handler throws or returns a rejected Promise. This includes a handler passed to `createOriginWhitelistGuard` or `wrapWithOriginWhitelist`.
- On Android, the handler cannot be called.

If links stop opening, return `true` on every path that should open the page. To open the page after an error, catch the error and return `true`. Without a handler, every navigation is still allowed. On Android, a navigation without an answer within about 250 ms is still allowed.
