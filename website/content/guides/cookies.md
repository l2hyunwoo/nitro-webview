# Cookies and sessions

Cookie methods read and write the cookie store that this WebView uses. On Android, the whole app shares one store. On iOS, views share the default store, and each private view gets its own.

In the examples, `webview` is the [object from `hybridRef`](../start/quick-start.md#capture-the-hybrid-ref).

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

Use a full HTTP(S) URL. `expires` is the time in **milliseconds** since the Unix epoch, not in seconds. Leave it out for a session cookie.

On Android, `setCookie` rejects a name, value, domain, or path that contains `;` or a control character other than a tab. On iOS, it rejects an `httpOnly` cookie that iOS would store differently, for example with `;`, with a comma that starts another cookie, or with a space at the start or end. Both platforms can shorten a far `expires` date, for example to 400 days.

To replace an `httpOnly` cookie on iOS, pass `httpOnly: true` again. Without it, the old cookie stays and `setCookie` fails. A past `expires` date deletes the cookie in both cases.

A page on iOS that already read a cookie through `document.cookie` can keep the old value after you replace the cookie with an `httpOnly` one, also after a reload. If a cookie was readable before, store it and then open a new WebView, for example with a new `key`. If scripts could have read a login value, also issue a new value on the server.

On Android, `getCookies()` returns only names and values. On iOS, it returns the cookies whose host, path, and `secure` setting match the URL, with their `domain`, `path`, `expires`, `secure`, and `httpOnly`.

## Store scope

| Configuration | Scope |
| --- | --- |
| iOS, default | The default WebKit store, shared by every view that uses it |
| iOS, `incognito` | A new temporary store each time the view mounts |
| Android | One `CookieManager` for the whole app process |

**`clearCookies()` deletes every cookie in the store.** Other WebViews that share the store lose their cookies too: all of them on Android, and those on the default store on iOS. Do not use it to log out of a single site.

`clearCache()` removes only cached files. Cookies, localStorage, and history stay.

## Private sessions on iOS

```tsx
<NitroWebView
  key={`private-${sessionId}`}
  incognito
  source={{ uri: 'https://app.example.com' }}
/>
```

On iOS, `incognito` and `sharedCookiesEnabled` take effect only when the view is created. To change one, change the React `key` so that the view mounts again. Using both together is a configuration error.

Android does not support private sessions. With `incognito={true}`, it does not open the page and reports a configuration error to `onError`. The shared cookies stay as they are.

## Import app cookies

On iOS, `sharedCookiesEnabled` copies the app's cookies from `HTTPCookieStorage` into the WebView once, before the first page loads. Expired cookies are skipped, and a cookie with the same name, domain, and path is replaced. Later changes are **not** copied. Android ignores this prop.

To manage cookies without a WebView, use [Nitro Cookies](https://l2hyunwoo.github.io/react-native-nitro-cookies/). Choose the same store that this WebView uses. No other module can reach the store of a view that uses `incognito`.
