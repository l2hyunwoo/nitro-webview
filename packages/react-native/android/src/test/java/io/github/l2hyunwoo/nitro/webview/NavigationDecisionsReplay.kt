package io.github.l2hyunwoo.nitro.webview

import java.util.concurrent.Callable
import java.util.concurrent.CountDownLatch
import java.util.concurrent.ExecutionException
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.Future
import java.util.concurrent.TimeUnit.MILLISECONDS
import java.util.concurrent.TimeUnit.SECONDS
import java.util.concurrent.TimeoutException
import java.util.concurrent.atomic.AtomicInteger
import kotlin.random.Random

/**
 * Drives the real [NitroWebViewNavigationDecisions] with a main thread and answering threads.
 * scripts/navigation-model/run.py also compiles this file without Gradle, so it uses only the Kotlin and Java libraries.
 */
internal object NavigationDecisionsReplay {
  private const val STEP_LIMIT_MS = 20_000L
  private const val LONG_WAIT_MS = 60_000L

  private val beforeLock = ThreadLocal<() -> Unit>()
  private val afterLock = ThreadLocal<() -> Unit>()

  /** LockSteps.kt calls these around each lock of the class. In the Gradle build nothing calls them. */
  fun beforeLock() {
    beforeLock.get()?.invoke()
  }

  fun afterLock() {
    afterLock.get()?.invoke()
  }

  /**
   * Replays every path of the model. Returns the first difference, or null.
   * With [stopAtLocks], every answer of a request starts when the hook is asked and stops before its lock until its
   * step, and the main thread stops after the lock of await until the return step. This needs LockSteps.kt.
   */
  fun replayAll(
    lines: List<String>,
    stopAtLocks: Boolean = false,
  ): String? {
    val paths = lines.filter { it.isNotBlank() && !it.startsWith("#") }
    if (paths.isEmpty()) return "no paths"
    val threads = Threads()
    try {
      for (path in paths) {
        Replay(path.split(' '), threads, stopAtLocks).run()?.let { return "$it\n  path: $path" }
      }
      return null
    } finally {
      threads.stop()
    }
  }

  private class Threads {
    lateinit var mainThread: Thread
    val main: ExecutorService =
      Executors.newSingleThreadExecutor { task -> daemon(task).also { mainThread = it } }
    val others: ExecutorService = Executors.newCachedThreadPool(::daemon)

    private fun daemon(task: Runnable) = Thread(task).apply { isDaemon = true }

    fun stop() {
      main.shutdownNow()
      others.shutdownNow()
    }
  }

  /** A resolve call. It can stop before its lock, and it stops in runOnMain before it adds its action. */
  private class Posting {
    val started = CountDownLatch(1)
    val enter = CountDownLatch(1)
    val reached = CountDownLatch(1)
    val proceed = CountDownLatch(1)
    lateinit var call: Future<*>
  }

  private class Request(
    val resolve: (Boolean?) -> Unit,
    val finish: () -> Unit,
  )

