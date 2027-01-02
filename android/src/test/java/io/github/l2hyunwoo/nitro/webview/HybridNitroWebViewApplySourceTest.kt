package io.github.l2hyunwoo.nitro.webview

import com.margelo.nitro.nitrowebview.UriSource
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * JUnit tests for the two companion-object helpers extracted from
 * [WebViewEngine] to make the URI-source apply path and the download
 * file-name derivation testable without a real `android.webkit.WebView`:
 *
 *   - [WebViewEngine.applyUriSource] — merges default + per-request
 *     headers and forwards them to [WebViewEngine.UrlLoader].
 *   - [WebViewEngine.deriveDownloadFileName] — URL-decodes the
 *     Content-Disposition header, delegates to `DownloadUtils.guessFileName`
 *     as primary, and falls back to `URLUtil.guessFileName` on any exception.
 *
 * `android.webkit.WebView` is unavailable in plain JVM unit tests, so the
 * tests use a fake [WebViewEngine.UrlLoader] that records the last
 * invocation and inject lambda seams into [WebViewEngine.deriveDownloadFileName]
 * to control both branches without static mocking.
 */
class HybridNitroWebViewApplySourceTest {
  // region: applyUriSource

  /**
   * Fake [WebViewEngine.UrlLoader] that records the most-recent
   * `loadUrl` call so tests can assert on both the URL and the header map.
   */
  private class RecordingUrlLoader : WebViewEngine.UrlLoader {
    data class Call(
      val url: String,
      val headers: Map<String, String>,
    )

    var postedBody: ByteArray? = null

    override fun postUrl(
      url: String,
      body: ByteArray,
    ) {
      postedBody = body
    }

    var lastCall: Call? = null
      private set

    override fun loadUrl(
      url: String,
      additionalHttpHeaders: Map<String, String>,
    ) {
      lastCall = Call(url, additionalHttpHeaders)
    }
  }

  @Test
  fun `applyUriSource_rejectsJavaScriptUrls`() {
    val urls =
      listOf(
        "javascript:alert(1)",
        "JaVaScRiPt:alert(1)",
        " javascript:alert(1)",
        "\u0001\u001f javascript:alert(1)",
        "java\tscript:alert(1)",
        "java\r\nscript:alert(1)",
        "javascript://x%0aalert(1)",
      )
    for (url in urls) {
      val loader = RecordingUrlLoader()
      val error =
        runCatching {
          WebViewEngine.applyUriSource(UriSource(uri = url, method = null, body = null, headers = null), null, loader)
        }.exceptionOrNull()
      assertTrue("$url: $error", error is IllegalArgumentException)
      assertNull(url, loader.lastCall)
    }
    val others = listOf("https://example.com/?next=javascript:alert(1)", "about:blank", "data:text/html,javascript:", "myapp://javascript:")
    for (url in others) {
      assertFalse(url, NitroWebViewSourceHandler.isJavaScriptUrl(url))
    }
  }

  @Test
  fun `applyUriSource_callsLoadUrlWithMergedHeaders`() {
    val loader = RecordingUrlLoader()
    val uriSource =
      UriSource(
        method = null,
        body = null,
        uri = "https://example.com",
        headers = mapOf("X-Per-Request" to "from-source"),
      )
    val defaults = mapOf("X-App" to "nitro", "X-Per-Request" to "default-value")

    WebViewEngine.applyUriSource(uriSource, defaults, loader)

    val call = loader.lastCall
    assertEquals(
      "loadUrl must be called exactly once with the source URI",
      "https://example.com",
      call?.url,
    )
    // Non-conflicting default survives.
    assertEquals(
      "non-conflicting default header must appear in the merged map",
      "nitro",
      call?.headers?.get("X-App"),
    )
    // Per-request wins on conflict.
    assertEquals(
      "per-request header must override default on key conflict",
      "from-source",
      call?.headers?.get("X-Per-Request"),
    )
    assertEquals(
      "merged map must contain exactly two entries",
      2,
      call?.headers?.size,
    )
  }

