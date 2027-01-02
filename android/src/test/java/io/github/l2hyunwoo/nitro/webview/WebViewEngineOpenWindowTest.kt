package io.github.l2hyunwoo.nitro.webview

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.os.Message
import android.webkit.WebResourceRequest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class WebViewEngineOpenWindowTest {
  private val host =
    object : WebViewEngineHost {
      override fun currentActivity(): Activity? = null

      override fun startActivityForResult(
        intent: Intent,
        requestCode: Int,
      ) = false

      override fun requestPermissions(
        activity: Activity,
        permissions: Array<String>,
        requestCode: Int,
        onResult: () -> Unit,
      ) = false

      override fun onDestroyed() = Unit
    }
  private val engine = WebViewEngine(RuntimeEnvironment.getApplication(), host)
  private val asked = mutableListOf<String>()
  private val loaded get() = shadowOf(engine.view).lastLoadedUrl

  @After
  fun tearDown() = engine.destroy()

  /** Replays what WebView does for `window.open` and `target=_blank`. */
  private fun openWindow(url: String = POPUP) {
    val transport = engine.view.WebViewTransport()
    val message = Message.obtain(Handler(Looper.getMainLooper())).apply { obj = transport }
    assertTrue(engine.view.webChromeClient!!.onCreateWindow(engine.view, false, true, message))
    val child = transport.webView!!
    assertTrue(child.webViewClient.shouldOverrideUrlLoading(child, Request(url)))
    idle()
  }

  private fun idle() = shadowOf(Looper.getMainLooper()).idle()

  private fun answer(allow: Boolean?) {
    engine.onShouldStartLoadWithRequest = { request, resolve ->
      asked += request.url
      assertEquals(true, request.isTopFrame)
      resolve(allow)
    }
  }

  @Test
  fun `without a listener Chromium handles new windows in place`() {
    assertFalse(engine.view.settings.supportMultipleWindows())
    answer(false)
    assertTrue(engine.view.webViewClient.shouldOverrideUrlLoading(engine.view, Request(POPUP)))
    answer(true)
    assertFalse(engine.view.webViewClient.shouldOverrideUrlLoading(engine.view, Request(POPUP)))
    assertEquals(listOf(POPUP, POPUP), asked)
    assertNull(loaded)
  }

  @Test
  fun `only a listener needs a child window`() {
    val opened = mutableListOf<String>()
    answer(true)
    engine.onOpenWindow = { opened += it.nativeEvent.url }
    idle()
    assertTrue(engine.view.settings.supportMultipleWindows())
    openWindow()
    assertEquals(listOf(POPUP), opened)
    assertTrue(asked.isEmpty())
    assertNull(loaded)
    engine.onOpenWindow = null
    idle()
    assertFalse(engine.view.settings.supportMultipleWindows())
    openWindow()
    assertEquals(listOf(POPUP), opened)
    assertNull(loaded)
  }

  private class Request(
    private val url: String,
  ) : WebResourceRequest {
    override fun getUrl(): Uri = Uri.parse(url)

    override fun isForMainFrame() = true

    override fun isRedirect() = false

    override fun hasGesture() = true

    override fun getMethod() = "GET"

    override fun getRequestHeaders() = emptyMap<String, String>()
  }

  private companion object {
    const val POPUP = "https://popup.test/"
  }
}
