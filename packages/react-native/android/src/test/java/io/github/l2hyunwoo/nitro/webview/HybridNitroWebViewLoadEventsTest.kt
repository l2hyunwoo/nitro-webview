package io.github.l2hyunwoo.nitro.webview

import android.os.Looper
import com.facebook.react.bridge.BridgeReactContext
import com.facebook.react.uimanager.ThemedReactContext
import com.margelo.nitro.core.Callback
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

/** Replays WebView callback sequences recorded on a device. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class HybridNitroWebViewLoadEventsTest {
  private lateinit var hybrid: HybridNitroWebView
  private val events = mutableListOf<String>()

  @Before
  fun setUp() {
    val app = RuntimeEnvironment.getApplication()
    hybrid = HybridNitroWebView(ThemedReactContext(BridgeReactContext(app), app, "test", 1))
    hybrid.onLoadStart = Callback.native { events += "start" }
    hybrid.onLoad = Callback.native { events += "load" }
    hybrid.onLoadEnd = Callback.native { events += "end" }
  }

  @After
  fun tearDown() = hybrid.onDropView()

  private fun started(url: String) = hybrid.view.webViewClient.onPageStarted(hybrid.view, url, null)

  private fun finished(url: String) = hybrid.view.webViewClient.onPageFinished(hybrid.view, url)

  private fun progress(value: Int) = hybrid.view.webChromeClient!!.onProgressChanged(hybrid.view, value)

  @Test
  fun `new page ends when WebView reports the interrupted HTML base URL`() {
    started(OLD)
    progress(80)
    started(NEW)
    progress(100)
    finished(OLD)
    assertEquals(listOf("start", "start", "load", "end"), events)
  }

  @Test
  fun `interrupted page reports its own URL`() {
    hybrid.onLoad = Callback.native { events += "load ${it.nativeEvent.url}" }
    hybrid.onLoadEnd = Callback.native { events += "end ${it.nativeEvent.url}" }
    hybrid.view.loadUrl(OLD)
    started(OLD)
    hybrid.view.loadUrl(NEW)
    progress(100)
    progress(10)
    finished(OLD)
    started(NEW)
    progress(100)
    finished(NEW)
    assertEquals(listOf("start", "load $OLD", "end $OLD", "start", "load $NEW", "end $NEW"), events)
  }

  @Test
  fun `late finish of an interrupted page does not end the new page`() {
    started(OLD)
    progress(100)
    started(NEW)
    finished(OLD)
    progress(80)
    finished(OLD)
    assertEquals(listOf("start", "start"), events)
    progress(100)
    finished(NEW)
    assertEquals(listOf("start", "start", "load", "end"), events)
  }

  @Test
  fun `new page ends once when its URL changes while it loads`() {
    started(NEW)
    finished("$NEW#hash")
    assertEquals(listOf("start"), events)
    progress(100)
    finished("$NEW#hash")
    assertEquals(listOf("start", "load", "end"), events)
  }

  @Test
  fun `repeated finish callbacks end a page once`() {
    started(NEW)
    progress(100)
    finished(NEW)
    finished(NEW)
    finished(OLD)
    assertEquals(listOf("start", "load", "end"), events)
  }

  @Test
  fun `reload without a start callback still emits one load`() {
    started(OLD)
    progress(100)
    finished(OLD)
    events.clear()
    hybrid.reload()
    shadowOf(Looper.getMainLooper()).idle()
    finished(OLD)
    assertEquals(emptyList<String>(), events)
    progress(10)
    progress(100)
    finished(OLD)
    finished(OLD)
    assertEquals(listOf("start", "load", "end"), events)
  }

  @Test
  fun `reload with a start callback emits one load`() {
    started(OLD)
    progress(100)
    finished(OLD)
    events.clear()
    hybrid.reload()
    shadowOf(Looper.getMainLooper()).idle()
    started(OLD)
    progress(100)
    finished(OLD)
    finished(OLD)
    assertEquals(listOf("start", "load", "end"), events)
  }

  private companion object {
    const val OLD = "https://old.test/"
    const val NEW = "https://new.test/"
  }
}
