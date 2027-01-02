---
name: nitro-webview
description: Show web pages in React Native with nitro-webview, exchange messages with a page safely, or move an app from react-native-webview. Use when code imports nitro-webview or when choosing between it and react-native-webview.
license: MIT
---

# Nitro WebView

This file describes the installed version. Props and types are in `src/specs/NitroWebView.nitro.ts` of this package.

## When to use it

- The app must know which site or iframe sent a message. `onMessage` gives `sourceOrigin` and `isMainFrame`, and `allowedMessageOrigins` blocks other senders in native code.
- The app decides asynchronously whether a page may open.
- The app uses the New Architecture and the React Native version in this package's `peerDependencies`.

## When to use something else

- The app depends on `react-native-webview` props that this package does not have. Many are missing. Compare the props the app uses before you start.
- Android needs private sessions. `incognito` works only on iOS.
- For sign-in with an external provider, use a system browser tab. Many providers block WebViews.
- To open a link outside the app, use `Linking`.
- Expo Go and web do not work.

## Set up

1. Install `nitro-webview` and `react-native-nitro-modules` in the versions from `peerDependencies`.
2. iOS needs CocoaPods. This version does not support Swift Package Manager, which new React Native 0.89 apps use by default. Create the app with `--skip-spm`, or run `npx react-native spm deinit` and then `pod install`.
3. Android needs Mozilla's Maven repository. Without it the build fails with `Could not find org.mozilla.components:support-utils`. Add this to the end of `android/build.gradle`:

   ```groovy
   allprojects { repositories { maven { url "https://maven.mozilla.org/maven2" } } }
   ```

4. Rebuild the native app.

## Common mistakes

- **Accepting messages from any sender.** Every page and iframe in the WebView can send messages. `nativeEvent.url` is the top-level page, not the sender.

  ```tsx
  <NitroWebView
    source={{ uri: 'https://app.example.com' }}
    allowedMessageOrigins={['https://app.example.com']}
    onMessage={({ nativeEvent }) => {
      if (nativeEvent.isMainFrame !== true) return
      handle(nativeEvent.data)
    }}
  />
  ```

  Origins are exact: no paths and no `*`. One invalid entry blocks every message. Validate the data too.
- **Inline HTML with an origin list.** A page from `source.html` without `baseUrl` has the origin `"null"`, which no list can allow. Set `source.baseUrl` to an HTTPS origin that you own, and put that origin in `allowedMessageOrigins`. `isMainFrame` only excludes iframes. It does not show who the sender is, because the main frame can open another page.
- **Calling methods on `ref`.** Methods such as `reload()` are on `hybridRef={(view) => { webview.current = view }}`. `ref` is the host view.
- **Reading `evaluateJavaScript` results directly.** The result is a JSON string. Call `JSON.parse` once.
- **Navigation handlers that do not return `true`.** Only `true` opens the page. A handler that returns nothing, throws, or rejects blocks it. On iOS this includes the first `source` load, and no load event runs.
- **Slow navigation handlers on Android.** `onShouldStartLoadWithRequest` waits about 250 ms and then allows the page. Return a `boolean` when you can. The hook does not cover the app's own `source` loads or POST requests on Android.
- **Changing iOS initial props.** `incognito`, `sharedCookiesEnabled`, and `javaScriptEnabled` apply at mount. Change the React `key` to change them.
- **Continuing after `onRenderProcessGone` on Android.** The view is destroyed. Clear the saved `hybridRef` and mount a new view with a new `key`.
- **`clearCookies` on Android** clears the cookies of the whole app.

## Migrate from react-native-webview

| react-native-webview | nitro-webview |
| --- | --- |
| `WebView` | `NitroWebView` (named export) |
| `ref` methods | `hybridRef` |
| `injectJavaScript` result through messages | `await evaluateJavaScript(code)` |
| `originWhitelist` | `onShouldStartLoadWithRequest={createOriginWhitelistGuard([...])}` |
| `onContentProcessDidTerminate` | `onRenderProcessGone` |
| `geolocationEnabled` | `geolocationPermissionOrigins={[...]}` (Android) |
| `mediaCapturePermissionGrantType` (iOS) | None. iOS shows its own prompt |
| `window.ReactNativeWebView.postMessage` in the page | No change |

Some Android defaults change without a type error:

- `thirdPartyCookiesEnabled` and `scalesPageToFit` are off. `react-native-webview` turned them on. Set both to `true` to keep the old behavior; sign-in and payment pages often need the cookies.
- `allowFileAccess` is on. `react-native-webview` turned it off. Set it to `false` to keep the old behavior, unless the WebView opens `file://` URLs. App assets (`file:///android_asset/`) and file inputs work either way.
- Camera, microphone, and location requests are denied. List the pages that need them in `mediaCapturePermissionOrigins` and `geolocationPermissionOrigins`.

Run TypeScript after the change: it reports the props that do not exist. Do not cast them away. If the app needs one, stop and tell the user. Add `allowedMessageOrigins` to each WebView that has `onMessage`. Inline HTML also needs a `baseUrl`, as described above.

## Check the app

```sh
npx nitro-webview check --json
```

It reports `onMessage` handlers that never check the sender. It only reads files. `info` means that the check cannot see the handler or the props, so read them yourself. A handler that reads `sourceOrigin` passes even if the comparison is wrong. Exit code 1 means errors, and 2 means that the check did not finish.

Docs: https://l2hyunwoo.github.io/nitro-webview/ (plain text for agents: `llms.txt`)
