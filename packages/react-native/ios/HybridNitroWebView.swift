import Foundation
import NitroModules
import UIKit

/// React Native adapter: forwards the Nitro view spec to `WebViewEngine`.
final class HybridNitroWebView: WebViewAdapter, HybridNitroWebViewSpec_protocol {
  var view: UIView { engine.view }

  func afterUpdate() { engine.afterUpdate() }

  func onDropView() {
    onShouldStartLoadWithRequest = nil
    engine.drop()
  }
}
