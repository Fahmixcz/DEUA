package com.example.ui.portal

import androidx.lifecycle.ViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update

data class WebPortalUiState(
  val progress: Int = 0,
  val isLoading: Boolean = true,
  val hasLoadedInitialPage: Boolean = false,
  val canGoBack: Boolean = false,
  val isError: Boolean = false,
  val errorMessage: String? = null,
  val snackbarMessage: String? = null,
)

class WebPortalViewModel : ViewModel() {
  private val _uiState = MutableStateFlow(WebPortalUiState())
  val uiState: StateFlow<WebPortalUiState> = _uiState.asStateFlow()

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
      val initialReady = state.hasLoadedInitialPage || (clamped >= 90 && !state.isError)
      state.copy(
        progress = clamped,
        isLoading = clamped < 100,
        hasLoadedInitialPage = initialReady,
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
}
