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
    engine.onShouldStartLoadWithRequest = { request, resolve, _ ->
      asked += request.url
      assertEquals(true, request.isTopFrame)
      resolve(allow)
    }
  }

  @Test
  fun `a new window opens in this view without a hook`() {
    openWindow()
    assertEquals(POPUP, loaded)
  }

  @Test
  fun `the hook decides once whether a new window opens`() {
    answer(false)
    openWindow()
    assertNull(loaded)
    assertEquals(listOf(POPUP), asked)
    answer(true)
    openWindow()
    assertEquals(POPUP, loaded)
    assertEquals(listOf(POPUP, POPUP), asked)
  }

  @Test
  fun `a late answer opens the window without asking again`() {
    lateinit var resolve: (Boolean?) -> Unit
    engine.onShouldStartLoadWithRequest = { request, onAnswer, finish ->
      asked += request.url
      resolve = onAnswer
      finish()
    }
    openWindow()
    assertNull(loaded)
    resolve(true)
    idle()
    assertEquals(POPUP, loaded)
    assertEquals(listOf(POPUP), asked)
  }

  @Test
  fun `a newer load discards a late answer`() {
    lateinit var resolve: (Boolean?) -> Unit
    engine.onShouldStartLoadWithRequest = { _, onAnswer, finish ->
      resolve = onAnswer
      finish()
    }
    openWindow()
    engine.stopLoading()
    idle()
    resolve(true)
    idle()
    assertNull(loaded)
  }

  @Test
  fun `onOpenWindow only notifies until it is removed`() {
    val opened = mutableListOf<String>()
    answer(true)
    engine.onOpenWindow = { opened += it.nativeEvent.url }
    openWindow()
    assertEquals(listOf(POPUP), opened)
    assertTrue(asked.isEmpty())
    assertNull(loaded)
    engine.onOpenWindow = null
    openWindow()
    assertEquals(listOf(POPUP), opened)
    assertEquals(listOf(POPUP), asked)
    assertEquals(POPUP, loaded)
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
