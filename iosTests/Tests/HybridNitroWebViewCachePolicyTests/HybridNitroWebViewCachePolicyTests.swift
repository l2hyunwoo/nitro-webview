import XCTest
@testable import NitroWebViewSource

/// Tests for `NitroWebViewSourceHandler.cachePolicy(forCacheEnabled:)`, which
/// `WebViewEngine` applies to the next `source`-triggered navigation.

final class HybridNitroWebViewCachePolicyTests: XCTestCase {

  func testCacheDisabledBypassesLocalCache() {
    XCTAssertEqual(
      NitroWebViewSourceHandler.cachePolicy(forCacheEnabled: false),
      .reloadIgnoringLocalCacheData
    )
  }

  func testCacheEnabledUsesProtocolDefault() {
    XCTAssertEqual(
      NitroWebViewSourceHandler.cachePolicy(forCacheEnabled: true),
      .useProtocolCachePolicy
    )
  }

  func testUnsetLeavesProtocolDefault() {
    XCTAssertEqual(
      NitroWebViewSourceHandler.cachePolicy(forCacheEnabled: nil),
      .useProtocolCachePolicy
    )
  }
}
