package io.github.l2hyunwoo.nitro.webview

/**
 * Navigation decisions for hosts that run JavaScript on the main thread. Waiting there would
 * block the answer, so a navigation without an immediate answer is canceled and reopened later.
 * Main thread only. A held navigation has no timeout, like on iOS.
 */
internal class NitroWebViewNavigationDecisions {
  private class Held(
    val url: String,
    val page: Any?,
  ) {
    var approved = false
  }

  private var held: Held? = null

  /** Drops the held navigation, so a later answer has no effect. */
  fun cancel() {
    held = null
  }

  /** WebView can report the start of a page after that page already asked to navigate. */
  fun onPageStarted(committedPage: () -> Any?) {
    val current = held ?: return
    if (current.page != committedPage()) cancel()
  }

  /**
   * Returns whether [url] can load now. [page] identifies the committed document.
   * [reopen] runs if the hook allows the navigation later. Only the main frame can be
   * reopened, so a subframe without an immediate answer stays blocked.
   */
  fun decide(
    url: String,
    isMainFrame: Boolean,
    page: Any?,
    ask: (resolve: (allow: Boolean?) -> Unit) -> Unit,
    reopen: () -> Unit,
  ): Boolean {
    if (isMainFrame) {
      val previous = held
      held = null
      if (previous != null && previous.approved && previous.url == url) return true
    }
    val current = Held(url, page)
    var answer: Boolean? = null
    try {
      ask { allow ->
        if (answer == null) {
          val value = allow ?: true
          answer = value
          if (held === current) {
            if (value) {
              current.approved = true
              reopen()
            } else {
              held = null
            }
          }
        }
      }
    } catch (_: Exception) {
      return true
    }
    answer?.let { return it }
    if (isMainFrame) held = current
    return false
  }
}
