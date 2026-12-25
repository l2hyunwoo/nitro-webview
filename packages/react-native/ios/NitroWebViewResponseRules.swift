import Foundation

struct MappedHttpError: Equatable {
  let statusCode: Int
  let url: String
  let description: String
}

/// Decisions about a navigation response. Free of Nitro and `WKWebView` types
/// so `swift test` runs the same code as `WebViewEngine`.
enum NitroWebViewResponseRules {

  /// An inline-renderable blob (e.g. an image the page navigates to) must
  /// still display, not download.
  static func isBlobDownload(
    response: URLResponse,
    canShowMIMEType: Bool
  ) -> Bool {
    guard response.url?.scheme?.lowercased() == "blob" else { return false }
    return !canShowMIMEType
  }

  /// `attachment` wins even when WebKit can render the MIME type: RFC 6266
  /// §4.2 makes it the server's explicit request to download. `response` is
  /// `nil` for a non-HTTP response, where only `canShowMIMEType` decides.
  static func shouldTreatAsDownload(
    response: HTTPURLResponse?,
    canShowMIMEType: Bool
  ) -> Bool {
    if let disposition = response?
      .value(forHTTPHeaderField: "Content-Disposition") {
      let trimmed = disposition
        .trimmingCharacters(in: .whitespacesAndNewlines)
        .lowercased()
      if trimmed.hasPrefix("attachment") { return true }
    }
    return !canShowMIMEType
  }

  /// Not part of `NitroWebViewErrorMapper`: an HTTP error has a status code
  /// but no `NSError` code or domain.
  static func httpError(from response: HTTPURLResponse) -> MappedHttpError? {
    guard (400...599).contains(response.statusCode) else { return nil }
    return MappedHttpError(
      statusCode: response.statusCode,
      url: response.url?.absoluteString ?? "",
      description: HTTPURLResponse.localizedString(forStatusCode: response.statusCode)
    )
  }
}
