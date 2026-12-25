package io.github.l2hyunwoo.nitro.webview

import android.app.Activity
import android.content.Intent

/** Host services that [WebViewEngine] needs from the UI framework that shows it. */
interface WebViewEngineHost {
  /**
   * True when JavaScript runs on the main thread and the host calls
   * [WebViewEngine.onShouldStartLoadWithRequest] synchronously. The engine then never waits for it.
   */
  val runsJavaScriptOnMainThread: Boolean get() = false

  /** Returns the Activity that hosts the view now. Do not cache it. */
  fun currentActivity(): Activity?

  /**
   * Starts [intent] for a result. The host must pass the result to
   * [WebViewEngine.handleFileChooserActivityResult]. Returns false when it cannot start.
   */
  fun startActivityForResult(
    intent: Intent,
    requestCode: Int,
  ): Boolean

  /** Requests runtime permissions for camera, microphone and location prompts. */
  fun requestPermissions(
    activity: Activity,
    permissions: Array<String>,
    requestCode: Int,
    onResult: () -> Unit,
  ): Boolean

  /** Called once when the engine destroys its WebView. Release result listeners here. */
  fun onDestroyed()
}
