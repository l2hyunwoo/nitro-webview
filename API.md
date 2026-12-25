# Public API

This document lists what `@nitro-webview/react-native` and `@nitro-webview/nitro-ui` export, and what 1.0 promises about each item. The rules start with the 1.0.0 release. The current `1.0.0-next` versions can still change.

CI builds the type declarations of both packages and compares them with [`api/react-native.json`](api/react-native.json) and [`api/nitro-ui.json`](api/nitro-ui.json). It also checks that the tables below list every export, prop, event, and method. To change the API on purpose, run this for each package you changed, then update this document:

```sh
node scripts/compare-public-api.mjs --package react-native --snapshot write
node scripts/compare-public-api.mjs --package nitro-ui --snapshot write
node scripts/check-api-doc.mjs
```

## Grades

| Grade | Promise |
| --- | --- |
| stable | Breaking changes only in a major version. |
| experimental | Can change or go away in a minor version. The changelog says so. |
| internal | Exported, but not for apps. Can change or go away in any version. |

For a stable item, these are breaking changes:

- Removing or renaming it, or removing a payload field.
- Making an optional prop, parameter, or input field required, or accepting fewer values.
- Changing a default, a return value, when a Promise rejects, an `onError` domain, or the order of load events.
- Dropping support on one platform.

These can happen in a minor version:

- A new export, method, event, optional prop, or optional payload field.
- A new value in a string union that the library sends to you, such as `navigationType`. Keep a default branch.
- Support on a platform where an item had no effect.

Bug fixes that restore the behavior in this document can happen in a patch. The text of error messages is not part of the API.

To remove a stable item, a minor version first marks it `@deprecated` and names the replacement. A later major version removes it.

Supported versions of React Native, React, Nitro Modules, NitroUI, iOS, and Android are not part of this document.

## Exports

