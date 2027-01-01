package io.github.l2hyunwoo.nitro.webview

import android.webkit.CookieManager
import com.margelo.nitro.nitrowebview.Cookie

/** Cookie methods of [WebViewEngine]. The engine calls them on the main thread, and only before it is destroyed. */
internal class NitroWebViewCookies {
  /**
   * Test seam over the `CookieManager` singleton. Production code uses the
   * default [SystemCookieWriter] which delegates 1:1 to
   * `CookieManager.getInstance()`. Unit tests swap in an in-memory
   * implementation to verify that `setCookie(url, cookie)` assembles the
   * documented Set-Cookie–style string AND forwards it to the writer.
   *
   * The field is `internal` (not `public`) so consumer apps cannot
   * accidentally rebind the cookie store at runtime.
   */
  internal var cookieWriter: CookieWriter = SystemCookieWriter()

  /**
   * Return every cookie the shared `CookieManager` holds for the origin of
   * [url]. Android's document cookie header does not expose `httpOnly`,
   * `secure`, `expires`, `domain`, or `path` — only name/value pairs survive
   * the round-trip — so each returned [Cookie] only carries name and value.
   */
  fun getCookies(
    url: String,
    complete: (Result<Array<Cookie>>) -> Unit,
  ) {
    if (!validCookieUrl(url)) {
      complete(Result.failure(IllegalArgumentException("Cookie URL must be an absolute HTTP(S) URL.")))
      return
    }
    val raw = CookieManager.getInstance().getCookie(url)
    val cookies = parseCookieHeader(raw)
    complete(Result.success(cookies))
  }

  /**
   * Persist a single [cookie] into the shared `CookieManager`. The `url`
   * scopes the cookie and is also used to derive default `domain`/`path`
   * when those fields are omitted from [cookie]. The result is `flush()`-ed
   * before the promise resolves so callers see the cookie immediately on
   * subsequent [getCookies] reads.
   */
  fun setCookie(
    url: String,
    cookie: Cookie,
    complete: (Result<Unit>) -> Unit,
  ) {
    // Delegated through the companion helper so unit tests can pin both
    // the assembled Set-Cookie string AND the underlying `CookieManager`
    // invocation without needing Robolectric. Production code paths use
    // the default writer which delegates 1:1 to
    // `CookieManager.getInstance().setCookie(url, value, callback)` and
    // `flush()`. See [NitroWebViewCookies.Companion.assembleAndWriteCookie].
    if (!validCookieUrl(url)) {
      complete(Result.failure(IllegalArgumentException("Cookie URL must be an absolute HTTP(S) URL.")))
      return
    }
    if (!validCookieFields(cookie)) {
      complete(
        Result.failure(IllegalArgumentException("Cookie name, value, domain, and path cannot contain ';' or control characters.")),
      )
      return
    }
    assembleAndWriteCookie(url, cookie, cookieWriter) { complete(Result.success(Unit)) }
  }

  /**
   * Remove every cookie from the shared `CookieManager`. The promise
   * resolves only after `removeAllCookies` reports completion AND `flush()`
   * has been called, so callers observing the side effect can rely on
   * post-resolve reads being empty.
   *
   * Delegated through the [cookieWriter] seam so unit tests can verify
   * both the `removeAllCookies` invocation AND the `flush()` follow-up
   * without a real `CookieManager` (which is unavailable in plain JVM
   * unit tests). Production code paths use the default writer which
   * delegates 1:1 to `CookieManager.getInstance().removeAllCookies(cb)`
   * and `flush()`. See
   * [NitroWebViewCookies.Companion.clearAllCookies].
   */
  fun clearCookies(complete: (Result<Unit>) -> Unit) {
    clearAllCookies(cookieWriter) { complete(Result.success(Unit)) }
  }

  /**
   * Minimal seam over the parts of `android.webkit.CookieManager` that
   * [NitroWebViewCookies.setCookie] depends on. Lets unit tests pin both
   * the assembled Set-Cookie–style string and the underlying invocation
   * without a real `CookieManager` (which is unavailable in plain JVM
   * unit tests).
   */
  internal interface CookieWriter {
    /**
     * Mirror of `CookieManager.setCookie(url, value, ValueCallback<Boolean>)`.
     * The callback is invoked exactly once with `true` on success.
     */
    fun setCookie(
      url: String,
      value: String,
      callback: (Boolean) -> Unit,
    )

    /**
     * Mirror of
     * `CookieManager.removeAllCookies(ValueCallback<Boolean>)`. The callback
     * is invoked exactly once with `true` when at least one cookie was
     * removed (mirroring `CookieManager`'s real-world contract). Production
     * code calls `flush()` from inside the callback so subsequent
     * `getCookies` reads observe an empty cookie store.
     */
    fun removeAllCookies(callback: (Boolean) -> Unit)

    /**
     * Mirror of `CookieManager.flush()`. Production code calls this after
     * the per-cookie callback fires so the cookie is visible to subsequent
     * `getCookies` reads before the promise resolves.
     */
    fun flush()
  }

  /**
   * Default [CookieWriter] backed by `CookieManager.getInstance()`. Behavior
   * is byte-for-byte equivalent to the inline calls this seam replaced.
   */
  private class SystemCookieWriter : CookieWriter {
    override fun setCookie(
      url: String,
      value: String,
      callback: (Boolean) -> Unit,
    ) {
      CookieManager.getInstance().setCookie(url, value) { ok -> callback(ok) }
    }

