package io.github.l2hyunwoo.nitro.webview

import android.app.Activity
import android.content.Intent
import android.webkit.WebView
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.ReactContext
import com.facebook.react.modules.core.PermissionAwareActivity
import com.facebook.react.modules.core.PermissionListener
import com.facebook.react.uimanager.ThemedReactContext
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callAsync
import com.margelo.nitro.nitrowebview.HybridNitroWebViewSpec
import com.margelo.nitro.nitrowebview.ShouldStartLoadDecision
import com.margelo.nitro.nitrowebview.ShouldStartLoadRequest

/** React Native adapter: forwards the Nitro view spec to [WebViewEngine]. */
class HybridNitroWebView(
  context: ThemedReactContext,
) : WebViewAdapter() {
  companion object : HybridNitroWebViewSpec.Companion

  // Activity events are dispatched against the real ReactApplicationContext,
  // never the ThemedReactContext that wraps it for the view tree. In
  // bridgeless / new-arch mode only that context owns the listener set that
  // fires from `onActivityResult`.
  private val reactContext: ReactContext = context.reactApplicationContext

  private val activityEventListener: ActivityEventListener =
    object : ActivityEventListener {
      override fun onActivityResult(
        activity: Activity,
        requestCode: Int,
        resultCode: Int,
        data: Intent?,
      ) {
        engine.handleFileChooserActivityResult(requestCode, resultCode, data)
      }

      override fun onNewIntent(intent: Intent) {
        // File chooser results never arrive via a new Intent.
      }
    }

  override val engine =
    WebViewEngine(
      context,
      object : WebViewEngineHost {
        override fun currentActivity(): Activity? = context.currentActivity

        override fun startActivityForResult(
          intent: Intent,
          requestCode: Int,
        ): Boolean {
          reactContext.startActivityForResult(intent, requestCode, null)
          return true
        }

        override fun requestPermissions(
          activity: Activity,
          permissions: Array<String>,
          requestCode: Int,
          onResult: () -> Unit,
        ): Boolean {
          val host = activity as? PermissionAwareActivity ?: return false
          host.requestPermissions(
            permissions,
            requestCode,
            PermissionListener { code, _, _ ->
              if (code == requestCode) onResult()
              code == requestCode
            },
          )
          return true
        }

        override fun onDestroyed() {
          reactContext.removeActivityEventListener(activityEventListener)
        }
      },
    )

  init {
    reactContext.addActivityEventListener(activityEventListener)
  }

  override val view: WebView get() = engine.view

  override fun afterUpdate() {
    super.afterUpdate()
    engine.afterUpdate()
  }

  override fun onDropView() {
    onShouldStartLoadWithRequest = null
    engine.destroy()
  }

  override var onShouldStartLoadWithRequest: Callback<
    (event: ShouldStartLoadRequest, decision: ShouldStartLoadDecision) -> Unit,
  >? = null
    set(value) {
      field = value
      engine.onShouldStartLoadWithRequest =
        value?.let { hook ->
          { request, resolve, finish ->
            hook
              .callAsync(request, ShouldStartLoadDecision(Callback.native(resolve)))
              // The JavaScript queue runs this after the microtasks of the hook, so a settled Promise answers first.
              .then { reactContext.runOnJSQueueThread { finish() } }
              .catch { resolve(false) }
          }
        }
    }
}
