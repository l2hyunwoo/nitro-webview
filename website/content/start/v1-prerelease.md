# 1.0 prerelease

Version 1.0 is published under the `next` tag as `@nitro-webview/react-native`. The other pages on this site describe `nitro-webview` 0.x.

::: warning
The `1.0.0-next` versions can still change. Use 0.x in production.
:::

## Installation

You need React Native 0.88 or later with the New Architecture, iOS 16 or later, and Android API 24 or later.

Find the exact Nitro version that the package needs:

```sh
npm view @nitro-webview/react-native@next peerDependencies
```

Both Nitro packages have the same version there. Install all three packages, with that version in place of `NITRO_VERSION`:

```sh
npm install @nitro-webview/react-native@next react-native-nitro-modules@NITRO_VERSION nitro-core@NITRO_VERSION
```

On iOS, version 1.0 uses Swift Package Manager, not CocoaPods. First set your app's iOS deployment target to 16.0 or later. To convert an app that uses CocoaPods, commit your changes, then run:

```sh
npx react-native spm add --deintegrate
```

This also runs `pod deintegrate`. If the app already uses Swift Package Manager, run `npx react-native spm update` instead.

Android needs [Mozilla's Maven repository](./installation.md#android), as in 0.x. With React Native 0.89, Android also needs the step below.

Then rebuild the app on both platforms. For a NitroUI app, follow the [`@nitro-webview/nitro-ui` README](https://github.com/l2hyunwoo/nitro-webview/blob/next/packages/nitro-ui/README.md) instead.

### React Native 0.89 on Android

Nitro Modules 1.0 prereleases do not yet set the C++ flags that React Native 0.89 needs. Without them, `react-native-nitro-modules` fails to build with `'folly/folly-config.h' file not found`. Until a Nitro release fixes this, add the following to the end of your app's `android/build.gradle`:

```groovy
// Remove this block when a react-native-nitro-modules release sets these flags itself.
subprojects { subproject ->
    if (subproject.name == "react-native-nitro-modules") {
        subproject.plugins.withId("com.android.library") {
            subproject.android.defaultConfig.externalNativeBuild.cmake.cppFlags(
                "-DRN_SERIALIZABLE_STATE",
                "-DFOLLY_NO_CONFIG=1",
                "-DFOLLY_HAVE_CLOCK_GETTIME=1",
                "-DFOLLY_USE_LIBCPP=1",
                "-DFOLLY_CFG_NO_COROUTINES=1",
                "-DFOLLY_MOBILE=1",
                "-DFOLLY_HAVE_RECVMMSG=1",
                "-DFOLLY_HAVE_PTHREAD=1",
                "-DFOLLY_HAVE_XSI_STRERROR_R=1"
            )
        }
    }
}
```

React Native 0.88, iOS, and NitroUI apps do not need this step.

## Changes from 0.x

Props, methods, events, and payloads keep their names and types. The setup changes, and so do these points:

- The package name is `@nitro-webview/react-native`. Update every import.
- The package needs one exact 1.0 prerelease of Nitro Modules, and it also needs `nitro-core`. Your other Nitro libraries must support Nitro Modules 1.0 too.
- iOS uses Swift Package Manager instead of CocoaPods. The minimum is iOS 16.
- `callback()` is deprecated and only returns its argument. Pass the function itself. Event props no longer accept the `{ f }` object from Nitro Modules 0.x.
- `NitroWebViewType` and `NitroWebViewMethods` no longer extend the `HybridView` types of Nitro Modules 0.x.

## Stability

From 1.0.0, a change that breaks your code comes only in a major version. This promise covers every prop, method, event, and export, except those marked:

- **experimental**: can change in a minor version, and the changelog says so
- **internal**: exported, but not for apps; can change in any version
- **deprecated**: still works until a later major version removes it

The [full rules and the list of exceptions](https://github.com/l2hyunwoo/nitro-webview/blob/next/website/content/reference/stability.md) are on the `next` branch.
