import WebKit

enum NitroWebViewWebsiteData {

  /// Excludes cookies and localStorage, which `clearCache()` must keep.
  static func cacheDataTypes() -> Set<String> {
    [WKWebsiteDataTypeDiskCache, WKWebsiteDataTypeMemoryCache]
  }

  static func clearCache(in store: WKWebsiteDataStore, completion: @escaping () -> Void) {
    store.removeData(
      ofTypes: cacheDataTypes(),
      modifiedSince: .distantPast,
      completionHandler: completion
    )
  }

  static func clearCookies(in store: WKWebsiteDataStore, completion: @escaping () -> Void) {
    store.removeData(
      ofTypes: [WKWebsiteDataTypeCookies],
      modifiedSince: .distantPast,
      completionHandler: completion
    )
  }
}
