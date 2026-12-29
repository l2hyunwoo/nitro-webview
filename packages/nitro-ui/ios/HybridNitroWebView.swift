internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

/// NitroUI adapter: forwards the Nitro view spec to `WebViewEngine`.
final class HybridNitroWebView: HybridNitroWebViewSpec {
  typealias AllowedChildrenType = Never

  private let engine = WebViewEngine()
  let layoutNode = LayoutNode()
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  var view: UIView { engine.view }

  func afterUpdate() { engine.afterUpdate() }

  // NitroUI has no drop callback for views; the component calls this on unmount.
  func dropView() {
    onShouldStartLoadWithRequest = nil
    engine.drop()
  }

  var source: WebViewSource {
    get { engine.source }
    set { engine.source = newValue }
  }
  var allowedMessageOrigins: [String]? {
    get { engine.allowedMessageOrigins }
    set { engine.allowedMessageOrigins = newValue }
  }
  var mediaCapturePermissionOrigins: [String]? {
    get { engine.mediaCapturePermissionOrigins }
    set { engine.mediaCapturePermissionOrigins = newValue }
  }
  var geolocationPermissionOrigins: [String]? {
    get { engine.geolocationPermissionOrigins }
    set { engine.geolocationPermissionOrigins = newValue }
  }
  var defaultHeaders: [String: String]? {
    get { engine.defaultHeaders }
    set { engine.defaultHeaders = newValue }
  }
  var userAgent: String? {
    get { engine.userAgent }
    set { engine.userAgent = newValue }
  }
  var javaScriptEnabled: Bool? {
    get { engine.javaScriptEnabled }
    set { engine.javaScriptEnabled = newValue }
  }
  var domStorageEnabled: Bool? {
    get { engine.domStorageEnabled }
    set { engine.domStorageEnabled = newValue }
  }
  var cacheEnabled: Bool? {
    get { engine.cacheEnabled }
    set { engine.cacheEnabled = newValue }
  }
  var incognito: Bool? {
    get { engine.incognito }
    set { engine.incognito = newValue }
  }
  var scrollEnabled: Bool? {
    get { engine.scrollEnabled }
    set { engine.scrollEnabled = newValue }
  }
  var bounces: Bool? {
    get { engine.bounces }
    set { engine.bounces = newValue }
  }
  var scalesPageToFit: Bool? {
    get { engine.scalesPageToFit }
    set { engine.scalesPageToFit = newValue }
  }
  var mediaPlaybackRequiresUserAction: Bool? {
    get { engine.mediaPlaybackRequiresUserAction }
    set { engine.mediaPlaybackRequiresUserAction = newValue }
  }
  var allowsInlineMediaPlayback: Bool? {
    get { engine.allowsInlineMediaPlayback }
    set { engine.allowsInlineMediaPlayback = newValue }
  }
  var allowsBackForwardNavigationGestures: Bool? {
    get { engine.allowsBackForwardNavigationGestures }
    set { engine.allowsBackForwardNavigationGestures = newValue }
  }
  var allowFileAccess: Bool? {
    get { engine.allowFileAccess }
    set { engine.allowFileAccess = newValue }
  }
  var thirdPartyCookiesEnabled: Bool? {
    get { engine.thirdPartyCookiesEnabled }
    set { engine.thirdPartyCookiesEnabled = newValue }
  }
  var sharedCookiesEnabled: Bool? {
    get { engine.sharedCookiesEnabled }
    set { engine.sharedCookiesEnabled = newValue }
  }
  var injectedJavaScript: String? {
    get { engine.injectedJavaScript }
    set { engine.injectedJavaScript = newValue }
  }
  var injectedJavaScriptBeforeContentLoaded: String? {
    get { engine.injectedJavaScriptBeforeContentLoaded }
    set { engine.injectedJavaScriptBeforeContentLoaded = newValue }
  }
  var interceptSubframeNavigation: Bool? {
    get { engine.interceptSubframeNavigation }
    set { engine.interceptSubframeNavigation = newValue }
  }

