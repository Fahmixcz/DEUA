package com.example.ui.portal

import android.content.Context
import android.webkit.JsPromptResult
import android.webkit.JsResult
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import java.io.File
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class WebsiteThemeState(
  val isDark: Boolean? = null,
  val backgroundColorArgb: Int? = null,
  val primaryColorArgb: Int? = null,
)

sealed interface WebDialogPrompt {
  data class Alert(
    val message: String,
    val isImportant: Boolean,
    val jsResult: JsResult,
  ) : WebDialogPrompt

  data class Confirm(
    val message: String,
    val jsResult: JsResult,
  ) : WebDialogPrompt

  data class Prompt(
    val message: String,
    val defaultValue: String,
    val jsPromptResult: JsPromptResult,
  ) : WebDialogPrompt
}

data class UpdateProgress(
  val percent: Int? = null, // tidak null = sedang mengunduh
  val apk: File? = null,
  val failed: Boolean = false,
)

data class WebPortalUiState(
  val progress: Int = 0,
  val isLoading: Boolean = true,
  val hasLoadedInitialPage: Boolean = false,
  val canGoBack: Boolean = false,
  val isError: Boolean = false,
  val errorMessage: String? = null,
  val snackbarMessage: String? = null,
  val availableUpdate: AppUpdateInfo? = null,
  val update: UpdateProgress = UpdateProgress(),
  val webDialogPrompt: WebDialogPrompt? = null,
  val websiteTheme: WebsiteThemeState = WebsiteThemeState(),
)

class WebPortalViewModel : ViewModel() {
  private val _uiState = MutableStateFlow(WebPortalUiState())
  val uiState: StateFlow<WebPortalUiState> = _uiState.asStateFlow()

  private var hasCheckedUpdates = false

  fun checkForUpdates(repository: String, currentVersionName: String) {
    if (hasCheckedUpdates) return
    hasCheckedUpdates = true
    viewModelScope.launch {
      val update =
        AppUpdateChecker.checkForLatestRelease(
          repository = repository,
          currentVersionName = currentVersionName,
        )
      if (update != null) {
        _uiState.update { it.copy(availableUpdate = update) }
      }
    }
  }

  private var downloadJob: Job? = null

  fun downloadUpdate(context: Context) {
    val info = _uiState.value.availableUpdate ?: return
    val app = context.applicationContext
    downloadJob?.cancel()
    _uiState.update { it.copy(update = UpdateProgress(percent = 0)) }
    downloadJob =
      viewModelScope.launch {
        val apk =
          AppUpdateChecker.download(app, info) { percent ->
            _uiState.update { it.copy(update = UpdateProgress(percent = percent)) }
          }
        _uiState.update { it.copy(update = UpdateProgress(apk = apk, failed = apk == null)) }
        if (apk != null) AppUpdateChecker.install(app, apk)
      }
  }

  fun dismissUpdatePrompt() {
    downloadJob?.cancel()
    _uiState.update { it.copy(availableUpdate = null, update = UpdateProgress()) }
  }

  fun updateWebsiteTheme(isDark: Boolean, backgroundArgb: Int?, primaryArgb: Int?) {
    _uiState.update { state ->
      state.copy(
        websiteTheme =
          WebsiteThemeState(
            isDark = isDark,
            backgroundColorArgb = backgroundArgb ?: state.websiteTheme.backgroundColorArgb,
            primaryColorArgb = primaryArgb ?: state.websiteTheme.primaryColorArgb,
          )
      )
    }
  }

  fun showWebAlert(message: String, isImportant: Boolean, jsResult: JsResult) {
    dismissPendingDialog()
    _uiState.update {
      it.copy(webDialogPrompt = WebDialogPrompt.Alert(message, isImportant, jsResult))
    }
  }

  fun showWebConfirm(message: String, jsResult: JsResult) {
    dismissPendingDialog()
    _uiState.update {
      it.copy(webDialogPrompt = WebDialogPrompt.Confirm(message, jsResult))
    }
  }

  fun showWebPrompt(message: String, defaultValue: String, jsPromptResult: JsPromptResult) {
    dismissPendingDialog()
    _uiState.update {
      it.copy(webDialogPrompt = WebDialogPrompt.Prompt(message, defaultValue, jsPromptResult))
    }
  }

  fun resolveWebDialog(confirmed: Boolean, inputValue: String? = null) {
    val current = _uiState.value.webDialogPrompt ?: return
    when (current) {
      is WebDialogPrompt.Alert -> current.jsResult.confirm()
      is WebDialogPrompt.Confirm -> {
        if (confirmed) current.jsResult.confirm() else current.jsResult.cancel()
      }
      is WebDialogPrompt.Prompt -> {
        if (confirmed) current.jsPromptResult.confirm(inputValue ?: "")
        else current.jsPromptResult.cancel()
      }
    }
    _uiState.update { it.copy(webDialogPrompt = null) }
  }

