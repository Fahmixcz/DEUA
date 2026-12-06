package com.example

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import com.example.ui.portal.WebPortalConfig
import com.example.ui.portal.WebPortalViewModel
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36])
class ExampleRobolectricTest {

  @Test
  fun `read app name from context`() {
    val context = ApplicationProvider.getApplicationContext<Context>()
    val appName = context.getString(R.string.app_name)
    assertEquals("DEUA", appName)
  }

  @Test
  fun `target url and http links load inside webview`() {
    assertTrue(
      WebPortalConfig.resolveUrlRoute(WebPortalConfig.TARGET_URL)
        is WebPortalConfig.UrlRoute.LoadInWebView
    )
    assertTrue(
      WebPortalConfig.resolveUrlRoute("https://script.googleusercontent.com/macros/echo?user=1")
        is WebPortalConfig.UrlRoute.LoadInWebView
    )
    assertTrue(
      WebPortalConfig.resolveUrlRoute("tel:+628123456789")
        is WebPortalConfig.UrlRoute.OpenExternalApp
    )
  }

  @Test
  fun `normalize mime types resolves extensions and defaults safely`() {
    assertArrayEquals(arrayOf("*/*"), WebPortalConfig.normalizeMimeTypes(null))
    assertArrayEquals(arrayOf("*/*"), WebPortalConfig.normalizeMimeTypes(emptyArray()))
    assertArrayEquals(
      arrayOf("image/*", "application/pdf"),
      WebPortalConfig.normalizeMimeTypes(arrayOf("image/*", ".pdf")),
    )
  }

  @Test
  fun `viewmodel tracks loading error and retry state`() {
    val viewModel = WebPortalViewModel()
    assertTrue(viewModel.uiState.value.isLoading)
    assertFalse(viewModel.uiState.value.hasLoadedInitialPage)

    viewModel.onProgressChanged(100)
    viewModel.onPageFinished(canGoBack = true)
    assertFalse(viewModel.uiState.value.isLoading)
    assertTrue(viewModel.uiState.value.hasLoadedInitialPage)
    assertTrue(viewModel.uiState.value.canGoBack)

    viewModel.onMainFrameError("ERR_INTERNET_DISCONNECTED")
    assertTrue(viewModel.uiState.value.isError)
    assertFalse(viewModel.uiState.value.isLoading)

    viewModel.onRetry()
    assertFalse(viewModel.uiState.value.isError)
    assertTrue(viewModel.uiState.value.isLoading)
  }

  @Test
  fun routingKeepsAppPagesInsideAndSendsHeavyLinksOut() {
    fun target(url: String) = WebPortalConfig.webTarget(WebPortalConfig.unwrapRedirect(url))
    assertEquals(WebPortalConfig.WebTarget.APP, target(WebPortalConfig.TARGET_URL + "?page=menfess"))
    assertEquals(
      WebPortalConfig.WebTarget.POPUP,
      target("https://deua-music.servercupwaiserv.workers.dev/?t=1"),
    )
    assertEquals(WebPortalConfig.WebTarget.EXTERNAL, target("https://drive.google.com/file/d/1/view"))
    assertEquals(WebPortalConfig.WebTarget.EXTERNAL, target("https://www.youtube.com/watch?v=1"))
    assertEquals(
      WebPortalConfig.WebTarget.EXTERNAL,
      target("https://www.google.com/url?q=https%3A%2F%2Fopen.spotify.com%2Ftrack%2F1"),
    )
  }
}
