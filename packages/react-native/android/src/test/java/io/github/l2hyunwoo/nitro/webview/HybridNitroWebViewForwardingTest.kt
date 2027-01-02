package io.github.l2hyunwoo.nitro.webview

import android.os.Looper
import com.facebook.react.bridge.BridgeReactContext
import com.facebook.react.uimanager.ThemedReactContext
import com.margelo.nitro.core.Callback
import com.margelo.nitro.nitrowebview.FileDownload
import com.margelo.nitro.nitrowebview.FileDownloadEvent
import com.margelo.nitro.nitrowebview.HybridNitroWebViewSpec
import com.margelo.nitro.nitrowebview.NitroWebViewErrorEvent
import com.margelo.nitro.nitrowebview.NitroWebViewErrorNativeEvent
import com.margelo.nitro.nitrowebview.NitroWebViewHttpErrorEvent
import com.margelo.nitro.nitrowebview.NitroWebViewHttpErrorNativeEvent
import com.margelo.nitro.nitrowebview.NitroWebViewRenderProcessGoneEvent
import com.margelo.nitro.nitrowebview.NitroWebViewRenderProcessGoneNativeEvent
import com.margelo.nitro.nitrowebview.NitroWebViewScrollEvent
import com.margelo.nitro.nitrowebview.NitroWebViewScrollNativeEvent
import com.margelo.nitro.nitrowebview.OpenWindowEvent
import com.margelo.nitro.nitrowebview.OpenWindowNativeEvent
import com.margelo.nitro.nitrowebview.UriSource
import com.margelo.nitro.nitrowebview.WebViewLoadEvent
import com.margelo.nitro.nitrowebview.WebViewLoadProgressEvent
import com.margelo.nitro.nitrowebview.WebViewLoadProgressNativeEvent
import com.margelo.nitro.nitrowebview.WebViewMessageEvent
import com.margelo.nitro.nitrowebview.WebViewMessageNativeEvent
import com.margelo.nitro.nitrowebview.WebViewNavigationState
import com.margelo.nitro.nitrowebview.WebViewPoint
import com.margelo.nitro.nitrowebview.WebViewSource
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import kotlin.reflect.KMutableProperty1
import kotlin.reflect.full.declaredMemberProperties
import kotlin.reflect.jvm.jvmErasure

