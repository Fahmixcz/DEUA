package com.example.ui.portal

import android.net.Uri
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebView
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.WifiOff
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.example.R

@Composable
fun WebPortalScreen(
  viewModel: WebPortalViewModel = viewModel(),
) {
  val context = LocalContext.current
  val uiState by viewModel.uiState.collectAsStateWithLifecycle()
  val snackbarHostState = remember { SnackbarHostState() }

  var pendingFileCallback by remember { mutableStateOf<ValueCallback<Array<Uri>>?>(null) }
  val activePopupRef = remember { mutableStateOf<WebView?>(null) }

  val singleDocumentLauncher =
    rememberLauncherForActivityResult(
      contract = ActivityResultContracts.OpenDocument(),
      onResult = { uri ->
        val callback = pendingFileCallback
        pendingFileCallback = null
        callback?.onReceiveValue(if (uri != null) arrayOf(uri) else null)
      },
    )

  val multiDocumentLauncher =
    rememberLauncherForActivityResult(
      contract = ActivityResultContracts.OpenMultipleDocuments(),
      onResult = { uris ->
        val callback = pendingFileCallback
        pendingFileCallback = null
        callback?.onReceiveValue(if (uris.isNotEmpty()) uris.toTypedArray() else null)
      },
    )

  val webViewCallbacks =
    remember(context, viewModel) {
      object : WebViewCallbacks {
        override fun onPageStarted(canGoBack: Boolean) {
          viewModel.onPageStarted(canGoBack)
        }

        override fun onProgressChanged(progress: Int) {
          viewModel.onProgressChanged(progress)
        }

        override fun onPageFinished(canGoBack: Boolean) {
          viewModel.onPageFinished(canGoBack)
        }

        override fun onMainFrameError(description: String?) {
          viewModel.onMainFrameError(description)
        }

        override fun onHistoryUpdated(canGoBack: Boolean) {
          viewModel.onHistoryUpdated(canGoBack)
        }

        override fun onFileChooserRequested(
          callback: ValueCallback<Array<Uri>>,
          params: WebChromeClient.FileChooserParams?,
        ): Boolean {
          pendingFileCallback?.onReceiveValue(null)
          pendingFileCallback = callback

          val mimeTypes = WebPortalConfig.normalizeMimeTypes(params?.acceptTypes)
          val allowMultiple = params?.mode == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE

          return runCatching {
              if (allowMultiple) {
                multiDocumentLauncher.launch(mimeTypes)
              } else {
                singleDocumentLauncher.launch(mimeTypes)
              }
              true
            }
            .getOrElse {
              pendingFileCallback = null
              callback.onReceiveValue(null)
              viewModel.showMessage(context.getString(R.string.file_chooser_error))
              false
            }
        }

        override fun onOpenPopupWindow(popupWebView: WebView) {
          val previousPopup = activePopupRef.value
          if (previousPopup != null && previousPopup !== popupWebView) {
            previousPopup.destroy()
          }
          activePopupRef.value = popupWebView
        }

        override fun onClosePopupWindow(popupWebView: WebView) {
          if (activePopupRef.value === popupWebView) {
            activePopupRef.value = null
          }
          popupWebView.destroy()
        }

        override fun onNotifyMessage(message: String) {
          viewModel.showMessage(message)
        }
      }
    }

  val mainWebView =
    remember(context) {
      createConfiguredWebView(context = context, callbacks = webViewCallbacks, isPopup = false).apply {
        loadUrl(WebPortalConfig.TARGET_URL)
      }
    }

  DisposableEffect(mainWebView) {
    onDispose {
      pendingFileCallback?.onReceiveValue(null)
      pendingFileCallback = null
      activePopupRef.value?.destroy()
      activePopupRef.value = null
      mainWebView.destroy()
    }
  }

  LaunchedEffect(uiState.snackbarMessage) {
    val msg = uiState.snackbarMessage ?: return@LaunchedEffect
    snackbarHostState.showSnackbar(msg)
    viewModel.clearMessage()
  }

  BackHandler(enabled = activePopupRef.value != null || uiState.canGoBack) {
    val activePopup = activePopupRef.value
    if (activePopup != null) {
      if (activePopup.canGoBack()) {
        activePopup.goBack()
      } else {
        activePopup.destroy()
        activePopupRef.value = null
      }
    } else if (mainWebView.canGoBack()) {
      mainWebView.goBack()
    }
  }

  Scaffold(
    modifier = Modifier.fillMaxSize(),
    contentWindowInsets = WindowInsets.safeDrawing,
    snackbarHost = { SnackbarHost(hostState = snackbarHostState) },
  ) { innerPadding ->
    Box(
      modifier =
        Modifier.fillMaxSize()
          .padding(innerPadding)
          .imePadding()
          .background(MaterialTheme.colorScheme.surface)
    ) {
      AndroidView(
        factory = { mainWebView },
        modifier = Modifier.fillMaxSize().testTag("portal_webview"),
      )

      if (uiState.hasLoadedInitialPage && uiState.isLoading && !uiState.isError) {
        LinearProgressIndicator(
          progress = { (uiState.progress / 100f).coerceIn(0f, 1f) },
          modifier =
            Modifier.fillMaxWidth()
              .height(3.dp)
              .align(Alignment.TopCenter)
              .testTag("top_progress_indicator"),
          color = MaterialTheme.colorScheme.secondary,
          trackColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.4f),
        )
      }

      AnimatedVisibility(
        visible = !uiState.hasLoadedInitialPage && uiState.isLoading && !uiState.isError,
        enter = fadeIn(),
        exit = fadeOut(),
        modifier = Modifier.fillMaxSize(),
      ) {
        InitialLoadingOverlay(progress = uiState.progress)
      }

      AnimatedVisibility(
        visible = uiState.isError,
        enter = fadeIn(),
        exit = fadeOut(),
        modifier = Modifier.fillMaxSize(),
      ) {
        ConnectionErrorOverlay(
          onRetry = {
            viewModel.onRetry()
            if (mainWebView.url.isNullOrBlank()) {
              mainWebView.loadUrl(WebPortalConfig.TARGET_URL)
            } else {
              mainWebView.reload()
            }
          }
        )
      }

      val activePopup = activePopupRef.value
      if (activePopup != null) {
        InAppPopupWebViewDialog(
          popupWebView = activePopup,
          onDismiss = {
            activePopup.destroy()
            activePopupRef.value = null
          },
        )
      }
    }
  }
}

