import Foundation

enum NitroWebViewHTTPCookie {

  /// Takes plain values because the generated `Cookie` type does not exist
  /// under `swift test`. `expires` is in milliseconds since the epoch.
  /// Returns nil when the cookie cannot be stored exactly as requested.
  static func make(
    name: String, value: String, domain: String?, path: String?,
    expires: Double?, secure: Bool?, httpOnly: Bool?, fallbackUrl: String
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
    guard let cookie = HTTPCookie(properties: props) else { return nil }
    guard httpOnly == true else { return cookie }
    // `HTTPCookie(properties:)` cuts a field at a NUL character.
    let fields = [name, value, domain ?? "", path ?? ""]
    guard !fields.contains(where: { $0.unicodeScalars.contains("\0") }) else { return nil }
    return makeHTTPOnly(cookie)
  }

  /// The cookies to store, in order, for one `setCookie` call.
  ///
  /// An expired cookie deletes the stored one, and WebKit needs both forms for that: without HttpOnly it
  /// keeps an HttpOnly cookie, and with HttpOnly a page that read the old value still sees it.
  static func writes(for cookie: HTTPCookie) -> [HTTPCookie] {
    guard cookie.expiresDate.map({ $0 <= Date() }) == true else { return [cookie] }
    var properties: [HTTPCookiePropertyKey: Any] = [
      .name: cookie.name, .value: cookie.value, .domain: cookie.domain, .path: cookie.path,
      .expires: Date(timeIntervalSince1970: 0),
    ]
    if cookie.isSecure { properties[.secure] = "TRUE" }
    let readable = HTTPCookie(properties: properties)
    return [readable, cookie.isHTTPOnly ? cookie : makeHTTPOnly(cookie)].compactMap { $0 }
  }

  /// WebKit reports no error when it keeps an HttpOnly cookie instead of a new cookie without the attribute.
  static func isBlocked(_ cookie: HTTPCookie, by stored: [HTTPCookie]) -> Bool {
    !cookie.isHTTPOnly && stored.contains {
      $0.isHTTPOnly && $0.name == cookie.name && $0.path == cookie.path
        && $0.domain.lowercased() == cookie.domain.lowercased()
    }
  }

  /// `HTTPCookie(properties:)` has no key for HttpOnly, so this parses a Set-Cookie header.
  private static func makeHTTPOnly(_ cookie: HTTPCookie) -> HTTPCookie? {
    let isDomainCookie = cookie.domain.hasPrefix(".")
    let host = isDomainCookie ? String(cookie.domain.dropFirst()) : cookie.domain
    // The parser refuses a secure cookie from an http URL, so the scheme is always https.
    var components = URLComponents()
    components.scheme = "https"
    components.host = host.contains(":") ? "[\(host)]" : host
    guard let url = components.url else { return nil }

    var header = "\(cookie.name)=\(cookie.value); Path=\(cookie.path)"
    // Without a Domain attribute the cookie stays limited to the host.
    if isDomainCookie { header += "; Domain=\(cookie.domain)" }
    if let expires = cookie.expiresDate { header += "; Expires=\(httpDate.string(from: expires))" }
    if cookie.isSecure { header += "; Secure" }
    header += "; HttpOnly"

    // A character such as ";" or a line break can end a field early, so every field is compared.
    let parsed = HTTPCookie.cookies(withResponseHeaderFields: ["Set-Cookie": header], for: url)
    guard parsed.count == 1, let result = parsed.first,
      result.isHTTPOnly, result.isSecure == cookie.isSecure,
      result.name == cookie.name, result.value == cookie.value, result.path == cookie.path,
      result.domain.lowercased() == cookie.domain.lowercased(),
      hasSameExpiry(result, cookie)
    else { return nil }
    return result
  }

  /// The header has no fractions of a second.
  private static func hasSameExpiry(_ a: HTTPCookie, _ b: HTTPCookie) -> Bool {
    guard let first = a.expiresDate, let second = b.expiresDate else {
      return a.expiresDate == nil && b.expiresDate == nil
    }
    return first.timeIntervalSince(second).magnitude <= 1
  }

  private static let httpDate: DateFormatter = {
    let formatter = DateFormatter()
    formatter.locale = Locale(identifier: "en_US_POSIX")
    formatter.timeZone = TimeZone(identifier: "GMT")
    formatter.dateFormat = "EEE, dd MMM yyyy HH:mm:ss 'GMT'"
    return formatter
  }()
}
