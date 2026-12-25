import type {
  NitroWebViewProps,
  WebViewNavigationState,
} from './specs/NitroWebView.nitro'

/**
 * Raw payload the native side hands the JS dispatcher when a navigation
 * begins. `navigationId` is a monotonically-increasing id stamped on each
 * new navigation and used to dedupe redundant native fires.
 */
export interface NativeLoadStartPayload {
  navigationId: number
  url: string
  title: string
  loading: true
  canGoBack: boolean
  canGoForward: boolean
}

export type OnLoadStart = NonNullable<NitroWebViewProps['onLoadStart']>

export type LoadStartDispatcher = (payload: NativeLoadStartPayload) => void

/**
 * Build a dispatcher that forwards native load-start events to the
 * user-supplied `onLoadStart` callback, firing exactly once per navigation
 * (keyed by `navigationId`).
 */
export function createLoadStartDispatcher(
  onLoadStart: OnLoadStart | undefined
): LoadStartDispatcher {
  const dispatched = new Set<number>()

  return function dispatchLoadStart(payload: NativeLoadStartPayload): void {
    if (payload == null) {
      throw new TypeError(
        'NitroWebView: onLoadStart native payload is required'
      )
    }
    if (typeof payload.navigationId !== 'number') {
      throw new TypeError(
        'NitroWebView: onLoadStart native payload must include a numeric `navigationId`'
      )
    }
    if (typeof payload.url !== 'string') {
      throw new TypeError(
        'NitroWebView: onLoadStart native payload must include a string `url`'
      )
    }
    if (payload.loading !== true) {
      throw new TypeError(
        'NitroWebView: onLoadStart native payload must have `loading: true` (navigation has begun, not finished)'
      )
    }

    if (dispatched.has(payload.navigationId)) {
      return
    }
    dispatched.add(payload.navigationId)

    if (onLoadStart === undefined) {
      return
    }

    const nativeEvent: WebViewNavigationState = {
      url: payload.url,
      title: payload.title,
      loading: payload.loading,
      canGoBack: payload.canGoBack,
      canGoForward: payload.canGoForward,
    }

    onLoadStart({ nativeEvent })
  }
}

/**
 * Raw payload the native side hands the JS dispatcher when a navigation
 * successfully completes. `loading` is `false`; `title` is resolved off the
 * live document.
 */
export interface NativeLoadPayload {
  navigationId: number
  url: string
  title: string
  loading: false
  canGoBack: boolean
  canGoForward: boolean
}

export type OnLoad = NonNullable<NitroWebViewProps['onLoad']>

export type LoadDispatcher = (payload: NativeLoadPayload) => void

/**
 * Build a dispatcher that forwards native load events to the user-supplied
 * `onLoad` callback, firing exactly once per navigation.
 */
export function createLoadDispatcher(
  onLoad: OnLoad | undefined
): LoadDispatcher {
  const dispatched = new Set<number>()

  return function dispatchLoad(payload: NativeLoadPayload): void {
    if (payload == null) {
      throw new TypeError('NitroWebView: onLoad native payload is required')
    }
    if (typeof payload.navigationId !== 'number') {
      throw new TypeError(
        'NitroWebView: onLoad native payload must include a numeric `navigationId`'
      )
    }
    if (typeof payload.url !== 'string') {
      throw new TypeError(
        'NitroWebView: onLoad native payload must include a string `url`'
      )
    }
    if (typeof payload.title !== 'string') {
      throw new TypeError(
        'NitroWebView: onLoad native payload must include a string `title`'
      )
    }
    if (payload.loading !== false) {
      throw new TypeError(
        'NitroWebView: onLoad native payload must have `loading: false` (navigation has finished, not begun)'
      )
    }

    if (dispatched.has(payload.navigationId)) {
      return
    }
    dispatched.add(payload.navigationId)

    if (onLoad === undefined) {
      return
    }

    const nativeEvent: WebViewNavigationState = {
      url: payload.url,
      title: payload.title,
      loading: payload.loading,
      canGoBack: payload.canGoBack,
      canGoForward: payload.canGoForward,
    }

    onLoad({ nativeEvent })
  }
}

/**
 * Outcome tag for a load-end native event. `onLoadEnd` fires identically
 * for both branches; the outcome is captured for invariant validation.
 */
export type LoadEndOutcome = 'success' | 'failure'

/**
 * Raw payload the native side hands the JS dispatcher when a navigation
 * completes — successfully or by failure.
 */
export interface NativeLoadEndPayload {
  navigationId: number
  outcome: LoadEndOutcome
  url: string
  title: string
  loading: false
  canGoBack: boolean
  canGoForward: boolean
}

export type OnLoadEnd = NonNullable<NitroWebViewProps['onLoadEnd']>

export type LoadEndDispatcher = (payload: NativeLoadEndPayload) => void

/**
 * Build a dispatcher that forwards native load-end events to the
 * user-supplied `onLoadEnd` callback, firing exactly once per navigation
 * regardless of outcome (keyed by `navigationId`).
 */
export function createLoadEndDispatcher(
  onLoadEnd: OnLoadEnd | undefined
): LoadEndDispatcher {
  // Keyed purely by navigationId, NOT (navigationId, outcome) — one
  // terminal event per navigation, whatever the outcome.
  const dispatched = new Set<number>()

  return function dispatchLoadEnd(payload: NativeLoadEndPayload): void {
    if (payload == null) {
      throw new TypeError('NitroWebView: onLoadEnd native payload is required')
    }
    if (typeof payload.navigationId !== 'number') {
      throw new TypeError(
        'NitroWebView: onLoadEnd native payload must include a numeric `navigationId`'
      )
    }
    if (payload.outcome !== 'success' && payload.outcome !== 'failure') {
      throw new TypeError(
        "NitroWebView: onLoadEnd native payload must include `outcome: 'success' | 'failure'`"
      )
    }
    if (typeof payload.url !== 'string') {
      throw new TypeError(
        'NitroWebView: onLoadEnd native payload must include a string `url`'
      )
    }
    if (typeof payload.title !== 'string') {
      throw new TypeError(
        'NitroWebView: onLoadEnd native payload must include a string `title`'
      )
    }
    if (payload.loading !== false) {
      throw new TypeError(
        'NitroWebView: onLoadEnd native payload must have `loading: false` (this is a terminal lifecycle event)'
      )
    }

    if (dispatched.has(payload.navigationId)) {
      return
    }
    dispatched.add(payload.navigationId)

    if (onLoadEnd === undefined) {
      return
    }

    const nativeEvent: WebViewNavigationState = {
      url: payload.url,
      title: payload.title,
      loading: payload.loading,
      canGoBack: payload.canGoBack,
      canGoForward: payload.canGoForward,
    }

    onLoadEnd({ nativeEvent })
  }
}
