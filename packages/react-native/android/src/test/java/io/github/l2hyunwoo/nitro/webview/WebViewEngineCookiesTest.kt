package io.github.l2hyunwoo.nitro.webview

import android.app.Activity
import android.content.Intent
import android.os.Looper
import android.webkit.CookieManager
import com.margelo.nitro.nitrowebview.Cookie
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.LooperMode
import kotlin.concurrent.thread

/** Checks results, errors and threads of the cookie methods through the engine. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
@LooperMode(LooperMode.Mode.PAUSED)
class WebViewEngineCookiesTest {
  private object Host : WebViewEngineHost {
    override fun currentActivity(): Activity? = null

    override fun startActivityForResult(
      intent: Intent,
      requestCode: Int,
    ) = false

    override fun requestPermissions(
      activity: Activity,
      permissions: Array<String>,
      requestCode: Int,
      onResult: () -> Unit,
    ) = false

    override fun onDestroyed() = Unit
  }

  /** Records the result and the thread that delivered it. */
  private class Call<T> : (Result<T>) -> Unit {
    val results = mutableListOf<Result<T>>()
    val loopers = mutableListOf<Looper?>()

    override fun invoke(result: Result<T>) {
      results += result
      loopers += Looper.myLooper()
    }

    val error get() = results.single().exceptionOrNull()!!
  }

  private lateinit var engine: WebViewEngine

  @Before
  fun setUp() {
    CookieManager.getInstance().removeAllCookies(null)
    engine = WebViewEngine(RuntimeEnvironment.getApplication(), Host)
    idle()
  }

  @After
  fun tearDown() = engine.destroy()

  private fun idle() = shadowOf(Looper.getMainLooper()).idle()

  private fun stored(): String? = CookieManager.getInstance().getCookie(URL)

  private fun cookie(name: String) =
    Cookie(name = name, value = "1", domain = null, path = null, expires = null, secure = null, httpOnly = null)

  @Test
  fun `invalid cookie fields never reach the shared store`() {
    val set = Call<Unit>()
    engine.setCookie(URL, cookie("session; Path=/"), set)
    idle()
    assertEquals(IllegalArgumentException::class.java, set.error.javaClass)
    assertNull(stored())
  }

  @Test
  fun `cookies are written, read and cleared on the main thread`() {
    val set = Call<Unit>()
    val get = Call<Array<Cookie>>()
    val clear = Call<Unit>()

    thread { engine.setCookie(URL, cookie("a"), set) }.join()
    assertNull(stored())
    assertTrue(set.results.isEmpty())
    idle()
    assertEquals("a=1", stored())
    assertTrue(set.results.single().isSuccess)

    thread { engine.getCookies(URL, get) }.join()
    assertTrue(get.results.isEmpty())
    idle()
    assertEquals(
      listOf(cookie("a")),
      get.results
        .single()
        .getOrThrow()
        .toList(),
    )

    thread { engine.clearCookies(clear) }.join()
    assertEquals("a=1", stored())
    assertTrue(clear.results.isEmpty())
    idle()
    assertTrue(stored().isNullOrEmpty())
    assertTrue(clear.results.single().isSuccess)

    for (looper in set.loopers + get.loopers + clear.loopers) assertSame(Looper.getMainLooper(), looper)
  }

  @Test
  fun `invalid URLs are rejected on the main thread`() {
    val set = Call<Unit>()
    val get = Call<Array<Cookie>>()

    engine.setCookie("fixture.test", cookie("a"), set)
    engine.getCookies("file:///fixture", get)
    assertTrue(set.results.isEmpty() && get.results.isEmpty())
    idle()

    for (error in listOf(set.error, get.error)) {
      assertEquals(IllegalArgumentException::class.java, error.javaClass)
      assertEquals("Cookie URL must be an absolute HTTP(S) URL.", error.message)
    }
  }

  @Test
  fun `a destroyed engine rejects at once and does not touch the store`() {
    CookieManager.getInstance().setCookie(URL, "kept=1")
    engine.destroy()
    val set = Call<Unit>()
    val get = Call<Array<Cookie>>()
    val clear = Call<Unit>()

    // The state error wins over the URL error.
    engine.setCookie("fixture.test", cookie("a"), set)
    engine.getCookies("fixture.test", get)
    engine.clearCookies(clear)

    for (error in listOf(set.error, get.error, clear.error)) assertDestroyed(error)
    idle()
    assertEquals("kept=1", stored())
  }

  @Test
  fun `calls queued before destroy are rejected and do not touch the store`() {
    CookieManager.getInstance().setCookie(URL, "kept=1")
    val set = Call<Unit>()
    val get = Call<Array<Cookie>>()
    val clear = Call<Unit>()

    engine.setCookie(URL, cookie("a"), set)
    engine.getCookies(URL, get)
    engine.clearCookies(clear)
    engine.destroy()
    idle()

    for (error in listOf(set.error, get.error, clear.error)) assertDestroyed(error)
    assertEquals("kept=1", stored())
  }

  private fun assertDestroyed(error: Throwable) {
    assertEquals(IllegalStateException::class.java, error.javaClass)
    assertEquals("NitroWebViewState: This WebView is destroyed. Remount it with a new React key.", error.message)
  }

  private companion object {
    const val URL = "https://fixture.test"
  }
}
