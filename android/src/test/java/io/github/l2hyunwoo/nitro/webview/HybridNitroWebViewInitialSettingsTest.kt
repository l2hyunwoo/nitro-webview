package io.github.l2hyunwoo.nitro.webview

import android.os.Looper
import android.webkit.CookieManager
import android.webkit.WebSettings
import com.facebook.react.bridge.BridgeReactContext
import com.facebook.react.uimanager.ThemedReactContext
import com.margelo.nitro.nitrowebview.UriSource
import com.margelo.nitro.nitrowebview.WebViewSource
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
import org.robolectric.annotation.LooperMode

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
@LooperMode(LooperMode.Mode.PAUSED)
class HybridNitroWebViewInitialSettingsTest {
  private fun newView(): HybridNitroWebView {
    val app = RuntimeEnvironment.getApplication()
    return HybridNitroWebView(ThemedReactContext(BridgeReactContext(app), app, "test", 1))
  }

  @Test
  fun `source waits for the complete settings and callback batch`() {
    val hybrid = newView()
    val shadow = shadowOf(hybrid.view)
    hybrid.source = WebViewSource.create(UriSource("https://fixture.test", null, null, null))
    hybrid.javaScriptEnabled = false
    hybrid.defaultHeaders = mapOf("X-Fixture" to "installed")
    shadowOf(Looper.getMainLooper()).idle()
    assertNull(shadow.lastLoadedUrl)
    hybrid.afterUpdate()
    shadowOf(Looper.getMainLooper()).idle()
    assertFalse(hybrid.view.settings.javaScriptEnabled)
    assertEquals("https://fixture.test", shadow.lastLoadedUrl)
    assertEquals("installed", shadow.lastAdditionalHttpHeaders["X-Fixture"])
    hybrid.onDropView()
  }

  @Test
  fun `unsupported private session emits once and leaves shared cookies intact`() {
    val hybrid = newView()
    CookieManager.getInstance().setCookie("https://fixture.test", "existing=fixture")
    val errors = mutableListOf<String>()
    hybrid.source = WebViewSource.create(UriSource("https://fixture.test/private", null, null, null))
    hybrid.incognito = true
    hybrid.onError = { errors += it.nativeEvent.domain }
    hybrid.afterUpdate()
    hybrid.afterUpdate()
    shadowOf(Looper.getMainLooper()).idle()
    assertEquals(listOf("NitroWebViewConfiguration"), errors)
    assertNull(shadowOf(hybrid.view).lastLoadedUrl)
    assertEquals("existing=fixture", CookieManager.getInstance().getCookie("https://fixture.test"))
    hybrid.onDropView()
  }

  @Test
  fun `null restores the default settings`() {
    val hybrid = newView()
    val settings = hybrid.view.settings
    val read = {
      shadowOf(Looper.getMainLooper()).idle()
      listOf(
        settings.javaScriptEnabled,
        settings.domStorageEnabled,
        settings.cacheMode,
        settings.mediaPlaybackRequiresUserGesture,
        settings.loadWithOverviewMode,
        settings.useWideViewPort,
      )
    }
    val set = { value: Boolean?, inverted: Boolean? ->
      hybrid.javaScriptEnabled = value
      hybrid.domStorageEnabled = value
      hybrid.cacheEnabled = value
      hybrid.mediaPlaybackRequiresUserAction = value
      hybrid.scalesPageToFit = inverted
    }
    set(false, true)
    assertEquals(listOf<Any>(false, false, WebSettings.LOAD_NO_CACHE, false, true, true), read())
    set(null, null)
    assertEquals(listOf<Any>(true, true, WebSettings.LOAD_DEFAULT, true, false, false), read())
    hybrid.onDropView()
  }

  @Test
  fun `file access is on by default and follows the prop`() {
    val hybrid = newView()
    val settings = hybrid.view.settings
    assertTrue(settings.allowFileAccess)
    hybrid.allowFileAccess = false
    shadowOf(Looper.getMainLooper()).idle()
    assertFalse(settings.allowFileAccess)
    hybrid.allowFileAccess = null
    shadowOf(Looper.getMainLooper()).idle()
    assertTrue(settings.allowFileAccess)
    hybrid.onDropView()
  }
}
