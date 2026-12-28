# JavaScript

Use `evaluateJavaScript` when you need a result, and `injectJavaScript` when you do not. For code that must run on every page, use a script prop.

In the examples, `webview` is the [object from `hybridRef`](../start/quick-start.md#capture-the-hybrid-ref).

## Evaluate and read a result

```ts
const json = await webview.evaluateJavaScript('({ title: document.title })')
const result = JSON.parse(json)
console.log(result.title)
```

`evaluateJavaScript` returns the result as **JSON text** on both platforms, so parse it once with `JSON.parse`. The code must return something that JSON can represent. `undefined` and `null` both become the string `"null"`.

| Page result | Returned text |
| --- | --- |
| `2` | `2` |
| `'hello'` | `"hello"` |
| `({ a: 1 })` | `{"a":1}` |
| `undefined`, `null` | `null` |

On iOS, the Promise rejects if the code throws or the result cannot become JSON. On Android, code that throws gives you `"null"`, the same as a null result. Do not rely on the whitespace or the key order of the JSON.

## Run a side effect

```ts
webview.injectJavaScript("document.body.dataset.theme = 'dark'")
```

This method returns nothing, so you cannot tell whether the code succeeded or finished. If you need to know, use `evaluateJavaScript` with code that returns a value other than `null`.

## Run on every navigation

`injectedJavaScript` runs after the HTML is parsed on iOS, and after the page finishes loading on Android. `injectedJavaScriptBeforeContentLoaded` runs before the scripts of the page, in the page itself and not in iframes. Older Android WebViews are an exception, described below.

```tsx
<NitroWebView
  source={{ uri: 'https://app.example.com' }}
  injectedJavaScriptBeforeContentLoaded="window.APP_PLATFORM = 'native';"
/>
```

iOS always runs it first. Android does so if the WebView supports `DOCUMENT_START_SCRIPT`. An older WebView runs it once per page while the page loads, so the first inline script of the page **may run before it**.

If you change either prop, the new code runs from the next page on. It does not run in the page that is already open.

## Disable JavaScript

`javaScriptEnabled={false}` turns off the JavaScript of the page. Messages and code injection stop too, and `onNavigationStateChange` no longer reports `history.pushState()` changes. On iOS, the prop takes effect only when the view is created: change the React `key` to mount the view again.

Methods currently behave like this without JavaScript. These results are [experimental](../reference/stability.md):

| Method | iOS | Android |
| --- | --- | --- |
| `evaluateJavaScript` | Rejects | Resolves with `"null"` without running the code |
| `injectJavaScript`, `postMessage` | Do nothing | Do nothing |

The other methods work as usual.
