# Public API

This document lists what `@nitro-webview/react-native` and `@nitro-webview/nitro-ui` export, and what 1.0 promises about each item. The rules start with the 1.0.0 release. The current `1.0.0-next` versions can still change.

[`api/react-native.json`](api/react-native.json) and [`api/nitro-ui.json`](api/nitro-ui.json) hold the full list with types. CI builds the type declarations of both packages and fails when they differ from these files.

## Grades

| Grade | Promise |
| --- | --- |
| stable | Breaking changes only in a major version. |
| experimental | Can change or go away in a minor version. The changelog says so. |
| internal | Exported, but not for apps. Can change or go away in any version. |
| deprecated | Still works. A later major version removes it. |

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

Exports that are not in this table are stable. For the full list, see `api/*.json`. Only the package root is public. Deep imports are not.

| Export | Reason | Grade |
| --- | --- | --- |
| `callback` | React Native only. It returns its argument; pass the function itself | deprecated |
| `BRIDGE_NAME`, `ANDROID_NATIVE_BRIDGE_NAME`, `buildBridgeScript`, `buildPostMessageScript`, `encodeJsStringLiteral`, `evaluateBridgeScript`, `BridgePlatform`, `IosBridgeSandbox`, `AndroidBridgeSandbox`, `AndroidNativeBridge`, `WebKitMessageHandler` | Page bridge scripts and their test sandbox | internal |
| `createLoadStartDispatcher`, `createLoadDispatcher`, `createLoadEndDispatcher`, `LoadStartDispatcher`, `LoadDispatcher`, `LoadEndDispatcher`, `LoadEndOutcome`, `NativeLoadStartPayload`, `NativeLoadPayload`, `NativeLoadEndPayload`, `OnLoadStart`, `OnLoad`, `OnLoadEnd` | Load event deduplication; the component does not use it | internal |
| `sourceToCommand`, `normalizeHtmlSource`, `NativeViewCommand`, `LoadUrlCommand`, `LoadHtmlCommand` | Source conversion; the component does not use it | internal |
| `BlobDownloadRequest`, `BlobDownloadResult` | Android blob reader protocol; no exported function uses it | internal |

The two packages export the same names with the same types, except `callback` and the parts in [Component](#component).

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

## Moving from 0.x

See [what breaks when you move from `nitro-webview` 0.x](MIGRATION.md#from-nitro-webview-0x-to-the-1x-packages).
