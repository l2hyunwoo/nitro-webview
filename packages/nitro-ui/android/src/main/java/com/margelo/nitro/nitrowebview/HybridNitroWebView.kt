package com.margelo.nitro.nitrowebview

import android.app.Activity
import android.content.Intent
import androidx.activity.result.ActivityResultLauncher
import androidx.activity.result.contract.ActivityResultContracts
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.Promise
import com.margelo.nitro.core.RuntimeResources
import com.margelo.nitro.core.callSync
import com.margelo.nitro.core.invoke
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState
import io.github.l2hyunwoo.nitro.webview.WebViewEngine
import io.github.l2hyunwoo.nitro.webview.WebViewEngineHost
import java.util.concurrent.atomic.AtomicInteger

/** NitroUI adapter: forwards the Nitro view spec to [WebViewEngine]. */
class HybridNitroWebView private constructor(
  private val host: Host,
  override val nativeState: ViewState = ViewState(host.engine.view),
) : HybridNitroWebViewSpec(),
  NativeView,
  ViewOperations by nativeState {
  companion object : HybridNitroWebViewSpec.Companion {
    override fun constructor(): HybridNitroWebView = HybridNitroWebView(Host())

    private val nextKey = AtomicInteger()
  }

  /**
   * Host services from NitroUI. The Activity is looked up on every call:
   * NitroUI replaces it when it recreates the Activity.
   */
  private class Host :
    WebViewEngineHost,
    AutoCloseable {
    val engine = WebViewEngine(AndroidHost.context, this)
    private val launchers = mutableListOf<ActivityResultLauncher<*>>()

    init {
      // Runtime shutdown can skip the JS unmount that normally drops the view.
      RuntimeResources.register(this)
    }

    override fun close() {
      engine.destroy()
    }

    override fun currentActivity(): Activity? = runCatching { AndroidHost.activity }.getOrNull()

    override fun startActivityForResult(
      intent: Intent,
      requestCode: Int,
    ): Boolean {
      val activity = runCatching { AndroidHost.activity }.getOrNull() ?: return false
      register(activity, ActivityResultContracts.StartActivityForResult()) { result ->
        engine.handleFileChooserActivityResult(requestCode, result.resultCode, result.data)
      }.launch(intent)
      return true
    }

    override fun requestPermissions(
      activity: Activity,
      permissions: Array<String>,
      requestCode: Int,
      onResult: () -> Unit,
    ): Boolean {
      val host = activity as? androidx.activity.ComponentActivity ?: return false
      register(host, ActivityResultContracts.RequestMultiplePermissions()) { onResult() }.launch(permissions)
      return true
    }

    override fun onDestroyed() {
      RuntimeResources.unregister(this)
      launchers.forEach { it.unregister() }
      launchers.clear()
    }

    // Registry launchers live outside the Activity lifecycle, so each one is released after its result.
    private fun <I, O> register(
      activity: androidx.activity.ComponentActivity,
      contract: androidx.activity.result.contract.ActivityResultContract<I, O>,
      onResult: (O) -> Unit,
    ): ActivityResultLauncher<I> {
      lateinit var launcher: ActivityResultLauncher<I>
      launcher =
        activity.activityResultRegistry.register("nitrowebview-${nextKey.incrementAndGet()}", contract) { result ->
          launcher.unregister()
          launchers.remove(launcher)
          onResult(result)
        }
      launchers.add(launcher)
      return launcher
    }
  }

  private val engine get() = host.engine

  init {
    nativeState.bind(this)
  }

  override fun afterUpdate() {
    nativeState.afterUpdate()
    engine.afterUpdate()
  }

  // NitroUI has no drop callback for views; the component calls this on unmount.
  override fun dropView() {
    onShouldStartLoadWithRequest = null
    engine.destroy()
  }

  override var source: WebViewSource
    get() = engine.source
    set(value) {
      engine.source = value
    }
  override var allowedMessageOrigins: Array<String>?
    get() = engine.allowedMessageOrigins
    set(value) {
      engine.allowedMessageOrigins = value
    }
  override var mediaCapturePermissionOrigins: Array<String>?
    get() = engine.mediaCapturePermissionOrigins
    set(value) {
      engine.mediaCapturePermissionOrigins = value
    }
  override var geolocationPermissionOrigins: Array<String>?
    get() = engine.geolocationPermissionOrigins
    set(value) {
      engine.geolocationPermissionOrigins = value
    }
  override var defaultHeaders: Map<String, String>?
    get() = engine.defaultHeaders
    set(value) {
      engine.defaultHeaders = value
    }
  override var userAgent: String?
    get() = engine.userAgent
    set(value) {
      engine.userAgent = value
    }
  override var javaScriptEnabled: Boolean?
    get() = engine.javaScriptEnabled
    set(value) {
      engine.javaScriptEnabled = value
    }
  override var domStorageEnabled: Boolean?
    get() = engine.domStorageEnabled
    set(value) {
      engine.domStorageEnabled = value
    }
  override var cacheEnabled: Boolean?
    get() = engine.cacheEnabled
    set(value) {
      engine.cacheEnabled = value
    }
  override var incognito: Boolean?
    get() = engine.incognito
    set(value) {
      engine.incognito = value
    }
  override var scrollEnabled: Boolean?
    get() = engine.scrollEnabled
    set(value) {
      engine.scrollEnabled = value
    }
  override var bounces: Boolean?
    get() = engine.bounces
    set(value) {
      engine.bounces = value
    }
  override var scalesPageToFit: Boolean?
    get() = engine.scalesPageToFit
    set(value) {
      engine.scalesPageToFit = value
    }
  override var mediaPlaybackRequiresUserAction: Boolean?
    get() = engine.mediaPlaybackRequiresUserAction
    set(value) {
      engine.mediaPlaybackRequiresUserAction = value
    }
  override var allowsInlineMediaPlayback: Boolean?
    get() = engine.allowsInlineMediaPlayback
    set(value) {
      engine.allowsInlineMediaPlayback = value
    }
  override var allowsBackForwardNavigationGestures: Boolean?
    get() = engine.allowsBackForwardNavigationGestures
    set(value) {
      engine.allowsBackForwardNavigationGestures = value
    }
  override var allowFileAccess: Boolean?
    get() = engine.allowFileAccess
    set(value) {
      engine.allowFileAccess = value
    }
  override var thirdPartyCookiesEnabled: Boolean?
    get() = engine.thirdPartyCookiesEnabled
    set(value) {
      engine.thirdPartyCookiesEnabled = value
    }
  override var sharedCookiesEnabled: Boolean?
    get() = engine.sharedCookiesEnabled
    set(value) {
      engine.sharedCookiesEnabled = value
    }
  override var injectedJavaScript: String?
    get() = engine.injectedJavaScript
    set(value) {
      engine.injectedJavaScript = value
    }
  override var injectedJavaScriptBeforeContentLoaded: String?
    get() = engine.injectedJavaScriptBeforeContentLoaded
    set(value) {
      engine.injectedJavaScriptBeforeContentLoaded = value
    }
  override var interceptSubframeNavigation: Boolean?
    get() = engine.interceptSubframeNavigation
    set(value) {
      engine.interceptSubframeNavigation = value
    }

  override var onLoadStart: Callback<(event: WebViewLoadEvent) -> Unit>? = null
    set(value) {
      field = value
      engine.onLoadStart = value?.let { callback -> { callback(it) } }
    }
  override var onLoad: Callback<(event: WebViewLoadEvent) -> Unit>? = null
    set(value) {
      field = value
      engine.onLoad = value?.let { callback -> { callback(it) } }
    }
  override var onLoadProgress: Callback<(event: WebViewLoadProgressEvent) -> Unit>? = null
    set(value) {
      field = value
      engine.onLoadProgress = value?.let { callback -> { callback(it) } }
    }
  override var onLoadEnd: Callback<(event: WebViewLoadEvent) -> Unit>? = null
    set(value) {
      field = value
      engine.onLoadEnd = value?.let { callback -> { callback(it) } }
    }
  override var onNavigationStateChange: Callback<(state: WebViewNavigationState) -> Unit>? = null
    set(value) {
      field = value
      engine.onNavigationStateChange = value?.let { callback -> { callback(it) } }
    }
  override var onMessage: Callback<(event: WebViewMessageEvent) -> Unit>? = null
    set(value) {
      field = value
      engine.onMessage = value?.let { callback -> { callback(it) } }
    }
  override var onError: Callback<(event: NitroWebViewErrorEvent) -> Unit>? = null
    set(value) {
      field = value
      engine.onError = value?.let { callback -> { callback(it) } }
    }
  override var onOpenWindow: Callback<(event: OpenWindowEvent) -> Unit>? = null
    set(value) {
      field = value
      engine.onOpenWindow = value?.let { callback -> { callback(it) } }
    }
  override var onFileDownload: Callback<(event: FileDownloadEvent) -> Unit>? = null
    set(value) {
      field = value
      engine.onFileDownload = value?.let { callback -> { callback(it) } }
    }
  override var onHttpError: Callback<(event: NitroWebViewHttpErrorEvent) -> Unit>? = null
    set(value) {
      field = value
      engine.onHttpError = value?.let { callback -> { callback(it) } }
    }
  override var onRenderProcessGone: Callback<(event: NitroWebViewRenderProcessGoneEvent) -> Unit>? = null
    set(value) {
      field = value
      engine.onRenderProcessGone = value?.let { callback -> { callback(it) } }
    }
  override var onScroll: Callback<(event: NitroWebViewScrollEvent) -> Unit>? = null
    set(value) {
      field = value
      engine.onScroll = value?.let { callback -> { callback(it) } }
    }

  override var onShouldStartLoadWithRequest: Callback<
    (event: ShouldStartLoadRequest, decision: ShouldStartLoadDecision) -> Unit,
  >? = null
    set(value) {
      field = value
      // callSync also runs the microtasks, so a settled Promise answers before it returns.
      engine.onShouldStartLoadWithRequest =
        value?.let { hook ->
          { request, resolve, finish ->
            hook.callSync(request, ShouldStartLoadDecision(Callback.native(resolve)))
            finish()
          }
        }
    }

  override fun goBack() = engine.goBack()

  override fun goForward() = engine.goForward()

  override fun reload() = engine.reload()

  override fun stopLoading() = engine.stopLoading()

  override fun injectJavaScript(code: String) = engine.injectJavaScript(code)

  override fun postMessage(data: String) = engine.postMessage(data)

  override fun evaluateJavaScript(code: String): Promise<String> = promise { engine.evaluateJavaScript(code, it) }

  override fun getCookies(url: String): Promise<Array<Cookie>> = promise { engine.getCookies(url, it) }

  override fun setCookie(
    url: String,
    cookie: Cookie,
  ): Promise<Unit> = promise { engine.setCookie(url, cookie, it) }

  override fun clearCookies(): Promise<Unit> = promise(engine::clearCookies)

  override fun clearCache(): Promise<Unit> = promise(engine::clearCache)

  override fun clearHistory(): Promise<Unit> = promise(engine::clearHistory)

  override fun requestFocus(): Promise<Unit> = promise(engine::requestFocus)

  private inline fun <T> promise(start: ((Result<T>) -> Unit) -> Unit): Promise<T> {
    val promise = Promise<T>()
    start { result -> result.fold(promise::resolve, promise::reject) }
    return promise
  }
}
