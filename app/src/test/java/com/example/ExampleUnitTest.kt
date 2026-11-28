package com.example

import com.example.ui.portal.WebPortalConfig
import com.example.ui.portal.WebPortalViewModel
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ExampleUnitTest {
  @Test
  fun targetUrlMatchesProvidedAppsScriptExec() {
    assertEquals(
      "https://script.google.com/macros/s/AKfycbycqOT1PR3s36QSPw6upN8OSfbQdrsjqlYKj3z89prwyFNvXap3W65BlnxrrLedSBq6/exec",
      WebPortalConfig.TARGET_URL,
    )
  }

  @Test
  fun viewModelTracksLoadingErrorAndRetryState() {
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
}
