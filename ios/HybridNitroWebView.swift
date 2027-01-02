import Foundation
import NitroModules
import UIKit

/// React Native adapter: forwards the Nitro view spec to `WebViewEngine`.
final class HybridNitroWebView: HybridNitroWebViewSpec {
  private let engine = WebViewEngine()
  private var shouldStartHook: ((ShouldStartLoadRequest, ShouldStartLoadDecision) -> Void)?

  var view: UIView { engine.view }

  func afterUpdate() { engine.afterUpdate() }

  func onDropView() {
    shouldStartHook = nil
    engine.drop()
  }

  // MARK: - Props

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

  // MARK: - Events

  var onLoadStart: ((WebViewLoadEvent) -> Void)? {
    get { engine.onLoadStart }
    set { engine.onLoadStart = newValue }
  }
  var onLoad: ((WebViewLoadEvent) -> Void)? {
    get { engine.onLoad }
    set { engine.onLoad = newValue }
  }
  var onLoadProgress: ((WebViewLoadProgressEvent) -> Void)? {
    get { engine.onLoadProgress }
    set { engine.onLoadProgress = newValue }
  }
  var onLoadEnd: ((WebViewLoadEvent) -> Void)? {
    get { engine.onLoadEnd }
    set { engine.onLoadEnd = newValue }
  }
  var onNavigationStateChange: ((WebViewNavigationState) -> Void)? {
    get { engine.onNavigationStateChange }
    set { engine.onNavigationStateChange = newValue }
  }
  var onMessage: ((WebViewMessageEvent) -> Void)? {
    get { engine.onMessage }
    set { engine.onMessage = newValue }
  }
  var onError: ((NitroWebViewErrorEvent) -> Void)? {
    get { engine.onError }
    set { engine.onError = newValue }
  }
  var onOpenWindow: ((OpenWindowEvent) -> Void)? {
    get { engine.onOpenWindow }
    set { engine.onOpenWindow = newValue }
  }
  var onFileDownload: ((FileDownloadEvent) -> Void)? {
    get { engine.onFileDownload }
    set { engine.onFileDownload = newValue }
  }
  var onHttpError: ((NitroWebViewHttpErrorEvent) -> Void)? {
    get { engine.onHttpError }
    set { engine.onHttpError = newValue }
  }
  var onRenderProcessGone: ((NitroWebViewRenderProcessGoneEvent) -> Void)? {
    get { engine.onRenderProcessGone }
    set { engine.onRenderProcessGone = newValue }
  }
  var onScroll: ((NitroWebViewScrollEvent) -> Void)? {
    get { engine.onScroll }
    set { engine.onScroll = newValue }
  }
  var onShouldStartLoadWithRequest: ((ShouldStartLoadRequest, ShouldStartLoadDecision) -> Void)? {
    get { shouldStartHook }
    set {
      shouldStartHook = newValue
      engine.onShouldStartLoadWithRequest = newValue.map { hook in
        { request, resolve in hook(request, ShouldStartLoadDecision(resolve: resolve)) }
      }
    }
  }

  // MARK: - Methods

  func goBack() throws { engine.goBack() }
  func goForward() throws { engine.goForward() }
  func reload() throws { engine.reload() }
  func stopLoading() throws { engine.stopLoading() }
  func injectJavaScript(code: String) throws { engine.injectJavaScript(code: code) }
  func postMessage(data: String) throws { engine.postMessage(data: data) }

  func evaluateJavaScript(code: String) throws -> Promise<String> {
    Self.promise { engine.evaluateJavaScript(code: code, $0) }
  }
  func getCookies(url: String) throws -> Promise<[Cookie]> {
    Self.promise { engine.getCookies(url: url, $0) }
  }
  func setCookie(url: String, cookie: Cookie) throws -> Promise<Void> {
    Self.promise { engine.setCookie(url: url, cookie: cookie, $0) }
  }
  func clearCookies() throws -> Promise<Void> { Self.promise(engine.clearCookies) }
  func clearCache() throws -> Promise<Void> { Self.promise(engine.clearCache) }
  func clearHistory() throws -> Promise<Void> { Self.promise(engine.clearHistory) }
  func requestFocus() throws -> Promise<Void> { Self.promise(engine.requestFocus) }

  private static func promise<T>(
    _ start: (@escaping (Result<T, Error>) -> Void) -> Void
  ) -> Promise<T> {
    let promise = Promise<T>()
    start { result in
      switch result {
      case .success(let value): promise.resolve(withResult: value)
      case .failure(let error): promise.reject(withError: error)
      }
    }
    return promise
  }
}
