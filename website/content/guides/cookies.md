# Cookies and sessions

Cookie methods operate on the mounted view's store. Store scope differs between platforms.

## Write and read

```ts
await webview.setCookie('https://app.example.com', {
  name: 'session',
  value: 'example-token',
  path: '/',
  secure: true,
  httpOnly: true,
})
const cookies = await webview.getCookies('https://app.example.com')
```

URLs must be absolute HTTP(S) URLs. `expires` is milliseconds since the Unix epoch, not seconds. Omit it for a session cookie.

On Android, `setCookie` rejects a name, value, domain, or path that contains `;` or a control character other than a tab. On iOS, it rejects an `httpOnly` cookie that iOS would store differently, for example with `;`, with a comma that starts another cookie, or with a space at the start or end. Both platforms can shorten a far `expires` date, for example to 400 days.

To replace an `httpOnly` cookie on iOS, pass `httpOnly: true` again. Without it, the old cookie stays and `setCookie` fails. A past `expires` date deletes the cookie in both cases.

A page on iOS that already read a cookie through `document.cookie` can keep the old value after you replace the cookie with an `httpOnly` one, also after a reload. If scripts could have read a login value, also issue a new value on the server.

- **Default store with sharing off.** Await `setCookie` and then remount the WebView with a new `key`.
- **With `sharedCookiesEnabled`.** Each mount imports cookies from `HTTPCookieStorage.shared` before the first load. An older cookie with the same name, domain, and path can overwrite the replacement. Mount with a new `key` and a blank `source` such as `{ html: '<html></html>' }`. The placeholder's `onLoad` fires after the import finishes.
- **With `incognito`.** Each mount has its own store. Leave sharing off and mount the same blank HTML with a new `key`.

In the last two cases, call `setCookie` on the new view once, in the placeholder's `onLoad` handler. After it succeeds, keep the same `key` and change only `source` to the authenticated URL, for example `{ uri: 'https://app.example.com' }`.

Android reads return names and values only; cookie attributes cannot be recovered from its cookie header. iOS filters its selected store by host, path, and secure scope.

## Store scope

| Configuration | Scope |
| --- | --- |
| iOS persistent | Default WebKit store, shared with other views using that store |
| iOS `incognito` | Separate non-persistent store for each mount |
| Android | Process-wide `CookieManager` |

**`clearCookies()` deletes every cookie in the selected store.** On Android it affects other WebViews. Persistent iOS views sharing the default store are also affected. It is not a single-origin logout operation.

`clearCache()` removes resource cache, not cookies, localStorage, or history.

## Private sessions on iOS

```tsx
<NitroWebView
  key={`private-${sessionId}`}
  incognito
  source={{ uri: 'https://app.example.com' }}
/>
```

`incognito` and `sharedCookiesEnabled` are initial-only on iOS. Remount to change them. Combining them emits a configuration error. Android rejects `incognito={true}` and starts no source load; it does not clear shared cookies to imitate privacy.

## Import app cookies

On iOS, `sharedCookiesEnabled` imports non-expired `HTTPCookieStorage` cookies once before the first load. It overwrites entries with matching name/domain/path. It does **not** synchronize later changes. Android ignores this prop.

For standalone cookie management, see [Nitro Cookies](https://l2hyunwoo.github.io/react-native-nitro-cookies/). Its selected store must match the WebView store. A separate module cannot select this view's private store.