  @Test
  fun `applyUriSource_perRequestHeadersOverrideDefaults`() {
    val loader = RecordingUrlLoader()
    val uriSource =
      UriSource(
        method = null,
        body = null,
        uri = "https://api.example.com/data",
        headers = mapOf("Authorization" to "Bearer per-request"),
      )
    val defaults = mapOf("Authorization" to "Bearer default")

    WebViewEngine.applyUriSource(uriSource, defaults, loader)

    val headers = loader.lastCall?.headers
    assertEquals(
      "per-request Authorization must override the default",
      "Bearer per-request",
      headers?.get("Authorization"),
    )
    assertEquals(
      "a single conflicting key must yield exactly one entry",
      1,
      headers?.size,
    )
  }

  @Test
  fun `applyUriSource_emptyHeaders_stillInvokesLoadUrl_withEmptyMap`() {
    val loader = RecordingUrlLoader()
    val uriSource =
      UriSource(
        method = null,
        body = null,
        uri = "https://example.com/empty",
        headers = null,
      )

    WebViewEngine.applyUriSource(uriSource, null, loader)

    val call = loader.lastCall
    assertEquals(
      "loadUrl must still be invoked even when both header maps are null",
      "https://example.com/empty",
      call?.url,
    )
    assertEquals(
      "the merged header map must be empty when both inputs are null",
      0,
      call?.headers?.size,
    )
  }

  @Test
  fun `applyUriSource_forwardsExactUri_unmodified`() {
    val loader = RecordingUrlLoader()
    val uri = "https://subdomain.example.com/path?query=1&foo=bar#anchor"
    val uriSource = UriSource(uri = uri, headers = null, method = null, body = null)

    WebViewEngine.applyUriSource(uriSource, null, loader)

    assertEquals(
      "the URI must be forwarded to loadUrl exactly as supplied, without modification",
      uri,
      loader.lastCall?.url,
    )
  }

  @Test
  fun `post forwards UTF8 body without loadUrl`() {
    val loader = RecordingUrlLoader()
    val source =
      UriSource(
        "https://example.com",
        null,
        com.margelo.nitro.nitrowebview.WebViewSourceMethod.POST,
        "name=한글",
      )
    WebViewEngine.applyUriSource(source, null, loader)
    assertNull(loader.lastCall)
    assertEquals("name=한글", loader.postedBody?.toString(Charsets.UTF_8))
  }

  @Test(expected = IllegalArgumentException::class)
  fun `post rejects default headers`() {
    val source =
      UriSource(
        "https://example.com",
        null,
        com.margelo.nitro.nitrowebview.WebViewSourceMethod.POST,
        null,
      )
    WebViewEngine.applyUriSource(source, mapOf("X-App" to "test"), RecordingUrlLoader())
  }

  @Test
  fun `case insensitive header override reaches the loader once`() {
    val loader = RecordingUrlLoader()
    val source = UriSource("https://example.com", mapOf("authorization" to "request"), null, null)
    WebViewEngine.applyUriSource(source, mapOf("Authorization" to "default"), loader)
    assertEquals(mapOf("authorization" to "request"), loader.lastCall?.headers)
  }

  @Test
  fun `duplicates in either input prevent all requests`() {
    val duplicates = mapOf("Authorization" to "one", "authorization" to "two")
    for ((defaults, headers) in listOf(duplicates to null, null to duplicates)) {
      val loader = RecordingUrlLoader()
      val source = UriSource("https://example.com", headers, null, null)
      org.junit.Assert.assertThrows(IllegalArgumentException::class.java) {
        WebViewEngine.applyUriSource(source, defaults, loader)
      }
      assertNull(loader.lastCall)
      assertNull(loader.postedBody)
    }
  }

  // region: deriveDownloadFileName

