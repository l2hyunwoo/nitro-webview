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

Nitro Modules 1.0 links through Swift Package Manager (SPM), not CocoaPods. Every native dependency of your app needs a `Package.swift`.

1. Set your app's iOS deployment target to 16.0 or later. Do this first: the SPM setup copies the value.
2. If the app already uses SPM, as new React Native 0.89 apps do, run:

   ```sh
   npx react-native spm update
   ```

   If the app uses CocoaPods, commit your changes, then convert it. This also runs `pod deintegrate`:

   ```sh
   npx react-native spm add --deintegrate
   ```

Build and run the app again. A Metro reload cannot install native bindings.

## Android

Autolinking registers the library. Rebuild and install your Android app after adding or upgrading either native package.

For camera, microphone, location, and file inputs, configure only the permissions your app uses. See [media and permissions](../guides/permissions.md) and [downloads and uploads](../guides/downloads.md).

The library uses `org.mozilla.components:support-utils`, which is only on Mozilla's Maven repository. Add the repository to the end of your app's `android/build.gradle`:

```groovy
allprojects {
    repositories {
        maven { url "https://maven.mozilla.org/maven2" }
    }
}
```

If your app declares its repositories in `settings.gradle`, add the `maven` line there instead. Without the repository, the build fails with `Could not find org.mozilla.components:support-utils`.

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

## Expo

Use an Expo development build with native autolinking. **Expo Go does not contain this native module.** This package does not provide a config plugin. Configure app permissions in your native project or your Expo app configuration, then regenerate and rebuild the native app as needed.

## Coding agents {#coding-agents}

Versions after 1.0.0-next.4 contain a `check` command and a [skill](https://agentskills.io) for coding agents. The skill matches the installed version: when to use the library, common mistakes, and how to migrate. Agents do not look inside `node_modules`, so link it into your project:

```sh
npx skills sync
```

This links the skills of all your dependencies into `.agents/skills`. Review them before use. Run the command again after you add a package.

Next: [render your first WebView](./quick-start.md).
