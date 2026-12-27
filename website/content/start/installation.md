# Installation

Install the library and its Nitro runtime, then rebuild your native app.

::: info Version 0.3.2
These pages describe `0.3.2`. Match them to your installed package version and review [migration](../guides/migration.md) before upgrading.
:::

## Requirements

Version 0.3.2 requires the New Architecture, React Native `>=0.88.0 <0.90.0`, React `^19.3.0`, and Nitro Modules `^0.37.2`.

This React Native version requires Android API **24+** and iOS **15.1+**. These are deployment requirements, not a claim that every OS/device combination was tested. See [platform support](../reference/platforms.md).

## Add the packages

::: code-group
```sh [npm]
npm install nitro-webview@0.3.2 react-native-nitro-modules
```
```sh [yarn]
yarn add nitro-webview@0.3.2 react-native-nitro-modules
```
:::

Use the Nitro runtime compatible with your installed library version. Keep the native binary and JavaScript package versions aligned.

## iOS

This version links through CocoaPods. It does not support Swift Package Manager (SPM), because Nitro Modules 0.x has no Swift package.

New React Native 0.89 apps use SPM by default. Create the app with CocoaPods instead:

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

## Expo

Use an Expo development build with native autolinking. **Expo Go does not contain this native module.** This package does not provide a config plugin. Configure app permissions in your native project or your Expo app configuration, then regenerate and rebuild the native app as needed.

## Coding agents {#coding-agents}

Versions after 0.3.2 contain a `check` command and a [skill](https://agentskills.io) for coding agents. The skill matches the installed version: when to use the library, common mistakes, and how to migrate. Agents do not look inside `node_modules`, so link it into your project:

```sh
npx skills sync
```

This links the skills of all your dependencies into `.agents/skills`. Review them before use. Run the command again after you add a package.

Next: [render your first WebView](./quick-start.md).
