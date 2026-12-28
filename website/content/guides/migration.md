# Migration

Nitro WebView shares familiar WebView concepts, but migration requires API and behavior changes.

## From react-native-webview

| Existing pattern | Nitro WebView |
| --- | --- |
| `WebView` import | Named `NitroWebView` export |
| Raw event functions | Plain functions since 0.2.2; `callback(handler)` on 0.2.1 |
| WebView methods on React `ref` | `hybridRef={handler}` since 0.2.2; `hybridRef={callback(handler)}` on 0.2.1 |
| `originWhitelist` prop | `createOriginWhitelistGuard` in the navigation callback |
| Synchronous interception assumptions | Public `boolean \| Promise<boolean>` with platform-specific timing |
| Page `ReactNativeWebView.postMessage` | Same string contract |

Only documented props are implemented. There is no automatic equivalent for every react-native-webview prop. Check [props](../reference/props.md) and [platform support](../reference/platforms.md).

## From 0.3.3 to 0.4.0 {#from-0-3-3-to-0-4-0}

**Check your `onShouldStartLoadWithRequest` handler before you upgrade.** A navigation now opens only when the handler's final value is `true`. The final value is what the handler returns, or what its Promise resolves to. Version 0.3.3 and earlier allowed these navigations, and 0.4.0 blocks them on both platforms:

- The handler returns a value that is not a boolean, such as `undefined` from a handler without a `return`.
- The handler throws or returns a rejected Promise. This includes a handler passed to `createOriginWhitelistGuard` or `wrapWithOriginWhitelist`.

Android also blocks a navigation when calling the handler from native code throws an error.

**On iOS, the handler also decides the first `source` load.** If it blocks that load, the view stays empty and `onLoadStart`, `onLoad`, `onLoadEnd`, and `onError` do not run. A loading indicator that waits for `onLoadEnd` stays on the screen. On Android, the `source` load does not go through the handler, so only later navigations are blocked.

Return `true` on every path that should open the page:

```tsx
// Before: other links opened because the handler returned undefined.
onShouldStartLoadWithRequest={(request) => {
  if (request.url.startsWith('https://ads.example.com')) return false
}}

// After
onShouldStartLoadWithRequest={(request) => {
  if (request.url.startsWith('https://ads.example.com')) return false
  return true
}}
```

To open the page after an error, catch the error and return `true`. In a development build, a console warning gives the reason when the handler throws, rejects, or gives a value that is not a boolean. The URL in the warning has no credentials, query, or fragment. Without a handler, every navigation is still allowed. The Android wait is unchanged: a navigation without an answer within about 250 ms is allowed.

## From 0.3.0 to 0.3.2 {#from-0-3-0-to-0-3-2}

Version 0.3.2 requires Nitro Modules `^0.37.2`. Upgrade `nitro-webview` and `react-native-nitro-modules` together, then rebuild both native apps. The React Native peer range is now `>=0.88.0 <0.90.0`, so you can stay on 0.88 or move to 0.89. React stays at `^19.3.0`.

