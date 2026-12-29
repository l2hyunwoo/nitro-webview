@file:Suppress("ktlint:standard:filename")

package io.github.l2hyunwoo.nitro.webview

/**
 * run.py compiles this file with a copy of NitroWebViewNavigationDecisions.kt. There, a function of the same package
 * wins over kotlin.synchronized, so the replay can stop a thread before and after each lock without a change of the class.
 */
internal inline fun <R> synchronized(
  lock: Any,
  block: () -> R,
): R {
  NavigationDecisionsReplay.beforeLock()
  try {
    return kotlin.synchronized(lock, block)
  } finally {
    NavigationDecisionsReplay.afterLock()
  }
}
