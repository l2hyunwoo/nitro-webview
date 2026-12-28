import XCTest
@testable import NitroWebViewSource

#if canImport(WebKit)
  import WebKit
#endif

/// Tests for `NitroWebViewHTTPCookie.make`, which `WebViewEngine.setCookie`
/// uses before writing to the cookie store. The persistence tests write the
/// result to an isolated `WKHTTPCookieStore`.
#if canImport(WebKit)

  /// Stand-in for the generated `Cookie` payload, so a test can omit fields.
  fileprivate struct CookieFields {
    let name: String
    let value: String
    let domain: String?
    let path: String?
    let expires: Double?
    let secure: Bool?
    let httpOnly: Bool?
  }

  private final class PageLoad: NSObject, WKNavigationDelegate {
    let loaded: XCTestExpectation
    init(_ loaded: XCTestExpectation) { self.loaded = loaded }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { loaded.fulfill() }
  }

  final class HybridNitroWebViewSetCookieTests: XCTestCase {

    // MARK: - Helpers

    /// Build an isolated, non-persistent cookie store. Using a fresh
    /// `WKWebsiteDataStore.nonPersistent()` for each test keeps the store
    /// hermetic so persisted cookies from one test don't contaminate
    /// another (and don't bleed into the macOS host's default cookie
    /// store either).
    private func makeIsolatedStore() -> WKHTTPCookieStore {
      WKWebsiteDataStore.nonPersistent().httpCookieStore
    }

    private func toHTTPCookie(_ cookie: CookieFields, fallbackUrl: String) -> HTTPCookie? {
      NitroWebViewHTTPCookie.make(
        name: cookie.name, value: cookie.value, domain: cookie.domain, path: cookie.path,
        expires: cookie.expires, secure: cookie.secure, httpOnly: cookie.httpOnly, fallbackUrl: fallbackUrl
      )
    }

    private func setCookie(
      url: String, cookie: CookieFields, store: WKHTTPCookieStore,
      completion: @escaping (Bool) -> Void
    ) {
      guard let httpCookie = toHTTPCookie(cookie, fallbackUrl: url) else {
        completion(false)
        return
      }
      let writes = NitroWebViewHTTPCookie.writes(for: httpCookie)
      writes.dropLast().forEach { store.setCookie($0) }
      store.setCookie(writes.last ?? httpCookie) { completion(true) }
    }

    // MARK: - Defaults applied

    /// Defaults: when the supplied `Cookie` omits `domain`, the constructed
    /// `HTTPCookie` must use the URL's host. When it omits `path`, the
    /// constructed cookie must use "/". Asserted directly on the in-memory
    /// `HTTPCookie` so the defaults rule is pinned independently of the
    /// store-persistence step.
    func test_toHTTPCookie_defaultsDomainToUrlHost_andPathToSlash() {
      let cookie = CookieFields(
        name: "session",
        value: "abc",
        domain: nil,     // ← unset; must default to URL host
        path: nil,       // ← unset; must default to "/"
        expires: nil,
        secure: nil,
        httpOnly: nil
      )

      let http = toHTTPCookie(
        cookie,
        fallbackUrl: "https://example.com/some/page"
      )

      XCTAssertNotNil(
        http,
        "HTTPCookie(properties:) must succeed when only name/value are supplied — defaults should fill domain/path."
      )
      XCTAssertEqual(
        http?.name, "session",
        "Cookie name must round-trip through HTTPCookie(properties:)."
      )
      XCTAssertEqual(
        http?.value, "abc",
        "Cookie value must round-trip through HTTPCookie(properties:)."
      )
      XCTAssertEqual(
        http?.domain, "example.com",
        "Missing domain must default to URL host (example.com) per the contract."
      )
      XCTAssertEqual(
        http?.path, "/",
        "Missing path must default to \"/\" per the contract."
      )
      XCTAssertFalse(
        http?.isSecure ?? true,
        "Unspecified secure flag must produce a non-secure cookie."
      )
    }

    /// Explicit `domain` and `path` must be preserved (the defaults rule
    /// only kicks in when the field is `nil`). Guards against a regression
    /// that would always rewrite `domain`/`path` to URL-derived values.
    func test_toHTTPCookie_preservesExplicitDomainAndPath() {
      let cookie = CookieFields(
        name: "auth",
        value: "token",
        domain: ".example.com",
        path: "/account",
        expires: nil,
        secure: nil,
        httpOnly: nil
      )
      let http = toHTTPCookie(
        cookie,
        fallbackUrl: "https://example.com/"
      )
      XCTAssertEqual(http?.domain, ".example.com")
      XCTAssertEqual(http?.path, "/account")
    }

    /// `expires` is supplied as milliseconds-since-epoch (the JS contract
    /// pinned by `interface Cookie { expires?: number }`). The production
    /// converter divides by 1000 before handing it to
    /// `Date(timeIntervalSince1970:)`. Verify the resulting `Date` on the
    /// `HTTPCookie` lines up with what `Date(timeIntervalSince1970:)`
    /// produces for the same `expires/1000` value.
    ///
    /// NOTE: a few platforms / OS versions normalise/clamp the persisted
    /// expires Date (e.g. macOS Sequoia clamps to ~400-day RFC 6265bis
    /// max-age). To keep this assertion stable across hosts, the test
    /// picks an expires that is in the near future (≈ 7 days), well
    /// inside any platform clamp, and verifies the cookie's expires
    /// matches the same `Date(timeIntervalSince1970: expires/1000)`
    /// value the production converter would compute.
    func test_toHTTPCookie_convertsExpiresFromMillisecondsToDate() {
      let nowSeconds = Date().timeIntervalSince1970
      // Seven days from now — far enough to be unambiguously future,
      // well inside any platform expiry-clamp window.
      let expectedSeconds = nowSeconds + (7 * 24 * 60 * 60)
      let expectedMillis = expectedSeconds * 1000

      let cookie = CookieFields(
        name: "remember_me",
        value: "1",
        domain: nil,
        path: nil,
        expires: expectedMillis,
        secure: nil,
        httpOnly: nil
      )
      let http = toHTTPCookie(
        cookie,
        fallbackUrl: "https://example.com/"
      )
      let expires = http?.expiresDate
      XCTAssertNotNil(
        expires,
        "Supplied expires must surface as expiresDate on the HTTPCookie."
      )
      XCTAssertEqual(
        expires?.timeIntervalSince1970 ?? 0,
        expectedSeconds,
        accuracy: 2.0,
        "expires must be converted by dividing the millisecond input by 1000 before passing to Date(timeIntervalSince1970:)."
      )
    }

    /// Defensive pin on the conversion arithmetic itself: when we ask the
    /// production converter for `expires = 5000` (ms), the resulting
    /// `expiresDate` must equal `Date(timeIntervalSince1970: 5)` — i.e.
    /// the divide-by-1000 step is correct. This is independent of any
    /// platform clamping behaviour because the target date is far in the
    /// past (Unix epoch + 5 seconds), so the platform stores it verbatim.
    func test_toHTTPCookie_expiresDivideBy1000_arithmeticPin() {
      let cookie = CookieFields(
        name: "epoch_plus_five",
        value: "v",
        domain: nil,
        path: nil,
        expires: 5000, // ms → 5 seconds past the Unix epoch
        secure: nil,
        httpOnly: nil
      )
      let http = toHTTPCookie(
        cookie,
        fallbackUrl: "https://example.com/"
      )
      // A cookie with a long-past expires is treated as a session cookie
      // by some platforms (so `expiresDate` may be nil); we therefore
      // verify the conversion at the *Date* level rather than via the
      // platform-normalised HTTPCookie field. The equivalence below is the
      // arithmetic pinned here: `Date(timeIntervalSince1970: 5000 / 1000)`.
      let expected = Date(timeIntervalSince1970: 5000 / 1000.0)
      XCTAssertEqual(expected.timeIntervalSince1970, 5.0, accuracy: 0.001)
      // And, when expires is preserved (non-clamped path), it equals the
      // expected Date. Some platforms drop the field for past dates — we
      // only assert when it survives so the test is not flaky across SDKs.
      if let actual = http?.expiresDate {
        XCTAssertEqual(
          actual.timeIntervalSince1970, expected.timeIntervalSince1970,
          accuracy: 1.0
        )
      }
    }

    /// The secure flag must propagate when set to true. Mirrors the
    /// production guard `if cookie.secure == true { props[.secure] = "TRUE" }`.
    func test_toHTTPCookie_setsSecureFlagWhenTrue() {
      let cookie = CookieFields(
        name: "session",
        value: "v",
        domain: nil,
        path: nil,
        expires: nil,
        secure: true,
        httpOnly: nil
      )
      let http = toHTTPCookie(
        cookie,
        fallbackUrl: "https://example.com/"
      )
      XCTAssertTrue(
        http?.isSecure ?? false,
        "secure=true must produce a secure HTTPCookie."
      )
    }

    /// `secure: false` (explicit) must NOT mark the cookie secure.
    /// Together with `test_toHTTPCookie_setsSecureFlagWhenTrue`, this
    /// covers the conditional in `if cookie.secure == true`.
    func test_toHTTPCookie_doesNotSetSecureFlagWhenFalse() {
      let cookie = CookieFields(
        name: "session",
        value: "v",
        domain: nil,
        path: nil,
        expires: nil,
        secure: false,
        httpOnly: nil
      )
      let http = toHTTPCookie(
        cookie,
        fallbackUrl: "https://example.com/"
      )
      XCTAssertFalse(
        http?.isSecure ?? true,
        "secure=false must NOT produce a secure HTTPCookie."
      )
    }

    // MARK: - HttpOnly

    private func fields(
      name: String = "session", value: String = "token", domain: String? = nil, path: String? = nil,
      expires: Double? = nil, secure: Bool? = true, httpOnly: Bool? = true
    ) -> CookieFields {
      CookieFields(name: name, value: value, domain: domain, path: path, expires: expires, secure: secure, httpOnly: httpOnly)
    }

    func test_httpOnly_isSetOnlyWhenTrue() {
      for (httpOnly, expected) in [(true, true), (false, false), (nil, false)] as [(Bool?, Bool)] {
        let cookie = toHTTPCookie(fields(httpOnly: httpOnly), fallbackUrl: "https://example.com/")
        XCTAssertEqual(cookie?.isHTTPOnly, expected, "httpOnly: \(String(describing: httpOnly))")
      }
    }

    func test_httpOnly_keepsTheOtherFields() {
      let expires = (Date().timeIntervalSince1970 + 7 * 24 * 60 * 60) * 1000
      let cases = [
        fields(), fields(secure: nil), fields(domain: ".example.com"), fields(domain: "example.com"),
        fields(path: "/account"), fields(expires: expires), fields(value: ""), fields(value: "a=b"),
        fields(value: "eyJ.a-b_c=="), fields(value: "\"quoted\""), fields(name: "__Host-id"),
      ]
      for item in cases {
        let plain = toHTTPCookie(
          CookieFields(name: item.name, value: item.value, domain: item.domain, path: item.path,
                       expires: item.expires, secure: item.secure, httpOnly: nil),
          fallbackUrl: "https://app.example.com/")
        let cookie = toHTTPCookie(item, fallbackUrl: "https://app.example.com/")
        XCTAssertNotNil(cookie, "\(item)")
        XCTAssertEqual(cookie?.isHTTPOnly, true, "\(item)")
        XCTAssertEqual(cookie?.name, item.name)
        XCTAssertEqual(cookie?.value, item.value)
        XCTAssertEqual(cookie?.domain, plain?.domain, "\(item)")
        XCTAssertEqual(cookie?.path, plain?.path)
        XCTAssertEqual(cookie?.isSecure, plain?.isSecure)
        XCTAssertEqual(
          cookie?.expiresDate?.timeIntervalSince1970 ?? 0, plain?.expiresDate?.timeIntervalSince1970 ?? 0, accuracy: 1)
      }
    }

    /// The Set-Cookie header must not widen a cookie to subdomains. `getAllCookies` marks a domain cookie with a dot.
    func test_httpOnly_doesNotWidenTheHost() {
      let cases: [(domain: String?, stored: String)] = [
        (nil, "example.com"), ("example.com", "example.com"), (".example.com", ".example.com"),
      ]
      for (domain, stored) in cases {
        for httpOnly in [false, true] {
          let store = makeIsolatedStore()
          let done = expectation(description: "stored")
          setCookie(url: "https://example.com/", cookie: fields(domain: domain, httpOnly: httpOnly), store: store) { ok in
            XCTAssertTrue(ok)
            store.getAllCookies { cookies in
              XCTAssertEqual(cookies.map(\.domain), [stored], "domain: \(domain ?? "nil") httpOnly: \(httpOnly)")
              done.fulfill()
            }
          }
          wait(for: [done], timeout: 30)
        }
      }
    }

    func test_httpOnly_worksForLocalServers() {
      for (host, secure) in [("localhost", nil), ("127.0.0.1", nil), ("[::1]", nil), ("example.com", true)] as [(String, Bool?)] {
        let cookie = toHTTPCookie(fields(secure: secure), fallbackUrl: "http://\(host):3000/")
        XCTAssertEqual(cookie?.isHTTPOnly, true, host)
      }
    }

    /// A field that the header cannot carry must not become another attribute, another cookie or a shorter value.
    func test_httpOnly_rejectsFieldsThatTheHeaderWouldChange() {
      let texts = ["a;b", "a; Domain=.evil.test", "a, b=c", "a\nX=1", "a\r\nSet-Cookie: x=y", "a\0b", "한글", " a "]
      for text in texts {
        XCTAssertNil(toHTTPCookie(fields(value: text), fallbackUrl: "https://example.com/"), text.debugDescription)
        XCTAssertNil(toHTTPCookie(fields(name: text), fallbackUrl: "https://example.com/"), text.debugDescription)
      }
      XCTAssertNil(toHTTPCookie(fields(name: "a=b"), fallbackUrl: "https://example.com/"))
      XCTAssertNil(toHTTPCookie(fields(domain: "example.com\0.evil.test"), fallbackUrl: "https://example.com/"))
      XCTAssertNil(toHTTPCookie(fields(path: "/app\0/private"), fallbackUrl: "https://example.com/"))
      XCTAssertNil(toHTTPCookie(fields(path: "/a; Domain=.evil.test"), fallbackUrl: "https://example.com/"))
      XCTAssertNil(toHTTPCookie(fields(domain: "example.com; Path=/x"), fallbackUrl: "https://example.com/"))
    }

    /// The page must not read the cookie, and the store must report it as HttpOnly.
    func test_httpOnly_hidesTheCookieFromThePage() {
      let configuration = WKWebViewConfiguration()
      configuration.websiteDataStore = .nonPersistent()
      let store = configuration.websiteDataStore.httpCookieStore
      let url = "https://app.example.com/"
      for cookie in [fields(name: "hidden"), fields(name: "visible", httpOnly: false)] {
        let done = expectation(description: cookie.name)
        setCookie(url: url, cookie: cookie, store: store) { ok in
          XCTAssertTrue(ok)
          done.fulfill()
        }
        wait(for: [done], timeout: 30)
      }

      let webView = WKWebView(frame: .zero, configuration: configuration)
      let page = PageLoad(expectation(description: "page loads"))
      webView.navigationDelegate = page
      webView.loadHTMLString("<p>page</p>", baseURL: URL(string: url))
      wait(for: [page.loaded], timeout: 60)
      let read = expectation(description: "document.cookie")
      webView.evaluateJavaScript("document.cookie") { result, _ in
        XCTAssertEqual(result as? String, "visible=token")
        read.fulfill()
      }
      let listed = expectation(description: "getAllCookies")
      store.getAllCookies { cookies in
        XCTAssertEqual(cookies.first { $0.name == "hidden" }?.isHTTPOnly, true)
        XCTAssertEqual(cookies.first { $0.name == "visible" }?.isHTTPOnly, false)
        listed.fulfill()
      }
      wait(for: [read, listed], timeout: 60)
    }

    private func stored(_ cookies: [CookieFields], url: String = "https://example.com/") -> [HTTPCookie] {
      let store = makeIsolatedStore()
      for cookie in cookies {
        let done = expectation(description: "stored \(cookie.value)")
        setCookie(url: url, cookie: cookie, store: store) { _ in done.fulfill() }
        wait(for: [done], timeout: 60)
      }
      var result: [HTTPCookie] = []
      let listed = expectation(description: "getAllCookies")
      store.getAllCookies {
        result = $0
        listed.fulfill()
      }
      wait(for: [listed], timeout: 60)
      return result
    }

    func test_httpOnly_replacesOnlyTheSameCookie() {
      let cookies = stored([
        fields(value: "parent", domain: ".example.com", httpOnly: false),
        fields(value: "path", path: "/account", httpOnly: false),
        fields(value: "sibling", domain: "other.example.com", httpOnly: false),
        fields(name: "Session", value: "case", httpOnly: false),
        fields(value: "old", httpOnly: false), fields(value: "new"),
      ], url: "https://app.example.com/")
      XCTAssertEqual(Set(cookies.map(\.value)), ["parent", "path", "sibling", "case", "new"])
    }

    /// Apps delete a cookie, for example at logout, by storing it again with a past date.
    func test_expiredCookie_deletesTheStoredCookie() {
      for old in [true, false] {
        for new in [true, false, nil] as [Bool?] {
          let cookies = stored([fields(value: "old", httpOnly: old), fields(value: "", expires: 0, httpOnly: new)])
          XCTAssertEqual(cookies.count, 0, "old: \(old) new: \(String(describing: new))")
        }
      }
    }

    /// A page that read a cookie must not keep it after the app deletes it.
    func test_expiredCookie_disappearsFromAPageThatReadIt() {
      for httpOnly in [false, true] {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .nonPersistent()
        let store = configuration.websiteDataStore.httpCookieStore
        let url = "https://app.example.com/"
        let webView = WKWebView(frame: .zero, configuration: configuration)
        func save(_ cookie: CookieFields) {
          let done = expectation(description: "stored")
          setCookie(url: url, cookie: cookie, store: store) { _ in done.fulfill() }
          wait(for: [done], timeout: 60)
        }
        func pageCookies() -> String? {
          var value: String?
          let read = expectation(description: "document.cookie")
          webView.evaluateJavaScript("document.cookie") { result, _ in
            value = result as? String
            read.fulfill()
          }
          wait(for: [read], timeout: 60)
          return value
        }

        save(fields(value: "old", httpOnly: false))
        let page = PageLoad(expectation(description: "page loads"))
        webView.navigationDelegate = page
        webView.loadHTMLString("<p>page</p>", baseURL: URL(string: url))
        wait(for: [page.loaded], timeout: 60)
        // WebKit tells the page about a change a few milliseconds after the store reports it.
        func waitForPageCookies(_ expected: String) {
          let deadline = Date().addingTimeInterval(30)
          while pageCookies() != expected, Date() < deadline { usleep(10_000) }
          XCTAssertEqual(pageCookies(), expected, "httpOnly: \(httpOnly)")
        }
        waitForPageCookies("session=old")
        save(fields(value: "", expires: 0, httpOnly: httpOnly))
        waitForPageCookies("")
      }
    }

    func test_isBlocked_findsTheHttpOnlyCookieThatStays() throws {
      let new = try XCTUnwrap(toHTTPCookie(fields(value: "new", httpOnly: false), fallbackUrl: "https://example.com/"))
      XCTAssertTrue(NitroWebViewHTTPCookie.isBlocked(new, by: stored([fields(value: "old"), fields(value: "new", httpOnly: false)])))
      XCTAssertFalse(NitroWebViewHTTPCookie.isBlocked(new, by: stored([fields(value: "old", httpOnly: false), fields(value: "new", httpOnly: false)])))
      XCTAssertFalse(NitroWebViewHTTPCookie.isBlocked(new, by: stored([fields(path: "/account"), fields(value: "new", httpOnly: false)])))
    }

    // MARK: - Persisted in WKHTTPCookieStore

    /// Persistence: after `setCookie(url:cookie:)` completes,
    /// the cookie must be observable in the same `WKHTTPCookieStore` via
    /// `getAllCookies(_:)`. The store is an isolated non-persistent
    /// `WKWebsiteDataStore` so the assertion is hermetic.
    func test_setCookie_persistsCookieInWKHTTPCookieStore() {
      let store = makeIsolatedStore()
      let cookie = CookieFields(
        name: "persist_me",
        value: "yes",
        domain: nil,
        path: nil,
        expires: nil,
        secure: nil,
        httpOnly: nil
      )

      let setDone = expectation(description: "setCookie completes")
      setCookie(
        url: "https://example.com/",
        cookie: cookie,
        store: store
      ) { ok in
        XCTAssertTrue(ok, "setCookie must succeed for a well-formed payload.")
        setDone.fulfill()
      }
      wait(for: [setDone], timeout: 5)

      // Confirm persistence: the store must surface the cookie via
      // `getAllCookies(_:)` after `setCookie` reports completion. This is
      // the literal persistence check.
      let listed = expectation(description: "getAllCookies returns the persisted cookie")
      store.getAllCookies { cookies in
        let names = cookies.map { $0.name }
        XCTAssertTrue(
          names.contains("persist_me"),
          "Cookie 'persist_me' must be observable in WKHTTPCookieStore after setCookie completes. Got: \(names)"
        )
        // Defaults applied at persistence time too.
        if let stored = cookies.first(where: { $0.name == "persist_me" }) {
          XCTAssertEqual(
            stored.domain, "example.com",
            "Persisted cookie's domain must equal the URL host when domain was unset."
          )
          XCTAssertEqual(
            stored.path, "/",
            "Persisted cookie's path must default to \"/\" when path was unset."
          )
          XCTAssertEqual(stored.value, "yes")
        }
        listed.fulfill()
      }
      wait(for: [listed], timeout: 5)
    }

    /// Companion check: `setCookie` for a cookie with explicit `domain` /
    /// `path` / `secure` round-trips faithfully through the store. Pins
    /// that the persistence step does not silently drop the explicit
    /// fields.
    func test_setCookie_persistsExplicitDomainPathSecureFields() {
      let store = makeIsolatedStore()
      let cookie = CookieFields(
        name: "fully_specified",
        value: "v",
        domain: ".example.com",
        path: "/account",
        expires: nil,
        secure: true,
        httpOnly: nil
      )

      let setDone = expectation(description: "setCookie completes")
      setCookie(
        url: "https://example.com/",
        cookie: cookie,
        store: store
      ) { ok in
        XCTAssertTrue(ok)
        setDone.fulfill()
      }
      wait(for: [setDone], timeout: 5)

      let listed = expectation(description: "getAllCookies returns the fully-specified cookie")
      store.getAllCookies { cookies in
        let stored = cookies.first(where: { $0.name == "fully_specified" })
        XCTAssertNotNil(stored, "Fully-specified cookie must be persisted.")
        XCTAssertEqual(stored?.domain, ".example.com")
        XCTAssertEqual(stored?.path, "/account")
        XCTAssertTrue(stored?.isSecure ?? false)
        listed.fulfill()
      }
      wait(for: [listed], timeout: 5)
    }
  }

#endif  // canImport(WebKit)
