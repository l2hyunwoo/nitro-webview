---
"@nitro-webview/react-native": patch
---

Removed native code that nothing calls. The JavaScript API and the behavior do not change. In Kotlin, `HybridNitroWebView.bindHostActivity`, `HybridNitroWebView.handleFileChooserActivityResult`, `WebViewEngine.bindHostActivity`, `NitroWebChromeClient.hostActivity` and the `NitroWebChromeClient(context, hostActivity)` constructor are gone. This also applies to `@nitro-webview/nitro-ui`.
