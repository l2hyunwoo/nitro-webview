internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

/// NitroUI adapter: forwards the Nitro view spec to `WebViewEngine`.
final class HybridNitroWebView: WebViewAdapter, HybridNitroWebViewSpec_protocol {
  typealias AllowedChildrenType = Never

  let layoutNode = LayoutNode()
  var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  var view: UIView { engine.view }

  func afterUpdate() { engine.afterUpdate() }

  // NitroUI has no drop callback for views; the component calls this on unmount.
  func dropView() {
    onShouldStartLoadWithRequest = nil
    engine.drop()
  }
}
