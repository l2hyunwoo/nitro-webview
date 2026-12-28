import type { OnShouldStartLoadWithRequest } from './originWhitelist'
import type {
  ShouldStartLoadDecision,
  ShouldStartLoadRequest,
} from './specs/NitroWebView.nitro'

/** Blocked requests emit no event, so a development build says why the page did not open. */
function warnBlocked(
  request: ShouldStartLoadRequest,
  reason: string,
  ...error: unknown[]
) {
  if (typeof __DEV__ === 'undefined' || !__DEV__) return
  console.warn(
    `[NitroWebView] Blocked ${request.url}: onShouldStartLoadWithRequest ${reason}. Return true to open the page.`,
    ...error
  )
}

/**
 * Send the settled JS result through a native resolver, never as a return value.
 * Only `true` allows the navigation. A handler that throws, rejects, or settles with
 * another value blocks it.
 */
export function createShouldStartLoadBridge(
  handler: OnShouldStartLoadWithRequest
) {
  return (
    request: ShouldStartLoadRequest,
    decision: ShouldStartLoadDecision
  ): void => {
    let result: boolean | Promise<boolean>
    try {
      result = handler(request)
    } catch (error) {
      decision.resolve(false)
      warnBlocked(request, 'threw an error', error)
      return
    }
    Promise.resolve(result).then(
      (allow: unknown) => {
        decision.resolve(allow === true)
        if (typeof allow !== 'boolean')
          warnBlocked(request, `gave ${typeof allow} instead of a boolean`)
      },
      (error: unknown) => {
        decision.resolve(false)
        warnBlocked(request, 'returned a rejected Promise', error)
      }
    )
  }
}
