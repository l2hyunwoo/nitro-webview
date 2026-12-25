package io.github.l2hyunwoo.nitro.webview

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.content.pm.ApplicationInfo
import android.graphics.Bitmap
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.DownloadListener
import android.webkit.JavascriptInterface
import android.webkit.RenderProcessGoneDetail
import android.webkit.URLUtil
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.annotation.RequiresApi
import androidx.webkit.WebMessageCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import com.margelo.nitro.nitrowebview.Cookie
import com.margelo.nitro.nitrowebview.FileDownload
import com.margelo.nitro.nitrowebview.FileDownloadEvent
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
import com.margelo.nitro.nitrowebview.ShouldStartLoadRequest
import com.margelo.nitro.nitrowebview.UriSource
import com.margelo.nitro.nitrowebview.WebViewLoadEvent
import com.margelo.nitro.nitrowebview.WebViewLoadProgressEvent
import com.margelo.nitro.nitrowebview.WebViewLoadProgressNativeEvent
import com.margelo.nitro.nitrowebview.WebViewMessageEvent
import com.margelo.nitro.nitrowebview.WebViewMessageNativeEvent
import com.margelo.nitro.nitrowebview.WebViewNavigationState
import com.margelo.nitro.nitrowebview.WebViewNavigationType
import com.margelo.nitro.nitrowebview.WebViewPoint
import com.margelo.nitro.nitrowebview.WebViewSource
import mozilla.components.support.utils.DownloadUtils
import org.json.JSONObject
import java.net.URLDecoder
import java.util.concurrent.TimeUnit

/**
 * Host-neutral WebView engine. Host adapters forward props and methods here,
 * receive events through the callback properties and supply host services
 * through [WebViewEngineHost].
 */
