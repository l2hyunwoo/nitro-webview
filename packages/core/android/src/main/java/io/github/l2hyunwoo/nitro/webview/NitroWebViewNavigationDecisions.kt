package io.github.l2hyunwoo.nitro.webview

import java.util.concurrent.TimeUnit

/**
 * Decides whether WebView can load a URL. WebView needs the answer synchronously, so this waits
 * only for JavaScript to run the hook once. A navigation without an answer by then is canceled
 * and reopened if the hook allows it later. A held navigation has no timeout, like on iOS.
 *
 * Call it on the main thread. [runOnMain] must keep the order of its actions.
 */
internal class NitroWebViewNavigationDecisions(
  private val runOnMain: (action: () -> Unit) -> Unit,
) {
  private class Held(
    val url: String,
    val page: Any?,
    val reopen: () -> Unit,
  ) {
    var approved = false
  }

  /** Collects the answer. JavaScript can answer on another thread. */
  private class Answer(
    private val onLate: (allow: Boolean) -> Unit,
  ) {
    private val lock = Object()
    private var value: Boolean? = null
    private var finished = false
    private var waiting = true

    fun resolve(allow: Boolean?) {
      val answer = allow ?: false
      synchronized(lock) {
        if (value != null) return
        value = answer
        lock.notifyAll()
        if (waiting) return
      }
      onLate(answer)
    }

    fun finish() {
      synchronized(lock) {
        finished = true
        lock.notifyAll()
      }
    }

    /** Returns null when the hook finished or [timeoutMs] passed without an answer. */
    fun await(timeoutMs: Long): Boolean? {
      val deadline = System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(timeoutMs)
      synchronized(lock) {
        while (value == null && !finished) {
          val remaining = TimeUnit.NANOSECONDS.toMillis(deadline - System.nanoTime())
          if (remaining <= 0) break
          try {
            lock.wait(remaining)
          } catch (_: InterruptedException) {
            Thread.currentThread().interrupt()
            break
          }
        }
        waiting = false
        return value
      }
    }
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

  /** The asking page ignores [decide]'s `reopen` until its start is reported, so this runs it again. */
  fun retryApproved() {
    held?.takeIf { it.approved }?.reopen?.invoke()
  }

  /**
   * Returns whether [url] can load now. [page] identifies the committed document.
   * [ask] calls `finish` when the hook ran without an immediate answer. If [ask] throws, the URL is blocked.
   * [reopen] runs if the hook allows the navigation later. Only the main frame can be
   * reopened, so a subframe without an immediate answer stays blocked.
   */
  fun decide(
    url: String,
    isMainFrame: Boolean,
    page: Any?,
    ask: (resolve: (allow: Boolean?) -> Unit, finish: () -> Unit) -> Unit,
    reopen: () -> Unit,
    timeoutMs: Long = MAX_WAIT_MS,
  ): Boolean {
    if (isMainFrame) {
      val previous = held
      held = null
      if (previous != null && previous.approved && previous.url == url) return true
    }
    val current = Held(url, page, reopen)
    val answer =
      Answer { allow ->
        runOnMain {
          if (held === current) {
            if (allow) {
              current.approved = true
              reopen()
            } else {
              held = null
            }
          }
        }
      }
    try {
      ask(answer::resolve, answer::finish)
    } catch (_: Exception) {
      answer.resolve(false)
    }
    answer.await(timeoutMs)?.let { return it }
    if (isMainFrame) held = current
    return false
  }

  companion object {
    /** Limits the wait when the JavaScript thread is busy. */
    const val MAX_WAIT_MS = 250L
  }
}
