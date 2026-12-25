// swift-tools-version:5.9
//
// Swift Package for native (Swift) unit tests of the NitroWebView library.
//
// The library is still shipped to React Native consumers via
// the host packages in `packages/`; this manifest only exists so `swift test` can
// exercise the iOS handlers on the macOS host. Neither `Package.swift` nor
// `iosTests/` ships to npm consumers (see `package.json#files`).
//
// Run tests:
//   swift test
//   ./iosTests/run-tests.sh

import PackageDescription

let package = Package(
  name: "NitroWebViewNative",
  platforms: [
    // macOS host is enough for these unit tests — they run against
    // protocol-seam spies, not a real WKWebView. iOS shipping is handled
    // by the podspec.
    .macOS(.v11),
  ],
  targets: [
    .testTarget(
      name: "NitroWebViewDialogCompletionTests",
      dependencies: ["NitroWebViewSource"],
      path: "iosTests/Tests/NitroWebViewDialogCompletionTests"
    ),
    .target(
      name: "NitroWebViewSource",
      path: "packages/core/ios",
      exclude: [
        // The engine uses Nitro-generated payload types, which only exist
        // inside a host package after `nitrogen` runs.
        "WebViewEngine.swift",
        "NitroWebViewDialogPresenter.swift",
      ],
      sources: [
        "NitroWebViewDialogCompletion.swift",
        "NitroWebViewNavigationDecisions.swift",
        "NitroWebViewMainThread.swift",
        "NitroWebViewSourceHandler.swift",
        "NitroWebViewMessageHandler.swift",
        "NitroWebViewMessagePolicy.swift",
        // Second WKScriptMessageHandler for the SPA history shim. Like the
        // message handler it is Nitro-free (Foundation/WebKit only), so it
        // compiles into this host harness and its stringify seam is tested
        // by NitroWebViewHistoryHandlerTests.
        "NitroWebViewHistoryHandler.swift",
        "NitroWebViewErrorMapper.swift",
        "NitroWebViewEvaluateJavaScriptHandler.swift",
        // Extracted from `HybridNitroWebView` so it can be exercised on
        // the macOS host without linking the Nitro/WKWebView-bound class.
        "NitroWebViewCookieFilter.swift",
        "NitroWebViewSessionSettings.swift",
        // Same rationale as the cookie filter — `HybridNitroWebView`
        // can't be linked into this SwiftPM harness, so the parser lives
        // standalone and is re-exposed on the hybrid class via
        // `parseContentDispositionFilename(_:)`.
        "NitroWebViewContentDispositionParser.swift",
        "NitroWebViewDownloadFiles.swift",
        "NitroWebViewResponseRules.swift",
        "NitroWebViewWebsiteData.swift",
        "NitroWebViewHTTPCookie.swift",
        "NitroWebViewNavigationRequest.swift",
      ]
    ),
    .testTarget(
      name: "NitroWebViewSourceHandlerTests",
      dependencies: ["NitroWebViewSource"],
      path: "iosTests/Tests/NitroWebViewSourceHandlerTests"
    ),
    .testTarget(
      name: "NitroWebViewMessageHandlerTests",
      dependencies: ["NitroWebViewSource"],
      path: "iosTests/Tests/NitroWebViewMessageHandlerTests"
    ),
    .testTarget(
      name: "NitroWebViewErrorMapperTests",
      dependencies: ["NitroWebViewSource"],
      path: "iosTests/Tests/NitroWebViewErrorMapperTests"
    ),
    .testTarget(
      // Exercises the SPA history handler's dispatcher seam: a received
      // nav-type string is forwarded to the NavStateDispatcher, and the
      // body stringify coerces non-String bodies defensively.
      name: "NitroWebViewHistoryHandlerTests",
      dependencies: ["NitroWebViewSource"],
      path: "iosTests/Tests/NitroWebViewHistoryHandlerTests"
    ),
    .testTarget(
      name: "NitroWebViewEvaluateJavaScriptHandlerTests",
      dependencies: ["NitroWebViewSource"],
      path: "iosTests/Tests/NitroWebViewEvaluateJavaScriptHandlerTests"
    ),
    .testTarget(
      // Asserts the file-upload `WKUIDelegate` binding contract on
      // `HybridNitroWebView`. The real class depends on Nitro-generated
      // bridge code only available at CocoaPods install time, so the
      // test uses a `BindingProbe` whose init mirrors the production
      // wiring step-for-step.
      name: "HybridNitroWebViewUIDelegateBindingTests",
      dependencies: ["NitroWebViewSource"],
      path: "iosTests/Tests/HybridNitroWebViewUIDelegateBindingTests"
    ),
    .testTarget(
      // Runtime introspection guard that asserts no
      // `runOpenPanelWith:initiatedByFrame:completionHandler:` (a
      // macOS-only WKUIDelegate selector) is implemented on the
      // production class. Uses a structural replica (`FileUploadProbe`)
      // because the production class cannot be linked into this harness.
      name: "HybridNitroWebViewFileUploadIntrospectionTests",
      dependencies: ["NitroWebViewSource"],
      path: "iosTests/Tests/HybridNitroWebViewFileUploadIntrospectionTests"
    ),
    .testTarget(
      // Exercises the host / path-prefix / secure-flag filter rules in
      // `NitroWebViewCookieFilter` against real `HTTPCookie` instances.
      // Mirrors the call path used by `HybridNitroWebView.getCookies(url:)`.
      name: "HybridNitroWebViewGetCookiesFilterTests",
      dependencies: ["NitroWebViewSource"],
      path: "iosTests/Tests/HybridNitroWebViewGetCookiesFilterTests"
    ),
    .testTarget(
      // Exercises the production SourceHandler header merge, including invalid inputs.
      name: "HybridNitroWebViewHeaderMergeTests",
      dependencies: ["NitroWebViewSource"],
      path: "iosTests/Tests/HybridNitroWebViewHeaderMergeTests"
    ),
    .testTarget(
      // Exercises `NitroWebViewHTTPCookie.make` and stores its result in an
      // isolated `WKHTTPCookieStore`.
      name: "HybridNitroWebViewSetCookieTests",
      dependencies: ["NitroWebViewSource"],
      path: "iosTests/Tests/HybridNitroWebViewSetCookieTests"
    ),
    .testTarget(
      // Exercises `NitroWebViewWebsiteData.clearCookies` on an isolated
      // `WKWebsiteDataStore.nonPersistent()`.
      name: "HybridNitroWebViewClearCookiesTests",
      dependencies: ["NitroWebViewSource"],
      path: "iosTests/Tests/HybridNitroWebViewClearCookiesTests"
    ),
    .testTarget(
      // Exercises the Content-Disposition filename parser in
      // `NitroWebViewContentDispositionParser` (which backs
      // `HybridNitroWebView.parseContentDispositionFilename(_:)`).
      // Covers RFC 5987 encoded, quoted plain, unquoted plain, and the
      // missing-filename case.
      name: "HybridNitroWebViewContentDispositionParserTests",
      dependencies: ["NitroWebViewSource"],
      path: "iosTests/Tests/HybridNitroWebViewContentDispositionParserTests"
    ),
    .testTarget(
      // Exercises production request construction and final header values.
      name: "HybridNitroWebViewApplySourceWireUpTests",
      dependencies: ["NitroWebViewSource"],
      path: "iosTests/Tests/HybridNitroWebViewApplySourceWireUpTests"
    ),
    .testTarget(
      // Exercises `NitroWebViewResponseRules.shouldTreatAsDownload`.
      name: "HybridNitroWebViewAttachmentDetectionTests",
      dependencies: ["NitroWebViewSource"],
      path: "iosTests/Tests/HybridNitroWebViewAttachmentDetectionTests"
    ),
    .testTarget(
      // Exercises the production helpers behind `onShouldStartLoadWithRequest`:
      // `NitroWebViewNavigationRequest` and `NitroWebViewNavigationDecisions`.
      name: "HybridNitroWebViewShouldStartTests",
      dependencies: ["NitroWebViewSource"],
      path: "iosTests/Tests/HybridNitroWebViewShouldStartTests"
    ),
    .testTarget(
      // Exercises `NitroWebViewSourceHandler.cachePolicy(forCacheEnabled:)`.
      name: "HybridNitroWebViewCachePolicyTests",
      dependencies: ["NitroWebViewSource"],
      path: "iosTests/Tests/HybridNitroWebViewCachePolicyTests"
    ),
    .testTarget(
      // Exercises `NitroWebViewResponseRules.httpError`, the mapper behind
      // `onHttpError`.
      name: "HybridNitroWebViewHttpErrorTests",
      dependencies: ["NitroWebViewSource"],
      path: "iosTests/Tests/HybridNitroWebViewHttpErrorTests"
    ),
    .testTarget(
      // Exercises the cache data types, blob-download detection, and the
      // blob temp-file destination.
      name: "HybridNitroWebViewImperativeMethodsTests",
      dependencies: ["NitroWebViewSource"],
      path: "iosTests/Tests/HybridNitroWebViewImperativeMethodsTests"
    ),
    .testTarget(
      name: "NitroWebViewDownloadFilesTests",
      dependencies: ["NitroWebViewSource"],
      path: "iosTests/Tests/NitroWebViewDownloadFilesTests"
    ),
  ]
)