  @Test
  fun `deriveDownloadFileName_happyPath_callsDownloadUtilsGuessFileName_withDecodedDisposition`() {
    // Records the decoded Content-Disposition string that primary receives.
    var primaryReceivedCd: String? = "NOT_SET"
    var primaryReceivedUrl: String? = null

    val result =
      WebViewEngine.deriveDownloadFileName(
        url = "https://example.com/file",
        contentDisposition = "attachment%3B%20filename%3Dreport.pdf",
        mimetype = "application/pdf",
        decoder = { input, _ ->
          // Simulate URLDecoder.decode succeeding.
          "attachment; filename=report.pdf"
        },
        primary = { cd, _, u, _ ->
          primaryReceivedCd = cd
          primaryReceivedUrl = u
          "report.pdf"
        },
        fallback = { _, _, _ ->
          "fallback.pdf"
        },
      )

    assertEquals(
      "happy-path result must come from the primary (DownloadUtils) branch",
      "report.pdf",
      result,
    )
    assertEquals(
      "primary must receive the decoded Content-Disposition string",
      "attachment; filename=report.pdf",
      primaryReceivedCd,
    )
    assertEquals(
      "primary must receive the original URL unmodified",
      "https://example.com/file",
      primaryReceivedUrl,
    )
  }

  @Test
  fun `deriveDownloadFileName_whenDecoderThrows_fallsBackToUrlUtilGuessFileName`() {
    var fallbackReceivedUrl: String? = null
    var fallbackReceivedCd: String? = "NOT_SET"

    val result =
      WebViewEngine.deriveDownloadFileName(
        url = "https://example.com/download",
        contentDisposition = "malformed%XX",
        mimetype = "application/octet-stream",
        decoder = { _, _ ->
          throw IllegalArgumentException("simulated URLDecoder failure")
        },
        primary = { _, _, _, _ ->
          "should-not-be-called.bin"
        },
        fallback = { u, cd, _ ->
          fallbackReceivedUrl = u
          fallbackReceivedCd = cd
          "fallback-result.bin"
        },
      )

    assertEquals(
      "when the decoder throws the fallback branch must supply the file name",
      "fallback-result.bin",
      result,
    )
    assertEquals(
      "fallback must receive the original (un-decoded) URL",
      "https://example.com/download",
      fallbackReceivedUrl,
    )
    assertEquals(
      "fallback must receive the raw (un-decoded) Content-Disposition string",
      "malformed%XX",
      fallbackReceivedCd,
    )
  }

  @Test
  fun `deriveDownloadFileName_nullContentDisposition_passesNullToPrimary_andDoesNotInvokeDecoder`() {
    var decoderInvoked = false
    var primaryReceivedCd: String? = "SENTINEL"

    val result =
      WebViewEngine.deriveDownloadFileName(
        url = "https://example.com/nocd",
        contentDisposition = null,
        mimetype = null,
        decoder = { _, _ ->
          decoderInvoked = true
          "should-not-be-called"
        },
        primary = { cd, _, _, _ ->
          primaryReceivedCd = cd
          "primary-result.bin"
        },
        fallback = { _, _, _ ->
          "fallback.bin"
        },
      )

    assertEquals(
      "null Content-Disposition must not invoke the decoder",
      false,
      decoderInvoked,
    )
    assertNull(
      "primary must receive null when Content-Disposition is null",
      primaryReceivedCd,
    )
    assertEquals(
      "result must come from the primary branch",
      "primary-result.bin",
      result,
    )
  }

  @Test
  fun `deriveDownloadFileName_whenPrimaryThrows_fallsBackToUrlUtilGuessFileName`() {
    var fallbackInvoked = false

    val result =
      WebViewEngine.deriveDownloadFileName(
        url = "https://example.com/file2",
        contentDisposition = "attachment; filename=doc.pdf",
        mimetype = "application/pdf",
        decoder = { input, _ -> input },
        primary = { _, _, _, _ ->
          throw RuntimeException("simulated DownloadUtils failure")
        },
        fallback = { _, _, _ ->
          fallbackInvoked = true
          "fallback-doc.pdf"
        },
      )

    assertEquals(
      "when primary throws the fallback branch must supply the file name",
      "fallback-doc.pdf",
      result,
    )
    assertEquals(
      "fallback must be invoked when primary throws",
      true,
      fallbackInvoked,
    )
  }
}
