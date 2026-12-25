# @nitro-webview/react-native

A React Native WebView powered by [Nitro Modules](https://nitro.margelo.com) 1.0.

This is the 1.x prerelease line that follows [`nitro-webview`](https://www.npmjs.com/package/nitro-webview) 0.x. It is published under the `next` dist-tag.

## Installation

This package requires React Native 0.88 or later with the New Architecture, and the Nitro Modules 1.0 prerelease that `peerDependencies` names.

```sh
npm install @nitro-webview/react-native@next react-native-nitro-modules@<version> nitro-core@<version>
```

Use the exact `react-native-nitro-modules` and `nitro-core` version from `peerDependencies`. On iOS, Nitro Modules 1.0 links through Swift Package Manager: run `npx react-native spm` in your app instead of `pod install`.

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

See [what breaks](https://github.com/l2hyunwoo/nitro-webview/blob/next/MIGRATION.md). Pass event handlers directly. `callback()` still exists, but it is deprecated and returns its argument.

## API

[Public API and stability](https://github.com/l2hyunwoo/nitro-webview/blob/next/API.md) lists every prop, event, and method, the exports that are not stable, and what differs between iOS and Android.

## License

MIT
