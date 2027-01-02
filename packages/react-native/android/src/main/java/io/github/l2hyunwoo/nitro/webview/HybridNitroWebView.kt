package io.github.l2hyunwoo.nitro.webview

import android.app.Activity
import android.content.Intent
import android.webkit.WebView
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.ReactContext
import com.facebook.react.modules.core.PermissionAwareActivity
import com.facebook.react.modules.core.PermissionListener
import com.facebook.react.uimanager.ThemedReactContext
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.Promise
import com.margelo.nitro.core.callAsync
import com.margelo.nitro.core.invoke
import com.margelo.nitro.nitrowebview.Cookie
import com.margelo.nitro.nitrowebview.FileDownloadEvent
import com.margelo.nitro.nitrowebview.HybridNitroWebViewSpec
import com.margelo.nitro.nitrowebview.NitroWebViewErrorEvent
import com.margelo.nitro.nitrowebview.NitroWebViewHttpErrorEvent
import com.margelo.nitro.nitrowebview.NitroWebViewRenderProcessGoneEvent
import com.margelo.nitro.nitrowebview.NitroWebViewScrollEvent
import com.margelo.nitro.nitrowebview.OpenWindowEvent
import com.margelo.nitro.nitrowebview.ShouldStartLoadDecision
import com.margelo.nitro.nitrowebview.ShouldStartLoadRequest
import com.margelo.nitro.nitrowebview.WebViewLoadEvent
import com.margelo.nitro.nitrowebview.WebViewLoadProgressEvent
import com.margelo.nitro.nitrowebview.WebViewMessageEvent
import com.margelo.nitro.nitrowebview.WebViewNavigationState
import com.margelo.nitro.nitrowebview.WebViewSource

/** React Native adapter: forwards the Nitro view spec to [WebViewEngine]. */
class HybridNitroWebView(
  context: ThemedReactContext,
) : HybridNitroWebViewSpec() {
  companion object : HybridNitroWebViewSpec.Companion

  // Activity events are dispatched against the real ReactApplicationContext,
  // never the ThemedReactContext that wraps it for the view tree. In
  // bridgeless / new-arch mode only that context owns the listener set that
  // fires from `onActivityResult`.
  private val reactContext: ReactContext = context.reactApplicationContext

  private val activityEventListener: ActivityEventListener =
    object : ActivityEventListener {
      override fun onActivityResult(
        activity: Activity,
        requestCode: Int,
        resultCode: Int,
        data: Intent?,
      ) {
        engine.handleFileChooserActivityResult(requestCode, resultCode, data)
      }

      override fun onNewIntent(intent: Intent) {
        // File chooser results never arrive via a new Intent.
      }
    }

  private val engine =
    WebViewEngine(
      context,
      object : WebViewEngineHost {
        override fun currentActivity(): Activity? = context.currentActivity

        override fun startActivityForResult(
          intent: Intent,
          requestCode: Int,
        ): Boolean {
          reactContext.startActivityForResult(intent, requestCode, null)
          return true
        }

        override fun requestPermissions(
          activity: Activity,
          permissions: Array<String>,
          requestCode: Int,
          onResult: () -> Unit,
        ): Boolean {
          val host = activity as? PermissionAwareActivity ?: return false
          host.requestPermissions(
            permissions,
            requestCode,
            PermissionListener { code, _, _ ->
              if (code == requestCode) onResult()
              code == requestCode
            },
          )
          return true
        }

        override fun onDestroyed() {
          reactContext.removeActivityEventListener(activityEventListener)
        }
      },
    )

  init {
    reactContext.addActivityEventListener(activityEventListener)
  }

  override val view: WebView get() = engine.view

  override fun afterUpdate() {
    super.afterUpdate()
    engine.afterUpdate()
  }

  override fun onDropView() {
    // A JS callback can capture a ref back to this adapter, even after engine teardown.
    onLoadStart = null
    onLoad = null
    onLoadProgress = null
    onLoadEnd = null
    onNavigationStateChange = null
    onMessage = null
    onError = null
    onOpenWindow = null
    onFileDownload = null
    onHttpError = null
    onRenderProcessGone = null
    onScroll = null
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
      engine.onShouldStartLoadWithRequest =
        value?.let { hook ->
          { request, resolve, finish ->
            hook
              .callAsync(request, ShouldStartLoadDecision(Callback.native(resolve)))
              // The JavaScript queue runs this after the microtasks of the hook, so a settled Promise answers first.
              .then { reactContext.runOnJSQueueThread { finish() } }
              .catch { resolve(false) }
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
