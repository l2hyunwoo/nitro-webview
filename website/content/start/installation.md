# Installation

Install the library and its Nitro runtime, then rebuild your native app.

::: info 1.0 prerelease
These pages describe the `1.0.0-next` versions of `@nitro-webview/react-native`. If you use `nitro-webview` 0.x, read [what changed](../guides/migration.md#from-0-x-to-1-0) first.
:::

## Requirements

- React Native **0.88** or later with the New Architecture
- The exact `react-native-nitro-modules` and `nitro-core` versions in the package's `peerDependencies`
- iOS **16** or later, Android API **24** or later

These are requirements, not a claim that every combination was tested. See [platform support](../reference/platforms.md).

## Add the packages

Find the Nitro version that your package version needs:

```sh
npm view @nitro-webview/react-native@next peerDependencies
```

Then install all three packages with that version:

::: code-group
```sh [npm]
npm install @nitro-webview/react-native@next react-native-nitro-modules@<version> nitro-core@<version>
```
```sh [yarn]
yarn add @nitro-webview/react-native@next react-native-nitro-modules@<version> nitro-core@<version>
```
:::

For a NitroUI app, use `@nitro-webview/nitro-ui`. Its [README](https://github.com/l2hyunwoo/nitro-webview/blob/next/packages/nitro-ui/README.md) covers the setup. Props, methods, and events are the same.

## iOS

Nitro Modules 1.0 links through Swift Package Manager, not CocoaPods. To convert an app that uses CocoaPods, commit your changes, then run this in your app:

```sh
npx react-native spm add --deintegrate
```

This runs `pod deintegrate` and removes the React Native lines from your `Podfile`. After the conversion, run `npx react-native spm` to update the packages. A new app with an unchanged `Podfile`, committed to git, needs only `npx react-native spm`.

Build and run the app again. A Metro reload cannot install native bindings.

## Android

Autolinking registers the library. Rebuild and install your Android app after adding or upgrading either native package.

For camera, microphone, location, and file inputs, configure only the permissions your app uses. See [media and permissions](../guides/permissions.md) and [downloads and uploads](../guides/downloads.md).

The library declares Mozilla's Maven repository for `org.mozilla.components:support-utils`.
If your app manages dependency repositories centrally, include `maven { url "https://maven.mozilla.org/maven2" }` in that repository list.

## Expo

Use an Expo development build with native autolinking. **Expo Go does not contain this native module.** This package does not provide a config plugin. Configure app permissions in your native project or your Expo app configuration, then regenerate and rebuild the native app as needed.

Next: [render your first WebView](./quick-start.md).