/** Every prop and event of the spec must reach the engine property with the same name, and no other. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class HybridNitroWebViewForwardingTest {
  @Test
  fun `the generated spec remains the direct superclass`() {
    assertSame(HybridNitroWebViewSpec::class.java, HybridNitroWebView::class.java.superclass)
  }

  private val views = mutableListOf<HybridNitroWebView>()

  @After
  fun tearDown() = views.forEach { it.onDropView() }

  private fun newView(): HybridNitroWebView {
    val app = RuntimeEnvironment.getApplication()
    return HybridNitroWebView(ThemedReactContext(BridgeReactContext(app), app, "test", 1)).also(views::add)
  }

  private fun engineOf(hybrid: HybridNitroWebView): WebViewEngine {
    val field = HybridNitroWebView::class.java.getDeclaredField("engine")
    field.isAccessible = true
    return field.get(hybrid) as WebViewEngine
  }

  @Suppress("UNCHECKED_CAST")
  private val specProperties =
    HybridNitroWebViewSpec::class
      .declaredMemberProperties
      .filterIsInstance<KMutableProperty1<*, *>>()
      .map { it as KMutableProperty1<HybridNitroWebViewSpec, Any?> }

  private val engineProperties =
    WebViewEngine::class.declaredMemberProperties.filter { property -> specProperties.any { it.name == property.name } }

  private fun snapshot(engine: WebViewEngine) = engineProperties.associate { it.name to it.get(engine) }

  /** Sets [property] and returns the only engine value that changed. */
  private fun forwarded(
    hybrid: HybridNitroWebView,
    property: KMutableProperty1<HybridNitroWebViewSpec, Any?>,
    value: Any?,
  ): Any? {
    val engine = engineOf(hybrid)
    val before = snapshot(engine)
    property.set(hybrid, value)
    val after = snapshot(engine)
    assertEquals(setOf(property.name), after.keys.filter { after[it] !== before[it] }.toSet())
    assertSame(property.name, value, property.get(hybrid))
    return after[property.name]
  }

  private fun sampleProp(property: KMutableProperty1<HybridNitroWebViewSpec, Any?>): Any =
    when (val type = property.returnType.jvmErasure) {
      Boolean::class -> true
      String::class -> "sample"
      Array<String>::class -> arrayOf("https://page.test")
      Map::class -> mapOf("X-Sample" to "1")
      WebViewSource::class -> WebViewSource.create(UriSource("https://page.test/", null, null, null))
      else -> error("No sample for ${property.name}: $type")
    }

  @Test
  fun `each prop reaches its engine property`() {
    val props = specProperties.filterNot { it.name.startsWith("on") }
    assertEquals(22, props.size)
    for (property in props) {
      val value = sampleProp(property)
      assertSame(property.name, value, forwarded(newView(), property, value))
    }
  }

  @Test
  fun `each event reaches its own callback and null removes it`() {
    val events = specProperties.filter { it.name.startsWith("on") && it.name != HOOK }
    assertEquals(SAMPLE_EVENTS.keys, events.map { it.name }.toSet())
    for (property in events) {
      val hybrid = newView()
      val received = mutableListOf<Any>()
      val callback = Callback.native { event: Any -> received += event }

      @Suppress("UNCHECKED_CAST")
      val emit = forwarded(hybrid, property, callback) as (Any) -> Unit
      val event = SAMPLE_EVENTS.getValue(property.name)
      emit(event)
      assertEquals(property.name, 1, received.size)
      assertSame(property.name, event, received.single())
      assertNull(property.name, forwarded(hybrid, property, null))
    }
  }

  @Test
  fun `dropping a view releases every event callback held by the adapter`() {
    val hybrid = newView()
    val events = specProperties.filter { it.name.startsWith("on") && it.name != HOOK }
    for (property in events) {
      assertNotNull(forwarded(hybrid, property, Callback.native { _: Any -> }))
    }
    hybrid.onDropView()
    for (property in events) {
      assertNull(property.name, property.get(hybrid))
      assertNull(property.name, snapshot(engineOf(hybrid))[property.name])
    }
  }

  @Test
  fun `navigation hook reaches the engine until the view is dropped`() {
    val hybrid = newView()
    val hook = Callback.native { _: Any, _: Any -> }
    assertNotNull(forwarded(hybrid, specProperties.single { it.name == HOOK }, hook))
    hybrid.onDropView()
    assertNull(hybrid.onShouldStartLoadWithRequest)
    assertNull(engineOf(hybrid).onShouldStartLoadWithRequest)
  }

  @Test
  fun `commands reach the WebView`() {
    val hybrid = newView()
    val shadow = shadowOf(hybrid.view)
    val idle = { shadowOf(Looper.getMainLooper()).idle() }
    hybrid.injectJavaScript("window.sample = 1")
    idle()
    assertEquals("window.sample = 1", shadow.lastEvaluatedJavascript)
    hybrid.postMessage("sample")
    idle()
    assertEquals(WebViewEngine.postMessageScript("sample"), shadow.lastEvaluatedJavascript)
    hybrid.reload()
    idle()
    assertEquals(1, shadow.reloadInvocations)
    // The shadow counts history commands only when there is a page to go to.
    shadow.pushEntryToHistory(URL)
    shadow.pushEntryToHistory("${URL}next")
    hybrid.goBack()
    idle()
    assertEquals(listOf(1, 0), listOf(shadow.goBackInvocations, shadow.goForwardInvocations))
    hybrid.goForward()
    idle()
    assertEquals(listOf(1, 1), listOf(shadow.goBackInvocations, shadow.goForwardInvocations))
  }

  private companion object {
    const val HOOK = "onShouldStartLoadWithRequest"
    const val URL = "https://page.test/"
    val STATE = WebViewNavigationState(URL, "", false, false, false)
    val POINT = WebViewPoint(0.0, 0.0)
    val SAMPLE_EVENTS: Map<String, Any> =
      mapOf(
        "onLoadStart" to WebViewLoadEvent(STATE),
        "onLoad" to WebViewLoadEvent(STATE),
        "onLoadProgress" to WebViewLoadProgressEvent(WebViewLoadProgressNativeEvent(1.0, URL, "", false, false, false)),
        "onLoadEnd" to WebViewLoadEvent(STATE),
        "onNavigationStateChange" to STATE,
        "onMessage" to WebViewMessageEvent(WebViewMessageNativeEvent("", URL, null, null)),
        "onError" to NitroWebViewErrorEvent(NitroWebViewErrorNativeEvent(1.0, "", URL, "")),
        "onOpenWindow" to OpenWindowEvent(OpenWindowNativeEvent(URL)),
        "onFileDownload" to FileDownloadEvent(FileDownload(URL, null, null, null, null)),
        "onHttpError" to NitroWebViewHttpErrorEvent(NitroWebViewHttpErrorNativeEvent(404.0, URL, "")),
        "onRenderProcessGone" to NitroWebViewRenderProcessGoneEvent(NitroWebViewRenderProcessGoneNativeEvent(true)),
        "onScroll" to NitroWebViewScrollEvent(NitroWebViewScrollNativeEvent(POINT, POINT, null, null, null)),
      )
  }
}
