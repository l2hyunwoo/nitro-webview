import type { OnShouldStartLoadWithRequest } from './originWhitelist'
import type {
  ShouldStartLoadDecision,
  ShouldStartLoadRequest,
} from './specs/NitroWebView.nitro'

/** The URL without credentials, query, and fragment. Other URLs, such as `data:`, keep only the scheme. */
function urlForLog(url: string): string {
  const [, scheme, authority, path] =
    /^([a-z][a-z\d+.-]*:)(?:[\\/]{2}([^\\/?#]*)([^?#]*))?/i.exec(url) ?? []
  if (scheme === undefined) return 'an unknown URL'
  if (authority === undefined) return `a ${scheme} URL`
  return `${scheme}//${authority.slice(authority.lastIndexOf('@') + 1)}${path}`
}

/**
 * A blocked request emits no event, so a development build reports the handler's mistake.
 * Do not say that the page was blocked: Android may have opened it after its wait ended.
 */
function warnHandler(
  request: ShouldStartLoadRequest,
  reason: string,
  ...error: unknown[]
) {
  if (typeof __DEV__ === 'undefined' || !__DEV__) return
  console.warn(
    `[NitroWebView] onShouldStartLoadWithRequest ${reason} for ${urlForLog(request.url)}. Return true to open the page or false to block it.`,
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
      warnHandler(request, 'threw an error', error)
      return
    }
    Promise.resolve(result).then(
      (allow: unknown) => {
        decision.resolve(allow === true)
        if (typeof allow !== 'boolean')
          warnHandler(
            request,
            `gave ${allow === null ? 'null' : typeof allow} instead of a boolean`
          )
      },
      (error: unknown) => {
        decision.resolve(false)
        warnHandler(request, 'returned a rejected Promise', error)
      }
    )
  }
}
