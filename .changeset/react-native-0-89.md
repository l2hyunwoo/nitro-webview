---
"nitro-webview": patch
---

Support React Native 0.89. The React Native peer range is now `>=0.88.0 <0.90.0`. Upgrade `react-native-nitro-modules` to 0.37.2 or later: the generated Android bindings now need it. On iOS, 0.x links through CocoaPods only: a new React Native 0.89 app uses Swift Package Manager by default, so create it with `--skip-spm` or run `npx react-native spm deinit` before `pod install`.
