# @nitro-webview/nitro-ui

A WebView component for NitroUI apps, built with Nitro. Its types, props, ref methods, and events are the same as in `@nitro-webview/react-native`.

> [!NOTE]
> This is a **1.x prerelease**, published under the `next` dist-tag. It requires `nitro-core` `1.0.0-alpha.nightly.137.gd4793c40b8b8`, NitroUI (`nitro-ui-core` and `nitro-ui-renderer` 0.3.x), iOS 16 or later, and Android API 26 or later.

## Installation

```sh
bun add @nitro-webview/nitro-ui@next
```

`nitro-ui prepare` links the module because its `nitro.json` declares the `bare` environment. `bun install`, `bun run ios`, and `bun run android` run that step. Rebuild the native app after you add the package.

On Android, add the Mozilla Maven repository to the repositories in your app's `android/settings.gradle.kts`. The package uses `org.mozilla.components:support-utils` from it:

```kotlin
dependencyResolutionManagement {
  repositories {
    google()
    mavenCentral()
    maven("https://maven.mozilla.org/maven2")
  }
}
```

On Android, the package adds a `FileProvider` with the authority `<applicationId>.nitrowebview.fileprovider` and capture `<queries>` to your app manifest, so a file input can offer the camera. You do not need to declare them.

## Usage

```tsx
import { useRef } from 'react'
import { View } from 'nitro-ui-renderer'
import { NitroWebView, type NitroWebViewType } from '@nitro-webview/nitro-ui'

export function Page() {
  const webView = useRef<NitroWebViewType>(null)
  return (
    <View layout={{ flex: 1 }}>
      <NitroWebView
        ref={webView}
        layout={{ flex: 1 }}
        source={{ uri: 'https://example.com' }}
        onMessage={(event) => console.log(event.nativeEvent.data)}
      />
    </View>
  )
}
```

Differences from `@nitro-webview/react-native`:

- Size and position come from the NitroUI `layout` prop, not `style`.
- The ref is the native view. It has the same methods (`reload()`, `injectJavaScript()`, `getCookies()`, and the others) and also the NitroUI view API.
- There is no `callback()`. Pass event handlers directly.
- The component releases the native WebView when it unmounts.

## Documentation

- [Public API and stability](https://github.com/l2hyunwoo/nitro-webview/blob/next/API.md)
- [Repository README](https://github.com/l2hyunwoo/nitro-webview/blob/next/README.md)
- [Releases](https://github.com/l2hyunwoo/nitro-webview/releases)

## License

MIT
