package io.github.l2hyunwoo.nitro.webview

import java.util.UUID
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference

/**
 * Decides whether WebView can load a URL. WebView needs the answer synchronously, so this waits
 * only for JavaScript to run the hook once. A navigation without an answer by then is canceled
 * and reopened if the hook allows it later. A held navigation has no timeout, like on iOS.
 *
 * Call it on the main thread except for [startRetry] and [cancelRetry]. [runOnMain] must keep the order of its actions.
 */
internal class NitroWebViewNavigationDecisions(
  private val runOnMain: (action: () -> Unit) -> Unit,
) {
  private class Held(
    val url: String,
    val page: Any?,
    val reopen: (String) -> Unit,
  )

  private enum class Phase { QUEUED, STARTED, CANCELLED }

  private data class Retry(
    val id: String = UUID.randomUUID().toString(),
    val phase: Phase = Phase.QUEUED,
  )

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

  private val retry = AtomicReference<Retry?>()

  // The JavaBridge thread reports dispatch and cancellation before WebView asks on the UI thread.
  fun startRetry(id: String?): Boolean {
    val current = retry.get() ?: return false
    return current.id == id && current.phase == Phase.QUEUED &&
      retry.compareAndSet(current, current.copy(phase = Phase.STARTED))
  }

  fun cancelRetry(id: String?) {
    val current = retry.get() ?: return
    if (current.id == id) retry.compareAndSet(current, current.copy(phase = Phase.CANCELLED))
  }

  fun scriptFinished(
    id: String,
    waitingForPage: Boolean,
  ) {
    if (retry.get()?.id == id && !waitingForPage) cancel()
  }

  /** Drops the held navigation, so a later answer has no effect. */
  fun cancel() {
    retry.set(null)
    held = null
  }

  /** WebView can report the start of a page after that page already asked to navigate. */
  fun onPageStarted(committedPage: () -> Any?) {
    val current = held ?: return
    if (current.page != committedPage()) cancel()
  }

  /** The asking page ignores [decide]'s `reopen` until its start is reported, so this runs it again. */
  fun retryApproved() {
    val current = retry.get() ?: return
    if (current.phase == Phase.QUEUED) held?.let { reopen(it, current) }
  }

  private fun reopen(
    current: Held,
    previous: Retry? = null,
  ) {
    val attempt = Retry()
    if (retry.compareAndSet(previous, attempt)) current.reopen(attempt.id)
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
    reopen: (String) -> Unit,
    timeoutMs: Long = MAX_WAIT_MS,
  ): Boolean {
    if (isMainFrame) {
      val previous = held
      held = null
      val attempt = retry.getAndSet(null)
      if (attempt?.phase == Phase.STARTED && previous?.url == url) return true
    }
    val current = Held(url, page, reopen)
    val answer =
      Answer { allow ->
        runOnMain {
          if (held === current) {
            if (allow) {
              reopen(current)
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