    override fun removeAllCookies(callback: (Boolean) -> Unit) {
      CookieManager.getInstance().removeAllCookies { ok -> callback(ok) }
    }

    override fun flush() {
      CookieManager.getInstance().flush()
    }
  }

  companion object {
    /** In a Set-Cookie string, `;` starts another attribute. Control characters other than tab are not valid. */
    internal fun validCookieFields(cookie: Cookie): Boolean =
      listOfNotNull(cookie.name, cookie.value, cookie.domain, cookie.path).none { field ->
        field.any { it == ';' || (it < ' ' && it != '\t') || it == '\u007F' }
      }

    internal fun validCookieUrl(raw: String): Boolean =
      try {
        val uri = java.net.URI(raw)
        (uri.scheme.equals("http", true) || uri.scheme.equals("https", true)) && !uri.host.isNullOrEmpty()
      } catch (_: java.net.URISyntaxException) {
        false
      }

    /**
     * Parse a raw `name=value; name2=value2` cookie header (as returned by
     * `CookieManager.getCookie(url)`) into individual [Cookie] objects.
     * Returns an empty array when [raw] is null/blank.
     */
    @JvmStatic
    internal fun parseCookieHeader(raw: String?): Array<Cookie> {
      if (raw.isNullOrBlank()) return emptyArray()
      val parts = raw.split(';')
      val out = ArrayList<Cookie>(parts.size)
      for (part in parts) {
        val trimmed = part.trim()
        if (trimmed.isEmpty()) continue
        val eq = trimmed.indexOf('=')
        if (eq <= 0) continue
        val name = trimmed.substring(0, eq).trim()
        val value = trimmed.substring(eq + 1).trim()
        if (name.isEmpty()) continue
        out.add(
          Cookie(
            name = name,
            value = value,
            domain = null,
            path = null,
            expires = null,
            secure = null,
            httpOnly = null,
          ),
        )
      }
      return out.toTypedArray()
    }

    /**
     * Pipeline that mirrors the per-instance [setCookie] body 1:1 but
     * uses an injectable [writer] so unit tests can verify both the
     * assembled Set-Cookie string and the underlying invocation without
     * a real `CookieManager`. The flow is:
     *
     *   1. Serialize the [Cookie] into a `Set-Cookie`-style string via
     *      [serializeCookie] (`name=value; Domain=...; Path=...; Max-Age=...;
     *      Secure; HttpOnly`).
     *   2. Call `writer.setCookie(url, value, callback)` exactly once. The
     *      callback bridges back to `CookieManager.setCookie`'s
     *      `ValueCallback<Boolean>` argument.
     *   3. When the callback fires (any outcome), call `writer.flush()`
     *      so subsequent `getCookies` reads observe the write.
     *   4. Invoke [onComplete] so the caller can resolve its promise.
     */
    @JvmStatic
    internal fun assembleAndWriteCookie(
      url: String,
      cookie: Cookie,
      writer: CookieWriter,
      onComplete: () -> Unit,
    ) {
      val serialized = serializeCookie(cookie)
      writer.setCookie(url, serialized) {
        writer.flush()
        onComplete()
      }
    }

    /**
     * Pipeline that mirrors the per-instance [clearCookies] body 1:1 but
     * uses an injectable [writer] so unit tests can verify that
     * `removeAllCookies` is invoked AND its callback drives both `flush()`
     * and the [onComplete] callback — all without a real `CookieManager`.
     * The flow is:
     *
     *   1. Call `writer.removeAllCookies(callback)` exactly once. The
     *      callback bridges back to `CookieManager.removeAllCookies`'s
     *      `ValueCallback<Boolean>` argument.
     *   2. When the callback fires (any outcome), call `writer.flush()`
     *      so subsequent `getCookies` reads observe the empty store
     *      before the caller's promise resolves.
     *   3. Invoke [onComplete] so the caller can resolve its promise.
     *
     * The contract matches `assembleAndWriteCookie`: `flush()` and
     * [onComplete] both run inside the writer's callback, never before,
     * so callers that observe the side effect can rely on post-resolve
     * reads being empty.
     */
    @JvmStatic
    internal fun clearAllCookies(
      writer: CookieWriter,
      onComplete: () -> Unit,
    ) {
      writer.removeAllCookies {
        writer.flush()
        onComplete()
      }
    }

    /**
     * Serialize a [Cookie] into a Set-Cookie–style string suitable for
     * `CookieManager.setCookie(url, value)`. Only the fields the platform
     * accepts in that single-string form are emitted.
     */
    @JvmStatic
    internal fun serializeCookie(cookie: Cookie): String {
      val sb = StringBuilder()
      sb.append(cookie.name).append('=').append(cookie.value)
      cookie.domain?.takeIf { it.isNotEmpty() }?.let { sb.append("; Domain=").append(it) }
      cookie.path?.takeIf { it.isNotEmpty() }?.let { sb.append("; Path=").append(it) }
      cookie.expires?.let {
        // CookieManager understands the `Max-Age` form regardless of locale.
        val now = System.currentTimeMillis()
        val maxAgeSeconds = ((it.toLong() - now) / 1000L).coerceAtLeast(0L)
        sb.append("; Max-Age=").append(maxAgeSeconds)
      }
      if (cookie.secure == true) sb.append("; Secure")
      if (cookie.httpOnly == true) sb.append("; HttpOnly")
      return sb.toString()
    }
  }
}
