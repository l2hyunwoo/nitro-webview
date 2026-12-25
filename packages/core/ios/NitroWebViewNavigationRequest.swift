import WebKit

/// Plain-value form of the generated `ShouldStartLoadRequest`, which does not
/// exist under `swift test`.
struct NitroWebViewNavigationRequest: Equatable {
  let url: String
  /// A `WebViewNavigationType` string.
  let navigationType: String
  let mainDocumentURL: String?
  let isTopFrame: Bool?
  let hasTargetFrame: Bool

  /// `targetFrameIsMainFrame` is `nil` when the navigation has no target
  /// frame, e.g. `target=_blank`.
  init(
    url: URL?, mainDocumentURL: URL?,
    navigationType: WKNavigationType, targetFrameIsMainFrame: Bool?
  ) {
    self.url = url?.absoluteString ?? ""
    self.navigationType = Self.navigationType(from: navigationType)
    self.mainDocumentURL = mainDocumentURL?.absoluteString
    self.isTopFrame = targetFrameIsMainFrame
    self.hasTargetFrame = targetFrameIsMainFrame != nil
  }

  /// The strings match react-native-webview.
  static func navigationType(from raw: WKNavigationType) -> String {
    switch raw {
    case .linkActivated: return "click"
    case .formSubmitted: return "formsubmit"
    case .backForward: return "backforward"
    case .reload: return "reload"
    case .formResubmitted: return "formresubmit"
    case .other: return "other"
    @unknown default: return "other"
    }
  }
}