  private fun dismissPendingDialog() {
    when (val existing = _uiState.value.webDialogPrompt) {
      is WebDialogPrompt.Alert -> existing.jsResult.cancel()
      is WebDialogPrompt.Confirm -> existing.jsResult.cancel()
      is WebDialogPrompt.Prompt -> existing.jsPromptResult.cancel()
      null -> Unit
    }
  }

  override fun onCleared() {
    dismissPendingDialog()
    _uiState.update { it.copy(webDialogPrompt = null) }
    super.onCleared()
  }

  fun onPageStarted(canGoBack: Boolean) {
    _uiState.update {
      it.copy(
        isLoading = true,
        isError = false,
        errorMessage = null,
        canGoBack = canGoBack,
      )
    }
  }

  fun onProgressChanged(newProgress: Int) {
    val clamped = newProgress.coerceIn(0, 100)
    _uiState.update { state ->
      val initialReady = state.hasLoadedInitialPage || (clamped >= 75 && !state.isError)
      state.copy(
        progress = clamped,
        isLoading = clamped < 100,
        hasLoadedInitialPage = initialReady,
      )
    }
  }

  fun onPageCommitVisible(canGoBack: Boolean) {
    _uiState.update { state ->
      state.copy(
        canGoBack = canGoBack,
        hasLoadedInitialPage =
          if (state.progress >= 60 && !state.isError) true else state.hasLoadedInitialPage,
      )
    }
  }

  fun onPageFinished(canGoBack: Boolean) {
    _uiState.update { state ->
      state.copy(
        progress = 100,
        isLoading = false,
        hasLoadedInitialPage = if (state.isError) state.hasLoadedInitialPage else true,
        canGoBack = canGoBack,
      )
    }
  }

  fun onMainFrameError(description: String?) {
    _uiState.update {
      it.copy(
        isLoading = false,
        isError = true,
        errorMessage = description,
      )
    }
  }

  fun onRetry() {
    _uiState.update {
      it.copy(
        isLoading = true,
        isError = false,
        errorMessage = null,
        progress = 0,
      )
    }
  }

  fun onHistoryUpdated(canGoBack: Boolean) {
    _uiState.update { it.copy(canGoBack = canGoBack) }
  }

  fun showMessage(message: String) {
    _uiState.update { it.copy(snackbarMessage = message) }
  }

  fun clearMessage() {
    _uiState.update { it.copy(snackbarMessage = null) }
  }

  companion object {
    fun parseCssColorArgb(raw: String?): Int? {
      if (raw.isNullOrBlank()) return null
      val trimmed = raw.trim()
      if (trimmed.equals("transparent", ignoreCase = true)) return null
      if (trimmed.startsWith("#")) {
        val hex = trimmed.removePrefix("#")
        val argbHex =
          when (hex.length) {
            3 -> "FF${hex[0]}${hex[0]}${hex[1]}${hex[1]}${hex[2]}${hex[2]}"
            4 -> {
              val a = "${hex[3]}${hex[3]}"
              "$a${hex[0]}${hex[0]}${hex[1]}${hex[1]}${hex[2]}${hex[2]}"
            }
            6 -> "FF$hex"
            8 -> hex
            else -> return null
          }
        val parsedLong = argbHex.toLongOrNull(16) ?: return null
        val argb = parsedLong.toInt()
        val alpha = (argb ushr 24) and 0xFF
        return if (alpha == 0) null else argb
      }
      val rgbMatch =
        Regex("^rgba?\\(\\s*(\\d+)\\s*,\\s*(\\d+)\\s*,\\s*(\\d+)(?:\\s*,\\s*([0-9.]+))?\\s*\\)$")
          .find(trimmed)
      if (rgbMatch != null) {
        val r = rgbMatch.groupValues[1].toIntOrNull()?.coerceIn(0, 255) ?: return null
        val g = rgbMatch.groupValues[2].toIntOrNull()?.coerceIn(0, 255) ?: return null
        val b = rgbMatch.groupValues[3].toIntOrNull()?.coerceIn(0, 255) ?: return null
        val alphaRaw = rgbMatch.groupValues.getOrNull(4)?.takeIf { it.isNotBlank() }?.toFloatOrNull() ?: 1f
        if (alphaRaw <= 0.05f) return null
        val a = (alphaRaw.coerceIn(0f, 1f) * 255f).toInt().coerceIn(1, 255)
        return (a shl 24) or (r shl 16) or (g shl 8) or b
      }
      return null
    }
  }
}
