package io.github.l2hyunwoo.nitro.webview

import android.app.Activity
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.net.Uri
import android.provider.MediaStore
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import androidx.core.content.FileProvider
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.Implementation
import org.robolectric.annotation.Implements
import java.io.File

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], shadows = [NitroWebChromeClientCaptureTest.ShadowFileProvider::class])
class NitroWebChromeClientCaptureTest {
  /** The library manifest and its path XML are not merged into unit tests, so the real provider cannot resolve. */
  @Implements(FileProvider::class)
  class ShadowFileProvider {
    companion object {
      @Implementation
      @JvmStatic
      fun getUriForFile(
        context: Context,
        authority: String,
        file: File,
      ): Uri = Uri.parse("content://$authority${file.absolutePath}")
    }
  }

  private class ImageCaptureParams : WebChromeClient.FileChooserParams() {
    override fun getMode(): Int = MODE_OPEN

    override fun getAcceptTypes(): Array<String> = arrayOf("image/*")

    override fun isCaptureEnabled(): Boolean = true

    override fun getTitle(): CharSequence? = null

    override fun getFilenameHint(): String? = null

    override fun createIntent(): Intent = Intent()
  }

  @Test
  fun `image capture offers a camera that writes to the library provider and returns that file`() {
    val context = RuntimeEnvironment.getApplication()
    val camera = ComponentName("com.example.camera", "com.example.camera.Capture")
    shadowOf(context.packageManager).apply {
      addActivityIfNotPresent(camera)
      addIntentFilterForActivity(
        camera,
        IntentFilter(MediaStore.ACTION_IMAGE_CAPTURE).apply { addCategory(Intent.CATEGORY_DEFAULT) },
      )
    }
    val launched = mutableListOf<Intent>()
    val client =
      NitroWebChromeClient(
        context = context,
        chooserLauncher = { intent, _ -> launched.add(intent) },
      )
    val results = mutableListOf<Array<Uri>?>()

    assertTrue(client.onShowFileChooser(null, ValueCallback { results.add(it) }, ImageCaptureParams()))

    val capture =
      launched
        .single()
        .getParcelableArrayExtra(Intent.EXTRA_INITIAL_INTENTS, Intent::class.java)!!
        .single()
    assertEquals(MediaStore.ACTION_IMAGE_CAPTURE, capture.action)
    assertNotEquals(0, capture.flags and Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
    val output = capture.getParcelableExtra(MediaStore.EXTRA_OUTPUT, Uri::class.java)!!
    assertEquals("${context.packageName}.nitrowebview.fileprovider", output.authority)
    // file_provider_paths.xml only shares this cache directory.
    assertEquals(File(context.cacheDir, "nitro-webview-capture"), File(output.path!!).parentFile)

    assertTrue(client.handleFileChooserResult(NitroWebChromeClient.FILE_CHOOSER_REQUEST_CODE, Activity.RESULT_OK, null))
    assertArrayEquals(arrayOf(output), results.single())
  }
}
