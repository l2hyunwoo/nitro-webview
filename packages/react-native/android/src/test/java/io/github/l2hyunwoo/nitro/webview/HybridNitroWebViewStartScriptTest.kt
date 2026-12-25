package io.github.l2hyunwoo.nitro.webview

import com.facebook.react.bridge.BridgeReactContext
import com.facebook.react.uimanager.ThemedReactContext
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

/** Robolectric has no `DOCUMENT_START_SCRIPT`, like the WebViews that need the fallback. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class HybridNitroWebViewStartScriptTest {
  private lateinit var hybrid: HybridNitroWebView

  @Before
  fun setUp() {
    val app = RuntimeEnvironment.getApplication()
    hybrid = HybridNitroWebView(ThemedReactContext(BridgeReactContext(app), app, "test", 1))
    hybrid.injectedJavaScriptBeforeContentLoaded = SCRIPT
    hybrid.view.webViewClient.onPageStarted(hybrid.view, URL, null)
  }

  @After
  fun tearDown() = hybrid.onDropView()

  private fun lastScriptAfter(action: () -> Unit): String {
    hybrid.view.evaluateJavascript(NONE, null)
    action()
    return shadowOf(hybrid.view).lastEvaluatedJavascript
  }

  private fun progress(value: Int) = hybrid.view.webChromeClient!!.onProgressChanged(hybrid.view, value)

  private fun finished() = hybrid.view.webViewClient.onPageFinished(hybrid.view, URL)

  @Test
  fun `start script is sent again after the new document can exist`() {
    assertTrue(lastScriptAfter { progress(30) }.contains(SCRIPT))
    assertTrue(lastScriptAfter { finished() }.contains(SCRIPT))
  }

  @Test
  fun `start script has a once per page guard`() {
    assertTrue(lastScriptAfter { progress(30) }.contains("if (window.__nitroStartScriptRan) { return; }"))
  }

  @Test
  fun `start script is not sent after the page finished`() {
    progress(100)
    finished()
    assertEquals(NONE, lastScriptAfter { progress(100) })
  }

  private companion object {
    const val URL = "https://page.test/"
    const val SCRIPT = "window.before = 1"
    const val NONE = "none"
  }
}
