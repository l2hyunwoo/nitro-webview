package com.margelo.nitro.nitrowebview

import android.app.Application
import android.widget.FrameLayout
import androidx.fragment.app.FragmentActivity
import com.margelo.nitro.core.RuntimeResources
import com.margelo.nitro.renderer.AndroidHost
import io.github.l2hyunwoo.nitro.webview.WebViewEngine
import org.junit.After
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = Application::class)
class WebViewRuntimeTest {
  private lateinit var activity: FragmentActivity

  @Before
  fun attach() {
    activity = Robolectric.buildActivity(FragmentActivity::class.java).setup().get()
    activity.setContentView(FrameLayout(activity))
    AndroidHost.attach(activity) {}
    RuntimeResources.setActive(true)
  }

  @After
  fun tearDown() {
    RuntimeResources.close()
    AndroidHost.detach(activity, preserve = false)
  }

  // Exercise the actual host without constructing NitroUI's JNI layout node on the JVM.
  private fun newEngine(): WebViewEngine {
    val host = HybridNitroWebView::class.java.declaredClasses.single { it.simpleName == "Host" }
    val instance = host.getDeclaredConstructor().apply { isAccessible = true }.newInstance()
    return host.getDeclaredField("engine").apply { isAccessible = true }.get(instance) as WebViewEngine
  }

  @Test
  fun runtimeShutdownDestroysMountedViewsEvenWithoutJsUnmount() {
    val mounted = newEngine()
    val dropped = newEngine()
    val first = shadowOf(mounted.view)
    val second = shadowOf(dropped.view)
    dropped.destroy()
    assertTrue(second.wasDestroyCalled())
    RuntimeResources.setActive(false)
    assertFalse(first.wasDestroyCalled())
    RuntimeResources.close()
    assertTrue(first.wasDestroyCalled())
    mounted.destroy()
    RuntimeResources.setActive(true)
    val next = newEngine()
    val fresh = shadowOf(next.view)
    assertFalse(fresh.wasDestroyCalled())
    RuntimeResources.close()
    assertTrue(fresh.wasDestroyCalled())
  }
}
