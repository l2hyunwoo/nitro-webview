---
name: nitro-webview
description: Show web pages in React Native with @nitro-webview/react-native, exchange messages with a page safely, or move an app from react-native-webview or nitro-webview 0.x. Use when code imports @nitro-webview/react-native or when choosing between it and react-native-webview.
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
- The app must stay on CocoaPods or on `react-native-nitro-modules` 0.x: use the stable package, `nitro-webview`.
- Expo Go and web do not work.
- NitroUI apps use `@nitro-webview/nitro-ui`, which has the same API.

## Set up

1. Install `@nitro-webview/react-native@next`, `react-native-nitro-modules`, and `nitro-core`. Use the exact Nitro versions from this package's `peerDependencies`. This version is a prerelease.
2. iOS needs Swift Package Manager and a deployment target of 16.0 or later. Set the target first. Then run `npx react-native spm update`, or `npx react-native spm add --deintegrate` if the app uses CocoaPods. The second command removes CocoaPods from the app, so ask the user first. Every native dependency needs a `Package.swift`.
3. Android needs Mozilla's Maven repository. Without it the build fails with `Could not find org.mozilla.components:support-utils`. Add this to the end of `android/build.gradle`:

   ```groovy
   allprojects { repositories { maven { url "https://maven.mozilla.org/maven2" } } }
   ```

4. Android with React Native 0.89 also needs temporary C++ flags in `android/build.gradle`. Without them the build fails with `folly/folly-config.h file not found`. Copy them from the [installation guide](https://l2hyunwoo.github.io/nitro-webview/next/start/installation.html#react-native-0-89-on-android).
5. Rebuild the native app.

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
- **Slow navigation handlers on Android.** `onShouldStartLoadWithRequest` waits about 250 ms. After that it cancels the page and opens it again if the answer is `true`, which loses the user gesture. An iframe is not opened again. Return a `boolean` when you can. The hook does not cover the app's own `source` loads or POST requests on Android.
- **Changing iOS initial props.** `incognito`, `sharedCookiesEnabled`, and `javaScriptEnabled` apply at mount. Change the React `key` to change them.
- **Continuing after `onRenderProcessGone` on Android.** The view is destroyed. Clear the saved `hybridRef` and mount a new view with a new `key`.
- **`clearCookies` on Android** clears the cookies of the whole app.

## Migrate from react-native-webview

| react-native-webview | @nitro-webview/react-native |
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
- Camera, microphone, and location requests are denied. List the pages that need them in `mediaCapturePermissionOrigins` and `geolocationPermissionOrigins`.

`allowFileAccess` is off, as in `react-native-webview`. Keep the prop on WebViews that set it to `true`.

Run TypeScript after the change: it reports the props that do not exist. Do not cast them away. If the app needs one, stop and tell the user. Add `allowedMessageOrigins` to each WebView that has `onMessage`. Inline HTML also needs a `baseUrl`, as described above.

## Upgrade from nitro-webview 0.x

1. Replace the package and the imports, then follow the setup steps. Props, methods, and events keep their names.
2. Remove `callback` imports from `react-native-nitro-modules`. Event props take plain functions.
3. Helpers that only the component used, such as `buildPostMessageScript` and `sourceToCommand`, are not exported. The [migration guide](https://l2hyunwoo.github.io/nitro-webview/next/guides/migration.html#removed-exports) lists what to use.
4. Read the late-answer rule for `onShouldStartLoadWithRequest` above. 0.x allowed the page.
5. On Android, `file://` URLs no longer open by default. Set `allowFileAccess` on the WebViews that open them. App assets (`file:///android_asset/`) need no change.

## Check the app

```sh
npx -p @nitro-webview/react-native nitro-webview check --json
```

It reports `onMessage` handlers that never check the sender. It only reads files. `info` means that the check cannot see the handler or the props, so read them yourself. A handler that reads `sourceOrigin` passes even if the comparison is wrong. Exit code 1 means errors, and 2 means that the check did not finish.

Docs: https://l2hyunwoo.github.io/nitro-webview/next/ (plain text for agents: `llms.txt`)
