import type { OnShouldStartLoadWithRequest } from './originWhitelist'
import type {
  ShouldStartLoadDecision,
  ShouldStartLoadRequest,
} from './specs/NitroWebView.nitro'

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
    } catch {
      decision.resolve(false)
      return
    }
    Promise.resolve(result).then(
      (allow) => decision.resolve(allow === true),
      () => decision.resolve(false)
    )
  }
}
