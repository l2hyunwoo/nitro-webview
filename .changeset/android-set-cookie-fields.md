---
"nitro-webview": patch
---

On Android, `setCookie` now rejects a cookie whose name, value, domain, or path contains `;` or a control character. Before, text after `;` could set another attribute, such as the domain.
