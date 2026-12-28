# Installation

Install the library and its Nitro runtime, then rebuild your native app.

::: info Version 0.3.2
These pages describe `0.3.2`. If you upgrade from an older version, read [migration](../guides/migration.md) first.
:::

## Requirements

Version 0.3.2 requires the New Architecture, React Native `>=0.88.0 <0.90.0`, React `^19.3.0`, and Nitro Modules `^0.37.2`.

The lowest versions your app can target are Android API **24** and iOS **15.1**. [Platform support](../reference/platforms.md) lists the versions we ran.

## Add the packages

::: code-group
```sh [npm]
npm install nitro-webview@0.3.2 react-native-nitro-modules
```
```sh [yarn]
yarn add nitro-webview@0.3.2 react-native-nitro-modules
```
:::

Rebuild the native app each time you change the version of either package, so that the native code and the JavaScript match.

## iOS

This version links through CocoaPods. It does not support Swift Package Manager (SPM), because Nitro Modules 0.x has no Swift package.

The React Native CLI now creates new apps with SPM. Create the app with CocoaPods instead:

```sh
npx @react-native-community/cli@latest init MyApp --skip-spm
```

To switch an existing app from SPM to CocoaPods, run this in the app's root directory:

```sh
npx react-native spm deinit
bundle install
```

Then, from your app's `ios` directory:

```sh
bundle exec pod install
```

Build and run the app again. Reloading Metro is not enough, because the native code changed.

## Android

The library is linked automatically. Rebuild and install the app after you add or upgrade the library or Nitro.

If your pages use the camera, microphone, or location, add only the permissions they need. See [media and permissions](../guides/permissions.md). File inputs need no permission, with one exception for the camera: see [downloads and uploads](../guides/downloads.md).

The library uses `org.mozilla.components:support-utils`, which is only on Mozilla's Maven repository. Add the repository to the end of your app's `android/build.gradle`:

```groovy
allprojects {
    repositories {
        maven { url "https://maven.mozilla.org/maven2" }
    }
}
```

If your app declares its repositories in `settings.gradle`, add the `maven` line there instead. Without the repository, the build fails with `Could not find org.mozilla.components:support-utils`.

## Expo

Use an Expo development build. **The library does not work in Expo Go**, which does not contain its native code. There is no config plugin. If Expo generates your native project, set the permissions in your app configuration and generate the project again. If you manage the native project yourself, set them there. Then rebuild the app.

Next: [your first WebView](./quick-start.md).
