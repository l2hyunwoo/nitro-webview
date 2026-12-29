import XCTest
@testable import NitroWebViewSource

#if canImport(WebKit)
  import WebKit
#endif

/// Tests for the production helpers behind `onShouldStartLoadWithRequest`:
/// the request payload, the navigation-type names, and pending decisions.
#if canImport(WebKit)

  final class HybridNitroWebViewShouldStartTests: XCTestCase {

    private func navigationType(fromRaw raw: Int) -> String? {
      WKNavigationType(rawValue: raw).map(NitroWebViewNavigationRequest.navigationType(from:))
    }

    private func payload(
      url: URL?, mainDocumentURL: URL?, navigationTypeRaw: Int, targetFrameIsMainFrame: Bool?
    ) -> NitroWebViewNavigationRequest {
      NitroWebViewNavigationRequest(
        url: url, mainDocumentURL: mainDocumentURL,
        navigationType: WKNavigationType(rawValue: navigationTypeRaw)!,
        targetFrameIsMainFrame: targetFrameIsMainFrame
      )
    }

    // MARK: - Test 1: navigation-type mapping

    /// All six WKNavigationType raw values map to the spec token RNW
    /// exposes. Mirrors the table in `WebViewNavigationType`.
    func test_navigationTypeMapping_coversAllFiveRawValues() {
      XCTAssertEqual(navigationType(fromRaw: 0), "click")
      XCTAssertEqual(
        navigationType(fromRaw: 1),
        "formsubmit"
      )
      XCTAssertEqual(
        navigationType(fromRaw: 2),
        "backforward"
      )
      XCTAssertEqual(navigationType(fromRaw: 3), "reload")
      XCTAssertEqual(
        navigationType(fromRaw: 4),
        "formresubmit"
      )
    }

    /// Unknown / future `WKNavigationType` values must fall through to
    /// `"other"` so additions to Apple's enum don't crash the bridge.
    func test_navigationTypeMapping_unknownRawValueFallsThroughToOther() {
      XCTAssertEqual(
        navigationType(fromRaw: -1),
        "other"
      )
      XCTAssertEqual(
        navigationType(fromRaw: 99),
        "other"
      )
    }

    // MARK: - Test 2: payload construction

    /// The payload builder copies the URL, navigation-type, and
    /// mainDocumentURL verbatim from the navigation action's request.
    func test_payloadBuilder_capturesUrlAndMainDocumentAndNavigationType() {
      let url = URL(string: "https://example.com/page")!
      let mainDoc = URL(string: "https://example.com/")!

      let payload = self.payload(
        url: url,
        mainDocumentURL: mainDoc,
        navigationTypeRaw: 0, // linkActivated
        targetFrameIsMainFrame: true
      )

      XCTAssertEqual(payload.url, "https://example.com/page")
      XCTAssertEqual(payload.mainDocumentURL, "https://example.com/")
      XCTAssertEqual(payload.navigationType, "click")
      XCTAssertEqual(payload.isTopFrame, true)
      XCTAssertEqual(payload.hasTargetFrame, true)
    }

    /// `target=_blank` and other new-window navigations surface as
    /// `targetFrame == nil` on iOS. The payload must reflect both
    /// `hasTargetFrame == false` AND `isTopFrame == nil`.
    func test_payloadBuilder_newWindow_hasTargetFrameFalse() {
      let url = URL(string: "https://example.com/popup")!

      let payload = self.payload(
        url: url,
        mainDocumentURL: nil,
        navigationTypeRaw: 0,
        targetFrameIsMainFrame: nil
      )

      XCTAssertEqual(payload.hasTargetFrame, false)
      XCTAssertNil(payload.isTopFrame)
      XCTAssertNil(payload.mainDocumentURL)
    }

    func test_windowOpensOnlyWhileItIsTheNewestNavigation() {
      let url = URL(string: "https://popup.test/")!
      let newer: [(String, (NitroWebViewWindowRequests) -> Void)] = [
        ("goBack, goForward, reload, or a new source", { $0.cancel() }),
        ("a navigation of the page", { $0.supersede() }),
        ("another window", { _ = $0.begin() }),
      ]
      for (name, navigate) in newer {
        let windows = NitroWebViewWindowRequests()
        let window = windows.begin()
        navigate(windows)
        XCTAssertFalse(windows.allow(window, url: url), name)
        XCTAssertFalse(windows.takeAllowed(URLRequest(url: url)), name)
        XCTAssertTrue(windows.allow(windows.begin(), url: url), "a window after \(name)")
      }
    }

    func test_allowedWindowPassesOnlyTheNextMainFrameRequest() {
      let url = URL(string: "https://popup.test/")!
      let other = URL(string: "https://other.test/")!
      let windows = NitroWebViewWindowRequests()

      XCTAssertTrue(windows.allow(windows.begin(), url: url))
      XCTAssertTrue(windows.takeAllowed(URLRequest(url: url)))
      XCTAssertFalse(windows.takeAllowed(URLRequest(url: url)), "a later load of the same URL asks again")

      XCTAssertTrue(windows.allow(windows.begin(), url: url))
      XCTAssertFalse(windows.takeAllowed(URLRequest(url: other)))
      XCTAssertFalse(windows.takeAllowed(URLRequest(url: url)), "another request came first")

      var post = URLRequest(url: url)
      post.httpMethod = "POST"
      XCTAssertTrue(windows.allow(windows.begin(), url: url))
      XCTAssertFalse(windows.takeAllowed(post), "a POST to the same URL asks the hook")

      XCTAssertTrue(windows.allow(windows.begin(), url: url))
      windows.cancel()
      XCTAssertFalse(windows.takeAllowed(URLRequest(url: url)), "the app navigated")
    }

    func test_decisionsHaveUniqueIDs_andOneNavigationDoesNotCancelAnother() {
      let pending = NitroWebViewNavigationDecisions()
      var first: [Bool] = []
      var second: [Bool] = []
      let firstID = pending.park { first.append($0) }
      let secondID = pending.park { second.append($0) }
      XCTAssertNotEqual(firstID, secondID)
      XCTAssertEqual(pending.count, 2)

      pending.resolve(firstID, allow: true)
      XCTAssertEqual(first, [true])
      XCTAssertEqual(second, [])
      XCTAssertEqual(pending.count, 1)
      pending.resolve(secondID, allow: false)
      XCTAssertEqual(second, [false])
      XCTAssertEqual(pending.count, 0)
    }

    func test_removeBeforeCompletion_preventsDuplicateAndReentrantCalls() {
      let pending = NitroWebViewNavigationDecisions()
      var calls: [Bool] = []
      var id: UUID!
      id = pending.park { allow in
        XCTAssertTrue(Thread.isMainThread)
        XCTAssertEqual(pending.count, 0)
        calls.append(allow)
        pending.resolve(id, allow: !allow)
      }
      pending.resolve(id, allow: false)
      pending.resolve(id, allow: true)
      XCTAssertEqual(calls, [false])
    }

    func test_cancelAllDrainsCurrentDecisions_andIgnoresLateResults() {
      let pending = NitroWebViewNavigationDecisions()
      var calls: [Bool] = []
      let first = pending.park { calls.append($0) }
      let second = pending.park { calls.append($0) }
      pending.cancelAll()
      pending.cancelAll()
      pending.resolve(first, allow: true)
      pending.resolve(second, allow: false)
      XCTAssertEqual(calls, [false, false])
      XCTAssertEqual(pending.count, 0)

      var replacement: [Bool] = []
      let replacementID = pending.park { replacement.append($0) }
      XCTAssertNotEqual(first, replacementID)
      pending.resolve(first, allow: true)
      XCTAssertEqual(replacement, [])
      pending.resolve(replacementID, allow: true)
      XCTAssertEqual(replacement, [true])
    }

    func test_cancelAllRemovesSnapshotBeforeCallingHandlers() {
      let pending = NitroWebViewNavigationDecisions()
      var calls: [Bool] = []
      var nextID: UUID!
      _ = pending.park { allow in
        XCTAssertTrue(Thread.isMainThread)
        XCTAssertEqual(pending.count, 0)
        calls.append(allow)
        pending.cancelAll()
        nextID = pending.park { calls.append($0) }
      }
      pending.cancelAll()
      XCTAssertEqual(calls, [false])
      XCTAssertEqual(pending.count, 1, "a new decision is outside the cancelled snapshot")
      pending.resolve(nextID, allow: true)
      XCTAssertEqual(calls, [false, true])
    }

    func test_backgroundCompletionRunsHandlerOnMainThread() {
      let pending = NitroWebViewNavigationDecisions()
      let done = expectation(description: "main-thread decision")
      let id = pending.park { allow in
        XCTAssertTrue(Thread.isMainThread)
        XCTAssertTrue(allow)
        XCTAssertEqual(pending.count, 0)
        done.fulfill()
      }
      DispatchQueue.global().async { pending.resolve(id, allow: true) }
      wait(for: [done], timeout: 2)
    }

    func test_cancellationWinsOverQueuedBackgroundCompletion() {
      let pending = NitroWebViewNavigationDecisions()
      var calls: [Bool] = []
      let id = pending.park { calls.append($0) }
      let queued = DispatchSemaphore(value: 0)
      DispatchQueue.global().async {
        pending.resolve(id, allow: true)
        queued.signal()
      }
      XCTAssertEqual(queued.wait(timeout: .now() + 2), .success)
      pending.cancelAll()
      let drained = expectation(description: "queued completion drained")
      DispatchQueue.main.async { drained.fulfill() }
      wait(for: [drained], timeout: 2)
      XCTAssertEqual(calls, [false])
      XCTAssertEqual(pending.count, 0)
    }

    /// Every order of up to six calls, with handlers that call back into the manager.
    /// WebKit raises an exception when a handler runs twice or never.
    func test_everyShortSequenceCallsEachHandlerOnce() {
      enum Call: CaseIterable { case park, allowFirst, denySecond, cancelAll }
      enum Reaction: CaseIterable { case none, resolveAgain, cancelAll, park }

      func check(_ sequence: [Call], _ reaction: Reaction) {
        let pending = NitroWebViewNavigationDecisions()
        var ids: [UUID] = []
        var answers: [[Bool]] = []
        var expected: [Bool?] = []

        func park(reacting: Bool) {
          let index = answers.count
          answers.append([])
          expected.append(nil)
          ids.append(pending.park { allow in
            answers[index].append(allow)
            guard reacting else { return }
            switch reaction {
            case .none: break
            case .resolveAgain: pending.resolve(ids[index], allow: !allow)
            case .cancelAll: cancelAll()
            case .park: park(reacting: false)
            }
          })
        }
        func resolve(_ index: Int, allow: Bool) {
          guard index < ids.count else { return }
          expected[index] = expected[index] ?? allow
          pending.resolve(ids[index], allow: allow)
        }
        func cancelAll() {
          expected = expected.map { $0 ?? false }
          pending.cancelAll()
        }

        for call in sequence {
          switch call {
          case .park: park(reacting: true)
          case .allowFirst: resolve(0, allow: true)
          case .denySecond: resolve(1, allow: false)
          case .cancelAll: cancelAll()
          }
          XCTAssertEqual(answers, expected.map { $0.map { [$0] } ?? [] }, "\(sequence) \(reaction)")
        }
        // Teardown. The handlers it calls can park once more.
        cancelAll()
        cancelAll()
        XCTAssertEqual(answers.map(\.count), ids.map { _ in 1 }, "\(sequence) \(reaction)")
        XCTAssertEqual(pending.count, 0)
      }

      var sequences: [[Call]] = [[]]
      for _ in 1...6 {
        sequences = sequences.flatMap { sequence in Call.allCases.map { sequence + [$0] } }
        for sequence in sequences {
          for reaction in Reaction.allCases { check(sequence, reaction) }
        }
      }
    }

    func test_unresolvedDecisionHasNoAndroidTimeout() {
      let pending = NitroWebViewNavigationDecisions()
      var calls: [Bool] = []
      let id = pending.park { calls.append($0) }
      let waited = expectation(description: "past Android nominal budget")
      DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { waited.fulfill() }
      wait(for: [waited], timeout: 2)
      XCTAssertEqual(pending.count, 1)
      XCTAssertEqual(calls, [])
      pending.resolve(id, allow: true)
      XCTAssertEqual(calls, [true])
      XCTAssertEqual(pending.count, 0)
    }

  }

#endif  // canImport(WebKit)
