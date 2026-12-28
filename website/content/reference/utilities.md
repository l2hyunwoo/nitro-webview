# Utilities

Besides the component, the package exports some helpers. Most apps need only `NitroWebView` and the navigation helpers. Some helpers below are internal and can change in any version, so do not use them in your app. [Stability](./stability.md) lists them.

## Callbacks and navigation

| Export | Purpose |
| --- | --- |
| `callback` | Deprecated. Returns its argument; pass the function itself. Not in `@nitro-webview/nitro-ui` |
| `DEFAULT_ORIGIN_WHITELIST` | Frozen HTTP/HTTPS patterns: `['http://*', 'https://*']` |
| `originMatches(url, patterns)` | Match an absolute URL's origin with case-insensitive `*` patterns |
| `createOriginWhitelistGuard(patterns, handler?)` | Allow only a matching origin, then apply the optional handler |
| `wrapWithOriginWhitelist(handler, patterns?)` | Wrap a handler with the same origin policy |

The helper accepts `*`, not regular expressions. An empty pattern list blocks all. Invalid URLs do not match. The helper removes the default port and the path from the URL, but compares each pattern as written. A pattern such as `https://app.example.com:443` or `https://app.example.com/` matches no URL. These patterns differ from the **exact-origin** message/media lists.

## Source conversion

`isHtmlSource` and `isUriSource` tell you which kind of `source` you have. `sourceToCommand` turns a `source` into a `NativeViewCommand`, which is a `LoadUrlCommand` or a `LoadHtmlCommand`. `normalizeHtmlSource` does this only for HTML, and returns `null` for a URL.

You do not need these helpers to show a page: pass `source` to the component. They load nothing, and they do not let you skip the native checks of the source and headers.

## Event dispatchers

In an app, use the event props of the component instead of these low-level helpers. `createLoadStartDispatcher`, `createLoadDispatcher`, and `createLoadEndDispatcher` convert native payloads and call your handler once for each `navigationId`. The load-end payload also has a `LoadEndOutcome`.

## Bridge scripts

These helpers build the scripts that carry messages between the page and the app. `BRIDGE_NAME` and `ANDROID_NATIVE_BRIDGE_NAME` are the names of the two ends. `buildBridgeScript` and `buildPostMessageScript` build a script, and `encodeJsStringLiteral` escapes a string for one. `evaluateBridgeScript` runs a script in a sandbox that you pass, mainly for tests outside a WebView.

The scripts do not receive messages in your app, and they do not prove who sent a message. Never allow a privileged action based only on JSON from the page. [Check the sender](../guides/messaging.md) first.

`BlobDownloadRequest`, `BlobDownloadResult`, and the sandbox types are only types. You cannot start a download with them. The component reads [blob downloads](../guides/downloads.md#blob-downloads) itself.

[Types](./types.md) lists every type that you can import from the package. Anything that the package root does not export is not public.