  private class Replay(
    private val steps: List<String>,
    private val threads: Threads,
    private val stopAtLocks: Boolean,
  ) {
    private val answering = ThreadLocal<Posting>()
    private val queue = ArrayDeque<() -> Unit>()
    private val decisions =
      NitroWebViewNavigationDecisions { action ->
        answering.get()?.let {
          it.reached.countDown()
          it.proceed.await()
        }
        kotlin.synchronized(queue) { queue += action }
      }
    private val requests = mutableListOf<Request>()
    private val postings = mutableMapOf<Int, Posting>()
    private val waitingAnswers = mutableMapOf<Int, ArrayDeque<Posting>>()
    private var waitEnded = CountDownLatch(0)
    private var waitReturns = CountDownLatch(0)
    private val reopened = sortedMapOf<Int, Int>()
    private val heldBy = mutableMapOf<Any, Int>()
    private var page = "p"
    private var openFromApp = false
    private var decision: Future<Boolean>? = null
    private var askReturns = CountDownLatch(0)
    private var wakingStep: Int? = null

    fun run(): String? {
      var expected = ""
      for ((index, step) in steps.withIndex()) {
        val action = step.substringBefore('/')
        if ('/' in step) expected = step.substringAfter('/')
        val problem =
          try {
            take(action.split(':'), index)
            // The main thread can already hold the request after the step that wakes it.
            differs(if (index == wakingStep && !stopAtLocks) expected.replaceBefore('/', "-") else expected)
          } catch (error: ExecutionException) {
            "${error.cause}"
          } catch (_: TimeoutException) {
            "no progress in $STEP_LIMIT_MS ms"
          } catch (error: IllegalStateException) {
            "${error.message}"
          }
        if (problem != null) return "step ${index + 1} ($action): $problem"
      }
      return finishPath()
    }

    /** Leaves no thread behind, because the next path uses the same main thread. */
    private fun finishPath(): String? {
      (postings.values + waitingAnswers.values.flatten()).forEach {
        it.proceed.countDown()
        it.enter.countDown()
      }
      askReturns.countDown()
      waitReturns.countDown()
      requests.forEach { it.finish() }
      return try {
        decision?.get(STEP_LIMIT_MS, MILLISECONDS)
        null
      } catch (_: TimeoutException) {
        "after the path: decide does not return"
      }
    }

    private fun take(
      action: List<String>,
      index: Int,
    ) {
      when (action[0]) {
        "ask" -> {
          ask(action[2], action[3] == "main", index)
        }

        "approved" -> {
          check(onMain { decide(action[1], true, { _, _ -> error("the hook was asked again") }) }) { "the navigation is blocked" }
        }

        "answered" -> {
          endWait(action[1] == "allow", index)
        }

        "finished", "timeout" -> {
          endWait(false, index)
        }

        "return" -> {
          if (stopAtLocks) result(false)
        }

        "answer" -> {
          answer(action[1].toInt(), action[2].toBooleanStrictOrNull())
        }

        "post" -> {
          post(action[1].toInt())
        }

        "finish" -> {
          elsewhere { requests[action[1].toInt() - 1].finish() }.get(STEP_LIMIT_MS, MILLISECONDS)
        }

        "late" -> {
          runLate(fromApp = action[1] == "app")
        }

        "cancel" -> {
          onMain { decisions.cancel() }
        }

        "commit" -> {
          page = action[1]
        }

        "started" -> {
          onMain { decisions.onPageStarted { page } }
        }

        else -> {
          error("unknown step")
        }
      }
    }

    private fun <T> onMain(block: () -> T): T = threads.main.submit(Callable { block() }).get(STEP_LIMIT_MS, MILLISECONDS)

    private fun elsewhere(block: () -> Unit): Future<*> = threads.others.submit(block)

    private fun decide(
      url: String,
      isMainFrame: Boolean,
      ask: (resolve: (Boolean?) -> Unit, finish: () -> Unit) -> Unit,
      timeoutMs: Long = LONG_WAIT_MS,
    ): Boolean {
      val request = requests.size + 1
      return decisions.decide(
        url,
        isMainFrame,
        page,
        ask,
        reopen = {
          reopened.merge(request, 1, Int::plus)
          if (openFromApp) decisions.cancel()
        },
        timeoutMs,
      )
    }

    /**
     * A thread that wakes from Object.wait cannot be held. So the main thread is really waiting only if the
     * step that wakes it is the last one of the wait. Otherwise it stays in the hook call until the wait ends.
     */
    private fun ask(
      url: String,
      isMainFrame: Boolean,
      index: Int,
    ) {
      val end = (index + 1 until steps.size).firstOrNull { steps[it].substringBefore('/').substringBefore(':') in WAIT_ENDS }
      val request = requests.size + 1
      val wakes =
        (index + 1 until (end ?: steps.size)).firstOrNull {
          steps[it].startsWith("answer:$request:") ||
            steps[it].startsWith("finish:$request")
        }
      val timesOut = end != null && steps[end].startsWith("timeout")
      val really = !timesOut && end != null && wakes == end - 1
      wakingStep = if (really) wakes else null
      askReturns = CountDownLatch(if (really) 0 else 1)
      val returns = askReturns
      val asked = CountDownLatch(1)
      val ended = CountDownLatch(if (stopAtLocks) 1 else 0)
      val proceed = CountDownLatch(if (stopAtLocks) 1 else 0)
      waitEnded = ended
      waitReturns = proceed
      decision =
        threads.main.submit(
          Callable {
            if (stopAtLocks) {
              afterLock.set {
                ended.countDown()
                proceed.await()
              }
            }
            decide(url, isMainFrame, { resolve, finish ->
              requests += Request(resolve, finish)
              asked.countDown()
              returns.await()
            }, if (timesOut) 1 else LONG_WAIT_MS).also { afterLock.remove() }
          },
        )
      waitFor { asked.count == 0L || decision!!.isDone }
      check(asked.count == 0L) { "the hook was not asked" }
      if (stopAtLocks) {
        waitingAnswers[request] =
          steps
            .filter { it.startsWith("answer:$request:") }
            .mapTo(ArrayDeque()) { startAnswer(request, it.substringBefore('/').substringAfterLast(':').toBooleanStrictOrNull()) }
      }
      if (really) waitFor { threads.mainThread.state == Thread.State.TIMED_WAITING }
    }

    private fun endWait(
      allowed: Boolean,
      index: Int,
    ) {
      askReturns.countDown()
      if (stopAtLocks) {
        waitFor { waitEnded.count == 0L || decision!!.isDone }
        check(waitEnded.count == 0L) { "await takes no lock" }
        // The model has a return step only for a wait without an answer.
        if (steps[index].startsWith("answered")) result(allowed)
      } else {
        result(allowed)
      }
    }

    private fun result(allowed: Boolean) {
      waitReturns.countDown()
      val result = decision!!.get(STEP_LIMIT_MS, MILLISECONDS)
      decision = null
      check(result == allowed) { if (result) "the navigation is allowed" else "the navigation is blocked" }
    }

    private fun startAnswer(
      request: Int,
      allow: Boolean?,
    ): Posting {
      val posting = Posting()
      posting.call =
        elsewhere {
          answering.set(posting)
          if (stopAtLocks) {
            beforeLock.set {
              posting.started.countDown()
              posting.enter.await()
            }
          }
          try {
            requests[request - 1].resolve(allow)
          } finally {
            answering.remove()
            beforeLock.remove()
          }
        }
      if (stopAtLocks) {
        waitFor { posting.started.count == 0L || posting.call.isDone }
        check(posting.started.count == 0L) { "resolve does not stop at a lock" }
      }
      return posting
    }

    private fun answer(
      request: Int,
      allow: Boolean?,
    ) {
      val posting = waitingAnswers[request]?.removeFirst() ?: startAnswer(request, allow)
      posting.enter.countDown()
      waitFor { posting.reached.count == 0L || posting.call.isDone }
      if (posting.reached.count == 0L) {
        postings.put(request, posting)?.proceed?.countDown()
      } else {
        posting.call.get()
      }
    }

    private fun post(request: Int) {
      val posting = checkNotNull(postings.remove(request)) { "no late answer" }
      posting.proceed.countDown()
      posting.call.get(STEP_LIMIT_MS, MILLISECONDS)
    }

    private fun runLate(fromApp: Boolean) {
      openFromApp = fromApp
      val action = kotlin.synchronized(queue) { queue.removeFirst() }
      onMain(action)
    }

    private fun differs(expected: String): String? {
      val held = if (expected.startsWith("-")) "-" else held()
      val count = kotlin.synchronized(queue) { queue.size }
      val opened = expected.substringAfterLast('/').indices.map { reopened[it + 1] ?: 0 }
      val actual = "$held/${postings.size}/$count/${opened.joinToString("")}"
      return if (actual == expected) null else "expected held/posting/queue/reopened $expected, but got $actual"
    }

    private fun held(): String {
      val held = HELD.get(decisions) ?: return "0"
      // decide() keeps only the newest request, so a new object belongs to it.
      val request = heldBy.getOrPut(held) { requests.size }
      val approved =
        held.javaClass
          .getDeclaredField("approved")
          .apply { isAccessible = true }
          .getBoolean(held)
      return if (approved) "$request+" else "$request"
    }
  }

