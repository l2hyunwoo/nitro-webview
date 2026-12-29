import WebKit

enum NitroWebViewDialogKind: Equatable {
  case alert, confirm, prompt(String?)
}

/// Separates the delegate from UIKit so `swift test` can run it on macOS.
protocol NitroWebViewDialogPresenting: AnyObject {
  /// `completion` receives `nil` when the dialog is cancelled.
  func present(in webView: WKWebView, title: String?, message: String,
               kind: NitroWebViewDialogKind, completion: @escaping (String?) -> Void)
  func cancel()
}

/// Do not implement `webView(_:runOpenPanelWith:initiatedByFrame:completionHandler:)`.
/// Since iOS 18.4 it replaces the default `<input type="file">` chooser
/// (camera, photo library, document picker) that this library relies on.
final class NitroWebViewUIDelegate: NSObject, WKUIDelegate {
  let dialogs: NitroWebViewDialogPresenting
  /// Returns `false` when nobody handles the new window.
  var openWindow: ((String) -> Bool)?

  init(dialogs: NitroWebViewDialogPresenting) {
    self.dialogs = dialogs
  }

  func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
               initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
    dialogs.present(in: webView, title: frame.request.url?.host, message: message,
                    kind: .alert) { _ in completionHandler() }
  }

  func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
               initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
    dialogs.present(in: webView, title: frame.request.url?.host, message: message,
                    kind: .confirm) { completionHandler($0 != nil) }
  }

  func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String,
               defaultText: String?, initiatedByFrame frame: WKFrameInfo,
               completionHandler: @escaping (String?) -> Void) {
    dialogs.present(in: webView, title: frame.request.url?.host, message: prompt,
                    kind: .prompt(defaultText), completion: completionHandler)
  }

  /// `window.open` and `target=_blank` arrive here. Never create a second
  /// `WKWebView`: an unhandled request loads in place, as in
  /// react-native-webview.
  func webView(
    _ webView: WKWebView,
    createWebViewWith configuration: WKWebViewConfiguration,
    for navigationAction: WKNavigationAction,
    windowFeatures: WKWindowFeatures
  ) -> WKWebView? {
    let url = navigationAction.request.url?.absoluteString ?? ""
    if openWindow?(url) != true, !NitroWebViewSourceHandler.isJavaScriptURL(url) {
      webView.load(navigationAction.request)
    }
    return nil
  }
}
