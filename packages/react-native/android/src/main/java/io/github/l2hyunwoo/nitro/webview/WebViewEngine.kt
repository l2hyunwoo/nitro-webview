package io.github.l2hyunwoo.nitro.webview

import android.annotation.SuppressLint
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
      wv.settings.allowFileAccess = DEFAULT_ALLOW_FILE_ACCESS
      wv.settings.allowContentAccess = true
    }

  private val mainHandler = Handler(Looper.getMainLooper())
  private val supportsMessageListener = WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)
  private val supportsDocumentStartScript = WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)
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
  private val navigationDecisions = NitroWebViewNavigationDecisions { action -> mainHandler.post(action) }

  /** Set on the window of each started page, so a script can tell pages apart. */
  private var pageId = 0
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
   * Activity.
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

  /** `null` restores the default. */
  var allowFileAccess: Boolean? = null
    set(value) {
      field = value
      postIfAvailable { view.settings.allowFileAccess = value ?: DEFAULT_ALLOW_FILE_ACCESS }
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

  /** Injected on every page load by the onPageFinished hook below. */
  var injectedJavaScript: String? = null

  /**
   * JS injected before the page's own scripts run, on every main-frame
   * load. When the device's WebView supports the `DOCUMENT_START_SCRIPT`
   * feature we register it via `WebViewCompat.addDocumentStartJavaScript`
   * (the same before-any-page-script guarantee as iOS `.atDocumentStart`);
   * otherwise [injectStartScripts] runs it once per page, which can be after
   * the page's own scripts.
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
   * `DOCUMENT_START_SCRIPT` feature — those use [injectStartScripts] instead.
   */
  private var documentStartScriptHandler: androidx.webkit.ScriptHandler? = null

  var onLoadStart: ((event: WebViewLoadEvent) -> Unit)? = null
  private var loadActive = false
  private var loadFailed = false

  /** [reload] was called and onPageStarted has not answered it yet. */
  private var reloadPending = false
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
   * `shouldOverrideUrlLoading` is synchronous, so the engine waits only until
   * the host reports that JavaScript ran the hook. The host must call `finish`
   * after an answer that the hook gives without waiting for other work.
   * See [NitroWebViewNavigationDecisions] for later answers.
   */
  var onShouldStartLoadWithRequest: (
    (event: ShouldStartLoadRequest, resolve: (allow: Boolean?) -> Unit, finish: () -> Unit) -> Unit
  )? = null
    set(value) {
      field = value
      if (value == null) navigationDecisions.cancel()
    }

  /**
   * Opt-in: intercept sub-frame (iframe) navigations through
   * [onShouldStartLoadWithRequest] too. Default `false`.
   *
   * When `false`/`null`, sub-frame navigations are allowed without a JS
   * round-trip so waits in [decideNavigation] never stack per iframe
   * (jank / ANR risk on iframe-heavy pages). Main-frame requests delivered
   * by the platform hook are intercepted regardless of this flag.
   */
  var interceptSubframeNavigation: Boolean? = null

  /**
   * Fired when the page requests a new window (`window.open` /
   * `target=_blank`), surfaced via [NitroWebChromeClient.onCreateWindow].
   * When set, the destination URL is delivered to JS and the WebView does
   * NOT load it. When unset, nothing opens and [onShouldStartLoadWithRequest]
   * does not run.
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
        if (!supportsDocumentStartScript) injectStartScripts()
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
    postIfAvailable {
      navigationDecisions.cancel()
      view.goBack()
    }
  }

  fun goForward() {
    postIfAvailable {
      navigationDecisions.cancel()
      view.goForward()
    }
  }

  fun reload() {
    postIfAvailable {
      if (!loadActive) {
        reloadPending = true
        loadProgress = 0
      }
      navigationDecisions.cancel()
      view.reload()
    }
  }

  fun stopLoading() {
    postIfAvailable {
      navigationDecisions.cancel()
      view.stopLoading()
    }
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
   * WebViews fall back to [injectStartScripts].
   *
   * Must run on the UI thread (callers use `postIfAvailable`).
   */
  private fun applyDocumentStartScript() {
    if (!supportsDocumentStartScript) return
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

  /**
   * Installs the history shim and, without `DOCUMENT_START_SCRIPT`, the before-content script.
   * Old WebViews (58, for example) call onPageStarted while the previous document is still
   * active, so a script evaluated there is lost. Those WebViews call this again on each progress
   * change and when the page finishes; window flags make each script run once per page.
   */
  private fun injectStartScripts() {
    view.evaluateJavascript("window.__nitroPageId=$pageId;\n$HISTORY_SHIM_SCRIPT", null)
    val before = injectedJavaScriptBeforeContentLoaded
    if (supportsDocumentStartScript || before.isNullOrEmpty()) return
    view.evaluateJavascript(
      "(function(){\nif (window.__nitroStartScriptRan) { return; }\nwindow.__nitroStartScriptRan = true;\n$before\n})();",
      null,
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
    if (!validCookieFields(cookie)) {
      complete(
        Result.failure(IllegalArgumentException("Cookie name, value, domain, and path cannot contain ';' or control characters.")),
      )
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

  private fun applySource(source: WebViewSource) {
    navigationDecisions.cancel()
    postIfAvailable {
      // The page can ask again before this runs.
      navigationDecisions.cancel()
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
      navigationDecisions.onPageStarted {
        // Old WebViews (61, for example) call this before the new document is committed.
        committedPage().let { page -> if (supportsDocumentStartScript || page.second == url) page else null }
      }
      cancelBlobDownload("abort")
      pageId++
      loadUrl = url
      loadProgress = 0
      loadActive = true
      reloadPending = false
      // Chromium can report the response error before onPageStarted.
      loadFailed = pendingHttpErrorUrl == url
      pendingHttpErrorUrl = null
      // The shim goes first so that history.pushState is wrapped before the page's own scripts run.
      injectStartScripts()
      navigationDecisions.retryApproved()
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
      // Old WebViews (58, for example) reload an HTML source without calling onPageStarted.
      if (!loadActive && reloadPending && completed) onPageStarted(view, url, null)
      if (destroyed || !loadActive || (!completed && url != loadUrl)) return
      if (!supportsDocumentStartScript) injectStartScripts()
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
     * dispatched to JS via [decideNavigation]. `navigationType` is always
     * `'other'` on Android because `WebViewClient.shouldOverrideUrlLoading`
     * does not expose a navigation-type discriminator, and the iOS-only
     * optional fields stay null.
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
      // Convention: shouldOverrideUrlLoading returns `true` to BLOCK.
      return !decideNavigation(hook, payload, request)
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

  private fun decideNavigation(
    hook: (event: ShouldStartLoadRequest, resolve: (allow: Boolean?) -> Unit, finish: () -> Unit) -> Unit,
    payload: ShouldStartLoadRequest,
    request: WebResourceRequest,
  ): Boolean {
    val page = committedPage()
    // view.url is the pending URL only for loads that the app started.
    val startedByApp = request.isRedirect && isAppLoad(view.url, page.second)
    return navigationDecisions.decide(
      url = payload.url,
      isMainFrame = request.isForMainFrame,
      page = page,
      ask = { resolve, finish -> hook(payload, resolve, finish) },
      reopen = { reopenNavigation(payload.url, page, startedByApp) },
    )
  }

  private fun committedPage(): Pair<Int, String?> = view.copyBackForwardList().let { it.currentIndex to it.currentItem?.url }

  /**
   * Navigates from the page when the page started the request. `loadUrl` counts as an app load: it
   * drops the Referer and sends `SameSite=Strict` cookies even when another site started the request.
   *
   * WebView reports a new page after its document is already active, so the script checks that it
   * runs in the page that asked. Old WebViews can set the page ID on the next document, so the
   * script also compares the origin. Comparing [committedPage] would also drop the navigation
   * after `history.pushState`.
   */
  private fun reopenNavigation(
    url: String,
    page: Pair<Int, String?>,
    startedByApp: Boolean,
  ) {
    if (NitroWebViewSourceHandler.isJavaScriptUrl(url)) return navigationDecisions.cancel()
    if (startedByApp || !view.settings.javaScriptEnabled) {
      navigationDecisions.cancel()
      if (page == committedPage()) view.loadUrl(url)
    } else {
      val fromAskingSite = originCondition(webOrigin(page.second), htmlSourceOrigin(page.second))
      view.evaluateJavascript(
        "if(window.__nitroPageId===$pageId&&$fromAskingSite)location.href=${encodeJsStringLiteral(url)}",
        null,
      )
    }
  }

  /** WebView reports a `data:` URL for an HTML source, also when the page has the origin of `baseUrl`. */
  private fun htmlSourceOrigin(page: String?): String? {
    if (page?.startsWith("data:") != true) return null
    return appliedSource?.match(first = { null }, second = { webOrigin(asciiHost(it.baseUrl)) })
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

    /**
     * Whether [current] is the URL of a load that the app started, which only an HTTP(S) load can redirect.
     * For an HTML source, WebView reports `about:blank` and records a `data:` URL although no load is pending.
     */
    internal fun isAppLoad(
      current: String?,
      committed: String?,
    ): Boolean = current != committed && HTTP_URL.containsMatchIn(current.orEmpty())

    /**
     * The JavaScript condition that the document has the origin of the page that asked. Without a web
     * origin, the document must not be a web page, except for the origin of an HTML source.
     * The page can replace globals such as `URL`, but not `location`.
     */
    internal fun originCondition(
      asked: String?,
      htmlSource: String?,
    ): String {
      if (asked != null) return "location.origin===${encodeJsStringLiteral(asked)}"
      val notWeb = """location.protocol!=="http:"&&location.protocol!=="https:""""
      return if (htmlSource == null) notWeb else "($notWeb||location.origin===${encodeJsStringLiteral(htmlSource)})"
    }

    /** An app can write `baseUrl` with a Unicode host, but `location.origin` has the ASCII form. */
    internal fun asciiHost(url: String?): String? {
      val host = WEB_ORIGIN.find(url ?: return null)?.groups?.get(2) ?: return url
      if (host.value.all { it.code < 128 }) return url
      return try {
        url.replaceRange(host.range, java.net.IDN.toASCII(host.value))
      } catch (_: IllegalArgumentException) {
        url
      }
    }

    private val HTTP_URL = Regex("^https?://", RegexOption.IGNORE_CASE)

    private val WEB_ORIGIN = Regex("^(?:blob:)?(https?)://(?:[^/?#@]*@)?([^/?#]+)", RegexOption.IGNORE_CASE)

    /** The `location.origin` of an HTTP(S) page or a `blob:` page that one created, or null for other pages. WebView reports page URLs in canonical form. */
    internal fun webOrigin(url: String?): String? {
      val (scheme, host) = WEB_ORIGIN.find(url ?: return null)?.destructured ?: return null
      val origin = "$scheme://$host".lowercase(java.util.Locale.ROOT)
      return origin.removeSuffix(if (origin.startsWith("https:")) ":443" else ":80")
    }

    /** In a Set-Cookie string, `;` starts another attribute. Control characters other than tab are not valid. */
    internal fun validCookieFields(cookie: Cookie): Boolean =
      listOfNotNull(cookie.name, cookie.value, cookie.domain, cookie.path).none { field ->
        field.any { it == ';' || (it < ' ' && it != '\t') || it == '\u007F' }
      }

    private const val DEFAULT_ALLOW_FILE_ACCESS = false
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
     * the sink the injected [HISTORY_SHIM_SCRIPT] posts to.
     */
    private const val HISTORY_SHIM_NAME = "ReactNativeHistoryShimNative"

    /**
     * SPA history-API shim. `history-shim.test.ts` reads this literal and
     * runs it, so keep it free of string templates. Hooks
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
      require(!NitroWebViewSourceHandler.isJavaScriptUrl(uriSource.uri)) { "source.uri cannot be a javascript: URL" }
      val merged = NitroWebViewSourceHandler.mergeHeaders(defaultHeaders, uriSource.headers)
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
