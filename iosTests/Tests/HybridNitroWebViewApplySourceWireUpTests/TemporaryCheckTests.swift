import XCTest

final class TemporaryCheckTests: XCTestCase {
  func testFailsOnPurpose() { XCTFail("temporary CI check") }
}
