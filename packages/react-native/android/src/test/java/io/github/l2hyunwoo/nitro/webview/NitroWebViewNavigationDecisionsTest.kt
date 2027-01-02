package io.github.l2hyunwoo.nitro.webview

import android.net.Uri
import android.os.Looper
import android.webkit.WebResourceRequest
import com.margelo.nitro.nitrowebview.HtmlSource
import com.margelo.nitro.nitrowebview.UriSource
import com.margelo.nitro.nitrowebview.WebViewSource
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.LooperMode

/** Drives [WebViewEngine] with a hook that finishes before it answers. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
@LooperMode(LooperMode.Mode.PAUSED)
class NitroWebViewNavigationDecisionsTest {
  private class Host : WebViewEngineHost {
    override fun currentActivity() = null

    override fun startActivityForResult(
      intent: android.content.Intent,
      requestCode: Int,
    ) = false

    override fun requestPermissions(
      activity: android.app.Activity,
      permissions: Array<String>,
      requestCode: Int,
      onResult: () -> Unit,
    ) = false

    override fun onDestroyed() = Unit
  }

  private val engine = WebViewEngine(RuntimeEnvironment.getApplication(), Host())
  private val view = engine.view
  private val shadow = shadowOf(view)
  private val answers = mutableListOf<(Boolean?) -> Unit>()

  private fun idle() = shadowOf(Looper.getMainLooper()).idle()

  /** Returns true when the engine lets WebView load [url] now. */
  private fun navigate(
    url: String,
    mainFrame: Boolean = true,
    redirect: Boolean = false,
  ): Boolean {
    val request =
      object : WebResourceRequest {
        override fun getUrl() = Uri.parse(url)

        override fun isForMainFrame() = mainFrame

        override fun isRedirect() = redirect

        override fun hasGesture() = false

        override fun getMethod() = "GET"

        override fun getRequestHeaders() = null
      }
    return !view.webViewClient.shouldOverrideUrlLoading(view, request)
  }

  private fun reopened(): String? = shadow.lastEvaluatedJavascript

  private val bridge
    get() = shadow.getJavascriptInterface("ReactNativeHistoryShimNative") as WebViewEngine.HistoryShimInterface

  private fun retryId() = reopened()!!.substringAfter("})(\"").substringBefore("\"")

  private fun assertRetry(
    pageId: Int = 0,
    origin: String = """location.origin==="https:\/\/page.test"""",
  ) {
    val script = reopened()!!
    assertTrue(script, script.contains("window.__nitroPageId!==$pageId || !($origin)"))
    assertTrue(script, script.contains(""""${retryId()}", "https:\/\/next.test\/", window.ReactNativeHistoryShimNative"""))
  }

  @Before
  fun setUp() {
    view.loadUrl(PAGE)
    shadow.pushEntryToHistory(PAGE)
    engine.onShouldStartLoadWithRequest = { _, resolve, finish ->
      answers += resolve
      finish()
    }
  }

  @Test
  fun `an immediate answer decides without a second request`() {
    for ((answer, allowed) in listOf(true to true, false to false, null to false)) {
      engine.onShouldStartLoadWithRequest = { _, resolve, _ -> resolve(answer) }
      assertEquals(allowed, navigate(NEXT))
    }
    assertNull(reopened())
    assertEquals(PAGE, shadow.lastLoadedUrl)
  }

  @Test
  fun `a failing hook blocks the navigation`() {
    engine.onShouldStartLoadWithRequest = { _, _, _ -> throw IllegalStateException("no runtime") }
    assertFalse(navigate(NEXT))
    idle()
    assertNull(reopened())
  }

  @Test
  fun `without a hook the navigation is allowed`() {
    engine.onShouldStartLoadWithRequest = null
    assertTrue(navigate(NEXT))
  }

  @Test
  fun `a separate same URL request cannot consume a queued approval`() {
    assertFalse(navigate(NEXT))
    answers.single()(true)
    idle()
    assertFalse("the retry script has not started", navigate(NEXT))
    assertEquals(2, answers.size)
  }

  @Test
  fun `the newest same URL request supersedes an earlier pending answer`() {
    assertFalse(navigate(NEXT))
    assertFalse(navigate(NEXT))
    answers[1](false)
    answers[0](true)
    idle()
    assertNull(reopened())
  }

  @Test
  fun `a late allow reopens from the page once and does not ask again`() {
    assertFalse(navigate(NEXT))
    assertNull(reopened())
    answers.single()(true)
    idle()
    assertRetry()
    assertEquals(PAGE, shadow.lastLoadedUrl)
    assertTrue(bridge.startRetry(retryId()))
    assertTrue(navigate(NEXT))
    assertEquals(1, answers.size)
    assertFalse("the approval is used once", navigate(NEXT))
    assertEquals(2, answers.size)
  }

  @Test
  fun `a cancelled retry cannot authorize a nested navigation to the same URL`() {
    assertFalse(navigate(NEXT))
    answers.single()(true)
    idle()
    val id = retryId()
    assertTrue(bridge.startRetry(id))
    bridge.cancelRetry(id)
    assertFalse(bridge.startRetry(id))
    assertFalse(navigate(NEXT))
    assertEquals(2, answers.size)
    answers.last()(true)
    idle()
    bridge.cancelRetry(id)
    assertFalse(bridge.startRetry(id))
    assertTrue(bridge.startRetry(retryId()))
    assertTrue(navigate(NEXT))
    assertEquals(2, answers.size)
  }

  @Test
  fun `script completion retires only its own unconsumed retry`() {
    val decisions = NitroWebViewNavigationDecisions { it() }
    val ids = mutableListOf<String>()

    fun request() =
      decisions.decide(NEXT, true, PAGE, { resolve, finish ->
        answers += resolve
        finish()
      }, { ids += it })

    assertFalse(request())
    answers.single()(true)
    val first = ids.single()
    assertTrue(decisions.startRetry(first))
    decisions.scriptFinished(first, waitingForPage = false)
    assertFalse(request())
    answers.last()(true)
    decisions.scriptFinished(first, waitingForPage = false)
    assertTrue(decisions.startRetry(ids.last()))
    assertTrue(request())
    assertEquals(2, answers.size)
  }

  @Test
  fun `a late denial or a late answer without a boolean does nothing`() {
    assertFalse(navigate(NEXT))
    answers[0](false)
    answers[0](true)
    idle()
    assertNull(reopened())
    assertFalse(navigate(NEXT))
    answers[1](null)
    answers[1](true)
    idle()
    assertNull(reopened())
  }

  @Test
  fun `an approval does not cover another URL`() {
    assertFalse(navigate(NEXT))
    answers[0](true)
    idle()
    assertTrue(bridge.startRetry(retryId()))
    assertFalse(navigate(OTHER))
    assertFalse(navigate(NEXT))
    assertEquals(3, answers.size)
  }

  @Test
  fun `anything that replaces the navigation drops its late answer`() {
    val replacements =
      listOf<Pair<String, () -> Unit>>(
        "navigation" to { navigate(OTHER) },
        "goBack" to { engine.goBack() },
        "goForward" to { engine.goForward() },
        "reload" to { engine.reload() },
        "stopLoading" to { engine.stopLoading() },
        "source" to {
          engine.source = WebViewSource.create(UriSource(OTHER, null, null, null))
          engine.afterUpdate()
          idle()
        },
        "new document" to {
          shadow.pushEntryToHistory("https://new.test/")
          view.webViewClient.onPageStarted(view, "https://new.test/", null)
        },
        "destroy" to { engine.destroy() },
      )
    for ((name, replace) in replacements) {
      answers.clear()
      assertFalse(navigate(NEXT))
      replace()
      val before = reopened()
      answers.first()(true)
      idle()
      assertEquals(name, before, reopened())
      assertFalse(name, NEXT == shadow.lastLoadedUrl)
    }
  }

  @Test
  fun `a late page start of the asking page keeps the navigation`() {
    assertFalse(navigate(NEXT))
    view.webViewClient.onPageStarted(view, PAGE, null)
    answers.single()(true)
    idle()
    assertRetry(1)
  }

  @Test
  fun `an allow that arrives before the start of the asking page runs again after it`() {
    assertFalse(navigate(NEXT))
    answers.single()(true)
    idle()
    assertRetry()
    view.webViewClient.onPageStarted(view, PAGE, null)
    assertRetry(1)
    assertTrue(bridge.startRetry(retryId()))
    assertTrue(navigate(NEXT))
    assertEquals(1, answers.size)
  }

  @Test
  fun `an allow that arrives before the start of a new page does not carry over to it`() {
    view.webViewClient.onPageStarted(view, PAGE, null)
    assertFalse(navigate(NEXT))
    shadow.pushEntryToHistory(OTHER)
    answers.single()(true)
    idle()
    assertRetry(1)
    view.webViewClient.onPageStarted(view, OTHER, null)
    assertFalse("the new page is not asked to navigate", reopened()!!.contains("location.href="))
    assertFalse("the approval is gone", navigate(NEXT))
    assertEquals(2, answers.size)
  }

  @Test
  fun `a page start before the commit of the new page drops the navigation`() {
    view.webViewClient.onPageStarted(view, PAGE, null)
    assertFalse(navigate(NEXT))
    view.webViewClient.onPageStarted(view, OTHER, null)
    val started = reopened()
    answers.single()(true)
    idle()
    assertEquals("nothing runs after the start of the new page", started, reopened())
  }

  @Test
  fun `removing the hook drops the navigation and its approval`() {
    val hook = engine.onShouldStartLoadWithRequest
    assertFalse(navigate(NEXT))
    engine.onShouldStartLoadWithRequest = null
    assertTrue(navigate(OTHER))
    answers[0](true)
    idle()
    assertNull(reopened())

    engine.onShouldStartLoadWithRequest = hook
    assertFalse(navigate(NEXT))
    answers[1](true)
    idle()
    engine.onShouldStartLoadWithRequest = null
    engine.onShouldStartLoadWithRequest = hook
    assertFalse("the approval is gone", navigate(NEXT))
    assertEquals(3, answers.size)
  }

  @Test
  fun `replacing the hook keeps the navigation`() {
    assertFalse(navigate(NEXT))
    engine.onShouldStartLoadWithRequest = { _, resolve, _ -> resolve(false) }
    answers[0](true)
    idle()
    assertRetry()
  }

  @Test
  fun `without page JavaScript a late allow does not replace a new page`() {
    view.settings.javaScriptEnabled = false
    assertFalse(navigate(NEXT))
    shadow.pushEntryToHistory(OTHER)
    answers.single()(true)
    idle()
    assertEquals(PAGE, shadow.lastLoadedUrl)
  }

  @Test
  fun `a subframe without an immediate answer is blocked and keeps the main frame`() {
    engine.interceptSubframeNavigation = true
    assertFalse(navigate(NEXT))
    assertFalse(navigate("app://frame", mainFrame = false))
    answers[1](true)
    idle()
    assertNull(reopened())
    answers[0](true)
    idle()
    assertRetry()
  }

  @Test
  fun `without page JavaScript a late allow loads the URL`() {
    view.settings.javaScriptEnabled = false
    assertFalse(navigate(NEXT))
    answers.single()(true)
    idle()
    assertNull(reopened())
    assertEquals(NEXT, shadow.lastLoadedUrl)
    assertFalse("loadUrl does not leave an approval", navigate(NEXT))
  }

  @Test
  fun `a redirect reopens from whoever started it`() {
    assertFalse(navigate(NEXT, redirect = true))
    answers[0](true)
    idle()
    assertRetry()
    engine.stopLoading()
    idle()

    view.loadUrl(OTHER)
    assertFalse(navigate(NEXT, redirect = true))
    answers[1](true)
    idle()
    assertEquals("started by the app", NEXT, shadow.lastLoadedUrl)
  }

  @Test
  fun `a page without a web origin reopens only outside web pages`() {
    shadow.pushEntryToHistory("data:text/html,page")
    assertFalse(navigate(NEXT))
    answers.single()(true)
    idle()
    assertRetry(origin = NOT_WEB)
  }

  @Test
  fun `an HTML source also reopens from the origin of its base URL`() {
    engine.source = WebViewSource.create(HtmlSource(html = "<p>page</p>", baseUrl = "https://base.test/a"))
    engine.afterUpdate()
    idle()
    shadow.pushEntryToHistory("data:text/html;charset=utf-8;base64,")
    assertFalse(navigate(NEXT))
    answers.single()(true)
    idle()
    val base = """location.origin==="https:\/\/base.test""""
    assertRetry(origin = "($NOT_WEB||$base)")
  }

  @Test
  fun `a page that left the HTML source does not reopen from the origin of its base URL`() {
    engine.source = WebViewSource.create(HtmlSource(html = "<p>page</p>", baseUrl = "https://base.test/a"))
    engine.afterUpdate()
    idle()
    for (url in listOf("blob:https://page.test/id", "about:blank")) {
      shadow.pushEntryToHistory(url)
      assertFalse(navigate(NEXT))
      answers.last()(true)
      idle()
      assertFalse(url, reopened()!!.contains("base.test"))
      engine.stopLoading()
      idle()
    }
  }

  private companion object {
    const val NOT_WEB = """location.protocol!=="http:"&&location.protocol!=="https:""""
    const val PAGE = "https://page.test/"
    const val NEXT = "https://next.test/"

    const val OTHER = "https://other.test/"
  }
}
