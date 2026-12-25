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

Install all three packages with that version:

```sh
npm install @nitro-webview/react-native@next react-native-nitro-modules@<version> nitro-core@<version>
```

iOS links through Swift Package Manager, not CocoaPods. First set your app's iOS deployment target to 16.0 or later. To convert an app that uses CocoaPods, commit your changes, then run:

```sh
npx react-native spm add --deintegrate
```

This also runs `pod deintegrate`. If the app already uses Swift Package Manager, run `npx react-native spm update` instead.

Rebuild both native apps. For a NitroUI app, follow the [`@nitro-webview/nitro-ui` README](https://github.com/l2hyunwoo/nitro-webview/blob/next/packages/nitro-ui/README.md) instead.

## Changes from 0.x

Props, methods, events, and payloads keep their names and types. These points change:

- The package name is `@nitro-webview/react-native`. Update every import.
- The Nitro Modules peer is an exact 1.0 prerelease, and `nitro-core` is a new peer. Your other Nitro libraries must support Nitro Modules 1.0 too.
- iOS links through Swift Package Manager instead of CocoaPods. The minimum is iOS 16.
- `callback()` is deprecated and returns its argument. Pass plain functions. Event props no longer accept the `{ f }` object from Nitro Modules 0.x.
- `NitroWebViewType` and `NitroWebViewMethods` no longer extend the `HybridView` types of Nitro Modules 0.x.

## Stability

From 1.0.0, breaking changes to stable API come only in a major version. Every prop, method, event, and export is stable, except:

- **experimental**: can change in a minor version, and the changelog says so
- **internal**: exported, but not for apps; can change in any version
- **deprecated**: still works until a later major version removes it

The [full rules and the list of exceptions](https://github.com/l2hyunwoo/nitro-webview/blob/next/website/content/reference/stability.md) are on the `next` branch.
