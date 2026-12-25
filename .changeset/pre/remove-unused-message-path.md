---
"@nitro-webview/react-native": patch
---

Remove unused internal code, including the old Android message handler classes (`NitroWebViewMessageHandler`, `AndroidWebViewMessageSource`, and their helper types). They were undocumented and the library did not use them. This also applies to `@nitro-webview/nitro-ui`.
