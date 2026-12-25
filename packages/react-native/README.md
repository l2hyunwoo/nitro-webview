# @nitro-webview/react-native

A React Native WebView powered by [Nitro Modules](https://nitro.margelo.com) 1.0.

This is the 1.x prerelease line that follows [`nitro-webview`](https://www.npmjs.com/package/nitro-webview) 0.x. It is published under the `next` dist-tag.

## Installation

This package requires React Native 0.88 or later with the New Architecture, and the Nitro Modules 1.0 prerelease that `peerDependencies` names.

```sh
npm install @nitro-webview/react-native@next react-native-nitro-modules@<version> nitro-core@<version>
```

Use the exact `react-native-nitro-modules` and `nitro-core` version from `peerDependencies`.

Nitro Modules 1.0 needs extra setup. The [installation guide](https://github.com/l2hyunwoo/nitro-webview/blob/next/website/content/start/installation.md) has the details:

- **iOS:** the package links through Swift Package Manager, not CocoaPods. Set the deployment target to 16.0 or later first. Then run `npx react-native spm update`, or `npx react-native spm add --deintegrate` in an app that uses CocoaPods.
- **Android:** add [Mozilla's Maven repository](https://github.com/l2hyunwoo/nitro-webview/blob/next/website/content/start/installation.md#android) to your app.
- **Android with React Native 0.89:** also add a [temporary block](https://github.com/l2hyunwoo/nitro-webview/blob/next/website/content/start/installation.md#react-native-089-on-android) to `android/build.gradle`.

## Usage

```tsx
import { NitroWebView } from '@nitro-webview/react-native'

export function Page() {
  return (
    <NitroWebView
      style={{ flex: 1 }}
      source={{ uri: 'https://example.com' }}
      onMessage={(event) => console.log(event.nativeEvent.data)}
    />
  )
}
```

## Migrating from `nitro-webview` 0.x

Replace the `nitro-webview` import with `@nitro-webview/react-native`. The props, events, and methods are the same.

Pass event handlers directly. `callback()` still exists, but it is deprecated and returns its argument.

## Documentation

Guides and the API reference are on the [documentation site](https://l2hyunwoo.github.io/nitro-webview/).

## License

MIT
