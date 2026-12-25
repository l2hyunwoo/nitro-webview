import XCTest
@testable import NitroWebViewSource

#if canImport(WebKit)
  import WebKit
#endif

/// Tests for the production helpers behind `clearCache()` and blob downloads.
#if canImport(WebKit)

  final class HybridNitroWebViewImperativeMethodsTests: XCTestCase {

    // MARK: - clearCache record types

    func test_cacheDataTypes_isExactlyDiskAndMemoryCache() {
      let types = NitroWebViewWebsiteData.cacheDataTypes()
      XCTAssertEqual(
        types,
        [WKWebsiteDataTypeDiskCache, WKWebsiteDataTypeMemoryCache],
        "clearCache must scope removeData to exactly the disk + memory cache types."
      )
    }

    func test_cacheDataTypes_excludesCookiesAndLocalStorage() {
      let types = NitroWebViewWebsiteData.cacheDataTypes()
      XCTAssertFalse(
        types.contains(WKWebsiteDataTypeCookies),
        "clearCache MUST NOT remove cookies (that's clearCookies' job)."
      )
      XCTAssertFalse(
        types.contains(WKWebsiteDataTypeLocalStorage),
        "clearCache MUST NOT remove localStorage."
      )
    }

    /// The record types clearCache uses must be a strict subset of the
    /// full removable-types set — proving they are real WebKit identifiers
    /// AND that we are deliberately NOT using `allWebsiteDataTypes()` (which
    /// would wipe cookies/storage too).
    func test_cacheDataTypes_isProperSubsetOfAllWebsiteDataTypes() {
      let types = NitroWebViewWebsiteData.cacheDataTypes()
      let all = WKWebsiteDataStore.allWebsiteDataTypes()
      XCTAssertTrue(
        types.isSubset(of: all),
        "cache types must be valid removable WebKit data-type identifiers."
      )
      XCTAssertTrue(
        types.isStrictSubset(of: all),
        "cache types must be a STRICT subset — clearCache is not clearAllData."
      )
    }

    // MARK: - isBlobDownload

    private func makeResponse(urlString: String) -> URLResponse {
      URLResponse(
        url: URL(string: urlString)!,
        mimeType: "application/octet-stream",
        expectedContentLength: -1,
        textEncodingName: nil
      )
    }

    func test_isBlobDownload_true_forBlobSchemeThatCannotRenderInline() {
      let r = makeResponse(urlString: "blob:https://app.example/abc-123")
      XCTAssertTrue(
        NitroWebViewResponseRules.isBlobDownload(response: r, canShowMIMEType: false),
        "a blob: response WebKit cannot render inline is a download."
      )
    }

    func test_isBlobDownload_false_forBlobSchemeWebKitCanRenderInline() {
      // An inline-renderable blob (e.g. a PNG the page navigated to) should
      // display, not download.
      let r = makeResponse(urlString: "blob:https://app.example/img")
      XCTAssertFalse(
        NitroWebViewResponseRules.isBlobDownload(response: r, canShowMIMEType: true),
        "an inline-renderable blob: must NOT be forced to download."
      )
    }

    func test_isBlobDownload_false_forHttpScheme() {
      let r = makeResponse(urlString: "https://example.test/file.zip")
      XCTAssertFalse(
        NitroWebViewResponseRules.isBlobDownload(response: r, canShowMIMEType: false),
        "http(s) downloads take the shouldTreatAsDownload path, not the blob path."
      )
    }

    func test_isBlobDownload_isCaseInsensitiveOnScheme() {
      let r = makeResponse(urlString: "BLOB:https://app.example/x")
      XCTAssertTrue(
        NitroWebViewResponseRules.isBlobDownload(response: r, canShowMIMEType: false),
        "scheme comparison must be case-insensitive."
      )
    }

    // MARK: - blobDownloadDestination

    func test_blobDownloadDestination_isAFileUrlThatDoesNotYetExist() {
      guard let dest = try? NitroWebViewDownloadFiles.destination(
        suggestedFilename: "report.pdf"
      ) else {
        return XCTFail("destination must not be nil for a well-formed name")
      }
      defer { try? NitroWebViewDownloadFiles.discard(dest) }
      XCTAssertTrue(dest.isFileURL, "destination must be a file:// URL")
      XCTAssertEqual(
        dest.lastPathComponent,
        "report.pdf",
        "destination must end with the suggested filename"
      )
      XCTAssertFalse(
        FileManager.default.fileExists(atPath: dest.path),
        "WKDownload requires the destination file to NOT already exist"
      )
      // The parent dir IS created (WKDownload writes into it).
      XCTAssertTrue(
        FileManager.default.fileExists(
          atPath: dest.deletingLastPathComponent().path
        ),
        "the parent temp directory must exist so WKDownload can write into it"
      )
    }

    func test_blobDownloadDestination_isUniquePerCall() {
      let a = try? NitroWebViewDownloadFiles.destination(suggestedFilename: "f.bin")
      let b = try? NitroWebViewDownloadFiles.destination(suggestedFilename: "f.bin")
      defer {
        if let a { try? NitroWebViewDownloadFiles.discard(a) }
        if let b { try? NitroWebViewDownloadFiles.discard(b) }
      }
      XCTAssertNotNil(a)
      XCTAssertNotNil(b)
      XCTAssertNotEqual(
        a, b,
        "same-name downloads must land in distinct UUID subdirs (no collision)"
      )
    }

    func test_blobDownloadDestination_fallsBackToDownloadForEmptyName() {
      guard let dest = try? NitroWebViewDownloadFiles.destination(
        suggestedFilename: ""
      ) else {
        return XCTFail("destination must not be nil for empty name")
      }
      defer { try? NitroWebViewDownloadFiles.discard(dest) }
      XCTAssertEqual(
        dest.lastPathComponent,
        "download",
        "an empty suggested filename must fall back to 'download'"
      )
    }
  }

#endif  // canImport(WebKit)
