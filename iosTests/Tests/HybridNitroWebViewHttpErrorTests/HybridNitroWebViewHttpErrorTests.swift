import XCTest
@testable import NitroWebViewSource

/// Tests for `NitroWebViewResponseRules.httpError`, the mapper behind
/// `onHttpError`.

final class HybridNitroWebViewHttpErrorTests: XCTestCase {

  private func makeResponse(
    statusCode: Int,
    urlString: String = "https://example.test/resource"
  ) -> HTTPURLResponse {
    HTTPURLResponse(
      url: URL(string: urlString)!,
      statusCode: statusCode,
      httpVersion: "HTTP/1.1",
      headerFields: [:]
    )!
  }

  // MARK: - Non-error statuses map to nil

  func test_2xx_mapsToNil() {
    XCTAssertNil(NitroWebViewResponseRules.httpError(from: makeResponse(statusCode: 200)))
    XCTAssertNil(NitroWebViewResponseRules.httpError(from: makeResponse(statusCode: 204)))
  }

  func test_3xx_mapsToNil() {
    XCTAssertNil(NitroWebViewResponseRules.httpError(from: makeResponse(statusCode: 301)))
    XCTAssertNil(NitroWebViewResponseRules.httpError(from: makeResponse(statusCode: 304)))
  }

  // MARK: - 4xx / 5xx map to a MappedHttpError

  func test_404_mapsStatusAndUrl() {
    let mapped = NitroWebViewResponseRules.httpError(
      from: makeResponse(statusCode: 404, urlString: "https://example.test/missing")
    )
    XCTAssertEqual(
      mapped,
      MappedHttpError(
        statusCode: 404,
        url: "https://example.test/missing",
        description: HTTPURLResponse.localizedString(forStatusCode: 404)
      )
    )
  }

  func test_500_mapsStatus() {
    let mapped = NitroWebViewResponseRules.httpError(from: makeResponse(statusCode: 500))
    XCTAssertNotNil(mapped)
    XCTAssertEqual(mapped?.statusCode, 500)
  }

  func test_boundaryStatuses_400and599_areErrors() {
    XCTAssertNotNil(NitroWebViewResponseRules.httpError(from: makeResponse(statusCode: 400)))
    XCTAssertNotNil(NitroWebViewResponseRules.httpError(from: makeResponse(statusCode: 599)))
  }

  func test_399and600_areNotErrors() {
    XCTAssertNil(NitroWebViewResponseRules.httpError(from: makeResponse(statusCode: 399)))
    XCTAssertNil(NitroWebViewResponseRules.httpError(from: makeResponse(statusCode: 600)))
  }

  func test_description_isLocalizedReasonPhrase() {
    let mapped = NitroWebViewResponseRules.httpError(from: makeResponse(statusCode: 403))
    XCTAssertEqual(
      mapped?.description,
      HTTPURLResponse.localizedString(forStatusCode: 403),
      "description must be the platform localized reason phrase"
    )
  }
}
