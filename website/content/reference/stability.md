# Stability

These rules start with the 1.0.0 release. The `1.0.0-next` versions can still change.

## Grades

| Grade | Promise |
| --- | --- |
| stable | Breaking changes only in a major version |
| experimental | Can change or go away in a minor version; the changelog says so |
| internal | Exported, but not for apps. Can change or go away in any version |
| deprecated | Still works. A later major version removes it |

Every prop, method, event, and export is stable unless this page says otherwise. The [full export list](https://github.com/l2hyunwoo/nitro-webview/tree/next/api) is in the repository. Only the package root is public; deep imports are not.

## What counts as breaking

- Removing or renaming a stable item or a payload field
- Requiring an input that was optional, or accepting fewer values
- Changing a default, a return value, when a Promise rejects, an `onError` domain, or the order of load events
- Dropping support on one platform

A minor version can add exports, optional props, optional payload fields, and new values in unions that the library sends to you, such as `navigationType`. Keep a default branch for those. The text of error messages is not part of the API.

A stable item is deprecated in a minor version, with a replacement, before a major version removes it.

## Exports that are not stable

| Export | Reason | Grade |
| --- | --- | --- |
| `callback` | Returns its argument; pass the function itself | deprecated |
| `BRIDGE_NAME`, `ANDROID_NATIVE_BRIDGE_NAME`, `buildBridgeScript`, `buildPostMessageScript`, `encodeJsStringLiteral`, `evaluateBridgeScript`, `BridgePlatform`, `IosBridgeSandbox`, `AndroidBridgeSandbox`, `AndroidNativeBridge`, `WebKitMessageHandler` | Page bridge scripts and their test sandbox | internal |
| `createLoadStartDispatcher`, `createLoadDispatcher`, `createLoadEndDispatcher`, `LoadStartDispatcher`, `LoadDispatcher`, `LoadEndDispatcher`, `LoadEndOutcome`, `NativeLoadStartPayload`, `NativeLoadPayload`, `NativeLoadEndPayload`, `OnLoadStart`, `OnLoad`, `OnLoadEnd` | Load event deduplication; the component does not use it | internal |
| `sourceToCommand`, `normalizeHtmlSource`, `NativeViewCommand`, `LoadUrlCommand`, `LoadHtmlCommand` | Source conversion; the component does not use it | internal |
| `BlobDownloadRequest`, `BlobDownloadResult` | Android blob reader protocol | internal |

These parts are experimental:

- Ref members other than the documented [methods](./methods.md), such as `dispose()`. Do not call `dispose()`; the component releases the WebView.
- In `@nitro-webview/nitro-ui`, props and NitroUI view members on the ref. Set props through React.
- The results of methods when [JavaScript is disabled](../guides/javascript.md#disable-javascript).
