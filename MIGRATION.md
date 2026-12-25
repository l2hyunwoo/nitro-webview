# Migration

The [official migration guide](https://l2hyunwoo.github.io/nitro-webview/guides/migration.html) covers switching from `react-native-webview` and upgrading to 0.2.x.
[한국어 마이그레이션 가이드](https://l2hyunwoo.github.io/nitro-webview/ko/guides/migration.html)

The linked guide describes `0.2.x`. Match it to your installed version and rebuild the native app when upgrading.
For older behavior, use the README included in that package version.

## From `nitro-webview` 0.x to the 1.x packages

`nitro-webview` 0.x stays on its own release line. These points break when you move to `@nitro-webview/react-native`:

- The package name in every import.
- `callback()` returns its argument. It no longer creates the `{ f }` object of Nitro Modules 0.x, and event props no longer accept that object. Nitro Modules 1.0 has no `callback` export, so remove imports of it from `react-native-nitro-modules`.
- `NitroWebViewType` is a plain type with the ref methods. It is no longer a `HybridView` from Nitro Modules 0.x, and `NitroWebViewMethods` no longer extends `HybridViewMethods`.
- The Nitro Modules peer moves from 0.37 to the exact 1.0 prerelease in `peerDependencies`, and `nitro-core` is a new peer. An app cannot use both Nitro Modules versions, so its other Nitro libraries must support 1.0 too.
- On iOS it links through Swift Package Manager (`npx react-native spm`), not `pod install`.

Props, events, methods, payloads, and helper functions keep their names and types. CI checks this against the 0.x branch.

`@nitro-webview/nitro-ui` has no 0.x version. It has no `callback` export, and it differs from the React Native package only as [Component](API.md#component) shows.