@SuppressLint("SetJavaScriptEnabled")
class WebViewEngine(
  context: Context,
  private val host: WebViewEngineHost,
) {
  val view: WebView =
    WebView(context).also { wv ->
      // Baseline defaults. Android WebView ships JavaScript and DOM storage
      // OFF; without JS the `<input type="file">` chooser never reaches the
      // WebChromeClient (Chromium routes the picker through its renderer,
      // dormant when JS is off) and the injected message bridge is dead. These
      // stay ON by default; the prop setters below override them on demand.
      wv.settings.javaScriptEnabled = true
      wv.settings.domStorageEnabled = true
      // Required for `<input type="file">` to open the file chooser via the
      // WebChromeClient bridge (NitroWebChromeClient). Without these, Android
      // WebView short-circuits the input element to a no-op.
      wv.settings.allowFileAccess = true
      wv.settings.allowContentAccess = true
    }

  private val mainHandler = Handler(Looper.getMainLooper())
  private val supportsMessageListener = WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)
  private var lastMessagePolicyError: String? = null
  private var messagePolicy = NitroWebViewMessagePolicy.compile(null, supportsMessageListener)
  var allowedMessageOrigins: Array<String>? = null
    set(value) {
      field = value
      messagePolicy = NitroWebViewMessagePolicy.compile(value, supportsMessageListener)
    }

  @Volatile
  private var destroyed = false

  private fun destroyedViewException() =
    IllegalStateException(
      "NitroWebViewState: This WebView is destroyed. Remount it with a new React key.",
    )

  private fun warnDestroyed() {
    // The app flag, not BuildConfig: NitroUI compiles these sources into its own runtime library.
    if ((view.context.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
      Log.w("NitroWebView", destroyedViewException().message!!)
    }
  }

  private fun postIfAvailable(action: () -> Unit) {
    if (destroyed) {
      warnDestroyed()
      return
    }
    mainHandler.post { if (!destroyed) action() }
  }

  private inline fun <T> withView(
    noinline complete: (Result<T>) -> Unit,
    crossinline action: () -> Unit,
  ) {
    if (destroyed) {
      warnDestroyed()
      complete(Result.failure(destroyedViewException()))
      return
    }
    mainHandler.post {
      if (destroyed) {
        complete(Result.failure(destroyedViewException()))
      } else {
        action()
      }
    }
  }

  private val sourceHandler = NitroWebViewSourceHandler()
  private val evaluator = NitroWebViewEvaluateJavaScriptHandler()
  private val navigationDecisions = NitroWebViewNavigationDecisions()
  private val blobDownloads = NitroWebViewBlobDownloads()
  private var blobDownloadTimeout: Runnable? = null
  private val htmlLoaderAdapter = AndroidWebViewHtmlLoader(view)
  private val jsEvaluatorAdapter = AndroidWebViewJavaScriptEvaluator(view)

  // Thin adapter that forwards UrlLoader calls to the underlying WebView.
  // Extracted so applyUriSource (companion) can be exercised in unit tests
  // via a fake UrlLoader without a real android.webkit.WebView.
  private val viewLoader: UrlLoader =
    object : UrlLoader {
      override fun loadUrl(
        url: String,
        additionalHttpHeaders: Map<String, String>,
      ) {
        view.loadUrl(url, additionalHttpHeaders)
      }

      override fun postUrl(
        url: String,
        body: ByteArray,
      ) {
        view.postUrl(url, body)
      }
    }

  /**
   * File-upload bridge. Bound to the WebView's `webChromeClient` so HTML
   * `<input type="file">` opens the system chooser. The host Activity is
   * resolved lazily through an [ActivityResolver] that asks
   * [WebViewEngineHost.currentActivity] at each chooser invocation, so the
   * client keeps working after configuration changes that swap the host
   * Activity. Callers may still override via
   * [NitroWebChromeClient.hostActivity] for tests / late binding.
   */
  internal val webChromeClient: NitroWebChromeClient =
    NitroWebChromeClient(
      context = context.applicationContext,
      webViewProvider = { view },
      activityResolver = ActivityResolver { host.currentActivity() },
      chooserLauncher = { intent, code -> host.startActivityForResult(intent, code) },
      permissionRequest = host::requestPermissions,
    )

  private var sourceNeedsLoading = false
  private var appliedSource: WebViewSource? = null
  private var userScriptsNeedUpdating = false
  private var configurationErrorReported = false

  var source: WebViewSource = WebViewSource.create(UriSource("about:blank", null, null, null))
    set(value) {
      field = value
      sourceNeedsLoading = true
    }

  /**
   * Default HTTP headers applied to every main-frame navigation triggered
   * by a `source` change. Per-request `source.headers` win on key conflict
   * (case-insensitive comparison). Mutating `defaultHeaders` alone does not
   * trigger a navigation — the next `source` update is when merged headers
   * are forwarded to `WebView.loadUrl(url, headers)`.
   */
  var defaultHeaders: Map<String, String>? = null

  /**
   * Forwards to `WebSettings.userAgentString`. A `null` or empty value
   * restores the platform default Chromium UA by writing `""`, which
   * Android treats as "use the system default" per
   * `WebSettings.setUserAgentString` docs. The mutation hops to the UI
   * thread because `WebSettings` is not thread-safe.
   */
  var userAgent: String? = null
    set(value) {
      field = value
      postIfAvailable {
        view.settings.userAgentString = value ?: ""
      }
    }

  // region: Settings props
  //
  // Every Android WebSettings / CookieManager setter is mutable at any time,
  // but WebSettings is not thread-safe, so each mutation hops to the UI
  // thread via `postIfAvailable { }` (same convention as `userAgent`). Props are
  // nullable: `null` (prop unset) leaves the platform default untouched.

  var mediaCapturePermissionOrigins: Array<String>? = null
    set(value) {
      field = value
      webChromeClient.permissions.mediaOrigins = value
    }

  var geolocationPermissionOrigins: Array<String>? = null
    set(value) {
      field = value
      webChromeClient.permissions.locationOrigins = value
    }

  var javaScriptEnabled: Boolean? = null
    set(value) {
      field = value
      if (value != null) postIfAvailable { view.settings.javaScriptEnabled = value }
    }

  var domStorageEnabled: Boolean? = null
    set(value) {
      field = value
      if (value != null) postIfAvailable { view.settings.domStorageEnabled = value }
    }

  var cacheEnabled: Boolean? = null
    set(value) {
      field = value
      if (value != null) postIfAvailable { view.settings.cacheMode = cacheModeFor(value) }
    }

  // CookieManager is process-global; refusing this setting avoids false isolation.
  var incognito: Boolean? = null

  fun afterUpdate() {
    postIfAvailable {
      reportMessagePolicyError()
      if (incognito == true) {
        sourceNeedsLoading = false
        if (!configurationErrorReported) {
          configurationErrorReported = true
          onError?.invoke(
            NitroWebViewErrorEvent(
              NitroWebViewErrorNativeEvent(
                code = -1.0,
                description = "incognito is not supported on Android.",
                url = source.match(first = { it.uri }, second = { it.baseUrl ?: "about:blank" }),
                domain = "NitroWebViewConfiguration",
              ),
            ),
          )
        }
        return@postIfAvailable
      }
      configurationErrorReported = false
      if (userScriptsNeedUpdating) {
        userScriptsNeedUpdating = false
        applyDocumentStartScript()
      }
      if (sourceNeedsLoading) {
        sourceNeedsLoading = false
        if (source != appliedSource) applySource(source)
      }
    }
  }

  var mediaPlaybackRequiresUserAction: Boolean? = null
    set(value) {
      field = value
      if (value != null) {
        postIfAvailable { view.settings.mediaPlaybackRequiresUserGesture = value }
      }
    }

  var scalesPageToFit: Boolean? = null
    set(value) {
      field = value
      if (value != null) {
        postIfAvailable {
          view.settings.loadWithOverviewMode = value
          view.settings.useWideViewPort = value
        }
      }
    }

  var thirdPartyCookiesEnabled: Boolean? = null
    set(value) {
      field = value
      if (value != null) {
        postIfAvailable {
          CookieManager.getInstance().setAcceptThirdPartyCookies(view, value)
        }
      }
    }

  // iOS-only props (react-native-webview parity): no Android equivalent, so
  // these store the value and apply nothing. `scrollEnabled` is included
  // here because react-native-webview does not implement scroll disabling on
  // Android (an OnTouchListener eating ACTION_MOVE would regress link taps /
  // the file chooser / shouldOverrideUrlLoading).
  var scrollEnabled: Boolean? = null
  var bounces: Boolean? = null
  var allowsInlineMediaPlayback: Boolean? = null
  var allowsBackForwardNavigationGestures: Boolean? = null
  var sharedCookiesEnabled: Boolean? = null

  // endregion

  var injectedJavaScript: String? = null
    set(value) {
      field = value
      // Re-injects on every page load via onPageFinished hook below.
    }

  /**
   * JS injected before the page's own scripts run, on every main-frame
   * load. When the device's WebView supports the `DOCUMENT_START_SCRIPT`
   * feature we register it via `WebViewCompat.addDocumentStartJavaScript`
   * (the same before-any-page-script guarantee as iOS `.atDocumentStart`);
   * otherwise it is injected in [ClientImpl.onPageStarted], which is early
   * enough for shim installation but does not strictly beat a page's first
   * synchronous inline `<script>`.
   */
  var injectedJavaScriptBeforeContentLoaded: String? = null
    set(value) {
      field = value
      userScriptsNeedUpdating = true
    }

  /**
   * Handle returned by `WebViewCompat.addDocumentStartJavaScript` for the
   * currently-registered before-content script. Held so a prop change can
   * remove the previous registration before adding the new one (otherwise
   * the scripts would stack across updates). Null on WebViews that lack the
   * `DOCUMENT_START_SCRIPT` feature — those use the `onPageStarted`
   * fallback instead.
   */
  private var documentStartScriptHandler: androidx.webkit.ScriptHandler? = null

  var onLoadStart: ((event: WebViewLoadEvent) -> Unit)? = null
  private var loadActive = false
  private var loadFailed = false
  private var pendingHttpErrorUrl: String? = null
  private var loadUrl: String? = null
  private var loadEventUrl = ""
  private var loadProgress = 0
  var onLoad: ((event: WebViewLoadEvent) -> Unit)? = null
  var onLoadProgress: ((event: WebViewLoadProgressEvent) -> Unit)? = null
  var onLoadEnd: ((event: WebViewLoadEvent) -> Unit)? = null
  var onNavigationStateChange: ((state: WebViewNavigationState) -> Unit)? = null
  var onMessage: ((event: WebViewMessageEvent) -> Unit)? = null
  var onError: ((event: NitroWebViewErrorEvent) -> Unit)? = null
  var onFileDownload: ((event: FileDownloadEvent) -> Unit)? = null
  var onHttpError: ((event: NitroWebViewHttpErrorEvent) -> Unit)? = null
  var onRenderProcessGone: ((event: NitroWebViewRenderProcessGoneEvent) -> Unit)? = null
  var onScroll: ((event: NitroWebViewScrollEvent) -> Unit)? = null

  /**
   * JS-side navigation-interception hook. When non-null, every
   * `WebViewClient.shouldOverrideUrlLoading` invocation hands the URL to
   * JS through this callback. The boolean passed to `resolve` decides
   * whether the platform blocks the navigation
   * (`true` → allow / `false` → block).
   *
   * Because Android's `shouldOverrideUrlLoading` is a synchronous WebView
   * callback (return `true` to block / `false` to allow), the
   * implementation uses a nominal [SHOULD_OVERRIDE_URL_LOADING_TIMEOUT_MS]
   * millisecond budget, starting before the callback and subscription.
   * Callback execution and OS scheduling cannot be preempted by this budget.
   * When the timeout elapses with no resolution
   * the navigation is allowed (mirrors react-native-webview's
   * `RNCWebViewClient.SHOULD_OVERRIDE_URL_LOADING_TIMEOUT_MS`).
   *
   * When [WebViewEngineHost.runsJavaScriptOnMainThread] is true, the engine
   * does not wait. See [NitroWebViewNavigationDecisions].
   */
  var onShouldStartLoadWithRequest: (
    (event: ShouldStartLoadRequest, resolve: (allow: Boolean?) -> Unit) -> Unit
  )? = null

  /**
   * Opt-in: intercept sub-frame (iframe) navigations through
   * [onShouldStartLoadWithRequest] too. Default `false`.
   *
   * When `false`/`null`, sub-frame navigations are allowed without a JS
   * round-trip so waits in [dispatchShouldStart] never stack per iframe
   * (jank / ANR risk on iframe-heavy pages). Main-frame requests delivered
   * by the platform hook are intercepted regardless of this flag.
   */
  var interceptSubframeNavigation: Boolean? = null

  /**
   * Fired when the page requests a new window (`window.open` /
   * `target=_blank`), surfaced via [NitroWebChromeClient.onCreateWindow].
   * When set, the destination URL is delivered to JS and the WebView does
   * NOT load it. When unset, [NitroWebChromeClient] loads the URL in-place
   * in this WebView (react-native-webview default).
   */
  var onOpenWindow: ((event: OpenWindowEvent) -> Unit)? = null

  init {
    installWebViewClients()
    installJavaScriptInterfaces()
    bindOpenWindowEvents()
    view.setDownloadListener(DownloadListenerImpl())
    bindScrollEvents()
  }

  private fun installWebViewClients() {
    // WebView only reports window.open when multiple-window support is enabled.
    view.settings.setSupportMultipleWindows(true)
    view.webViewClient = ClientImpl()
    bindLoadProgressEvents()
    view.webChromeClient = webChromeClient
  }

  private fun bindLoadProgressEvents() {
    webChromeClient.onLoadProgress = { progress ->
      loadProgress = progress
      if (loadActive) {
        val state = snapshotNavigationState()
        onLoadProgress?.invoke(
          WebViewLoadProgressEvent(
            WebViewLoadProgressNativeEvent(
              url = state.url,
              title = state.title,
              loading = state.loading,
              canGoBack = state.canGoBack,
              canGoForward = state.canGoForward,
              progress = progress.coerceIn(0, 100) / 100.0,
            ),
          ),
        )
      }
    }
  }

  private fun installJavaScriptInterfaces() {
    if (supportsMessageListener) {
      WebViewCompat.addWebMessageListener(view, BRIDGE_NAME, setOf("*")) { _, message, sourceOrigin, isMainFrame, _ ->
        if (message.type == WebMessageCompat.TYPE_STRING) {
          message.data?.let { receiveMessage(it, sourceOrigin.toString(), isMainFrame) }
        }
      }
    } else {
      view.addJavascriptInterface(BridgeInterface(), BRIDGE_NAME)
    }
    // History changes use a separate interface so they cannot become onMessage events.
    view.addJavascriptInterface(HistoryShimInterface(), HISTORY_SHIM_NAME)
  }

  private fun bindOpenWindowEvents() {
    webChromeClient.onOpenWindow = { url ->
      postIfAvailable {
        onOpenWindow?.invoke(OpenWindowEvent(OpenWindowNativeEvent(url)))
      }
    }
  }

  private fun bindScrollEvents() {
    // WebView's protected content-range APIs are unavailable without subclassing it.
    view.setOnScrollChangeListener { _, scrollX, scrollY, _, _ ->
      onScroll?.invoke(
        NitroWebViewScrollEvent(
          NitroWebViewScrollNativeEvent(
            contentOffset = WebViewPoint(scrollX.toDouble(), scrollY.toDouble()),
            contentSize = WebViewPoint(0.0, 0.0),
            contentInset = null,
            layoutMeasurement = null,
            zoomScale = null,
          ),
        ),
      )
    }
  }

  fun goBack() {
    navigationDecisions.cancel()
    postIfAvailable { view.goBack() }
  }

  fun goForward() {
    navigationDecisions.cancel()
    postIfAvailable { view.goForward() }
  }

  fun reload() {
    navigationDecisions.cancel()
    postIfAvailable { view.reload() }
  }

  fun stopLoading() {
    navigationDecisions.cancel()
    postIfAvailable { view.stopLoading() }
  }

  fun clearCache(complete: (Result<Unit>) -> Unit) =
    withView(complete) {
      view.clearCache(true) // true = also delete on-disk cache files
      complete(Result.success(Unit))
    }

  fun clearHistory(complete: (Result<Unit>) -> Unit) =
    withView(complete) {
      view.clearHistory()
      complete(Result.success(Unit))
    }

  fun requestFocus(complete: (Result<Unit>) -> Unit) =
    withView(complete) {
      view.requestFocus()
      complete(Result.success(Unit))
    }

  fun evaluateJavaScript(
    code: String,
    complete: (Result<String>) -> Unit,
  ) = withView(complete) {
    evaluator.evaluate(
      code = code,
      evaluator = jsEvaluatorAdapter,
      resolve = { complete(Result.success(it)) },
      reject = { complete(Result.failure(it)) },
    )
  }

  /**
   * Fire-and-forget JS execution — no result surfaced to JS. Hops to the UI
   * thread like every other WebView-touching method (`evaluateJavascript`
   * is main-thread-only and the Nitro call can land off-thread).
   */
  fun injectJavaScript(code: String) {
    postIfAvailable { view.evaluateJavascript(code, null) }
  }

  /**
   * Deliver a native→web message. Android dispatches a DOM `message` event
   * on `document` (react-native-webview parity —
   * `RNCWebViewManagerImpl.kt:335`). The statement is built + escaped by the
   * companion [postMessageScript] helper, then evaluated fire-and-forget.
   */
  fun postMessage(data: String) {
    postIfAvailable { view.evaluateJavascript(postMessageScript(data), null) }
  }

  /**
   * Register (or re-register) the before-content script via
   * `WebViewCompat.addDocumentStartJavaScript` when the feature is
   * supported. Removes any previous registration first so prop changes
   * don't stack scripts. No-op when the feature is unsupported — those
   * WebViews fall back to injecting in [ClientImpl.onPageStarted].
   *
   * Must run on the UI thread (callers use `postIfAvailable`).
   */
  private fun applyDocumentStartScript() {
    if (!WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
      return
    }
    documentStartScriptHandler?.remove()
    documentStartScriptHandler = null
    val script = injectedJavaScriptBeforeContentLoaded
    if (script.isNullOrEmpty()) return
    // Wrap in an IIFE for scope isolation, matching react-native-webview.
    documentStartScriptHandler =
      WebViewCompat.addDocumentStartJavaScript(
        view,
        "if (window.top === window) { (function(){\n$script\n})(); }",
        setOf("*"),
      )
  }

  // region: Cookie API

  /**
   * Test seam over the `CookieManager` singleton. Production code uses the
   * default [SystemCookieWriter] which delegates 1:1 to
   * `CookieManager.getInstance()`. Unit tests swap in an in-memory
   * implementation to verify that `setCookie(url, cookie)` assembles the
   * documented Set-Cookie–style string AND forwards it to the writer.
   *
   * The field is `internal` (not `public`) so consumer apps cannot
   * accidentally rebind the cookie store at runtime.
   */
  internal var cookieWriter: CookieWriter = SystemCookieWriter()

  /**
   * Return every cookie the shared `CookieManager` holds for the origin of
   * [url]. Android's document cookie header does not expose `httpOnly`,
   * `secure`, `expires`, `domain`, or `path` — only name/value pairs survive
   * the round-trip — so each returned [Cookie] only carries name and value.
   */
  fun getCookies(
    url: String,
    complete: (Result<Array<Cookie>>) -> Unit,
  ) = withView(complete) {
    if (!validCookieUrl(url)) {
      complete(Result.failure(IllegalArgumentException("Cookie URL must be an absolute HTTP(S) URL.")))
      return@withView
    }
    val raw = CookieManager.getInstance().getCookie(url)
    val cookies = parseCookieHeader(raw)
    complete(Result.success(cookies))
  }

  /**
   * Persist a single [cookie] into the shared `CookieManager`. The `url`
   * scopes the cookie and is also used to derive default `domain`/`path`
   * when those fields are omitted from [cookie]. The result is `flush()`-ed
   * before the promise resolves so callers see the cookie immediately on
   * subsequent [getCookies] reads.
   */
  fun setCookie(
    url: String,
    cookie: Cookie,
    complete: (Result<Unit>) -> Unit,
  ) = withView(complete) {
    // Delegated through the companion helper so unit tests can pin both
    // the assembled Set-Cookie string AND the underlying `CookieManager`
    // invocation without needing Robolectric. Production code paths use
    // the default writer which delegates 1:1 to
    // `CookieManager.getInstance().setCookie(url, value, callback)` and
    // `flush()`. See [WebViewEngine.Companion.assembleAndWriteCookie].
    if (!validCookieUrl(url)) {
      complete(Result.failure(IllegalArgumentException("Cookie URL must be an absolute HTTP(S) URL.")))
      return@withView
    }
    assembleAndWriteCookie(url, cookie, cookieWriter) { complete(Result.success(Unit)) }
  }

  /**
   * Remove every cookie from the shared `CookieManager`. The promise
   * resolves only after `removeAllCookies` reports completion AND `flush()`
   * has been called, so callers observing the side effect can rely on
   * post-resolve reads being empty.
   *
   * Delegated through the [cookieWriter] seam so unit tests can verify
   * both the `removeAllCookies` invocation AND the `flush()` follow-up
   * without a real `CookieManager` (which is unavailable in plain JVM
   * unit tests). Production code paths use the default writer which
   * delegates 1:1 to `CookieManager.getInstance().removeAllCookies(cb)`
   * and `flush()`. See
   * [WebViewEngine.Companion.clearAllCookies].
   */
  fun clearCookies(complete: (Result<Unit>) -> Unit) =
    withView(complete) {
      clearAllCookies(cookieWriter) { complete(Result.success(Unit)) }
    }

  /** Destroys the WebView and fails pending work. The engine is not reusable after this. */
  fun destroy() = destroyView()

  private fun destroyView() {
    if (destroyed) return
    destroyed = true
    loadActive = false
    clearEventCallbacks()
    disposePendingWork()
    detachNativeListeners()
    detachAndDestroyWebView()
  }

  private fun clearEventCallbacks() {
    onLoadStart = null
    onLoad = null
    onLoadEnd = null
    onLoadProgress = null
    onNavigationStateChange = null
    onMessage = null
    onError = null
    onFileDownload = null
    onHttpError = null
    onRenderProcessGone = null
    onScroll = null
    onOpenWindow = null
    onShouldStartLoadWithRequest = null
  }

  private fun disposePendingWork() {
    navigationDecisions.cancel()
    cancelBlobDownload("abort", report = false)
    evaluator.dispose(destroyedViewException())
    webChromeClient.dispose()
    documentStartScriptHandler?.remove()
    documentStartScriptHandler = null
  }

  private fun detachNativeListeners() {
    host.onDestroyed()
    view.webViewClient = WebViewClient()
    view.webChromeClient = null
    view.setDownloadListener(null)
    if (supportsMessageListener) WebViewCompat.removeWebMessageListener(view, BRIDGE_NAME)
    view.removeJavascriptInterface(BRIDGE_NAME)
    view.removeJavascriptInterface(HISTORY_SHIM_NAME)
    view.setOnScrollChangeListener(null)
  }

  private fun detachAndDestroyWebView() {
    (view.parent as? ViewGroup)?.removeView(view)
    view.destroy()
  }

  /**
   * Bridge for the host Activity's `onActivityResult` so the file chooser
   * callback registered in [NitroWebChromeClient.onShowFileChooser] can be
   * resolved. Returns true when the result was consumed.
   */
  fun handleFileChooserActivityResult(
    requestCode: Int,
    resultCode: Int,
    data: android.content.Intent?,
  ): Boolean = webChromeClient.handleFileChooserResult(requestCode, resultCode, data)

  /**
   * Late-binding setter for the host Activity. Useful when the WebView is
   * created before the Activity is attached (or
   * [WebViewEngineHost.currentActivity] was null at construction time).
   */
  fun bindHostActivity(activity: Activity?) {
    if (!destroyed) webChromeClient.hostActivity = activity
  }

  private fun applySource(source: WebViewSource) {
    navigationDecisions.cancel()
    postIfAvailable {
      cancelBlobDownload("abort")
      source.match(
        first = { uriSource ->
          // Delegate to the companion helper so the header-merge + loadUrl
          // call can be verified in unit tests via the UrlLoader seam.
          try {
            applyUriSource(uriSource, defaultHeaders, viewLoader)
            appliedSource = source
          } catch (error: IllegalArgumentException) {
            onError?.invoke(
              NitroWebViewErrorEvent(
                NitroWebViewErrorNativeEvent(
                  code = -1.0,
                  description = error.message ?: "Invalid source",
                  url = uriSource.uri,
                  domain = "NitroWebViewSource",
                ),
              ),
            )
          }
        },
        second = { html ->
          val payload =
            NitroLoadHtmlPayload(
              html = html.html,
              baseUrlString = html.baseUrl,
            )
          sourceHandler.applyHtmlPayload(payload, htmlLoaderAdapter)
          appliedSource = source
        },
      )
    }
  }

  private fun emitDownloadError(
    url: String,
    reason: String,
  ) {
    onError?.invoke(
      NitroWebViewErrorEvent(
        NitroWebViewErrorNativeEvent(
          code = -1.0,
          description = "Blob download failed: $reason",
          url = url,
          domain = "NitroWebViewDownload",
        ),
      ),
    )
  }

  private fun clearBlobTimeout() {
    blobDownloadTimeout?.let(mainHandler::removeCallbacks)
    blobDownloadTimeout = null
  }

  private fun stopBlobReader(requestId: String) {
    try {
      view.evaluateJavascript(NitroWebViewBlobDownloads.cancelScript(requestId), null)
    } catch (error: Exception) {
      Log.w("NitroWebViewDownload", "Could not stop blob reader", error)
    }
  }

  private fun cancelBlobDownload(
    reason: String,
    report: Boolean = true,
  ) {
    val request = blobDownloads.cancel() ?: return
    clearBlobTimeout()
    stopBlobReader(request.requestId)
    if (report && !destroyed) emitDownloadError(request.url, reason)
  }

  private fun startBlobDownload(
    url: String,
    fileName: String,
  ) {
    if (url.length > 4096) {
      emitDownloadError(url, "invalid URL")
      return
    }
    val request = blobDownloads.begin(url, fileName)
    if (request == null) {
      emitDownloadError(url, "busy (one blob reader per WebView)")
      return
    }
    blobDownloadTimeout =
      Runnable { cancelBlobDownload("timeout") }.also {
        mainHandler.postDelayed(it, NitroWebViewBlobDownloads.TIMEOUT_MS)
      }
    try {
      view.evaluateJavascript(NitroWebViewBlobDownloads.readerScript(request), null)
    } catch (error: Exception) {
      cancelBlobDownload("reader unavailable")
    }
  }

  /** Called on the UI thread before onMessage; unmatched/replayed envelopes stay user messages. */
  internal fun handleBlobMessage(data: String): Boolean {
    val result = blobDownloads.accept(data) ?: return false
    clearBlobTimeout()
    stopBlobReader(result.request.requestId)
    if (result.error != null) {
      emitDownloadError(result.request.url, result.error)
    } else {
      emitFileDownload(
        FileDownload(
          url = result.dataUrl!!,
          mimeType = result.mimeType?.takeIf { it.isNotEmpty() },
          fileName = result.request.fileName.takeIf { it.isNotEmpty() },
          contentLength = result.size,
          userAgent = null,
        ),
      )
    }
    return true
  }

  private fun emitFileDownload(event: FileDownload) {
    onFileDownload?.invoke(FileDownloadEvent(event))
  }

  private fun emitLoadStart() {
    val state = snapshotNavigationState()
    loadEventUrl = state.url
    onLoadStart?.invoke(WebViewLoadEvent(state))
  }

  private fun emitLoadEnd(url: String = view.url ?: "") {
    if (!loadActive) return
    loadActive = false
    val event = WebViewLoadEvent(snapshotNavigationState().copy(url = url, loading = false))
    if (!loadFailed) onLoad?.invoke(event)
    onLoadEnd?.invoke(event)
  }

  private fun emitNavigationState() {
    if (destroyed) return
    onNavigationStateChange?.invoke(snapshotNavigationState())
  }

  private fun emitError(
    error: WebResourceErrorSource,
    request: WebResourceRequestSource?,
    fallbackUrl: String?,
  ) {
    val mapped =
      NitroWebViewErrorMapper.event(
        error = error,
        request = request,
        fallbackUrl = fallbackUrl,
      )
    val payload =
      NitroWebViewErrorEvent(
        NitroWebViewErrorNativeEvent(
          code = mapped.code.toDouble(),
          description = mapped.description,
          url = mapped.url,
          domain = mapped.domain,
        ),
      )
    onError?.invoke(payload)
  }

  private fun emitHttpError(
    response: WebResourceResponseSource,
    request: WebResourceRequestSource?,
    fallbackUrl: String?,
  ) {
    val mapped =
      NitroWebViewHttpErrorMapper.event(
        response = response,
        request = request,
        fallbackUrl = fallbackUrl,
      )
    onHttpError?.invoke(
      NitroWebViewHttpErrorEvent(
        NitroWebViewHttpErrorNativeEvent(
          statusCode = mapped.statusCode.toDouble(),
          url = mapped.url,
          description = mapped.description,
        ),
      ),
    )
  }

  private fun snapshotNavigationState(): WebViewNavigationState =
    WebViewNavigationState(
      url = view.url ?: "",
      title = view.title ?: "",
      loading = view.progress < 100,
      canGoBack = view.canGoBack(),
      canGoForward = view.canGoForward(),
    )

  private inner class ClientImpl : WebViewClient() {
    override fun onPageStarted(
      view: WebView,
      url: String?,
      favicon: Bitmap?,
    ) {
      if (destroyed) return
      navigationDecisions.onPageStarted(::committedPage)
      cancelBlobDownload("abort")
      loadUrl = url
      loadProgress = 0
      loadActive = true
      // Chromium can report the response error before onPageStarted.
      loadFailed = pendingHttpErrorUrl == url
      pendingHttpErrorUrl = null
      // Inject the SPA history shim FIRST so history.pushState is wrapped
      // before the page's own scripts (including injectedJavaScriptBeforeContentLoaded
      // below) run. Idempotent via `window.__nitroHistoryShimInstalled`, so
      // re-running it on every onPageStarted (including iframe loads) never
      // double-wraps.
      view.evaluateJavascript(HISTORY_SHIM_SCRIPT, null)
      // Fallback path for WebViews without the DOCUMENT_START_SCRIPT
      // feature: inject the before-content script here. Supported WebViews
      // register it via addDocumentStartJavaScript (see
      // applyDocumentStartScript) and skip this to avoid a double-inject.
      val before = injectedJavaScriptBeforeContentLoaded
      if (
        !before.isNullOrEmpty() &&
        !WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)
      ) {
        view.evaluateJavascript("(function(){\n$before\n})();", null)
      }
      emitLoadStart()
      emitNavigationState()
    }

    override fun onPageFinished(
      view: WebView,
      url: String?,
    ) {
      // After an interrupted HTML load, WebView reports that page's base URL when the next page
      // finishes. Progress is 100 only when the started page is done, so trust it over the URL.
      val completed = loadProgress == 100
      if (destroyed || !loadActive || (!completed && url != loadUrl)) return
      val script = injectedJavaScript
      if (!script.isNullOrEmpty()) {
        view.evaluateJavascript(script, null)
      }
      // For an interrupted page, view.url is already the URL of the next page.
      if (completed) emitLoadEnd() else emitLoadEnd(loadEventUrl)
      emitNavigationState()
    }

    /**
     * Navigation-interception entry point. Returning `true` tells the
     * platform to BLOCK the navigation; returning `false` lets the
     * WebView proceed.
     *
     * When no JS-side `onShouldStartLoadWithRequest` callback is wired we
     * short-circuit to `false` (allow-all default). Otherwise the URL is
     * dispatched to JS via [dispatchShouldStart] which:
     *   1. Wraps the navigation in a [ShouldStartLoadRequest] payload —
     *      `navigationType` is always `'other'` on Android because
     *      `WebViewClient.shouldOverrideUrlLoading` does not expose a
     *      navigation-type discriminator, and the iOS-only optional
     *      fields stay null.
     *   2. Starts a nominal [SHOULD_OVERRIDE_URL_LOADING_TIMEOUT_MS]
     *      millisecond budget, calls the JS hook and waits only for the
     *      remaining time. Callback execution and scheduling can exceed it.
     *   3. Returns the boolean the Promise resolved with — or the
     *      default-allow value when the wait window elapses.
     *
     * Hosts that run JavaScript on this thread use [decideNavigation] instead.
     */
    override fun shouldOverrideUrlLoading(
      view: WebView,
      request: WebResourceRequest,
    ): Boolean {
      if (destroyed) return true
      val hook = onShouldStartLoadWithRequest ?: return false
      val url = request.url?.toString() ?: return false
      // Sub-frame (iframe) navigations only reach the JS hook when the caller
      // opts in via interceptSubframeNavigation. Otherwise allow them without
      // repeated UI-thread waits (which would stack per iframe → jank/ANR).
      if (!request.isForMainFrame && interceptSubframeNavigation != true) {
        return false // allow
      }
      val payload =
        ShouldStartLoadRequest(
          url = url,
          navigationType = WebViewNavigationType.OTHER,
          mainDocumentURL = null,
          isTopFrame = request.isForMainFrame, // was null; now meaningful
          hasTargetFrame = null, // Android has no target-frame concept here
        )
      if (host.runsJavaScriptOnMainThread) return !decideNavigation(hook, payload, request)
      val allow = dispatchShouldStart(hook, payload)
      // Convention: shouldOverrideUrlLoading returns `true` to BLOCK.
      return !allow
    }

    override fun onReceivedError(
      view: WebView,
      request: WebResourceRequest,
      error: WebResourceError,
    ) {
      if (destroyed) return
      // Only main-frame errors should surface to JS, matching iOS semantics.
      if (request.isForMainFrame && loadActive && request.url.toString() == loadUrl) {
        loadFailed = true
        emitError(
          error = AndroidWebResourceError(error),
          request = AndroidWebResourceRequest(request),
          fallbackUrl = view.url,
        )
        emitLoadEnd()
        emitNavigationState()
      }
    }

    /**
     * HTTP-error entry point (4xx/5xx). Disjoint from [onReceivedError]
     * (transport-level failures). The main-frame filter is the FIRST line
     * because Android fires this once per failing sub-resource — without the
     * filter a page with a single broken image would flood JS. Does NOT
     * abort the load: [onPageFinished] still fires independently, so we emit
     * NO `onLoadEnd` here. May fire more than once per navigation (redirect
     * hops) — that is an independent, non-deduped signal by design.
     */
    override fun onReceivedHttpError(
      view: WebView,
      request: WebResourceRequest,
      errorResponse: WebResourceResponse,
    ) {
      if (destroyed || !request.isForMainFrame) return
      if (loadActive && request.url.toString() == loadUrl) {
        loadFailed = true
      } else {
        pendingHttpErrorUrl = request.url.toString()
      }
      emitHttpError(
        response = AndroidWebResourceResponse(errorResponse),
        request = AndroidWebResourceRequest(request),
        fallbackUrl = view.url,
      )
    }

    /**
     * Renderer-process-gone recovery hook (API 26+; guarded because minSdk
     * is lower). MUST return `true` unconditionally: returning `false` lets
     * Android kill the entire host app. JS is notified after cleanup so it
     * can remount with a new React key. `didCrash()` distinguishes a real crash (`true`)
     * from an OS memory reclaim (`false`).
     */
    @RequiresApi(Build.VERSION_CODES.O)
    override fun onRenderProcessGone(
      view: WebView,
      detail: RenderProcessGoneDetail,
    ): Boolean {
      if (destroyed) return true
      val callback = onRenderProcessGone
      val event =
        NitroWebViewRenderProcessGoneEvent(
          NitroWebViewRenderProcessGoneNativeEvent(detail.didCrash()),
        )
      destroyView()
      try {
        callback?.invoke(event)
      } catch (error: RuntimeException) {
        Log.e("NitroWebView", "Renderer exit callback failed", error)
      }
      return true
    }
  }

  /**
   * Bridge between [ClientImpl.shouldOverrideUrlLoading] and the JS hook.
   *
   * Implementation contract:
   *   1. Start the monotonic budget before invoking `hook(payload, resolve)`.
   *   2. Wait only for the remaining budget while `resolve` notifies the
   *      lock. Callback execution and OS scheduling can exceed the nominal
   *      budget.
   *   3. When `resolve` runs inside the window the boolean decides (`null`
   *      allows). When the hook throws, default to allow. When the window
   *      elapses without notification, default to allow (mirrors
   *      `RNCWebViewClient.SHOULD_OVERRIDE_URL_LOADING_TIMEOUT_MS`).
   *
   * The block-then-wait pattern is the same one react-native-webview uses
   * on Android — an async await is unavailable here because the
   * shouldOverrideUrlLoading callback is synchronous and must return a
   * Boolean before the WebView can decide whether to commit.
   */
  internal fun dispatchShouldStart(
    hook: (event: ShouldStartLoadRequest, resolve: (allow: Boolean?) -> Unit) -> Unit,
    payload: ShouldStartLoadRequest,
    timeoutMs: Long = SHOULD_OVERRIDE_URL_LOADING_TIMEOUT_MS,
  ): Boolean = Companion.awaitShouldStart(hook, payload, timeoutMs)

  private fun decideNavigation(
    hook: (event: ShouldStartLoadRequest, resolve: (allow: Boolean?) -> Unit) -> Unit,
    payload: ShouldStartLoadRequest,
    request: WebResourceRequest,
  ): Boolean {
    val page = committedPage()
    // view.url is the pending URL only for loads that the app started.
    val startedByApp = request.isRedirect && view.url != page.second
    return navigationDecisions.decide(
      url = payload.url,
      isMainFrame = request.isForMainFrame,
      page = page,
      ask = { resolve -> hook(payload, resolve) },
      reopen = { reopenNavigation(payload.url, startedByApp) },
    )
  }

  private fun committedPage(): Pair<Int, String?> = view.copyBackForwardList().let { it.currentIndex to it.currentItem?.url }

  /**
   * Navigates from the page when the page started the request. `loadUrl` counts as an app load: it
   * drops the Referer and sends `SameSite=Strict` cookies even when another site started the request.
   */
  private fun reopenNavigation(
    url: String,
    startedByApp: Boolean,
  ) {
    if (startedByApp || !view.settings.javaScriptEnabled) {
      navigationDecisions.cancel()
      view.loadUrl(url)
    } else {
      view.evaluateJavascript("location.href=${encodeJsStringLiteral(url)}", null)
    }
  }

  private fun reportMessagePolicyError() {
    val error = messagePolicy.error
    if (error != null && error != lastMessagePolicyError) {
      onError?.invoke(
        NitroWebViewErrorEvent(
          NitroWebViewErrorNativeEvent(
            code = -1.0,
            description = error,
            url = view.url ?: "",
            domain = "NitroWebViewConfiguration",
          ),
        ),
      )
    }
    lastMessagePolicyError = error
  }

  private inner class BridgeInterface {
    @JavascriptInterface
    fun postMessage(data: String) {
      // JavaBridge callbacks must read pending requests and WebView state on the UI thread.
      postIfAvailable { receiveMessage(data, null, null) }
    }
  }

  private fun receiveMessage(
    data: String,
    sourceOrigin: String?,
    isMainFrame: Boolean?,
  ) {
    if (destroyed) return
    if (handleBlobMessage(data)) return
    val receive = onMessage ?: return
    if (!messagePolicy.allows(sourceOrigin)) return
    val payload =
      WebViewMessageEvent(
        WebViewMessageNativeEvent(
          data = data,
          url = view.url ?: "",
          sourceOrigin = sourceOrigin,
          isMainFrame = isMainFrame,
        ),
      )
    receive(payload)
  }

  /**
   * Second `@JavascriptInterface`, registered under a DISTINCT name
   * ([HISTORY_SHIM_NAME]) from [BridgeInterface]. The SPA history shim posts
   * the nav-type here on pushState/replaceState/popstate. We route to
   * `onNavigationStateChange` (never `onMessage`, never
   * `onShouldStartLoadWithRequest` — a pushState already happened and cannot
   * be vetoed). The nav-type is advisory; the fresh URL is read live from
   * `view.url` in [snapshotNavigationState].
   */
  private inner class HistoryShimInterface {
    @JavascriptInterface
    fun postMessage(navType: String) {
      // Runs on the JavaBridge thread; hop to the UI thread to read
      // view.url and deliver the callback.
      postIfAvailable { emitNavigationState() }
    }
  }

  /**
   * Bridges Android's `WebView.setDownloadListener` callback to JS via
   * `onFileDownload`. Every `onDownloadStart` invocation maps 1:1 to a
   * metadata event for HTTP(S); blob requests emit success or an operational error.
   *
   * The native side performs NO automatic `DownloadManager.enqueue` and
   * NO file save: the listener exists purely to surface metadata to JS.
   *
   * `fileName` is derived primarily via
   * [DownloadUtils.guessFileName] from `org.mozilla.components:support-utils`,
   * which honors RFC 5987 extended filenames in the `Content-Disposition`
   * header. We URL-decode the raw disposition string with UTF-8 first
   * because Android's WebView surfaces it in percent-encoded form. If the
   * Mozilla helper throws (malformed input, unsupported encoding, etc.)
   * we fall back to the platform's [URLUtil.guessFileName] which is the
   * historic default the AOSP DownloadManager uses.
   *
   * `blob:` URLs cannot be fetched natively and take a JS-inject path; see
   * [NitroWebViewBlobDownloads] bounds and correlates the injected reader.
   */
  private inner class DownloadListenerImpl : DownloadListener {
    override fun onDownloadStart(
      url: String?,
      userAgent: String?,
      contentDisposition: String?,
      mimetype: String?,
      contentLength: Long,
    ) {
      if (destroyed || url == null) return
      // blob: bytes live only in the web context — inject a reader that
      // resolves the blob to a data URL and posts it back through the bridge
      // (demuxed in BridgeInterface.postMessage). The real onFileDownload is
      // emitted from there, not here.
      if (url.startsWith("blob:")) {
        val guessed = deriveDownloadFileName(url, contentDisposition, mimetype)
        postIfAvailable { startBlobDownload(url, guessed) }
        return
      }
      val fileName = deriveDownloadFileName(url, contentDisposition, mimetype)
      val event =
        FileDownload(
          url = url,
          mimeType = mimetype?.takeIf { it.isNotEmpty() },
          fileName = fileName,
          contentLength = if (contentLength <= 0L) null else contentLength.toDouble(),
          userAgent = userAgent?.takeIf { it.isNotEmpty() },
        )
      // Surface to JS. The native side performs NO automatic
      // DownloadManager.enqueue and NO file save — JS decides what to do.
      postIfAvailable { emitFileDownload(event) }
    }
  }

  /**
   * Minimal seam over the `WebView.loadUrl(url, headers)` call that
   * [applySource] issues for URI sources. Lets unit tests verify that the
   * merged header map and the exact URI are forwarded to the 2-arg overload
   * without a real `android.webkit.WebView` (unavailable in JVM unit tests).
   */
  internal interface UrlLoader {
    /** Mirror of `WebView.loadUrl(url, additionalHttpHeaders)`. */
    fun loadUrl(
      url: String,
      additionalHttpHeaders: Map<String, String>,
    )

    fun postUrl(
      url: String,
      body: ByteArray,
    )
  }

  /**
   * Minimal seam over the parts of `android.webkit.CookieManager` that
   * [WebViewEngine.setCookie] depends on. Lets unit tests pin both
   * the assembled Set-Cookie–style string and the underlying invocation
   * without a real `CookieManager` (which is unavailable in plain JVM
   * unit tests).
   */
  internal interface CookieWriter {
    /**
     * Mirror of `CookieManager.setCookie(url, value, ValueCallback<Boolean>)`.
     * The callback is invoked exactly once with `true` on success.
     */
    fun setCookie(
      url: String,
      value: String,
      callback: (Boolean) -> Unit,
    )

    /**
     * Mirror of
     * `CookieManager.removeAllCookies(ValueCallback<Boolean>)`. The callback
     * is invoked exactly once with `true` when at least one cookie was
     * removed (mirroring `CookieManager`'s real-world contract). Production
     * code calls `flush()` from inside the callback so subsequent
     * `getCookies` reads observe an empty cookie store.
     */
    fun removeAllCookies(callback: (Boolean) -> Unit)

    /**
     * Mirror of `CookieManager.flush()`. Production code calls this after
     * the per-cookie callback fires so the cookie is visible to subsequent
     * `getCookies` reads before the promise resolves.
     */
    fun flush()
  }

  /**
   * Default [CookieWriter] backed by `CookieManager.getInstance()`. Behavior
   * is byte-for-byte equivalent to the inline calls this seam replaced.
   */
  private class SystemCookieWriter : CookieWriter {
    override fun setCookie(
      url: String,
      value: String,
      callback: (Boolean) -> Unit,
    ) {
      CookieManager.getInstance().setCookie(url, value) { ok -> callback(ok) }
    }

    override fun removeAllCookies(callback: (Boolean) -> Unit) {
      CookieManager.getInstance().removeAllCookies { ok -> callback(ok) }
    }

    override fun flush() {
      CookieManager.getInstance().flush()
    }
  }

  companion object {
    internal fun validCookieUrl(raw: String): Boolean =
      try {
        val uri = java.net.URI(raw)
        (uri.scheme.equals("http", true) || uri.scheme.equals("https", true)) && !uri.host.isNullOrEmpty()
      } catch (_: java.net.URISyntaxException) {
        false
      }

    private const val BRIDGE_NAME = "ReactNativeWebView"

    /**
     * Build the native→web `postMessage` delivery statement. Android
     * dispatches a DOM `message` event on `document`
     * (`RNCWebViewManagerImpl.kt:335`).
     */
    @JvmStatic
    internal fun postMessageScript(message: String): String {
      val data = encodeJsStringLiteral(message)
      return "document.dispatchEvent(new MessageEvent('message',{data:$data}));"
    }

    /**
     * Escape a string into a JS *source* string literal (double-quoted,
     * quotes included). `JSONObject.quote` (bundled in android.jar) handles
     * quotes, backslashes, newlines, and control chars exactly like
     * `JSON.stringify` — and, like it, leaves U+2028/U+2029 RAW, which are
     * illegal *unescaped* inside a JS string literal on pre-ES2019 engines.
     * Post-escape those two so the emitted statement always parses.
     */
    @JvmStatic
    internal fun encodeJsStringLiteral(message: String): String =
      JSONObject
        .quote(message)
        .replace(" ", "\\u2028")
        .replace(" ", "\\u2029")

    /**
     * @JavascriptInterface name for the SPA history sink. Must match
     * `ANDROID_HISTORY_SHIM_NAME` in `bridgeScript.ts` and the sink the
     * injected [HISTORY_SHIM_SCRIPT] posts to.
     */
    private const val HISTORY_SHIM_NAME = "ReactNativeHistoryShimNative"

    /**
     * SPA history-API shim. Ships the same body
     * `buildHistoryShimScript('android')` produces in `bridgeScript.ts`
     * (the source of truth exercised by the node:test suite). Hooks
     * pushState/replaceState/popstate and posts the nav-type to the
     * dedicated [HISTORY_SHIM_NAME] interface. Idempotent via
     * `window.__nitroHistoryShimInstalled` so re-injection on every
     * onPageStarted never double-wraps.
     */
    private val HISTORY_SHIM_SCRIPT: String =
      """
      ;(function (history) {
        if (window.__nitroHistoryShimInstalled) { return; }
        window.__nitroHistoryShimInstalled = true;
        function notify(__type) {
          window.setTimeout(function () {
            var __n = window.ReactNativeHistoryShimNative;
            if (__n && typeof __n.postMessage === 'function') {
              __n.postMessage(__type);
            }
          }, 0);
        }
        function shim(f) {
          return function () {
            notify('other');
            return f.apply(history, arguments);
          };
        }
        history.pushState = shim(history.pushState);
        history.replaceState = shim(history.replaceState);
        window.addEventListener('popstate', function () { notify('backforward'); });
      })(window.history);
      """.trimIndent()

    /**
     * Nominal callback/subscription/wait budget before defaulting to allow.
     * Matches react-native-webview's Android policy; it cannot preempt the
     * callback or OS scheduling.
     */
    internal const val SHOULD_OVERRIDE_URL_LOADING_TIMEOUT_MS: Long = 250L

    /**
     * Start the wait budget before invoking [hook]. The resolve closure
     * retains only this call's decision state, not the view or callback.
     * A missing decision (`null`) allows the navigation.
     */
    @JvmStatic
    internal fun awaitShouldStart(
      hook: (event: ShouldStartLoadRequest, resolve: (allow: Boolean?) -> Unit) -> Unit,
      payload: ShouldStartLoadRequest,
      timeoutMs: Long = SHOULD_OVERRIDE_URL_LOADING_TIMEOUT_MS,
    ): Boolean =
      awaitBooleanWithTimeout(
        timeoutMs = timeoutMs,
        subscribe = { onResolve, _ -> hook(payload) { allow -> onResolve(allow ?: true) } },
      )

    /**
     * Pure-Kotlin decision wait, shared with JVM tests. The clock and wait
     * seams allow deterministic deadline and spurious-wakeup checks without
     * JNI or real sleeps. Timeout, rejection, recoverable callback/subscription
     * failure and interruption fail open; fatal native errors propagate.
     */
    @JvmStatic
    internal fun awaitBooleanWithTimeout(
      timeoutMs: Long,
      nanoTime: () -> Long = System::nanoTime,
      waitFor: (Object, Long) -> Unit = { lock, remainingNanos ->
        lock.wait(remainingNanos / 1_000_000L, (remainingNanos % 1_000_000L).toInt())
      },
      subscribe: (
        onResolve: (Boolean) -> Unit,
        onReject: (Throwable) -> Unit,
      ) -> Unit,
    ): Boolean {
      val startedAt = nanoTime()
      val timeoutNanos = TimeUnit.MILLISECONDS.toNanos(timeoutMs)
      val lock = Object()
      var completed = false
      var result = true

      fun complete(value: Boolean) {
        synchronized(lock) {
          if (!completed) {
            result = if (nanoTime() - startedAt < timeoutNanos) value else true
            completed = true
            lock.notifyAll()
          }
        }
      }
      try {
        subscribe({ value -> complete(value) }, { _ -> complete(true) })
      } catch (e: InterruptedException) {
        Thread.currentThread().interrupt()
        synchronized(lock) {
          completed = true
          return true
        }
      } catch (e: Exception) {
        synchronized(lock) {
          completed = true
          return true
        }
      }
      synchronized(lock) {
        while (!completed) {
          val remaining = timeoutNanos - (nanoTime() - startedAt)
          if (remaining <= 0L) break
          try {
            waitFor(lock, remaining)
          } catch (e: InterruptedException) {
            Thread.currentThread().interrupt()
            result = true
            break
          }
        }
        completed = true
        return result
      }
    }

    /**
     * URI-source apply pipeline. Merges [defaultHeaders] and
     * [uriSource.headers] with per-request entries overriding defaults on
     * case-insensitive conflict, then forwards the merged map and the URI to
     * [loader]. Extracted from [applySource] so the header-merge and
     * the `loadUrl` invocation can be exercised in unit tests via a
     * fake [UrlLoader] without a real `android.webkit.WebView`.
     */
    @JvmStatic
    internal fun applyUriSource(
      uriSource: UriSource,
      defaultHeaders: Map<String, String>?,
      loader: UrlLoader,
    ) {
      val merged = mergeHeaders(defaultHeaders, uriSource.headers)
      val body =
        NitroWebViewSourceHandler.postBody(
          uriSource.uri,
          uriSource.method?.name,
          uriSource.body,
          merged,
        )
      if (body == null) {
        loader.loadUrl(uriSource.uri, merged)
      } else {
        loader.postUrl(uriSource.uri, body)
      }
    }

    /**
     * Derives the download file name from the WebView-supplied metadata.
     * Mirrors the try/catch block in [DownloadListenerImpl.onDownloadStart]
     * byte-for-byte, but accepts injectable [decoder], [primary], and
     * [fallback] parameters so unit tests can exercise both branches
     * without static mocking.
     *
     * Default arguments preserve the real production behavior:
     * - [decoder] calls `URLDecoder.decode(input, charset)`.
     * - [primary] calls `DownloadUtils.guessFileName(...)` which honors
     *   RFC 5987 extended filenames in `Content-Disposition`.
     * - [fallback] calls `URLUtil.guessFileName(...)` which is the AOSP
     *   `DownloadManager` default.
     */
    @JvmStatic
    internal fun deriveDownloadFileName(
      url: String,
      contentDisposition: String?,
      mimetype: String?,
      decoder: (String, String) -> String = { input, charset ->
        URLDecoder.decode(input, charset)
      },
      primary: (String?, String?, String, String?) -> String = { cd, _, u, mt ->
        DownloadUtils.guessFileName(
          contentDisposition = cd,
          destinationDirectory = null,
          url = u,
          mimeType = mt,
        )
      },
      fallback: (String, String?, String?) -> String = { u, cd, mt ->
        URLUtil.guessFileName(u, cd, mt)
      },
    ): String =
      try {
        val decoded =
          if (contentDisposition != null) {
            decoder(contentDisposition, "utf-8")
          } else {
            null
          }
        primary(decoded, null, url, mimetype)
      } catch (e: Exception) {
        fallback(url, contentDisposition, mimetype)
      }

    /**
     * Map the `cacheEnabled` prop to a `WebSettings.cacheMode` constant:
     * `true` -> `LOAD_DEFAULT` (use the HTTP cache normally); `false` ->
     * `LOAD_NO_CACHE` (always hit the network). Extracted so the boolean ->
     * constant mapping can be unit-tested without a real `WebView`.
     */
    @JvmStatic
    internal fun cacheModeFor(enabled: Boolean): Int = if (enabled) WebSettings.LOAD_DEFAULT else WebSettings.LOAD_NO_CACHE

    @JvmStatic
    internal fun mergeHeaders(
      defaults: Map<String, String>?,
      perRequest: Map<String, String>?,
    ): Map<String, String> = NitroWebViewSourceHandler.mergeHeaders(defaults, perRequest)

    /**
     * Parse a raw `name=value; name2=value2` cookie header (as returned by
     * `CookieManager.getCookie(url)`) into individual [Cookie] objects.
     * Returns an empty array when [raw] is null/blank.
     */
    @JvmStatic
    internal fun parseCookieHeader(raw: String?): Array<Cookie> {
      if (raw.isNullOrBlank()) return emptyArray()
      val parts = raw.split(';')
      val out = ArrayList<Cookie>(parts.size)
      for (part in parts) {
        val trimmed = part.trim()
        if (trimmed.isEmpty()) continue
        val eq = trimmed.indexOf('=')
        if (eq <= 0) continue
        val name = trimmed.substring(0, eq).trim()
        val value = trimmed.substring(eq + 1).trim()
        if (name.isEmpty()) continue
        out.add(
          Cookie(
            name = name,
            value = value,
            domain = null,
            path = null,
            expires = null,
            secure = null,
            httpOnly = null,
          ),
        )
      }
      return out.toTypedArray()
    }

    /** Internal builders retained as test seams; a native request ID is mandatory. */
    @JvmStatic
    internal fun buildBlobReaderScript(
      blobUrl: String,
      suggestedName: String,
      requestId: String,
    ): String = NitroWebViewBlobDownloads.readerScript(NitroWebViewBlobDownloads.Request(requestId, blobUrl, suggestedName))

    @JvmStatic
    internal fun parseBlobEnvelope(
      raw: String?,
      request: NitroWebViewBlobDownloads.Request,
    ): NitroWebViewBlobDownloads.Result? = NitroWebViewBlobDownloads.parse(raw, request)

    /**
     * Pipeline that mirrors the per-instance [setCookie] body 1:1 but
     * uses an injectable [writer] so unit tests can verify both the
     * assembled Set-Cookie string and the underlying invocation without
     * a real `CookieManager`. The flow is:
     *
     *   1. Serialize the [Cookie] into a `Set-Cookie`-style string via
     *      [serializeCookie] (`name=value; Domain=...; Path=...; Max-Age=...;
     *      Secure; HttpOnly`).
     *   2. Call `writer.setCookie(url, value, callback)` exactly once. The
     *      callback bridges back to `CookieManager.setCookie`'s
     *      `ValueCallback<Boolean>` argument.
     *   3. When the callback fires (any outcome), call `writer.flush()`
     *      so subsequent `getCookies` reads observe the write.
     *   4. Invoke [onComplete] so the caller can resolve its promise.
     */
    @JvmStatic
    internal fun assembleAndWriteCookie(
      url: String,
      cookie: Cookie,
      writer: CookieWriter,
      onComplete: () -> Unit,
    ) {
      val serialized = serializeCookie(cookie)
      writer.setCookie(url, serialized) {
        writer.flush()
        onComplete()
      }
    }

    /**
     * Pipeline that mirrors the per-instance [clearCookies] body 1:1 but
     * uses an injectable [writer] so unit tests can verify that
     * `removeAllCookies` is invoked AND its callback drives both `flush()`
     * and the [onComplete] callback — all without a real `CookieManager`.
     * The flow is:
     *
     *   1. Call `writer.removeAllCookies(callback)` exactly once. The
     *      callback bridges back to `CookieManager.removeAllCookies`'s
     *      `ValueCallback<Boolean>` argument.
     *   2. When the callback fires (any outcome), call `writer.flush()`
     *      so subsequent `getCookies` reads observe the empty store
     *      before the caller's promise resolves.
     *   3. Invoke [onComplete] so the caller can resolve its promise.
     *
     * The contract matches `assembleAndWriteCookie`: `flush()` and
     * [onComplete] both run inside the writer's callback, never before,
     * so callers that observe the side effect can rely on post-resolve
     * reads being empty.
     */
    @JvmStatic
    internal fun clearAllCookies(
      writer: CookieWriter,
      onComplete: () -> Unit,
    ) {
      writer.removeAllCookies {
        writer.flush()
        onComplete()
      }
    }

    /**
     * Serialize a [Cookie] into a Set-Cookie–style string suitable for
     * `CookieManager.setCookie(url, value)`. Only the fields the platform
     * accepts in that single-string form are emitted.
     */
    @JvmStatic
    internal fun serializeCookie(cookie: Cookie): String {
      val sb = StringBuilder()
      sb.append(cookie.name).append('=').append(cookie.value)
      cookie.domain?.takeIf { it.isNotEmpty() }?.let { sb.append("; Domain=").append(it) }
      cookie.path?.takeIf { it.isNotEmpty() }?.let { sb.append("; Path=").append(it) }
      cookie.expires?.let {
        // CookieManager understands the `Max-Age` form regardless of locale.
        val now = System.currentTimeMillis()
        val maxAgeSeconds = ((it.toLong() - now) / 1000L).coerceAtLeast(0L)
        sb.append("; Max-Age=").append(maxAgeSeconds)
      }
      if (cookie.secure == true) sb.append("; Secure")
      if (cookie.httpOnly == true) sb.append("; HttpOnly")
      return sb.toString()
    }
  }
}
