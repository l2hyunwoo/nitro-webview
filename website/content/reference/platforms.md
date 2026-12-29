# Platform support

Nitro WebView supports Android and iOS native views. There is no web, macOS, Windows, visionOS, or tvOS implementation.

## Development baseline

The library requires the New Architecture. The React Native peer range is `>=0.88.0`; the Nitro peers name one exact Nitro Modules 1.0 prerelease. Later React Native versions inside the range still need validation.

| App | React | Nitro Modules | iOS | Android |
| --- | --- | --- | --- | --- |
| React Native 0.88.0 | 19.3.0 | `1.0.0-nightly.145` | Checked | Checked |
| React Native 0.88.2 | 19.3.1 | `1.0.0-nightly.145` | Checked | Checked |
| React Native 0.89.1 | 19.3.1 | `1.0.0-nightly.145` | Checked | Checked, with a [temporary Gradle block](../start/installation.md#react-native-0-89-on-android) |
| NitroUI 0.3.0 | 19.3.0 | `1.0.0-alpha.nightly.137` | Checked | Checked |
| NitroUI 0.8.0 | 19.3.0 | `1.0.0-alpha.nightly.137` | Checked | Checked |

"Checked" means that a new app with the npm package passed the repository's smoke run on an iOS simulator or an Android emulator.

In a NitroUI app, install the React version that NitroUI pins, 19.3.0. Another version gives the app two copies of React.

The app deployment minimums are iOS 16 and Android API 24. NitroUI apps need Android API 26. A minimum is not a device-validation result.

## Checked versions

The repository's smoke run calls every method and triggers every event on these versions. All runs used simulators and emulators, not real devices.

| App | Platform | Minimum | Oldest run | Newest run |
| --- | --- | --- | --- | --- |
| React Native 0.88.0 | iOS | 16.0 | 26.0.1 | 27.2 |
| React Native 0.88.0 | Android | API 24 | API 24, WebView 53 | API 36.1, WebView 134 |
| NitroUI 0.3.0 | iOS | 16.0 | 26.0.1 | 27.2 |
| NitroUI 0.3.0 | Android | API 26 | API 26, WebView 58 | API 36.1, WebView 134 |

The example apps build for iOS 16.0, but iOS versions below 26.0.1 were not run: Xcode 27.2 cannot download those simulators.

The emulators use the WebView that shipped with the system image. A device that gets WebView updates from Google Play has a newer one.

## Behavior differences

| Feature | iOS | Android |
| --- | --- | --- |
| Private session | Isolated ephemeral store per mount | `incognito=true` rejects configuration |
| Shared cookies | Optional one-time app-cookie import | Process-wide CookieManager |
| Navigation wait | Asynchronous, no library timeout | No library timeout; a late `true` opens the URL again |
| Source/POST interception | Platform navigation policy | Source/POST bypass override hook |
| Iframe interception | Delivered without opt-in | `interceptSubframeNavigation` opt-in |
| Early script | Document-start user script | Feature-dependent; older WebViews use an early fallback |
| Message sender metadata | WebKit frame security origin | Requires `WEB_MESSAGE_LISTENER` |
| Blob result | Temporary file URL | Data URL, 8 MiB / one reader / 30 seconds |
| Clear history | No-op; remount to reset | Clears entries except current page |
| Scroll disabling / bounces | Supported | No-op |
| Overview scaling | No-op | `scalesPageToFit` |
| `file://` source | Opens files that the app can read | When `allowFileAccess` is `false`, only `file:///android_asset/` and `file:///android_res/` URLs can open |
| Media-origin props | Ignored; system website prompts | Exact-origin allowlists, default deny |
| Renderer recovery | Reload the existing view | API 26+: old view destroyed; remount |
| Read cookie attributes | Selected store attributes | Name/value only |

## Initial-only iOS props

Remount to change `incognito`, `sharedCookiesEnabled`, `javaScriptEnabled`, `mediaPlaybackRequiresUserAction`, or `allowsInlineMediaPlayback`.

## Android WebView features

The installed System WebView version matters separately from Android API level. Check `WEB_MESSAGE_LISTENER` and `DOCUMENT_START_SCRIPT` behavior on your supported devices. Unsupported configured message policy fails closed; early injection has a timing fallback.

These features work differently on the oldest versions above:

| Feature | API 24, WebView 53 | API 26, WebView 58 |
| --- | --- | --- |
| `onRenderProcessGone` | Not available. The app exits when the web content crashes | Works |
| `allowedMessageOrigins` | Reports `onError` and blocks every message | Same as API 24 |
| `injectedJavaScriptBeforeContentLoaded` | Runs once per page, but can run after the page's own scripts | Same as API 24 |

The repository's smoke run triggers every event and calls every method on an iOS simulator and an Android emulator. It does not check the effect of `requestFocus()`, or props other than `source` and event props.

Use the repository playground for real device checks. Host/unit tests alone do not prove browser behavior or hardware access.
