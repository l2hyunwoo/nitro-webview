# Utilities

The package root exports helpers alongside the component. Most apps only need `NitroWebView` and the navigation helpers. See [stability](./stability.md) for what can change.

## Callbacks and navigation

| Export | Purpose |
| --- | --- |
| `callback` | Deprecated. Returns its argument; pass the function itself. Not in `@nitro-webview/nitro-ui` |
| `DEFAULT_ORIGIN_WHITELIST` | Frozen HTTP/HTTPS patterns: `['http://*', 'https://*']` |
| `originMatches(url, patterns)` | Match an absolute URL's origin with case-insensitive `*` patterns |
| `createOriginWhitelistGuard(patterns, handler?)` | Allow only a matching origin, then apply the optional handler |
| `wrapWithOriginWhitelist(handler, patterns?)` | Wrap a handler with the same origin policy |

The helper accepts `*`, not regular expressions. An empty pattern list blocks all. Invalid URLs do not match. The helper removes the default port and the path from the URL, but compares each pattern as written. A pattern such as `https://app.example.com:443` or `https://app.example.com/` matches no URL. These patterns differ from the **exact-origin** message/media lists.

## Source checks

`isUriSource(source)` is `true` when `source` has a non-empty string `uri`. `isHtmlSource(source)` is `true` when it has a string `html`. They do not check headers, methods, or bodies; the native view does that when it loads.

See [types](./types.md) for all package-root type excerpts. Internal declarations that are not exported from `src/index.ts` are not public entry points.
