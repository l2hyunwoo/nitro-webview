---
"nitro-webview": minor
---

**Check your navigation handler before you upgrade.** `onShouldStartLoadWithRequest` now opens the page only when the final value is `true`, on iOS and Android. The final value is what the handler returns, or what its Promise resolves to.

These navigations were allowed before and are now blocked:

- The handler returns a value that is not a boolean, such as `undefined` from a handler without a `return`.
- The handler throws or returns a rejected Promise. This includes a handler passed to `createOriginWhitelistGuard` or `wrapWithOriginWhitelist`.
- On Android, calling the handler from native code throws an error.

**On iOS, the handler also decides the first `source` load.** If it blocks that load, the view stays empty and `onLoadStart`, `onLoad`, `onLoadEnd`, and `onError` do not run, so a loading indicator that waits for `onLoadEnd` stays. On Android, the `source` load does not go through the handler.

If pages or links stop opening, return `true` on every path that should open the page. To open the page after an error, catch the error and return `true`. In a development build, a console warning gives the reason when the handler throws, rejects, or gives a value that is not a boolean. The URL in the warning has no credentials, query, or fragment. Without a handler, every navigation is still allowed. On Android, a navigation without an answer within about 250 ms is still allowed.
