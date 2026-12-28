---
layout: home
title: WebView for React Native
home:
  title: "Nitro +\nWebView = 🚀"
  lead: Show web pages in your React Native app on iOS and Android. Your app can exchange messages with a page and decide which links open. Requires React Native 0.88 or 0.89 with the New Architecture.
  install: npm install nitro-webview react-native-nitro-modules
  mascot: { width: 640, height: 510 }
  actions:
    - { text: Install the library, link: /start/installation }
    - { text: Browse the API, link: /reference/props }
  tasksTitle: What do you want to do?
  tasks:
    - text: Render your first page
      link: /start/quick-start
      details: Load a URL or HTML, and call methods on the view.
    - text: Exchange messages with a page
      link: /guides/messaging
      details: Check who sent a message before you act on it.
    - text: Control links and history
      link: /guides/navigation
      details: Allow, block, or open links in your app.
    - text: Keep or isolate a login
      link: /guides/cookies
      details: Choose shared cookies or a private session.
    - text: Replace react-native-webview
      link: /guides/migration
      details: Compare the props, methods, and events.
    - text: Try the 1.0 prerelease
      link: /start/v1-prerelease
      details: Install the next version and read what changes.
---

<LibraryHome>

<div>

## Some features differ by platform

You pass the same props on both platforms, but some features work on only one. Check this table before you depend on one of them.

```tsx
import { NitroWebView } from 'nitro-webview'

export default function Screen() {
  return (
    <NitroWebView
      style={{ flex: 1 }}
      source={{ uri: 'https://example.com' }}
      onMessage={({ nativeEvent }) => {
        console.log(nativeEvent.data)
      }}
    />
  )
}
```

</div>

| Feature | iOS | Android |
| --- | --- | --- |
| Private session | Per view | Not supported |
| `getCookies()` | Name, value, and attributes | Name and value |
| Clear history | No effect | Supported |
| When the web page process crashes, your app must | Call `reload()` | Remount with a new `key` (API 26+) |

</LibraryHome>
