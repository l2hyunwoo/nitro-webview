package com.margelo.nitro.nitrowebview

import android.app.Activity
import android.content.Intent
import androidx.activity.result.ActivityResultLauncher
import androidx.activity.result.contract.ActivityResultContracts
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.callSync
import com.margelo.nitro.renderer.AndroidHost
import com.margelo.nitro.renderer.NativeView
import com.margelo.nitro.renderer.ViewOperations
import com.margelo.nitro.renderer.ViewState
import io.github.l2hyunwoo.nitro.webview.WebViewAdapter
import io.github.l2hyunwoo.nitro.webview.WebViewEngine
import io.github.l2hyunwoo.nitro.webview.WebViewEngineHost
import java.util.concurrent.atomic.AtomicInteger

/** NitroUI adapter: forwards the Nitro view spec to [WebViewEngine]. */
class HybridNitroWebView private constructor(
  private val host: Host,
  override val nativeState: ViewState = ViewState(host.engine.view),
) : WebViewAdapter(),
  NativeView,
  ViewOperations by nativeState {
  companion object : HybridNitroWebViewSpec.Companion {
    override fun constructor(): HybridNitroWebView = HybridNitroWebView(Host())

    private val nextKey = AtomicInteger()
  }

  /**
   * Host services from NitroUI. The Activity is looked up on every call:
   * NitroUI replaces it when it recreates the Activity.
   */
  private class Host : WebViewEngineHost {
    val engine = WebViewEngine(AndroidHost.context, this)
    private val launchers = mutableListOf<ActivityResultLauncher<*>>()

    override fun currentActivity(): Activity? = runCatching { AndroidHost.activity }.getOrNull()

    override fun startActivityForResult(
      intent: Intent,
      requestCode: Int,
    ): Boolean {
      val activity = runCatching { AndroidHost.activity }.getOrNull() ?: return false
      register(activity, ActivityResultContracts.StartActivityForResult()) { result ->
        engine.handleFileChooserActivityResult(requestCode, result.resultCode, result.data)
      }.launch(intent)
      return true
    }

    override fun requestPermissions(
      activity: Activity,
      permissions: Array<String>,
      requestCode: Int,
      onResult: () -> Unit,
    ): Boolean {
      val host = activity as? androidx.activity.ComponentActivity ?: return false
      register(host, ActivityResultContracts.RequestMultiplePermissions()) { onResult() }.launch(permissions)
      return true
    }

    override fun onDestroyed() {
      launchers.forEach { it.unregister() }
      launchers.clear()
    }

    // Registry launchers live outside the Activity lifecycle, so each one is released after its result.
    private fun <I, O> register(
      activity: androidx.activity.ComponentActivity,
      contract: androidx.activity.result.contract.ActivityResultContract<I, O>,
      onResult: (O) -> Unit,
    ): ActivityResultLauncher<I> {
      lateinit var launcher: ActivityResultLauncher<I>
      launcher =
        activity.activityResultRegistry.register("nitrowebview-${nextKey.incrementAndGet()}", contract) { result ->
          launcher.unregister()
          launchers.remove(launcher)
          onResult(result)
        }
      launchers.add(launcher)
      return launcher
    }
  }

  override val engine get() = host.engine

  init {
    nativeState.bind(this)
  }

  override fun afterUpdate() {
    nativeState.afterUpdate()
    engine.afterUpdate()
  }

  // NitroUI has no drop callback for views; the component calls this on unmount.
  override fun dropView() {
    onShouldStartLoadWithRequest = null
    engine.destroy()
  }

  override var onShouldStartLoadWithRequest: Callback<
    (event: ShouldStartLoadRequest, decision: ShouldStartLoadDecision) -> Unit,
  >? = null
    set(value) {
      field = value
      // callSync also runs the microtasks, so a settled Promise answers before it returns.
      engine.onShouldStartLoadWithRequest =
        value?.let { hook ->
          { request, resolve, finish ->
            hook.callSync(request, ShouldStartLoadDecision(Callback.native(resolve)))
            finish()
          }
        }
    }
}
