package com.example.ui.portal

import android.net.Uri
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebView
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleOut
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material3.Button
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
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.example.R

@Composable
fun WebPortalScreen(
  viewModel: WebPortalViewModel = viewModel(),
) {
  val context = LocalContext.current
  val lifecycleOwner = LocalLifecycleOwner.current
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

  val webViewBackgroundColor = MaterialTheme.colorScheme.surface.toArgb()

  val mainWebView =
    remember(context) {
      createConfiguredWebView(
          context = context,
          callbacks = webViewCallbacks,
          backgroundColor = webViewBackgroundColor,
          isPopup = false,
        )
        .apply { loadUrl(WebPortalConfig.TARGET_URL) }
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
          color = Color(0xFF38BDF8),
          trackColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.35f),
        )
      }

      AnimatedVisibility(
        visible = !uiState.hasLoadedInitialPage && uiState.isLoading && !uiState.isError,
        enter = fadeIn(tween(200)),
        exit = fadeOut(tween(420)) + scaleOut(targetScale = 1.06f, animationSpec = tween(420)),
        modifier = Modifier.fillMaxSize(),
      ) {
        EpicDeuaLoadingOverlay(progress = uiState.progress)
      }

      AnimatedVisibility(
        visible = uiState.isError,
        enter = fadeIn(tween(240)),
        exit = fadeOut(tween(240)),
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

private data class StarParticle(
  val xFraction: Float,
  val yFraction: Float,
  val radiusDp: Float,
  val speed: Float,
  val alpha: Float,
)

private val AMBIENT_PARTICLES =
  listOf(
    StarParticle(0.12f, 0.18f, 1.8f, 0.7f, 0.45f),
    StarParticle(0.84f, 0.14f, 2.2f, 0.9f, 0.55f),
    StarParticle(0.28f, 0.34f, 1.4f, 0.5f, 0.35f),
    StarParticle(0.72f, 0.29f, 1.6f, 0.8f, 0.40f),
    StarParticle(0.18f, 0.62f, 2.0f, 1.1f, 0.50f),
    StarParticle(0.88f, 0.55f, 1.5f, 0.6f, 0.35f),
    StarParticle(0.36f, 0.78f, 2.1f, 0.95f, 0.48f),
    StarParticle(0.64f, 0.82f, 1.4f, 0.75f, 0.38f),
    StarParticle(0.50f, 0.12f, 1.6f, 0.85f, 0.42f),
    StarParticle(0.08f, 0.86f, 1.9f, 0.65f, 0.44f),
    StarParticle(0.92f, 0.88f, 1.7f, 1.0f, 0.46f),
    StarParticle(0.45f, 0.90f, 1.3f, 0.55f, 0.32f),
  )

@Composable
private fun EpicDeuaLoadingOverlay(progress: Int) {
  val entryScale = remember { Animatable(0.82f) }
  val entryAlpha = remember { Animatable(0f) }

  LaunchedEffect(Unit) {
    entryScale.animateTo(
      targetValue = 1f,
      animationSpec = spring(dampingRatio = Spring.DampingRatioMediumBouncy, stiffness = 260f),
    )
  }
  LaunchedEffect(Unit) {
    entryAlpha.animateTo(targetValue = 1f, animationSpec = tween(durationMillis = 480))
  }

  val infiniteTransition = rememberInfiniteTransition(label = "deua_loading_fx")
  val outerOrbitAngle by
    infiniteTransition.animateFloat(
      initialValue = 0f,
      targetValue = 360f,
      animationSpec = infiniteRepeatable(tween(4200, easing = LinearEasing)),
      label = "outer_orbit",
    )
  val innerOrbitAngle by
    infiniteTransition.animateFloat(
      initialValue = 360f,
      targetValue = 0f,
      animationSpec = infiniteRepeatable(tween(2800, easing = LinearEasing)),
      label = "inner_orbit",
    )
  val pulseScale by
    infiniteTransition.animateFloat(
      initialValue = 0.94f,
      targetValue = 1.08f,
      animationSpec =
        infiniteRepeatable(
          animation = tween(1800, easing = FastOutSlowInEasing),
          repeatMode = RepeatMode.Reverse,
        ),
      label = "aura_pulse",
    )
  val particlePhase by
    infiniteTransition.animateFloat(
      initialValue = 0f,
      targetValue = 1f,
      animationSpec = infiniteRepeatable(tween(9000, easing = LinearEasing)),
      label = "particle_drift",
    )

  val animatedProgress by
    animateFloatAsState(
      targetValue = (progress.coerceIn(5, 100) / 100f),
      animationSpec = tween(durationMillis = 280, easing = FastOutSlowInEasing),
      label = "loading_bar_progress",
    )

  val statusText =
    when {
      progress < 35 -> stringResource(R.string.loading_connecting)
      progress < 80 -> stringResource(R.string.loading_rendering)
      else -> stringResource(R.string.loading_almost_ready)
    }

  val backdropGradient =
    Brush.verticalGradient(
      colors = listOf(Color(0xFF030712), Color(0xFF0A162D), Color(0xFF050B18))
    )
  val titleGradient =
    Brush.linearGradient(
      colors = listOf(Color(0xFFFFFFFF), Color(0xFF93C5FD), Color(0xFF38BDF8))
    )
  val barGradient =
    Brush.horizontalGradient(
      colors = listOf(Color(0xFF2563EB), Color(0xFF38BDF8), Color(0xFFE0F2FE))
    )

  Box(
    modifier =
      Modifier.fillMaxSize()
        .background(backdropGradient)
        .testTag("initial_loading_overlay"),
    contentAlignment = Alignment.Center,
  ) {
    // Full-bleed atmospheric Canvas with aurora glow & floating particles
    Canvas(modifier = Modifier.fillMaxSize()) {
      val center = Offset(size.width / 2f, size.height * 0.44f)
      val maxGlowRadius = size.minDimension * 0.62f * pulseScale

      drawCircle(
        brush =
          Brush.radialGradient(
            colors =
              listOf(
                Color(0xFF2563EB).copy(alpha = 0.28f),
                Color(0xFF0EA5E9).copy(alpha = 0.12f),
                Color.Transparent,
              ),
            center = center,
            radius = maxGlowRadius,
          ),
        radius = maxGlowRadius,
        center = center,
      )

      AMBIENT_PARTICLES.forEach { p ->
        val yOffset = ((p.yFraction - particlePhase * p.speed) % 1f + 1f) % 1f
        val px = p.xFraction * size.width
        val py = yOffset * size.height
        drawCircle(
          color = Color(0xFF7DD3FC).copy(alpha = p.alpha),
          radius = p.radiusDp.dp.toPx(),
          center = Offset(px, py),
        )
      }
    }

    Column(
      modifier =
        Modifier.fillMaxWidth()
          .padding(horizontal = 32.dp)
          .widthIn(max = 360.dp)
          .scale(entryScale.value)
          .alpha(entryAlpha.value),
      horizontalAlignment = Alignment.CenterHorizontally,
    ) {
      // Orbital Halo + DEUA Medallion
      Box(
        modifier = Modifier.size(168.dp),
        contentAlignment = Alignment.Center,
      ) {
        Canvas(modifier = Modifier.fillMaxSize()) {
          val strokeOuter = 2.5.dp.toPx()
          val strokeInner = 2.dp.toPx()

          rotate(outerOrbitAngle) {
            drawArc(
              brush =
                Brush.sweepGradient(
                  colors =
                    listOf(
                      Color.Transparent,
                      Color(0xFF38BDF8),
                      Color(0xFFFFFFFF),
                      Color(0xFF2563EB),
                      Color.Transparent,
                    )
                ),
              startAngle = 0f,
              sweepAngle = 220f,
              useCenter = false,
              topLeft = Offset(strokeOuter, strokeOuter),
              size = Size(size.width - strokeOuter * 2f, size.height - strokeOuter * 2f),
              style = Stroke(width = strokeOuter, cap = StrokeCap.Round),
            )
          }

          val inset = 14.dp.toPx()
          rotate(innerOrbitAngle) {
            drawArc(
              brush =
                Brush.sweepGradient(
                  colors =
                    listOf(
                      Color.Transparent,
                      Color(0xFF60A5FA).copy(alpha = 0.85f),
                      Color.Transparent,
                    )
                ),
              startAngle = 45f,
              sweepAngle = 150f,
              useCenter = false,
              topLeft = Offset(inset, inset),
              size = Size(size.width - inset * 2f, size.height - inset * 2f),
              style = Stroke(width = strokeInner, cap = StrokeCap.Round),
            )
          }
        }

        Box(
          modifier =
            Modifier.size(104.dp)
              .clip(CircleShape)
              .background(
                Brush.radialGradient(
                  colors = listOf(Color(0xFFFFFFFF), Color(0xFFE2E8F0))
                )
              )
              .border(
                width = 1.5.dp,
                brush =
                  Brush.linearGradient(
                    colors = listOf(Color(0xFFFFFFFF), Color(0xFF38BDF8))
                  ),
                shape = CircleShape,
              )
              .padding(18.dp),
          contentAlignment = Alignment.Center,
        ) {
          Image(
            painter = painterResource(R.drawable.deua_app_icon),
            contentDescription = stringResource(R.string.app_name),
            contentScale = ContentScale.Fit,
            modifier = Modifier.fillMaxSize(),
          )
        }
      }

      Spacer(modifier = Modifier.height(28.dp))

      Text(
        text = stringResource(R.string.app_name),
        style = MaterialTheme.typography.displaySmall.copy(brush = titleGradient),
        textAlign = TextAlign.Center,
      )

      Spacer(modifier = Modifier.height(6.dp))

      Surface(
        shape = RoundedCornerShape(50),
        color = Color(0xFF1E3A5F).copy(alpha = 0.45f),
        modifier =
          Modifier.border(
            width = 1.dp,
            color = Color(0xFF38BDF8).copy(alpha = 0.3f),
            shape = RoundedCornerShape(50),
          ),
      ) {
        Text(
          text = stringResource(R.string.loading_tagline),
          style = MaterialTheme.typography.labelSmall,
          color = Color(0xFFBAE6FD),
          modifier = Modifier.padding(horizontal = 14.dp, vertical = 5.dp),
        )
      }

      Spacer(modifier = Modifier.height(38.dp))

      // Sleek Glowing Progress Bar
      Box(
        modifier =
          Modifier.width(220.dp)
            .height(6.dp)
            .clip(RoundedCornerShape(50))
            .background(Color(0xFF1E293B))
      ) {
        Box(
          modifier =
            Modifier.fillMaxHeight()
              .fillMaxWidth(animatedProgress.coerceIn(0.06f, 1f))
              .clip(RoundedCornerShape(50))
              .background(barGradient)
        )
      }

      Spacer(modifier = Modifier.height(14.dp))

      Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
      ) {
        Text(
          text = statusText,
          style = MaterialTheme.typography.bodyMedium,
          color = Color(0xFF94A3B8),
        )
        Text(
          text = "${progress.coerceIn(0, 100)}%",
          style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.Bold),
          color = Color(0xFF38BDF8),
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
            painter = painterResource(R.drawable.ic_wifi_off),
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
