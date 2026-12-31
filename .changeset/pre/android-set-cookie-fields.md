---
"@nitro-webview/react-native": patch
---

On Android, `setCookie` now rejects a cookie whose name, value, domain, or path contains `;` or a control character. Before, text after `;` could set another attribute, such as the domain. This also applies to `@nitro-webview/nitro-ui`.
