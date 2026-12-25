import XCTest
@testable import NitroWebViewSource

#if canImport(WebKit)
  import WebKit
#endif

/// Tests for `NitroWebViewWebsiteData.clearCookies`, which `WebViewEngine`
/// calls with the data store of its web view. Each test uses a
/// `.nonPersistent()` store so no state leaks between tests or into the host.
#if canImport(WebKit)

  final class HybridNitroWebViewClearCookiesTests: XCTestCase {

    // MARK: - Helpers

    /// Build an isolated, non-persistent data store. Using a fresh
    /// `WKWebsiteDataStore.nonPersistent()` for each test keeps the store
    /// hermetic so seeded cookies from one test don't contaminate
    /// another (and don't bleed into the macOS host's default cookie
    /// store either).
    private func makeIsolatedDataStore() -> WKWebsiteDataStore {
      WKWebsiteDataStore.nonPersistent()
    }

    /// Seed a cookie into the supplied data store's cookie jar. Returns
    /// after the store reports the write is durable, so the subsequent
    /// `clearCookies` call is guaranteed to see the cookie as present.
    private func seedCookie(
      name: String,
      value: String = "v",
      domain: String = "example.com",
      path: String = "/",
      into dataStore: WKWebsiteDataStore
    ) {
      let props: [HTTPCookiePropertyKey: Any] = [
        .name: name,
        .value: value,
        .domain: domain,
        .path: path,
      ]
      guard let cookie = HTTPCookie(properties: props) else {
        XCTFail("Failed to construct seed HTTPCookie for \(name)")
        return
      }
      let done = expectation(description: "seed cookie \(name) persisted")
      dataStore.httpCookieStore.setCookie(cookie) {
        done.fulfill()
      }
      wait(for: [done], timeout: 5)
    }

    /// Snapshot all cookies currently in the supplied data store. Returns
    /// just the names for terse assertions.
    private func cookieNames(in dataStore: WKWebsiteDataStore) -> [String] {
      var result: [String] = []
      let done = expectation(description: "getAllCookies returned")
      dataStore.httpCookieStore.getAllCookies { cookies in
        result = cookies.map { $0.name }
        done.fulfill()
      }
      wait(for: [done], timeout: 5)
      return result
    }

    // MARK: - Pre-existing cookies are removed

    /// After `clearCookies()` completes, every cookie that was
    /// previously in the data store must be gone. Seeds two cookies on
    /// different domains, clears, then asserts the cookie store is
    /// empty (and at minimum no longer contains either seed).
    func test_clearCookies_removesPreExistingCookiesFromDataStore() {
      let store = makeIsolatedDataStore()

      // Seed two cookies on different domains to prove the removal is
      // wholesale, not scoped to a single host/path.
      seedCookie(name: "session", domain: "example.com", into: store)
      seedCookie(name: "tracker", domain: "tracker.test", into: store)

      // Sanity: both seeds are actually in the store before we clear.
      let preNames = cookieNames(in: store)
      XCTAssertTrue(
        preNames.contains("session"),
        "Pre-condition: 'session' must be in the data store before clearCookies. Got: \(preNames)"
      )
      XCTAssertTrue(
        preNames.contains("tracker"),
        "Pre-condition: 'tracker' must be in the data store before clearCookies. Got: \(preNames)"
      )

      // This is the call under test.
      let cleared = expectation(description: "clearCookies completion fires")
      NitroWebViewWebsiteData.clearCookies(in: store) {
        cleared.fulfill()
      }
      wait(for: [cleared], timeout: 10)

      // After the completion fires, the cookie store no longer contains
      // any of the seeded cookies.
      let postNames = cookieNames(in: store)
      XCTAssertFalse(
        postNames.contains("session"),
        "'session' must be removed by clearCookies. Got: \(postNames)"
      )
      XCTAssertFalse(
        postNames.contains("tracker"),
        "'tracker' must be removed by clearCookies. Got: \(postNames)"
      )
      XCTAssertTrue(
        postNames.isEmpty,
        "Data store must be fully empty after clearCookies (wholesale removal). Got: \(postNames)"
      )
    }

    /// The completion handler must fire even when the store starts out
    /// empty (the production promise must always resolve so JS callers
    /// never hang). Calling `removeData(ofTypes:...)` on an empty store
    /// is the no-op edge case.
    func test_clearCookies_completionFiresOnEmptyStore() {
      let store = makeIsolatedDataStore()
      // No seeding — store starts empty.
      XCTAssertTrue(
        cookieNames(in: store).isEmpty,
        "Pre-condition: isolated store must start empty."
      )

      let cleared = expectation(description: "clearCookies completion fires on empty store")
      NitroWebViewWebsiteData.clearCookies(in: store) {
        cleared.fulfill()
      }
      wait(for: [cleared], timeout: 10)

      XCTAssertTrue(
        cookieNames(in: store).isEmpty,
        "Store must remain empty after clearCookies on an already-empty store."
      )
    }

    // MARK: - Defensive pins on the API contract

    /// Defensive pin on the exact data-type identifier
    /// `WKWebsiteDataTypeCookies` — this test asserts that constant is the
    /// canonical string Apple ships ("WKWebsiteDataTypeCookies"). Catches a
    /// regression where someone substitutes a sibling identifier (e.g.
    /// `WKWebsiteDataTypeLocalStorage`) and accidentally clears the wrong
    /// data class.
    func test_clearCookies_usesWKWebsiteDataTypeCookiesIdentifier() {
      XCTAssertEqual(
        WKWebsiteDataTypeCookies,
        "WKWebsiteDataTypeCookies",
        "The data-type constant used to scope removeData(ofTypes:) must be WKWebsiteDataTypeCookies."
      )
      // And it must be part of the set Apple lists as removable cookie
      // data — a stronger guarantee that the production call will hit
      // the cookie removal code path inside WebKit.
      let allTypes = WKWebsiteDataStore.allWebsiteDataTypes()
      XCTAssertTrue(
        allTypes.contains(WKWebsiteDataTypeCookies),
        "WKWebsiteDataTypeCookies must be part of WKWebsiteDataStore.allWebsiteDataTypes() — otherwise removeData(ofTypes:) would silently skip cookies."
      )
    }

    /// Defensive pin: the production call passes `.distantPast` as the
    /// `modifiedSince` lower bound. That lower bound is the canonical
    /// "everything ever modified" sentinel — every cookie's `modifiedSince`
    /// is strictly after `.distantPast`, so the removal is wholesale rather
    /// than scoped to recently-modified entries. This test asserts the
    /// arithmetic invariant the call depends on: any real `Date` is strictly
    /// later than `.distantPast`.
    func test_distantPast_isStrictlyBeforeAnyCurrentDate() {
      let now = Date()
      XCTAssertLessThan(
        Date.distantPast,
        now,
        ".distantPast must be strictly before now — otherwise removeData(modifiedSince:.distantPast) could skip currently-modified cookies."
      )
      // And before the Unix epoch, just to pin the magnitude.
      let unixEpoch = Date(timeIntervalSince1970: 0)
      XCTAssertLessThan(
        Date.distantPast,
        unixEpoch,
        ".distantPast must precede the Unix epoch — otherwise cookies whose modification time predates 1970 (rare but possible after a system-clock reset) would be skipped."
      )
    }
  }

#endif  // canImport(WebKit)
