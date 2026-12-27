package io.github.l2hyunwoo.nitro.webview

import org.json.JSONArray
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/**
 * message-origins.json lists generated values with the origin that the browser gives them.
 * `originWhitelist.generated.test.ts` checks the file against the WHATWG URL parser.
 */
@RunWith(RobolectricTestRunner::class)
class NitroWebViewMessageOriginsTest {
  private val cases: List<Pair<String, String?>> =
    JSONArray(javaClass.getResource("/message-origins.json")!!.readText()).let { rows ->
      (0 until rows.length()).map { row ->
        rows.getJSONArray(row).let { it.getString(0) to if (it.isNull(1)) null else it.getString(1) }
      }
    }
  private val browserOrigins = cases.mapNotNull { it.second }.filter { it.startsWith("http") }.distinct()

  @Test
  fun `an allowed value never lets another browser origin send messages`() {
    var compared = 0
    for ((value, origin) in cases) {
      val policy = NitroWebViewMessagePolicy.compile(arrayOf(value), true)
      if (policy.error != null) continue
      for (sender in browserOrigins) {
        if (sender == origin) continue
        assertFalse("$value allows $sender, but the browser reads it as $origin", policy.allows(sender))
        compared++
      }
    }
    assertTrue(compared > 1000)
  }

  @Test
  fun `a plain origin allows itself`() {
    for (origin in listOf(
      "https://example.com",
      "https://example.com:8080",
      "http://127.0.0.1",
      "http://[::1]",
      "https://xn--bcher-kva.de",
    )) {
      assertTrue(origin, origin in browserOrigins)
      assertTrue(origin, NitroWebViewMessagePolicy.compile(arrayOf(origin), true).allows(origin))
    }
  }
}
