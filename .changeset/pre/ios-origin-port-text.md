---
"@nitro-webview/react-native": patch
---

iOS now rejects an `allowedMessageOrigins` entry whose host has non-ASCII characters and whose port is empty or too large, such as `https://bücher.example:99999999999999999999`. Before, the entry was read as `https://bücher.example` without a port. As with any other invalid entry, `onError` reports it and no message is delivered. This also applies to `@nitro-webview/nitro-ui`.
