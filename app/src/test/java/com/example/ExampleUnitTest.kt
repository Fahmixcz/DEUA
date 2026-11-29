package com.example

import com.example.ui.portal.AppUpdateChecker
import com.example.ui.portal.NotificationHelper
import com.example.ui.portal.WebPortalConfig
import com.example.ui.portal.WebPortalViewModel
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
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

  @Test
  fun updateVersionComparisonHandlesGitHubReleaseTags() {
    assertTrue(AppUpdateChecker.isNewerVersion("v1.0.5", "1.0.2"))
    assertTrue(AppUpdateChecker.isNewerVersion("v1.0.10", "1.0.2"))
    assertTrue(AppUpdateChecker.isNewerVersion("1.1.0", "1.0.9"))
    assertFalse(AppUpdateChecker.isNewerVersion("v1.0.2", "1.0.2"))
    assertFalse(AppUpdateChecker.isNewerVersion("v1.0.1", "1.0.2"))
    assertFalse(AppUpdateChecker.isNewerVersion("", "1.0.2"))
  }

  @Test
  fun importantMessageDetectionMatchesUrgentKeywords() {
    assertTrue(NotificationHelper.isImportantMessage("Pengumuman", "Penting: kumpul hari ini"))
    assertTrue(NotificationHelper.isImportantMessage("URGENT", "Segera cek tugas"))
    assertFalse(NotificationHelper.isImportantMessage("Info Kelas", "Jadwal piket mingguan"))
  }

  @Test
  fun parseCssColorArgbParsesHexAndRgbVariants() {
    assertEquals(0xFF0F172A.toInt(), WebPortalViewModel.parseCssColorArgb("#0f172a"))
    assertEquals(0xFFFFFFFF.toInt(), WebPortalViewModel.parseCssColorArgb("#fff"))
    assertEquals(0xFF0F172A.toInt(), WebPortalViewModel.parseCssColorArgb("rgb(15, 23, 42)"))
    assertEquals(0xFF38BDF8.toInt(), WebPortalViewModel.parseCssColorArgb("rgba(56, 189, 248, 1)"))
    assertNull(WebPortalViewModel.parseCssColorArgb("rgba(0, 0, 0, 0)"))
    assertNull(WebPortalViewModel.parseCssColorArgb("transparent"))
    assertNull(WebPortalViewModel.parseCssColorArgb("not-a-color"))
  }

  @Test
  fun viewModelUpdatesWebsiteThemeAndPreservesPreviousColorsWhenNull() {
    val viewModel = WebPortalViewModel()
    assertNull(viewModel.uiState.value.websiteTheme.isDark)

    viewModel.updateWebsiteTheme(
      isDark = true,
      backgroundArgb = 0xFF0F172A.toInt(),
      primaryArgb = 0xFF38BDF8.toInt(),
    )
    assertEquals(true, viewModel.uiState.value.websiteTheme.isDark)
    assertEquals(0xFF0F172A.toInt(), viewModel.uiState.value.websiteTheme.backgroundColorArgb)
    assertEquals(0xFF38BDF8.toInt(), viewModel.uiState.value.websiteTheme.primaryColorArgb)

    viewModel.updateWebsiteTheme(isDark = false, backgroundArgb = null, primaryArgb = null)
    assertEquals(false, viewModel.uiState.value.websiteTheme.isDark)
    assertEquals(0xFF0F172A.toInt(), viewModel.uiState.value.websiteTheme.backgroundColorArgb)
    assertEquals(0xFF38BDF8.toInt(), viewModel.uiState.value.websiteTheme.primaryColorArgb)
  }
}
