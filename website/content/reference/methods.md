# Methods

Call these methods on the [object from `hybridRef`](../start/quick-start.md#capture-the-hybrid-ref), whose type is `NitroWebViewType`. Since 0.2.2, you can pass a plain function to `hybridRef`. Version 0.2.1 needs `hybridRef={callback(handler)}`, which still works.

| Method | Return | Behavior |
| --- | --- | --- |
| `goBack()` | `void` | Go back in history. |
| `goForward()` | `void` | Go forward in history. |
| `reload()` | `void` | Reload the current page. For inline HTML, iOS can request the page over the network only if you set `baseUrl` to an HTTP or HTTPS URL. Android displays the inline HTML again. |
| `stopLoading()` | `void` | Stop loading; iOS also cancels pending navigation decisions and a source waiting for shared-cookie import. |
| `evaluateJavaScript(code: string)` | `Promise<string>` | Run code and get the result as JSON text. Parse it once. If the code fails, or the result cannot become JSON, iOS rejects. If the code fails on Android, you get `"null"`, the same as a null result. |
| `injectJavaScript(code: string)` | `void` | Run code without a result. You cannot tell when it finishes or whether it succeeds. |
| `postMessage(data: string)` | `void` | Send a message to the page once. The page receives it on `window` on iOS and on `document` on Android. |
| `getCookies(url: string)` | `Promise<Cookie[]>` | Read the cookies for a full HTTP(S) URL. Android returns only names and values. iOS reads the store that this WebView uses. |
| `setCookie(url: string, cookie: Cookie)` | `Promise<void>` | Save a cookie in the store that this WebView uses. `expires` is in milliseconds. |
| `clearCookies()` | `Promise<void>` | Delete every cookie in the store, for all sites. Other WebViews that share the store lose their cookies too. |
| `clearCache()` | `Promise<void>` | Delete only cached files. Cookies, DOM storage, and history stay. Other WebViews that share the cache are affected too: all of them on Android, and those on the same store on iOS. |
| `clearHistory()` | `Promise<void>` | On Android, delete the history except the current page. No effect on iOS. |
| `requestFocus()` | `Promise<void>` | Request focus for the WebView. The Promise can resolve even if neither the WebView nor an input field on the page receives focus. |

## Lifecycle and failures

On Android, the process that shows the page (the renderer) can die. After that, `void` methods on the old object do nothing, and methods that return a Promise reject with `NitroWebViewState`. To try again, mount the WebView again and use the new object. Cookie and cache work that already started can still finish.

On iOS, cookie and cache methods reject after the WebView unmounts. They do not use the default store instead.

For more, see [JavaScript](../guides/javascript.md), [cookies and sessions](../guides/cookies.md), and [troubleshooting](../guides/troubleshooting.md).