"Both" means that the two packages export the same name with the same type. `NitroWebView`, `NitroWebViewProps`, and `NitroWebViewType` differ, see [Component](#component). Only the package root is public. Deep imports are not.

| Export | Package | Purpose | Grade |
| --- | --- | --- | --- |
| `callback` | React Native | Returns its argument. Deprecated: pass the function itself | stable |
| `Cookie` | both | Cookie passed to and from the cookie methods | stable |
| `createOriginWhitelistGuard` | both | Builds an `onShouldStartLoadWithRequest` handler from patterns | stable |
| `DEFAULT_ORIGIN_WHITELIST` | both | `http://*` and `https://*` | stable |
| `FileDownload` | both | Payload of `onFileDownload` | stable |
| `FileDownloadEvent` | both | Event argument | stable |
| `HtmlSource` | both | `source` with inline HTML | stable |
| `isHtmlSource` | both | Type guard for `HtmlSource` | stable |
| `isUriSource` | both | Type guard for `UriSource` | stable |
| `NitroWebView` | both | The component | stable |
| `NitroWebViewErrorEvent` | both | Event argument | stable |
| `NitroWebViewErrorNativeEvent` | both | The `nativeEvent` of `NitroWebViewErrorEvent` | stable |
| `NitroWebViewHttpErrorEvent` | both | Event argument | stable |
| `NitroWebViewHttpErrorNativeEvent` | both | The `nativeEvent` of `NitroWebViewHttpErrorEvent` | stable |
| `NitroWebViewMethods` | both | Ref methods | stable |
| `NitroWebViewProps` | both | WebView props, without the layout props of the host | stable |
| `NitroWebViewRenderProcessGoneEvent` | both | Event argument | stable |
| `NitroWebViewRenderProcessGoneNativeEvent` | both | The `nativeEvent` of `NitroWebViewRenderProcessGoneEvent` | stable |
| `NitroWebViewScrollEvent` | both | Event argument | stable |
| `NitroWebViewScrollNativeEvent` | both | The `nativeEvent` of `NitroWebViewScrollEvent` | stable |
| `NitroWebViewType` | both | Ref value | stable |
| `OnShouldStartLoadWithRequest` | both | Handler type | stable |
| `OpenWindowEvent` | both | Event argument | stable |
| `OpenWindowNativeEvent` | both | The `nativeEvent` of `OpenWindowEvent` | stable |
| `originMatches` | both | Tests a URL against origin patterns | stable |
| `OriginWhitelistGuard` | both | Return type of `createOriginWhitelistGuard` and `wrapWithOriginWhitelist` | stable |
| `ShouldStartLoadRequest` | both | Payload of `onShouldStartLoadWithRequest` | stable |
| `UriSource` | both | `source` with a URL | stable |
| `WebViewErrorEvent` | both | Alias of `NitroWebViewErrorEvent` | stable |
| `WebViewLoadEvent` | both | Event argument | stable |
| `WebViewLoadProgressEvent` | both | Event argument | stable |
| `WebViewLoadProgressNativeEvent` | both | The `nativeEvent` of `WebViewLoadProgressEvent` | stable |
| `WebViewMessageEvent` | both | Event argument | stable |
| `WebViewMessageNativeEvent` | both | The `nativeEvent` of `WebViewMessageEvent` | stable |
| `WebViewNavigationState` | both | Payload of the load events and `onNavigationStateChange` | stable |
| `WebViewNavigationType` | both | `navigationType` of a navigation request | stable |
| `WebViewPoint` | both | Scroll geometry | stable |
| `WebViewSource` | both | `source` prop | stable |
| `WebViewSourceMethod` | both | `'GET'` or `'POST'` | stable |
| `wrapWithOriginWhitelist` | both | Adds patterns to an existing handler | stable |
| `ANDROID_NATIVE_BRIDGE_NAME` | both | Page bridge script and its test sandbox | internal |
| `AndroidBridgeSandbox` | both | Page bridge script and its test sandbox | internal |
| `AndroidNativeBridge` | both | Page bridge script and its test sandbox | internal |
| `BlobDownloadRequest` | both | Android blob reader protocol; no exported function uses it | internal |
| `BlobDownloadResult` | both | Android blob reader protocol; no exported function uses it | internal |
| `BRIDGE_NAME` | both | Page bridge script and its test sandbox | internal |
| `BridgePlatform` | both | Page bridge script and its test sandbox | internal |
| `buildBridgeScript` | both | Page bridge script and its test sandbox | internal |
| `buildPostMessageScript` | both | Page bridge script and its test sandbox | internal |
| `createLoadDispatcher` | both | Load event deduplication; the component does not use it | internal |
| `createLoadEndDispatcher` | both | Load event deduplication; the component does not use it | internal |
| `createLoadStartDispatcher` | both | Load event deduplication; the component does not use it | internal |
| `encodeJsStringLiteral` | both | Page bridge script and its test sandbox | internal |
| `evaluateBridgeScript` | both | Page bridge script and its test sandbox | internal |
| `IosBridgeSandbox` | both | Page bridge script and its test sandbox | internal |
| `LoadDispatcher` | both | Load event deduplication; the component does not use it | internal |
| `LoadEndDispatcher` | both | Load event deduplication; the component does not use it | internal |
| `LoadEndOutcome` | both | Load event deduplication; the component does not use it | internal |
| `LoadHtmlCommand` | both | Source conversion; the component does not use it | internal |
| `LoadStartDispatcher` | both | Load event deduplication; the component does not use it | internal |
| `LoadUrlCommand` | both | Source conversion; the component does not use it | internal |
| `NativeLoadEndPayload` | both | Load event deduplication; the component does not use it | internal |
| `NativeLoadPayload` | both | Load event deduplication; the component does not use it | internal |
| `NativeLoadStartPayload` | both | Load event deduplication; the component does not use it | internal |
| `NativeViewCommand` | both | Source conversion; the component does not use it | internal |
| `normalizeHtmlSource` | both | Source conversion; the component does not use it | internal |
| `OnLoad` | both | Load event deduplication; the component does not use it | internal |
| `OnLoadEnd` | both | Load event deduplication; the component does not use it | internal |
| `OnLoadStart` | both | Load event deduplication; the component does not use it | internal |
| `sourceToCommand` | both | Source conversion; the component does not use it | internal |
| `WebKitMessageHandler` | both | Page bridge script and its test sandbox | internal |

## Component

| | React Native | NitroUI | Grade |
| --- | --- | --- | --- |
| Layout | `ViewProps`, such as `style` | `layout` and the other shared NitroUI view props | stable |
| Ref methods | `hybridRef={(ref) => ...}` | `ref` | stable |
| `ref` | The host view, without WebView methods | The native view, with the ref methods | stable |
| Other ref members | `dispose`, `equals`, `toString`, `__type` from Nitro Modules | WebView props, the NitroUI view API, and the Nitro Modules members | experimental |

Do not call `dispose()`; the component releases the WebView. On NitroUI, set props through React, not through the ref.

## Props

"Initial only" means that you must remount the component with a new `key` to change the value. The platform columns come from the source code. The smoke run covers `source` only.

| Prop | iOS | Android | Grade |
| --- | --- | --- | --- |
| `source` | GET, POST, HTML | GET, POST, HTML; POST rejects custom headers | stable |
| `defaultHeaders` | yes | yes, not with POST | stable |
| `userAgent` | yes | yes | stable |
| `javaScriptEnabled` | initial only | yes, changes at any time | stable |
| `domStorageEnabled` | no effect, always on | yes | stable |
| `cacheEnabled` | applies to the next `source` load | yes | stable |
| `incognito` | initial only | not supported: `true` emits `onError` and loads nothing | stable |
| `sharedCookiesEnabled` | initial only; imports app cookies once | no effect | stable |
| `thirdPartyCookiesEnabled` | no effect | yes | stable |
| `scrollEnabled` | yes | no effect | stable |
| `bounces` | yes | no effect | stable |
| `scalesPageToFit` | no effect | yes | stable |
| `allowsBackForwardNavigationGestures` | yes | no effect | stable |
| `mediaPlaybackRequiresUserAction` | initial only | yes, changes at any time | stable |
| `allowsInlineMediaPlayback` | initial only | no effect, always inline | stable |
| `injectedJavaScript` | yes | yes | stable |
| `injectedJavaScriptBeforeContentLoaded` | before page scripts | before page scripts with `DOCUMENT_START_SCRIPT`; otherwise early, without a guarantee | stable |
| `allowedMessageOrigins` | yes | needs `WEB_MESSAGE_LISTENER`; otherwise denies messages and emits `onError` | stable |
| `mediaCapturePermissionOrigins` | no effect, the system asks | yes, default denies | stable |
| `geolocationPermissionOrigins` | no effect, the system asks | yes, default denies | stable |
| `interceptSubframeNavigation` | no effect, always intercepted | yes, default off | stable |

## Events

The smoke run (`scripts/smoke.sh`) triggers every event on an iOS simulator and an Android emulator, in both packages.

| Event | iOS | Android | Grade |
| --- | --- | --- | --- |
| `onLoadStart` | yes | yes | stable |
| `onLoad` | yes | yes | stable |
| `onLoadProgress` | yes | yes | stable |
| `onLoadEnd` | yes | yes | stable |
| `onNavigationStateChange` | yes | yes | stable |
| `onMessage` | yes | yes; `sourceOrigin` and `isMainFrame` need `WEB_MESSAGE_LISTENER` | stable |
| `onError` | also reports interrupted loads | yes | stable |
| `onHttpError` | yes | yes | stable |
| `onShouldStartLoadWithRequest` | waits for the result without a limit | waits about 250 ms, then allows; not called for `source` loads or POST | stable |
| `onOpenWindow` | yes | yes | stable |
| `onFileDownload` | a blob arrives as a `file:` URL | a blob arrives as a `data:` URL, up to 8 MiB | stable |
| `onRenderProcessGone` | `didCrash` is `undefined`; call `reload()` | API 26 or later; the view is destroyed, so remount it | stable |
| `onScroll` | all fields | `contentOffset` only; `contentSize` is zero | stable |

`onNavigationStateChange` and `onShouldStartLoadWithRequest` receive their payload directly. All other events wrap it in `nativeEvent`.

Some load details differ:

- For `HtmlSource`, `url` is the `baseUrl` on iOS and `about:blank` on Android. `reload()` loads the `baseUrl` from the network on iOS and shows the same HTML again on Android.
- When a new load interrupts a load, iOS emits `onError` with domain `NSURLErrorDomain` and code `-999`. Android emits no error.
- Known problem on Android: when `source` changes while another load is running, `onLoad` and `onLoadEnd` can stay silent for the new page.

These payload fields exist on one platform only:

| Platform | Field |
| --- | --- |
| iOS | `ShouldStartLoadRequest.mainDocumentURL`, `ShouldStartLoadRequest.hasTargetFrame` |
| iOS | `ShouldStartLoadRequest.navigationType`; always `'other'` on Android |
| iOS | `NitroWebViewScrollNativeEvent.contentInset`, `layoutMeasurement`, `zoomScale` |
| Android | `NitroWebViewRenderProcessGoneNativeEvent.didCrash` |

## Methods

"Effect" means that the smoke run checks the result on both platforms. "Call" means that it only checks that the call succeeds.

| Method | iOS | Android | Smoke run | Grade |
| --- | --- | --- | --- | --- |
| `goBack` | yes | yes | effect | stable |
| `goForward` | yes | yes | effect | stable |
| `reload` | yes | yes | effect | stable |
| `stopLoading` | also cancels pending navigation decisions | yes | effect | stable |
| `evaluateJavaScript` | rejects on a page error | a page error resolves as `"null"` | effect | stable |
| `injectJavaScript` | yes | yes | effect | stable |
| `postMessage` | the page listens on `window` | the page listens on `document` | effect | stable |
| `getCookies` | all attributes | name and value only | effect | stable |
| `setCookie` | yes | yes | effect | stable |
| `clearCookies` | the store of this view | the store of the whole app | effect | stable |
| `clearCache` | yes | yes | effect | stable |
| `clearHistory` | no effect | keeps the current page | effect | stable |
| `requestFocus` | yes | yes | call | stable |

## Methods without JavaScript

This is what the methods do today with `javaScriptEnabled={false}`. These results are experimental.

| Method | iOS | Android |
| --- | --- | --- |
| `evaluateJavaScript` | Rejects: "JavaScript is disabled for this WebView." | Resolves with `"null"`; the code does not run |
| `injectJavaScript`, `postMessage` | Nothing happens, no error | Nothing happens, no error |
| All other methods | Work as usual | Work as usual |

## Changes from `nitro-webview` 0.x

`nitro-webview` 0.x stays on its own release line. These points break when you move to `@nitro-webview/react-native`:

- The package name in every import.
- `callback()` returns its argument. It no longer creates the `{ f }` object of Nitro Modules 0.x, and event props no longer accept that object. Nitro Modules 1.0 has no `callback` export, so remove imports of it from `react-native-nitro-modules`.
- `NitroWebViewType` is a plain type with the ref methods. It is no longer a `HybridView` from Nitro Modules 0.x, and `NitroWebViewMethods` no longer extends `HybridViewMethods`.
- The Nitro Modules peer moves from 0.37 to the exact 1.0 prerelease in `peerDependencies`, and `nitro-core` is a new peer. An app cannot use both Nitro Modules versions, so its other Nitro libraries must support 1.0 too.
- On iOS it links through Swift Package Manager (`npx react-native spm`), not `pod install`.

Props, events, methods, payloads, and helper functions keep their names and types. CI checks this against the 0.x branch.

`@nitro-webview/nitro-ui` has no 0.x version. It has no `callback` export, and it differs from the React Native package only as [Component](#component) shows.
