package com.example.ui.portal

import android.Manifest
import android.content.Intent
import android.graphics.Color as AndroidColor
import android.net.Uri
import android.os.Build
import android.util.Base64
import android.view.View
import android.view.ViewGroup
import android.webkit.JsPromptResult
import android.webkit.JsResult
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebView
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleOut
import androidx.compose.foundation.background
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.example.BuildConfig
import com.example.R
import com.example.ui.theme.PortalWebTheme

private data class PendingDataUrlSave(
  val dataUrl: String,
  val fileName: String,
)

@Composable
fun WebPortalScreen(
  viewModel: WebPortalViewModel = viewModel(),
) {
  val uiState by viewModel.uiState.collectAsStateWithLifecycle()
  val systemDark = isSystemInDarkTheme()
  val effectiveDark = uiState.websiteTheme.isDark ?: systemDark
  val websiteBgColor = uiState.websiteTheme.backgroundColorArgb?.let { Color(it) }
  val websitePrimaryColor = uiState.websiteTheme.primaryColorArgb?.let { Color(it) }

  PortalWebTheme(
    darkTheme = effectiveDark,
    websiteBackground = websiteBgColor,
    websitePrimary = websitePrimaryColor,
  ) {
    WebPortalScreenContent(
      uiState = uiState,
      effectiveDark = effectiveDark,
      viewModel = viewModel,
    )
  }
}

