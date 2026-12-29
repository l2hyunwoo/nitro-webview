import Foundation

#if canImport(WebKit)
  import WebKit
#endif

/// The `HtmlSource` fields that `loadHTMLString(_:baseURL:)` needs.
struct NitroLoadHtmlPayload: Equatable {
  let html: String
  let baseUrlString: String?

  init(html: String, baseUrlString: String? = nil) {
    self.html = html
    self.baseUrlString = baseUrlString
  }
}

/// Abstraction over `WKWebView.loadHTMLString(_:baseURL:)`.
///
/// The method is named `loadHTMLStringPayload` to avoid colliding with
/// WKWebView's existing `loadHTMLString(_:baseURL:) -> WKNavigation?`, whose
/// concrete return type cannot satisfy a protocol witness directly.
protocol WebViewHTMLLoader: AnyObject {
  func loadHTMLStringPayload(_ string: String, baseURL: URL?)
}

#if canImport(WebKit)
  extension WKWebView: WebViewHTMLLoader {
    func loadHTMLStringPayload(_ string: String, baseURL: URL?) {
      _ = self.loadHTMLString(string, baseURL: baseURL)
    }
  }
#endif

/// Native handler for the `loadHtml` command on iOS.
///
/// When the JS side omits `baseUrl` we pass `nil` through verbatim rather
/// than substituting `about:blank`; that policy belongs in the HybridView
/// wrapper, not in this dispatch primitive.
final class NitroWebViewSourceHandler {
  var sourceNeedsLoading = false
  var cookiesReady = false

  init() {}

  func consumePendingLoad() -> Bool {
    guard cookiesReady && sourceNeedsLoading else { return false }
    sourceNeedsLoading = false
    return true
  }

  func cancelPendingLoad() {
    sourceNeedsLoading = false
  }

  /// Reject ambiguous input maps before applying per-request precedence.
  static func mergeHeaders(
    defaults: [String: String]?, perRequest: [String: String]?
  ) throws -> [String: String] {
    for headers in [defaults ?? [:], perRequest ?? [:]] {
      var seen = Set<String>()
      for key in headers.keys {
        guard seen.insert(key.lowercased()).inserted else {
          throw NSError(domain: "NitroWebViewSource", code: -1,
                        userInfo: [NSLocalizedDescriptionKey: "Duplicate HTTP header: \(key)"])
        }
      }
    }
    let request = perRequest ?? [:]
    let overrides = Set(request.keys.map { $0.lowercased() })
    return (defaults ?? [:]).filter { !overrides.contains($0.key.lowercased()) }
      .merging(request) { _, new in new }
  }

  /// `nil` (unset) keeps the protocol default, like `true`.
  static func cachePolicy(forCacheEnabled cacheEnabled: Bool?)
    -> URLRequest.CachePolicy {
    return cacheEnabled == false
      ? .reloadIgnoringLocalCacheData
      : .useProtocolCachePolicy
  }

  /// `load(_:)` runs a `javascript:` URL in the current page. URL parsers skip leading spaces and
  /// control characters, and drop tabs and line breaks anywhere.
  static func isJavaScriptURL(_ raw: String) -> Bool {
    let scalars = raw.unicodeScalars.drop { $0.value <= 0x20 }
      .filter { !["\t", "\n", "\r"].contains($0) }
    // String.hasPrefix compares characters, and some letters join the colon into one character.
    return scalars.prefix(11).map(\.properties.lowercaseMapping).joined().utf8.elementsEqual("javascript:".utf8)
  }

  /// Builds the request used by the actual WKWebView load path.
  static func makeRequest(
    uri: String, method: String? = nil, body: String? = nil,
    headers: [String: String] = [:],
    cachePolicy: URLRequest.CachePolicy = .useProtocolCachePolicy
  ) throws -> URLRequest {
    let method = method ?? "GET"
    func invalid(_ message: String) -> NSError {
      NSError(domain: "NitroWebViewSource", code: -1,
              userInfo: [NSLocalizedDescriptionKey: message])
    }
    guard method == "GET" || method == "POST" else {
      throw invalid("source.method must be GET or POST")
    }
    guard method == "POST" || body == nil else {
      throw invalid("source.body requires POST")
    }
    guard !isJavaScriptURL(uri) else { throw invalid("source.uri cannot be a javascript: URL") }
    guard let url = URL(string: uri) else { throw invalid("Invalid source URI") }
    if method == "POST" && !["http", "https"].contains(url.scheme?.lowercased() ?? "") {
      throw invalid("POST requires an HTTP(S) URI")
    }
    var request = URLRequest(url: url, cachePolicy: cachePolicy)
    request.httpMethod = method
    if method == "POST" { request.httpBody = Data((body ?? "").utf8) }
    for (key, value) in try Self.mergeHeaders(defaults: nil, perRequest: headers) {
      request.setValue(value, forHTTPHeaderField: key)
    }
    return request
  }

  /// Apply a normalised HTML payload to the given WebView.
  func applyHtmlPayload(
    _ payload: NitroLoadHtmlPayload,
    to webView: WebViewHTMLLoader
  ) {
    let baseURL = Self.parseBaseURL(payload.baseUrlString)
    webView.loadHTMLStringPayload(payload.html, baseURL: baseURL)
  }

  /// Parse a `baseUrl` string from the JS bridge into a `URL?`.
  /// Empty or nil input returns `nil` to match RN-WebView's fallback semantics.
  internal static func parseBaseURL(_ raw: String?) -> URL? {
    guard let raw = raw, !raw.isEmpty else { return nil }
    return URL(string: raw)
  }
}