  private fun waitFor(condition: () -> Boolean) {
    val limit = System.nanoTime() + MILLISECONDS.toNanos(STEP_LIMIT_MS)
    while (!condition()) {
      if (System.nanoTime() > limit) throw TimeoutException()
      Thread.onSpinWait()
    }
  }

  private val WAIT_ENDS = setOf("answered", "finished", "timeout")
  private val HELD =
    NitroWebViewNavigationDecisions::class.java.getDeclaredField("held").apply { isAccessible = true }

  /** A hook call that throws blocks the URL, and a later allow changes nothing. Returns the first difference, or null. */
  fun throwingHook(): String? {
    val queue = ArrayDeque<() -> Unit>()
    val decisions = NitroWebViewNavigationDecisions { action -> queue += action }
    var answer: (Boolean?) -> Unit = {}
    var reopened = 0
    val allowed =
      decisions.decide("https://next.test/", true, "page", { resolve, _ ->
        answer = resolve
        error("the hook call failed")
      }, { reopened++ })
    answer(true)
    queue.forEach { it() }
    return if (allowed || reopened > 0) "a hook call that throws opens the URL" else null
  }

  /**
   * Answers with an allow while the wait ends, because the replay cannot stop the main thread inside await.
   * Each allow must open the URL once: at once, or by opening it again. Returns the first difference, or null.
   */
  fun race(rounds: Int = 20_000): String? {
    val random = Random(1)
    val others = Executors.newFixedThreadPool(2) { task -> Thread(task).apply { isDaemon = true } }
    try {
      repeat(rounds) { round ->
        val byTimeout = round % 20 == 0
        val queue = ArrayDeque<() -> Unit>()
        val decisions = NitroWebViewNavigationDecisions { action -> kotlin.synchronized(queue) { queue += action } }
        val ready = AtomicInteger()
        var opened = 0
        val calls = mutableListOf<Future<*>>()

        fun race(
          delayNs: Long,
          call: () -> Unit,
        ) {
          calls +=
            others.submit {
              ready.incrementAndGet()
              while (ready.get() < 2) Thread.onSpinWait()
              val start = System.nanoTime()
              while (System.nanoTime() - start < delayNs) Thread.onSpinWait()
              call()
            }
        }
        val allowed =
          decisions.decide("https://next.test/", true, "page", { resolve, finish ->
            when {
              byTimeout -> {
                race(random.nextLong(900_000, 1_300_000)) { resolve(true) }
                ready.incrementAndGet()
              }

              // The wait ends at once, so the answer often meets its last step.
              round % 2 == 0 -> {
                race(random.nextLong(1_500)) { resolve(true) }
                finish()
                while (ready.get() < 1) Thread.onSpinWait()
                ready.incrementAndGet()
              }

              else -> {
                race(random.nextLong(5_000)) { resolve(true) }
                race(random.nextLong(5_000), finish)
              }
            }
          }, { opened++ }, if (byTimeout) 1 else LONG_WAIT_MS)
        calls.forEach { it.get(LONG_WAIT_MS, MILLISECONDS) }
        kotlin.synchronized(queue) { queue.toList() }.forEach { it() }
        if (allowed) opened++
        if (opened != 1) return "race round $round: an allowed navigation opened $opened times"
      }
      return null
    } finally {
      others.shutdownNow()
      others.awaitTermination(1, SECONDS)
    }
  }
}
