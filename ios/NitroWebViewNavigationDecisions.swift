import Foundation

/// Main-thread-owned WebKit decisions. Unresolved decisions have no timeout.
final class NitroWebViewNavigationDecisions {
  private var handlers: [UUID: (Bool) -> Void] = [:]

  var count: Int { handlers.count }

  func park(_ handler: @escaping (Bool) -> Void) -> UUID {
    precondition(Thread.isMainThread)
    let id = UUID()
    handlers[id] = handler
    return id
  }

  func resolve(_ id: UUID, allow: Bool) {
    guard Thread.isMainThread else {
      DispatchQueue.main.async { [weak self] in
        self?.resolve(id, allow: allow)
      }
      return
    }
    // Remove first: calling WebKit can synchronously reenter this manager.
    let handler = handlers.removeValue(forKey: id)
    handler?(allow)
  }

  func cancelAll() {
    precondition(Thread.isMainThread)
    let pending = handlers
    handlers.removeAll()
    for handler in pending.values { handler(false) }
  }
}

/// Lets a new window open in place only while it is the newest navigation. Use it on the main thread.
///
/// WebKit drops the old answer when a newer navigation replaces a link. A new window is a separate
/// load that starts after the answer, so WebKit cannot do that for it.
final class NitroWebViewWindowRequests {
  private var newest = 0
  private var allowedURL: URL?

  /// A window asks to open. It replaces an older one that has no answer yet.
  func begin() -> Int {
    supersede()
    return newest
  }

  /// The page started or committed another navigation.
  func supersede() {
    newest += 1
  }

  /// The app navigates, or the page is gone.
  func cancel() {
    supersede()
    allowedURL = nil
  }

  /// Returns whether the allowed window can load now. Its request then passes without asking again.
  func allow(_ window: Int, url: URL?, notify: (() -> Void)? = nil) -> Bool {
    guard window == newest else { return false }
    if let notify {
      allowedURL = nil
      notify()
      return false
    }
    allowedURL = url
    return true
  }

  /// Call for every main-frame request. Only the next one can match, so redirects and later loads ask the hook.
  /// A POST to the same URL is another request.
  func takeAllowed(_ request: URLRequest) -> Bool {
    defer { allowedURL = nil }
    return request.httpMethod == "GET" && request.url != nil && request.url == allowedURL
  }
}
