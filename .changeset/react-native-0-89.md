---
"@nitro-webview/react-native": patch
---

Support React Native 0.89 and NitroUI 0.8. `@nitro-webview/react-native` now requires `react-native-nitro-modules` and `nitro-core` `1.0.0-nightly.145.g8bde43445887`; upgrade both together with this package. On Android, React Native 0.89 apps need a temporary Gradle setting, which the installation guide describes. `@nitro-webview/nitro-ui` stays on Nitro `1.0.0-alpha.nightly.137.gd4793c40b8b8`, the version that NitroUI pins, and accepts NitroUI `>=0.3.0 <0.9.0`.
