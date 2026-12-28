<p align="center">
  <img src="https://raw.githubusercontent.com/l2hyunwoo/nitro-webview/main/website/content/public/nitro-webview.png" width="100" height="100" alt="Nitro WebView" />
</p>

<h1 align="center">Nitro WebView</h1>

<p align="center">A React Native WebView powered by Nitro Modules.</p>

<p align="center">
  <a href="https://www.npmjs.com/package/nitro-webview"><img src="https://img.shields.io/npm/v/nitro-webview?style=flat-square&amp;color=2563eb" alt="npm version" /></a>
  <a href="https://www.npmjs.com/package/nitro-webview"><img src="https://img.shields.io/npm/dw/nitro-webview?style=flat-square&amp;color=0d9488&amp;label=downloads%2Fweek" alt="npm downloads per week" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-64748b?style=flat-square" alt="License: MIT" /></a>
</p>

<p align="center">
  <a href="https://l2hyunwoo.github.io/nitro-webview/"><b>Documentation</b></a> ·
  <a href="https://l2hyunwoo.github.io/nitro-webview/ko/">한국어 문서</a> ·
  <a href="https://l2hyunwoo.github.io/nitro-webview/reference/props.html">API reference</a> ·
  <a href="#quick-start">Quick start</a>
</p>

<table align="center">
  <tr>
    <th width="25%">iOS · Playground</th>
    <th width="25%">Android · Playground</th>
    <th width="25%">iOS · JavaScript bridge</th>
    <th width="25%">Android · JavaScript bridge</th>
  </tr>
  <tr>
    <td align="center"><img src="website/content/public/screenshots/playground-ios.png" width="170" alt="iOS playground with the capability catalog" /></td>
    <td align="center"><img src="website/content/public/screenshots/playground-android.png" width="170" alt="Android playground with the capability catalog" /></td>
    <td align="center"><img src="website/content/public/screenshots/bridge-ios.png" width="170" alt="iOS WebView showing a native message and JavaScript evaluation result" /></td>
    <td align="center"><img src="website/content/public/screenshots/bridge-android.png" width="170" alt="Android WebView showing a native message and JavaScript evaluation result" /></td>
  </tr>
</table>

<p align="center"><sub>Captured from the iOS and Android Release playground apps.</sub></p>

Embed web content in iOS and Android React Native apps with [Nitro Modules][nitro]. Native views are written in Swift and Kotlin, with props and events dispatched through JSI.

## Features

- Load web pages or render HTML with typed props, methods, and events.
- Exchange messages between your app and the page.
- Inject JavaScript on page loads or evaluate scripts and read their results.
- Control navigation and manage cookies from React Native.

See [platform support](https://l2hyunwoo.github.io/nitro-webview/reference/platforms.html) for differences between iOS and Android.

## Quick start

Version `0.3.3` requires React Native's **New Architecture**, React Native `>=0.88.0 <0.90.0`, React `^19.3.0`, and Nitro Modules `^0.37.2`. See the [installation requirements](https://l2hyunwoo.github.io/nitro-webview/start/installation.html) for platform constraints.

```sh
yarn add nitro-webview@0.3.3 react-native-nitro-modules
cd ios && pod install
```

Version 0.x links through CocoaPods on iOS. New React Native 0.89 apps use Swift Package Manager by default, so [switch the app to CocoaPods](https://l2hyunwoo.github.io/nitro-webview/start/installation.html#ios) first.

On Android, [add Mozilla's Maven repository](https://l2hyunwoo.github.io/nitro-webview/start/installation.html#android) to your app.

`react-native-nitro-modules` is a required peer dependency. Rebuild your native app after installation.

```tsx
import { NitroWebView } from 'nitro-webview'

export default function Screen() {
  return (
    <NitroWebView
      style={{ flex: 1 }}
      source={{ uri: 'https://example.com' }}
      onLoadEnd={() => console.log('loaded')}
    />
  )
}
```

Event props and `hybridRef` accept plain functions. Existing `callback(...)` calls remain supported.

## Documentation

- [Quick start and hybrid refs](https://l2hyunwoo.github.io/nitro-webview/start/quick-start.html)
- [Props](https://l2hyunwoo.github.io/nitro-webview/reference/props.html), [methods](https://l2hyunwoo.github.io/nitro-webview/reference/methods.html), and [events](https://l2hyunwoo.github.io/nitro-webview/reference/events.html)
- [Platform support](https://l2hyunwoo.github.io/nitro-webview/reference/platforms.html), [permissions](https://l2hyunwoo.github.io/nitro-webview/guides/permissions.html), and [downloads and uploads](https://l2hyunwoo.github.io/nitro-webview/guides/downloads.html)
- [Migration from react-native-webview or 0.1](https://l2hyunwoo.github.io/nitro-webview/guides/migration.html) and [release notes](https://github.com/l2hyunwoo/nitro-webview/releases)
- [Skill for coding agents](https://l2hyunwoo.github.io/nitro-webview/start/installation.html#coding-agents): `npx skills sync`

## Development

See the [example app and native regression checks](example/README.md) and [documentation site workflow](website/README.md).

## Contributing

For changes that need a release, include a [changeset](.changeset/README.md) with your pull request.

## License

[MIT](LICENSE).

[nitro]: https://github.com/mrousavy/nitro
