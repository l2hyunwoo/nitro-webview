import WebKit
import XCTest
@testable import NitroWebViewSource

/// Runs the production UI delegate on a live `WKWebView`, with only the UIKit
/// dialog replaced.
final class HybridNitroWebViewUIDelegateBindingTests: XCTestCase {

  private final class DialogSpy: NitroWebViewDialogPresenting {
    struct Request: Equatable {
      let title: String?
      let message: String
      let kind: NitroWebViewDialogKind
    }
    var requests: [Request] = []
    var answer: String?

    func present(in webView: WKWebView, title: String?, message: String,
                 kind: NitroWebViewDialogKind, completion: @escaping (String?) -> Void) {
      requests.append(Request(title: title, message: message, kind: kind))
      completion(answer)
    }
    func cancel() {}
  }

  private let dialogs = DialogSpy()
  private lazy var delegate = NitroWebViewUIDelegate(dialogs: dialogs)
  private var webView: WKWebView!

  override func setUp() {
    super.setUp()
    let configuration = WKWebViewConfiguration()
    configuration.websiteDataStore = .nonPersistent()
    configuration.preferences.javaScriptCanOpenWindowsAutomatically = true
    webView = WKWebView(frame: .zero, configuration: configuration)
    webView.uiDelegate = delegate
    webView.loadHTMLString("<title>page</title>", baseURL: URL(string: "https://page.test/"))
    waitUntil("the page loads") { self.webView.title == "page" && !self.webView.isLoading }
  }

  override func tearDown() {
    webView.stopLoading()
    webView = nil
    super.tearDown()
  }

  private func waitUntil(_ what: String, _ condition: @escaping () -> Bool) {
    let done = XCTNSPredicateExpectation(
      predicate: NSPredicate { _, _ in condition() }, object: nil)
    done.expectationDescription = what
    wait(for: [done], timeout: 20)
  }

  private func evaluate(_ script: String) -> Any? {
    var value: Any?
    let done = expectation(description: script)
    webView.evaluateJavaScript(script) { result, error in
      XCTAssertNil(error)
      value = result
      done.fulfill()
    }
    wait(for: [done], timeout: 20)
    return value
  }

  func test_alert_showsMessageWithPageHost_andReturnsToThePage() {
    XCTAssertEqual(evaluate("alert('hi'); 'after'") as? String, "after")
    XCTAssertEqual(dialogs.requests, [.init(title: "page.test", message: "hi", kind: .alert)])
  }

  func test_confirm_isTrueOnlyWhenAccepted() {
    dialogs.answer = ""
    XCTAssertEqual(evaluate("confirm('sure?')") as? Bool, true)
    dialogs.answer = nil
    XCTAssertEqual(evaluate("confirm('sure?')") as? Bool, false)
    XCTAssertEqual(dialogs.requests.map(\.kind), [.confirm, .confirm])
  }

  func test_prompt_passesDefaultText_andReturnsTheAnswer() {
    dialogs.answer = "typed"
    XCTAssertEqual(evaluate("prompt('name', 'default')") as? String, "typed")
    dialogs.answer = nil
    XCTAssertEqual(evaluate("prompt('name', 'default') === null") as? Bool, true)
    XCTAssertEqual(dialogs.requests.first,
                   .init(title: "page.test", message: "name", kind: .prompt("default")))
  }

  func test_windowOpen_isHandedOver_andThePageStays() {
    var opened: [String] = []
    delegate.openWindow = { opened.append($0); return true }
    XCTAssertEqual(evaluate("window.open('about:blank#popup') === null") as? Bool, true)
    XCTAssertEqual(opened, ["about:blank#popup"])
    // `url` changes as soon as a load starts, before the page is replaced.
    XCTAssertEqual(webView.url?.absoluteString, "https://page.test/")
  }

  func test_windowOpen_loadsInPlace_whenNotHandled() {
    delegate.openWindow = { _ in false }
    _ = evaluate("window.open('about:blank#popup'); 1")
    waitUntil("the popup loads in place") {
      self.webView.url?.absoluteString == "about:blank#popup"
    }
  }

  func test_windowOpen_loadsInPlace_withoutAHandler() {
    _ = evaluate("window.open('about:blank#popup'); 1")
    waitUntil("the popup loads in place") {
      self.webView.url?.absoluteString == "about:blank#popup"
    }
  }
}