On iOS, 0.x still links through CocoaPods only. New React Native 0.89 apps use Swift Package Manager by default. If your app uses it, [switch the app to CocoaPods](../start/installation.md#ios) first.

Props, methods, and TypeScript types are unchanged. These behaviors change:

- `originMatches`, `createOriginWhitelistGuard`, and `wrapWithOriginWhitelist` now read the origin strictly. In 0.3.0 and earlier, a crafted URL could pass the check although its origin was not in your list. See the [security advisory](https://github.com/l2hyunwoo/nitro-webview/security/advisories/GHSA-qx5m-h9qm-mhp9). Patterns for `http` and `https` origins need no change. For a custom scheme, the host is now part of the origin: write `myapp://*` instead of `myapp://` to allow every host. If you cannot upgrade Nitro Modules yet, use `nitro-webview@0.3.1`: it has this fix and the same peer ranges as 0.3.0.
- On Android, when `source` changes while a page loads, a new page that loads successfully emits `onLoadStart`, `onLoad`, and `onLoadEnd` once each, in this order. Events from the interrupted page no longer carry the new page's URL.
- On old Android System WebViews such as 53 and 58, `injectedJavaScriptBeforeContentLoaded` now runs once on every page, and `onNavigationStateChange` reports `history.pushState` and `history.replaceState`. The script can still [run after the page's own scripts](./javascript.md#run-on-every-navigation), and history calls made before the library's script runs are not reported. `reload()` on an HTML `source` also emits the load events and runs `injectedJavaScript` again.

If your app works around the missing Android events or scripts, check that the same work does not run twice. Keep a workaround that old WebViews need because the script can run late.

## From 0.2.2 to 0.3.0 {#from-0-2-2-to-0-3-0}

Version 0.3.0 changes the peer ranges to React Native `~0.88.0`, React `^19.3.0`, and Nitro Modules `^0.37.1`. Upgrade these dependencies together, then rebuild both native apps. If your app must stay on React Native 0.85, keep `nitro-webview@0.2.2`.

Props, methods, events, and their behavior are unchanged. In TypeScript, the normal React `ref` is now typed as React Native's `HostInstance`. Android apps that use the Kotlin support built into Android Gradle Plugin 9 can build the library.

## From 0.2.1 to 0.2.2 {#from-0-2-1-to-0-2-2}

Event props and `hybridRef` accept plain functions. Existing `callback(fn)` values remain supported, including asynchronous navigation handlers. Remove a handler by passing `undefined`. The component handles the native callback envelope; the native event payloads and navigation timing are unchanged. Normal React `ref` still exposes the host view, not WebView methods.

## From 0.2.0 to 0.2.1 {#from-0-2-0-to-0-2-1}

Rebuild both native apps after upgrading. Public method signatures and dependency ranges are unchanged.
Equal source values now preserve the loaded page. Source-header changes still load;
changing `defaultHeaders` alone does not navigate. Clearing message/navigation callbacks preserves the page.
Android before-content scripts run in the main frame and update once per prop batch.
Message-origin policies retain their checks while reusing compiled allowlists.

iOS passes messages as WebKit function arguments. Android escapes the delivery statement before JNI,
preserving embedded NUL and avoiding escaping on the UI thread. Native code also changed:
a Metro reload or OTA JavaScript update is insufficient.

## From 0.1.0 to 0.2.0 {#from-0-1-to-the-0-2-candidate}

These changes apply to `0.2.0`. Rebuild your native app with the matching JavaScript package and generated bindings.
Use the README from your installed package version when comparing published behavior.

### Dependencies and native architecture

Version 0.2.0 narrows previously unrestricted peers to React Native `~0.85.3`, React `19.2.3`, and Nitro Modules `^0.35.9`.
Consumers outside these ranges receive a peer dependency conflict. This policy follows the validation baseline; it does not establish that other React Native versions are incompatible.
Native views require the New Architecture. Nitro Modules / Nitrogen development pins remain `0.35.9`.
See the [support policy and verification limits](../start/installation.md#requirements).

### JavaScript evaluation returns JSON

`evaluateJavaScript()` still returns `Promise<string>`. Its successful result is now a JSON string on both platforms.
Use `JSON.parse()` once when you need the value:

```ts
const title = JSON.parse(await ref.evaluateJavaScript('document.title'))
```

A JavaScript string result includes JSON quotes. Objects and arrays use JSON syntax.
`null` and `undefined` return the string `'null'`.
Do not compare iOS results with the previous `String(describing:)` output or expect an empty string for a missing value.
Do not apply another `JSON.stringify()` to the returned string unless you need to encode that string itself.

The contract covers JSON-compatible values. Object key order and whitespace are not significant.
Native evaluation errors can reject the Promise. Android can report `'null'` for cases where it cannot distinguish an exception from a null result.

### Origin helpers apply both decisions

`wrapWithOriginWhitelist(handler, patterns)` now checks the origin and the handler result for every allowed event.
The default pattern constant and a copied array use the same policy.
A handler that returns `false` can now block a matching URL with the default patterns.
A handler that returns `true` cannot allow a URL outside those patterns.
Exceptions and Promise rejections reach the native navigation fallback.

These helpers check delivered navigation events. They do not filter all network requests, Android initial sources or POST requests, or message origins.
`onMessage.nativeEvent.url` identifies the top-level page. It does not authenticate the frame that sent a message.

### Renderer recovery requires an Android remount

On Android API 26 or later, renderer exit cleans up and destroys the affected WebView before emitting `onRenderProcessGone` once.
Clear the active hybrid ref and show a recovery screen. Change the React `key` after the user chooses to retry.
Capture the new ref through `hybridRef`.
Old void methods do nothing. Old Promise methods reject with `NitroWebViewState`, including pending JavaScript evaluations.
Cookie or cache work already submitted to the platform can still complete.

A remount loses page history and input. Never automatically replay POST sources after a renderer exit.
Choose retry data and timing in the app. On iOS, `reload()` remains the content-process recovery method.

### iOS sessions and initial settings

On iOS, `incognito`, `javaScriptEnabled`, and `sharedCookiesEnabled` apply when the component mounts.
Change the React `key` to change them. A later change emits `NitroWebViewConfiguration` and blocks a source update in the same props batch.
Combining `incognito=true` with `sharedCookiesEnabled=true` is a configuration error.

Each private iOS instance uses a separate nonpersistent store. Its cookie and cache methods use that store.
`sharedCookiesEnabled` imports app cookies once before the first load. It does not continuously synchronize both stores.
Disabling JavaScript also disables the library's bridge, history shim, and script injection.

Android does not support `incognito=true`. It reports `NitroWebViewConfiguration` and does not start the source load.
Use `false` or omit the prop for a normal session. Android cookies remain process-wide.
Clearing a shared cookie store affects other WebViews using that store.
Cookie URL methods require valid HTTP(S) URLs.

### Navigation timing and public callbacks

In 0.2.0 and 0.2.1, public navigation callbacks accept `boolean | Promise<boolean>` and require `callback(...)` on component props.
Rebuild the native app: the component now forwards settled results through an internal decision resolver.
Set navigation callbacks through React props. Direct assignment through the hybrid ref bypasses this bridge and is rejected by the public types.
Android waits against a nominal 250 ms budget. Timeout, rejection, and interruption retain the allow fallback. Since 0.4.0, [a rejection blocks the request](#from-0-3-3-to-0-4-0).
The budget does not preempt a slow callback or guarantee a strict maximum delay.
Subframe interception remains opt-in and can add waiting time on iframe-heavy pages.

iOS has no library timeout for a pending decision. It waits until the Promise settles while the view remains active.
Thrown or rejected callbacks retain the allow fallback on both platforms. Since 0.4.0, they block the request.
Unmount, content-process termination, and `stopLoading()` cancel pending decisions.
Late results do not replay or cancel an already completed navigation.
Android's platform hook does not cover app-initiated `loadUrl` calls or POST requests.

### Headers, history, and component refs

Header merging now ignores key casing. Source headers override default headers.
Duplicate keys with different casing inside one input map are invalid.
Android POST still rejects nonempty custom headers.

`clearHistory()` remains a successful no-op on iOS. Remount with a new `key` when you need a fresh history stack.
Imperative methods use `hybridRef`, not a React `ref`.
`NitroWebViewType` and inferred hybrid refs now expose read-only methods and Nitro lifecycle APIs. They no longer expose view props.
Move prop reads into app state and prop assignments into React props. Method calls and standard React refs remain unchanged.
This component requires changes when migrating from `react-native-webview`; unsupported props do not gain equivalents in this release.


### Blob downloads and advanced bridge helpers

Android now reads one blob per WebView, up to 8 MiB, with a 30-second timeout.
Blob failures use `onError` with domain `NitroWebViewDownload` and code `-1`.
These errors do not mark page loads as failed. Navigation and source replacement cancel Android readers.
View disposal cancels active downloads on both platforms and removes partial iOS files.
Consumers own successful iOS temporary files and their UUID directories. Move or delete them after use.

Advanced `parseBlobEnvelope(raw, pending)` callers must supply the second argument explicitly.
It accepts `{ requestId, url, fileName }`, or `undefined` when no native request is pending.
It returns a validated success payload, a result containing `error`, or `null` for an unmatched message.
`BlobDownloadRequest` and `BlobDownloadResult` describe this protocol.
Uncorrelated legacy envelopes no longer produce downloads. Native creates and owns request IDs.
