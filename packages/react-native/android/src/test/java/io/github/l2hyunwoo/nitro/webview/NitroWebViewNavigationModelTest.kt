package io.github.l2hyunwoo.nitro.webview

import org.junit.Assert.assertNull
import org.junit.Test

/** Checks the class against the model in scripts/navigation-model. */
class NitroWebViewNavigationModelTest {
  @Test
  fun `the class follows every path of the model`() {
    val lines = javaClass.getResourceAsStream("/navigation-decisions-paths.txt")!!.bufferedReader().readLines()
    assertNull(NavigationDecisionsReplay.replayAll(lines))
  }

  @Test
  fun `a hook call that throws never opens the navigation`() {
    assertNull(NavigationDecisionsReplay.throwingHook())
  }

  @Test
  fun `an answer while the wait ends is neither lost nor used twice`() {
    assertNull(NavigationDecisionsReplay.race())
  }
}
