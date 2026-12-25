import Foundation

enum NitroWebViewHTTPCookie {

  /// Takes plain values because the generated `Cookie` type does not exist
  /// under `swift test`. `expires` is in milliseconds since the epoch.
  static func make(
    name: String, value: String, domain: String?, path: String?,
    expires: Double?, secure: Bool?, fallbackUrl: String
  ) -> HTTPCookie? {
    var props: [HTTPCookiePropertyKey: Any] = [
      .name: name,
      .value: value,
      .domain: domain ?? URL(string: fallbackUrl)?.host ?? "",
      .path: path ?? "/",
    ]
    if let expires {
      props[.expires] = Date(timeIntervalSince1970: expires / 1000.0)
    }
    if secure == true {
      props[.secure] = "TRUE"
    }
    return HTTPCookie(properties: props)
  }
}