@Composable
private fun InitialLoadingOverlay(progress: Int) {
  val gradient =
    Brush.verticalGradient(
      colors =
        listOf(
          MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.35f),
          MaterialTheme.colorScheme.surface,
        )
    )

  Box(
    modifier =
      Modifier.fillMaxSize()
        .background(gradient)
        .padding(24.dp)
        .testTag("initial_loading_overlay"),
    contentAlignment = Alignment.Center,
  ) {
    Surface(
      shape = RoundedCornerShape(28.dp),
      tonalElevation = 3.dp,
      color = MaterialTheme.colorScheme.surface,
      modifier = Modifier.widthIn(max = 340.dp),
    ) {
      Column(
        modifier = Modifier.padding(horizontal = 32.dp, vertical = 28.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(16.dp),
      ) {
        Surface(
          shape = RoundedCornerShape(20.dp),
          tonalElevation = 2.dp,
          shadowElevation = 2.dp,
          color = Color.White,
          modifier = Modifier.size(76.dp),
        ) {
          Image(
            painter = painterResource(R.drawable.deua_app_icon),
            contentDescription = stringResource(R.string.app_name),
            contentScale = ContentScale.Fit,
            modifier = Modifier.fillMaxSize().padding(12.dp),
          )
        }

        Text(
          text = stringResource(R.string.app_name),
          style = MaterialTheme.typography.headlineSmall,
          color = MaterialTheme.colorScheme.onSurface,
        )

        CircularProgressIndicator(
          modifier = Modifier.size(36.dp),
          color = MaterialTheme.colorScheme.primary,
          strokeWidth = 3.dp,
        )

        Text(
          text =
            if (progress in 1..99) {
              "${stringResource(R.string.loading_message)} ($progress%)"
            } else {
              stringResource(R.string.loading_message)
            },
          style = MaterialTheme.typography.bodyMedium,
          color = MaterialTheme.colorScheme.onSurfaceVariant,
          textAlign = TextAlign.Center,
        )
      }
    }
  }
}

