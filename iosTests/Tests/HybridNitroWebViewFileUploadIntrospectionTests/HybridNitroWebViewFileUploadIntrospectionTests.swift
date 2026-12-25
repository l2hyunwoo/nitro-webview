import WebKit
import XCTest
@testable import NitroWebViewSource

/// iOS shows its default file chooser only while the UI delegate leaves the
/// open-panel method out. Implementing it compiles, so only this test fails.
final class HybridNitroWebViewFileUploadIntrospectionTests: XCTestCase {

  private final class NoDialogs: NitroWebViewDialogPresenting {
    func present(in webView: WKWebView, title: String?, message: String,
                 kind: NitroWebViewDialogKind, completion: @escaping (String?) -> Void) {
      completion(nil)
    }
    func cancel() {}
  }

  private let openPanel = #selector(
    WKUIDelegate.webView(_:runOpenPanelWith:initiatedByFrame:completionHandler:)
  )

  func test_runOpenPanelSelector_isNotImplementedOnClass() {
    XCTAssertNil(class_getInstanceMethod(NitroWebViewUIDelegate.self, openPanel))
  }

  func test_runOpenPanelSelector_instanceDoesNotRespond() {
    XCTAssertFalse(NitroWebViewUIDelegate(dialogs: NoDialogs()).responds(to: openPanel))
  }
}
