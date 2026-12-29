package io.github.l2hyunwoo.nitro.webview

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.concurrent.thread

/** The hook answers on another thread, like the JavaScript thread of React Native. */
class NitroWebViewNavigationWaitTest {
  private val main = mutableListOf<() -> Unit>()
  private val decisions = NitroWebViewNavigationDecisions { main += it }
  private var reopened = 0

  private fun decide(
    timeoutMs: Long = LONG_MS,
    ask: (resolve: (Boolean?) -> Unit, finish: () -> Unit) -> Unit,
  ) = decisions.decide("https://next.test/", true, "page", ask, { reopened++ }, timeoutMs)

  private fun runMain() {
    main.toList().also { main.clear() }.forEach { it() }
  }

  @Test
  fun `an answer before finish decides`() {
    for ((answer, allowed) in listOf(true to true, false to false, null to false)) {
      assertEquals(
        allowed,
        decide { resolve, finish ->
          thread {
            Thread.sleep(20)
            resolve(answer)
            finish()
          }
        },
      )
    }
    assertTrue(main.isEmpty())
  }

  @Test
  fun `finish without an answer ends the wait and the late answer reopens on the main thread`() {
    lateinit var answer: (Boolean?) -> Unit
    val started = System.nanoTime()
    assertFalse(
      decide { resolve, finish ->
        answer = resolve
        thread { finish() }
      },
    )
    assertTrue("the wait must end early", System.nanoTime() - started < LONG_MS * 1_000_000 / 2)
    thread { answer(true) }.join()
    assertEquals(0, reopened)
    runMain()
    assertEquals(1, reopened)
  }

  @Test
  fun `a busy JavaScript thread blocks the navigation until it answers`() {
    lateinit var answer: (Boolean?) -> Unit
    assertFalse(decide(timeoutMs = 30) { resolve, _ -> answer = resolve })
    answer(true)
    runMain()
    assertEquals(1, reopened)
  }

  @Test
  fun `an answer that waits for the main thread loses to a newer navigation`() {
    val answers = mutableListOf<(Boolean?) -> Unit>()
    val ask = { resolve: (Boolean?) -> Unit, finish: () -> Unit ->
      answers += resolve
      finish()
    }
    assertFalse(decide(ask = ask))
    answers[0](true)
    assertFalse(decide(ask = ask))
    runMain()
    assertEquals(0, reopened)
    answers[1](true)
    runMain()
    assertEquals(1, reopened)
  }

  @Test
  fun `only the first answer counts`() {
    assertFalse(
      decide { resolve, finish ->
        resolve(false)
        resolve(true)
        finish()
      },
    )
    runMain()
    assertEquals(0, reopened)
  }

  @Test
  fun `an interrupted wait blocks and keeps the interrupt`() {
    Thread.currentThread().interrupt()
    try {
      assertFalse(decide { _, _ -> })
      assertTrue(Thread.currentThread().isInterrupted)
    } finally {
      Thread.interrupted()
    }
  }

  private companion object {
    const val LONG_MS = 10_000L
  }
}