  var onLoadStart: (any Callback<(WebViewLoadEvent), Void>)? {
    didSet { engine.onLoadStart = onLoadStart.map { callback in { callback($0) } } }
  }
  var onLoad: (any Callback<(WebViewLoadEvent), Void>)? {
    didSet { engine.onLoad = onLoad.map { callback in { callback($0) } } }
  }
  var onLoadProgress: (any Callback<(WebViewLoadProgressEvent), Void>)? {
    didSet { engine.onLoadProgress = onLoadProgress.map { callback in { callback($0) } } }
  }
  var onLoadEnd: (any Callback<(WebViewLoadEvent), Void>)? {
    didSet { engine.onLoadEnd = onLoadEnd.map { callback in { callback($0) } } }
  }
  var onNavigationStateChange: (any Callback<(WebViewNavigationState), Void>)? {
    didSet { engine.onNavigationStateChange = onNavigationStateChange.map { callback in { callback($0) } } }
  }
  var onMessage: (any Callback<(WebViewMessageEvent), Void>)? {
    didSet { engine.onMessage = onMessage.map { callback in { callback($0) } } }
  }
  var onError: (any Callback<(NitroWebViewErrorEvent), Void>)? {
    didSet { engine.onError = onError.map { callback in { callback($0) } } }
  }
  var onOpenWindow: (any Callback<(OpenWindowEvent), Void>)? {
    didSet { engine.onOpenWindow = onOpenWindow.map { callback in { callback($0) } } }
  }
  var onFileDownload: (any Callback<(FileDownloadEvent), Void>)? {
    didSet { engine.onFileDownload = onFileDownload.map { callback in { callback($0) } } }
  }
  var onHttpError: (any Callback<(NitroWebViewHttpErrorEvent), Void>)? {
    didSet { engine.onHttpError = onHttpError.map { callback in { callback($0) } } }
  }
  var onRenderProcessGone: (any Callback<(NitroWebViewRenderProcessGoneEvent), Void>)? {
    didSet { engine.onRenderProcessGone = onRenderProcessGone.map { callback in { callback($0) } } }
  }
  var onScroll: (any Callback<(NitroWebViewScrollEvent), Void>)? {
    didSet { engine.onScroll = onScroll.map { callback in { callback($0) } } }
  }
  var onShouldStartLoadWithRequest: (any Callback<(ShouldStartLoadRequest, ShouldStartLoadDecision), Void>)? {
    didSet {
      engine.onShouldStartLoadWithRequest = onShouldStartLoadWithRequest.map { hook in
        { request, resolve in hook(request, ShouldStartLoadDecision(resolve: .native { resolve($0) })) }
      }
    }
  }

  func goBack() throws { engine.goBack() }
  func goForward() throws { engine.goForward() }
  func reload() throws { engine.reload() }
  func stopLoading() throws { engine.stopLoading() }
  func injectJavaScript(code: String) throws { engine.injectJavaScript(code: code) }
  func postMessage(data: String) throws { engine.postMessage(data: data) }

  func evaluateJavaScript(code: String) throws -> any Promise<String> {
    let promise: any Promise<String> = .pending()
    engine.evaluateJavaScript(code: code) { Self.settle(promise, $0) }
    return promise
  }
  func getCookies(url: String) throws -> any Promise<[Cookie]> {
    let promise: any Promise<[Cookie]> = .pending()
    engine.getCookies(url: url) { Self.settle(promise, $0) }
    return promise
  }
  func setCookie(url: String, cookie: Cookie) throws -> any Promise<Void> {
    voidPromise { engine.setCookie(url: url, cookie: cookie, $0) }
  }
  func clearCookies() throws -> any Promise<Void> { voidPromise(engine.clearCookies) }
  func clearCache() throws -> any Promise<Void> { voidPromise(engine.clearCache) }
  func clearHistory() throws -> any Promise<Void> { voidPromise(engine.clearHistory) }
  func requestFocus() throws -> any Promise<Void> { voidPromise(engine.requestFocus) }

  private func voidPromise(
    _ start: (@escaping (Result<Void, Error>) -> Void) -> Void
  ) -> any Promise<Void> {
    let promise: any Promise<Void> = .pending()
    start { Self.settle(promise, $0) }
    return promise
  }

  private static func settle<T>(_ promise: any Promise<T>, _ result: Result<T, Error>) {
    switch result {
    case .success(let value): promise.resolve(result: value)
    case .failure(let error): promise.reject(error: error)
    }
  }
}