@Composable
private fun ConnectionErrorOverlay(onRetry: () -> Unit) {
  Box(
    modifier =
      Modifier.fillMaxSize()
        .background(MaterialTheme.colorScheme.surface)
        .padding(24.dp)
        .testTag("connection_error_overlay"),
    contentAlignment = Alignment.Center,
  ) {
    Surface(
      shape = RoundedCornerShape(28.dp),
      tonalElevation = 2.dp,
      color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.55f),
      modifier = Modifier.widthIn(max = 420.dp).fillMaxWidth(),
    ) {
      Column(
        modifier = Modifier.padding(28.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(16.dp),
      ) {
        Box(
          modifier =
            Modifier.size(68.dp)
              .clip(CircleShape)
              .background(MaterialTheme.colorScheme.secondaryContainer),
          contentAlignment = Alignment.Center,
        ) {
          Icon(
            imageVector = Icons.Rounded.WifiOff,
            contentDescription = stringResource(R.string.error_title),
            tint = MaterialTheme.colorScheme.onSecondaryContainer,
            modifier = Modifier.size(34.dp),
          )
        }

        Text(
          text = stringResource(R.string.error_title),
          style = MaterialTheme.typography.headlineSmall,
          color = MaterialTheme.colorScheme.onSurface,
          textAlign = TextAlign.Center,
        )

        Text(
          text = stringResource(R.string.error_description),
          style = MaterialTheme.typography.bodyMedium,
          color = MaterialTheme.colorScheme.onSurfaceVariant,
          textAlign = TextAlign.Center,
        )

        Spacer(modifier = Modifier.height(4.dp))

        Button(
          onClick = onRetry,
          modifier =
            Modifier.fillMaxWidth()
              .minimumInteractiveComponentSize()
              .testTag("retry_button"),
          shape = RoundedCornerShape(16.dp),
        ) {
          Icon(
            imageVector = Icons.Rounded.Refresh,
            contentDescription = null,
            modifier = Modifier.size(18.dp),
          )
          Spacer(modifier = Modifier.size(8.dp))
          Text(
            text = stringResource(R.string.error_retry),
            style = MaterialTheme.typography.labelLarge,
          )
        }
      }
    }
  }
}

@Composable
private fun InAppPopupWebViewDialog(
  popupWebView: WebView,
  onDismiss: () -> Unit,
) {
  Dialog(
    onDismissRequest = onDismiss,
    properties = DialogProperties(usePlatformDefaultWidth = false),
  ) {
    Surface(
      modifier = Modifier.fillMaxSize(),
      color = MaterialTheme.colorScheme.surface,
    ) {
      Column(modifier = Modifier.fillMaxSize()) {
        Row(
          modifier =
            Modifier.fillMaxWidth()
              .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f))
              .padding(horizontal = 8.dp, vertical = 4.dp),
          horizontalArrangement = Arrangement.End,
          verticalAlignment = Alignment.CenterVertically,
        ) {
          IconButton(
            onClick = onDismiss,
            modifier = Modifier.minimumInteractiveComponentSize().testTag("close_popup_button"),
          ) {
            Icon(
              imageVector = Icons.Rounded.Close,
              contentDescription = stringResource(R.string.popup_close),
              tint = MaterialTheme.colorScheme.onSurface,
            )
          }
        }
        AndroidView(
          factory = { popupWebView },
          modifier = Modifier.fillMaxSize().weight(1f).testTag("popup_webview"),
        )
      }
    }
  }
}