@Composable
private fun WebPortalScreenContent(
  uiState: WebPortalUiState,
  effectiveDark: Boolean,
  viewModel: WebPortalViewModel,
) {
  val context = LocalContext.current
  val lifecycleOwner = LocalLifecycleOwner.current
  val snackbarHostState = remember { SnackbarHostState() }

  var pendingFileCallback by remember { mutableStateOf<ValueCallback<Array<Uri>>?>(null) }
  var pendingDataUrlSave by remember { mutableStateOf<PendingDataUrlSave?>(null) }
  var customViewEntry by
    remember { mutableStateOf<Pair<View, WebChromeClient.CustomViewCallback>?>(null) }
  val activePopupRef = remember { mutableStateOf<WebView?>(null) }
  // Naik 1 setiap kali proses render WebView mati, supaya WebView baru dibuat dan halaman dimuat ulang.
  var webViewGeneration by remember { mutableStateOf(0) }

  val notificationPermissionLauncher =
    rememberLauncherForActivityResult(
      contract = ActivityResultContracts.RequestPermission(),
      onResult = { /* Permission outcome handled gracefully; notifications check permission at dispatch time */ },
    )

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

  val createDocumentLauncher =
    rememberLauncherForActivityResult(
      contract = ActivityResultContracts.CreateDocument("*/*"),
      onResult = { targetUri ->
        val pending = pendingDataUrlSave
        pendingDataUrlSave = null
        if (targetUri != null && pending != null) {
          val saved = writeDataUrlToUri(context, pending.dataUrl, targetUri)
          viewModel.showMessage(
            context.getString(
              if (saved) R.string.save_file_success else R.string.save_file_failed
            )
          )
        }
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

        override fun onPageCommitVisible(canGoBack: Boolean) {
          viewModel.onPageCommitVisible(canGoBack)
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

        override fun onThemeSynced(isDark: Boolean, backgroundArgb: Int?, primaryArgb: Int?) {
          viewModel.updateWebsiteTheme(isDark, backgroundArgb, primaryArgb)
        }

        override fun onWebAlert(message: String, isImportant: Boolean, jsResult: JsResult) {
          viewModel.showWebAlert(message, isImportant, jsResult)
        }

        override fun onWebConfirm(message: String, jsResult: JsResult) {
          viewModel.showWebConfirm(message, jsResult)
        }

        override fun onWebPrompt(
          message: String,
          defaultValue: String,
          jsPromptResult: JsPromptResult,
        ) {
          viewModel.showWebPrompt(message, defaultValue, jsPromptResult)
        }

        override fun onWebNotify(title: String, body: String, important: Boolean) {
          val banner = if (body.isNotEmpty()) "$title: $body" else title
          if (important) {
            viewModel.showMessage(banner)
          }
        }

        override fun onSaveDataUrlRequested(dataUrl: String, fileName: String, mimeType: String) {
          pendingDataUrlSave = PendingDataUrlSave(dataUrl = dataUrl, fileName = fileName)
          runCatching { createDocumentLauncher.launch(fileName) }
            .onFailure {
              pendingDataUrlSave = null
              viewModel.showMessage(context.getString(R.string.save_file_failed))
            }
        }

        override fun onCustomViewShown(view: View, callback: WebChromeClient.CustomViewCallback) {
          customViewEntry?.second?.onCustomViewHidden()
          customViewEntry = view to callback
        }

        override fun onCustomViewHidden() {
          customViewEntry = null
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
          activePopupRef.value = popupWebView
        }

        override fun onClosePopupWindow(popupWebView: WebView) {
          if (activePopupRef.value === popupWebView) {
            activePopupRef.value = null
          }
        }

        override fun onNotifyMessage(message: String) {
          viewModel.showMessage(message)
        }

        override fun onRenderProcessGone(webView: WebView?, isPopup: Boolean, didCrash: Boolean) {
          if (isPopup) {
            if (webView != null && activePopupRef.value === webView) {
              activePopupRef.value = null
            }
            return
          }
          viewModel.onRetry()
          viewModel.showMessage(context.getString(R.string.webview_restarted))
          webViewGeneration += 1
        }
      }
    }

  val surfaceColorArgb = MaterialTheme.colorScheme.surface.toArgb()

  val mainWebView =
    remember(context, webViewGeneration) {
      createConfiguredWebView(
          context = context,
          callbacks = webViewCallbacks,
          backgroundColor = surfaceColorArgb,
          isPopup = false,
        )
        .apply { loadUrl(WebPortalConfig.TARGET_URL) }
    }

  LaunchedEffect(effectiveDark) {
    val activity = context as? ComponentActivity ?: return@LaunchedEffect
    val barStyle =
      if (effectiveDark) {
        SystemBarStyle.dark(AndroidColor.TRANSPARENT)
      } else {
        SystemBarStyle.light(AndroidColor.TRANSPARENT, AndroidColor.TRANSPARENT)
      }
    activity.enableEdgeToEdge(statusBarStyle = barStyle, navigationBarStyle = barStyle)
  }

  LaunchedEffect(Unit) {
    NotificationHelper.ensureChannels(context)
    if (
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
        !NotificationHelper.hasNotificationPermission(context)
    ) {
      notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
    }
    viewModel.checkForUpdates(
      repository = BuildConfig.GITHUB_REPOSITORY,
      currentVersionName = BuildConfig.VERSION_NAME,
    )
  }

  DisposableEffect(lifecycleOwner, mainWebView) {
    val observer = LifecycleEventObserver { _, event ->
      when (event) {
        Lifecycle.Event.ON_RESUME -> {
          mainWebView.onResume()
          activePopupRef.value?.onResume()
        }
        Lifecycle.Event.ON_PAUSE -> {
          mainWebView.onPause()
          activePopupRef.value?.onPause()
        }
        else -> Unit
      }
    }
    lifecycleOwner.lifecycle.addObserver(observer)
    onDispose {
      lifecycleOwner.lifecycle.removeObserver(observer)
      pendingFileCallback?.onReceiveValue(null)
      pendingFileCallback = null
      pendingDataUrlSave = null
      customViewEntry?.second?.onCustomViewHidden()
      customViewEntry = null
      activePopupRef.value = null
      (mainWebView.parent as? ViewGroup)?.removeView(mainWebView)
      mainWebView.destroy()
    }
  }

  LaunchedEffect(uiState.snackbarMessage) {
    val msg = uiState.snackbarMessage ?: return@LaunchedEffect
    snackbarHostState.showSnackbar(msg)
    viewModel.clearMessage()
  }

  BackHandler(enabled = customViewEntry != null || activePopupRef.value != null || uiState.canGoBack) {
    val activeCustom = customViewEntry
    val activePopup = activePopupRef.value
    when {
      activeCustom != null -> {
        activeCustom.second.onCustomViewHidden()
        customViewEntry = null
      }
      activePopup != null -> {
        if (activePopup.canGoBack()) {
          activePopup.goBack()
        } else {
          activePopupRef.value = null
        }
      }
      mainWebView.canGoBack() -> {
        mainWebView.goBack()
      }
    }
  }

  val watermarkColor =
    if (effectiveDark) Color.White.copy(alpha = 0.42f) else Color.Black.copy(alpha = 0.38f)

  Scaffold(
    modifier = Modifier.fillMaxSize(),
    containerColor = MaterialTheme.colorScheme.surface,
    contentWindowInsets = WindowInsets.safeDrawing,
    snackbarHost = { SnackbarHost(hostState = snackbarHostState) },
  ) { innerPadding ->
    Box(
      modifier =
        Modifier.fillMaxSize()
          .padding(innerPadding)
          .background(MaterialTheme.colorScheme.surface)
    ) {
      key(webViewGeneration) {
        AndroidView(
          factory = { mainWebView },
          modifier = Modifier.fillMaxSize().testTag("portal_webview"),
        )
      }

      if (uiState.hasLoadedInitialPage && uiState.isLoading && !uiState.isError) {
        LinearProgressIndicator(
          progress = { (uiState.progress / 100f).coerceIn(0f, 1f) },
          modifier =
            Modifier.fillMaxWidth()
              .height(3.dp)
              .align(Alignment.TopCenter)
              .testTag("top_progress_indicator"),
          color = MaterialTheme.colorScheme.primary,
          trackColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.35f),
        )
      }

      AnimatedVisibility(
        visible = !uiState.hasLoadedInitialPage && uiState.isLoading && !uiState.isError,
        enter = fadeIn(tween(150)),
        exit = fadeOut(tween(240)) + scaleOut(targetScale = 1.04f, animationSpec = tween(240)),
        modifier = Modifier.fillMaxSize(),
      ) {
        EpicDeuaLoadingOverlay(progress = uiState.progress)
      }

      AnimatedVisibility(
        visible = uiState.isError,
        enter = fadeIn(tween(200)),
        exit = fadeOut(tween(200)),
        modifier = Modifier.fillMaxSize(),
      ) {
        ConnectionErrorOverlay(
          onRetry = {
            viewModel.onRetry()
            val currentUrl = mainWebView.url
            if (
              currentUrl.isNullOrBlank() ||
                currentUrl == "about:blank" ||
                currentUrl.startsWith("data:") ||
                currentUrl.startsWith("chrome-error:") ||
                !uiState.hasLoadedInitialPage
            ) {
              mainWebView.loadUrl(WebPortalConfig.TARGET_URL)
            } else {
              mainWebView.reload()
            }
          }
        )
      }

      Text(
        text = stringResource(R.string.watermark_text),
        style =
          MaterialTheme.typography.labelSmall.copy(
            fontSize = 11.sp,
            letterSpacing = 0.6.sp,
            fontWeight = FontWeight.Medium,
          ),
        color = watermarkColor,
        modifier =
          Modifier.align(Alignment.BottomCenter)
            .padding(bottom = 6.dp)
            .testTag("bottom_watermark"),
      )

      val webDialog = uiState.webDialogPrompt
      if (webDialog != null) {
        WebDialogPromptHost(
          prompt = webDialog,
          onResolve = { confirmed, inputValue ->
            viewModel.resolveWebDialog(confirmed = confirmed, inputValue = inputValue)
          },
        )
      }

      val updateInfo = uiState.availableUpdate
      if (updateInfo != null) {
        AppUpdateDialog(
          updateInfo = updateInfo,
          onDownload = {
            viewModel.dismissUpdatePrompt()
            runCatching {
                val intent =
                  Intent(Intent.ACTION_VIEW, Uri.parse(updateInfo.releasePageUrl)).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                  }
                context.startActivity(intent)
              }
              .onFailure {
                viewModel.showMessage(context.getString(R.string.external_app_unavailable))
              }
          },
          onDismiss = { viewModel.dismissUpdatePrompt() },
        )
      }

      val activePopup = activePopupRef.value
      if (activePopup != null) {
        key(activePopup) {
          InAppPopupWebViewDialog(
            popupWebView = activePopup,
            onDismiss = { activePopupRef.value = null },
          )
        }
      }

      val activeCustom = customViewEntry
      if (activeCustom != null) {
        Box(
          modifier =
            Modifier.fillMaxSize()
              .background(Color.Black)
              .testTag("fullscreen_custom_view"),
        ) {
          AndroidView(
            factory = { activeCustom.first },
            modifier = Modifier.fillMaxSize(),
          )
        }
      }
    }
  }
}

private fun writeDataUrlToUri(
  context: android.content.Context,
  dataUrl: String,
  targetUri: Uri,
): Boolean {
  return runCatching {
      val commaIdx = dataUrl.indexOf(',')
      if (commaIdx <= 0) return false
      val header = dataUrl.substring(0, commaIdx)
      val payload = dataUrl.substring(commaIdx + 1)
      val bytes =
        if (header.contains(";base64", ignoreCase = true)) {
          Base64.decode(payload, Base64.DEFAULT)
        } else {
          Uri.decode(payload).toByteArray(Charsets.UTF_8)
        }
      context.contentResolver.openOutputStream(targetUri)?.use { stream ->
        stream.write(bytes)
        stream.flush()
      } ?: return false
      true
    }
    .getOrDefault(false)
}
