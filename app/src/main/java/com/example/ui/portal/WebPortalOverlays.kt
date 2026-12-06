package com.example.ui.portal

import android.view.ViewGroup
import android.webkit.WebView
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
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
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
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.example.R

private data class StarParticle(
  val xFraction: Float,
  val yFraction: Float,
  val radiusDp: Float,
  val speed: Float,
  val alpha: Float,
)

private val AMBIENT_PARTICLES =
  listOf(
    StarParticle(0.12f, 0.18f, 1.6f, 0.7f, 0.45f),
    StarParticle(0.84f, 0.14f, 2.0f, 0.9f, 0.55f),
    StarParticle(0.28f, 0.34f, 1.3f, 0.5f, 0.35f),
    StarParticle(0.72f, 0.29f, 1.5f, 0.8f, 0.40f),
    StarParticle(0.18f, 0.62f, 1.8f, 1.1f, 0.50f),
    StarParticle(0.88f, 0.55f, 1.4f, 0.6f, 0.35f),
    StarParticle(0.36f, 0.78f, 1.9f, 0.95f, 0.48f),
    StarParticle(0.64f, 0.82f, 1.3f, 0.75f, 0.38f),
    StarParticle(0.50f, 0.12f, 1.5f, 0.85f, 0.42f),
    StarParticle(0.92f, 0.88f, 1.6f, 1.0f, 0.46f),
  )

@Composable
fun EpicDeuaLoadingOverlay(progress: Int) {
  val entryScale = remember { Animatable(0.88f) }
  val entryAlpha = remember { Animatable(0f) }

  LaunchedEffect(Unit) {
    entryScale.animateTo(
      targetValue = 1f,
      animationSpec = spring(dampingRatio = Spring.DampingRatioLowBouncy, stiffness = 380f),
    )
  }
  LaunchedEffect(Unit) {
    entryAlpha.animateTo(targetValue = 1f, animationSpec = tween(durationMillis = 220))
  }

  val infiniteTransition = rememberInfiniteTransition(label = "deua_loading_fx")
  val outerOrbitAngle by
    infiniteTransition.animateFloat(
      initialValue = 0f,
      targetValue = 360f,
      animationSpec = infiniteRepeatable(tween(3400, easing = LinearEasing)),
      label = "outer_orbit",
    )
  val midOrbitAngle by
    infiniteTransition.animateFloat(
      initialValue = 360f,
      targetValue = 0f,
      animationSpec = infiniteRepeatable(tween(2200, easing = LinearEasing)),
      label = "mid_orbit",
    )
  val radarAngle by
    infiniteTransition.animateFloat(
      initialValue = 0f,
      targetValue = 360f,
      animationSpec = infiniteRepeatable(tween(5200, easing = LinearEasing)),
      label = "radar_sweep",
    )
  val pulseScale by
    infiniteTransition.animateFloat(
      initialValue = 0.94f,
      targetValue = 1.08f,
      animationSpec =
        infiniteRepeatable(
          animation = tween(1400, easing = FastOutSlowInEasing),
          repeatMode = RepeatMode.Reverse,
        ),
      label = "aura_pulse",
    )
  val sheenOffset by
    infiniteTransition.animateFloat(
      initialValue = -1.2f,
      targetValue = 2.2f,
      animationSpec = infiniteRepeatable(tween(2100, easing = FastOutSlowInEasing)),
      label = "logo_sheen",
    )
  val particlePhase by
    infiniteTransition.animateFloat(
      initialValue = 0f,
      targetValue = 1f,
      animationSpec = infiniteRepeatable(tween(7500, easing = LinearEasing)),
      label = "particle_drift",
    )

  val animatedProgress by
    animateFloatAsState(
      targetValue = (progress.coerceIn(8, 100) / 100f),
      animationSpec = tween(durationMillis = 200, easing = FastOutSlowInEasing),
      label = "loading_bar_progress",
    )

  val statusText =
    when {
      progress < 35 -> stringResource(R.string.loading_connecting)
      progress < 75 -> stringResource(R.string.loading_rendering)
      else -> stringResource(R.string.loading_almost_ready)
    }

  val backdropGradient =
    remember {
      Brush.verticalGradient(
        colors = listOf(Color(0xFF020617), Color(0xFF071329), Color(0xFF030A18))
      )
    }
  val titleGradient =
    remember {
      Brush.linearGradient(
        colors = listOf(Color(0xFFFFFFFF), Color(0xFFBAE6FD), Color(0xFF38BDF8))
      )
    }
  val barGradient =
    remember {
      Brush.horizontalGradient(
        colors = listOf(Color(0xFF1D4ED8), Color(0xFF38BDF8), Color(0xFFFFFFFF))
      )
    }
  val dashPathEffect = remember { PathEffect.dashPathEffect(floatArrayOf(12f, 16f), 0f) }

  Box(
    modifier =
      Modifier.fillMaxSize()
        .background(backdropGradient)
        .testTag("initial_loading_overlay"),
    contentAlignment = Alignment.Center,
  ) {
    Canvas(modifier = Modifier.fillMaxSize()) {
      val center = Offset(size.width / 2f, size.height * 0.43f)
      val maxGlowRadius = size.minDimension * 0.65f * pulseScale

      // Perspective horizon cyber-grid lines at bottom
      val horizonY = size.height * 0.64f
      val gridColor = Color(0xFF38BDF8).copy(alpha = 0.08f)
      for (i in 0..5) {
        val t = i / 5f
        val y = horizonY + (size.height - horizonY) * (t * t)
        drawLine(gridColor, Offset(0f, y), Offset(size.width, y), strokeWidth = 1.dp.toPx())
      }
      for (i in -3..3) {
        val topX = size.width / 2f + i * (size.width * 0.08f)
        val botX = size.width / 2f + i * (size.width * 0.28f)
        drawLine(gridColor, Offset(topX, horizonY), Offset(botX, size.height), strokeWidth = 1.dp.toPx())
      }

      // Ambient radial aurora glow
      drawCircle(
        brush =
          Brush.radialGradient(
            colors =
              listOf(
                Color(0xFF2563EB).copy(alpha = 0.34f),
                Color(0xFF0EA5E9).copy(alpha = 0.14f),
                Color.Transparent,
              ),
            center = center,
            radius = maxGlowRadius,
          ),
        radius = maxGlowRadius,
        center = center,
      )

      // Subtle radar sweep
      rotate(radarAngle, pivot = center) {
        drawCircle(
          brush =
            Brush.sweepGradient(
              colors =
                listOf(
                  Color.Transparent,
                  Color.Transparent,
                  Color(0xFF38BDF8).copy(alpha = 0.09f),
                  Color.Transparent,
                ),
              center = center,
            ),
          radius = size.minDimension * 0.46f,
          center = center,
        )
      }

      // Floating luminous particles
      AMBIENT_PARTICLES.forEach { p ->
        val yOffset = ((p.yFraction - particlePhase * p.speed) % 1f + 1f) % 1f
        drawCircle(
          color = Color(0xFF7DD3FC).copy(alpha = p.alpha),
          radius = p.radiusDp.dp.toPx(),
          center = Offset(p.xFraction * size.width, yOffset * size.height),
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
      Box(
        modifier = Modifier.size(182.dp),
        contentAlignment = Alignment.Center,
      ) {
        Canvas(modifier = Modifier.fillMaxSize()) {
          val strokeOuter = 2.dp.toPx()
          val strokeMid = 3.dp.toPx()
          val strokeInner = 1.5.dp.toPx()

          // Outer segmented telemetry ring
          rotate(outerOrbitAngle) {
            drawCircle(
              color = Color(0xFF38BDF8).copy(alpha = 0.35f),
              radius = (size.minDimension - strokeOuter * 2f) / 2f,
              style = Stroke(width = strokeOuter, pathEffect = dashPathEffect),
            )
          }

          // Mid plasma energy sweep arc
          val midInset = 11.dp.toPx()
          rotate(midOrbitAngle) {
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
              sweepAngle = 210f,
              useCenter = false,
              topLeft = Offset(midInset, midInset),
              size = Size(size.width - midInset * 2f, size.height - midInset * 2f),
              style = Stroke(width = strokeMid, cap = StrokeCap.Round),
            )
          }

          // Inner pulsing halo ring
          val innerInset = 23.dp.toPx()
          drawArc(
            color = Color(0xFF60A5FA).copy(alpha = 0.55f),
            startAngle = 0f,
            sweepAngle = 360f,
            useCenter = false,
            topLeft = Offset(innerInset, innerInset),
            size = Size(size.width - innerInset * 2f, size.height - innerInset * 2f),
            style = Stroke(width = strokeInner),
          )
        }

        // DEUA Medallion with diagonal sheen
        Box(
          modifier =
            Modifier.size(106.dp)
              .clip(CircleShape)
              .background(
                Brush.radialGradient(colors = listOf(Color(0xFFFFFFFF), Color(0xFFE2E8F0)))
              )
              .border(
                width = 1.5.dp,
                brush = Brush.linearGradient(colors = listOf(Color(0xFFFFFFFF), Color(0xFF38BDF8))),
                shape = CircleShape,
              ),
          contentAlignment = Alignment.Center,
        ) {
          Image(
            painter = painterResource(R.drawable.deua_app_icon),
            contentDescription = stringResource(R.string.app_name),
            contentScale = ContentScale.Fit,
            modifier = Modifier.fillMaxSize().padding(18.dp),
          )

          Canvas(modifier = Modifier.fillMaxSize()) {
            val startX = size.width * sheenOffset
            drawRect(
              brush =
                Brush.linearGradient(
                  colors =
                    listOf(
                      Color.Transparent,
                      Color.White.copy(alpha = 0.35f),
                      Color.Transparent,
                    ),
                  start = Offset(startX - size.width * 0.35f, 0f),
                  end = Offset(startX + size.width * 0.35f, size.height),
                )
            )
          }
        }
      }

      Spacer(modifier = Modifier.height(24.dp))

      Text(
        text = stringResource(R.string.app_name),
        style = MaterialTheme.typography.displaySmall.copy(brush = titleGradient),
        textAlign = TextAlign.Center,
      )

      Spacer(modifier = Modifier.height(6.dp))

      Surface(
        shape = RoundedCornerShape(50),
        color = Color(0xFF0F294A).copy(alpha = 0.65f),
        modifier =
          Modifier.border(
            width = 1.dp,
            color = Color(0xFF38BDF8).copy(alpha = 0.4f),
            shape = RoundedCornerShape(50),
          ),
      ) {
        Text(
          text = stringResource(R.string.loading_tagline),
          style = MaterialTheme.typography.labelSmall,
          color = Color(0xFFE0F2FE),
          modifier = Modifier.padding(horizontal = 16.dp, vertical = 5.dp),
        )
      }

      Spacer(modifier = Modifier.height(34.dp))

      // Glowing progress track + tip spark
      Box(
        modifier =
          Modifier.width(232.dp)
            .height(7.dp)
            .clip(RoundedCornerShape(50))
            .background(Color(0xFF1E293B))
      ) {
        Box(
          modifier =
            Modifier.fillMaxHeight()
              .fillMaxWidth(animatedProgress.coerceIn(0.08f, 1f))
              .clip(RoundedCornerShape(50))
              .background(barGradient)
        )
      }

      Spacer(modifier = Modifier.height(12.dp))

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
fun ConnectionErrorOverlay(onRetry: () -> Unit) {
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
            painter = painterResource(R.drawable.ic_refresh),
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
fun InAppPopupWebViewDialog(
  popupWebView: WebView,
  onDismiss: () -> Unit,
) {
  DisposableEffect(popupWebView) {
    onDispose {
      (popupWebView.parent as? ViewGroup)?.removeView(popupWebView)
      popupWebView.destroy()
    }
  }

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
              painter = painterResource(R.drawable.ic_close),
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

@Composable
fun AppUpdateDialog(
  updateInfo: AppUpdateInfo,
  progress: UpdateProgress,
  onDownload: () -> Unit,
  onInstall: () -> Unit,
  onDismiss: () -> Unit,
) {
  val percent = progress.percent
  AlertDialog(
    onDismissRequest = { if (percent == null) onDismiss() },
    title = {
      Text(
        text = stringResource(R.string.update_available_title),
        style = MaterialTheme.typography.headlineSmall,
      )
    },
    text = {
      Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text(
          text =
            when {
              percent != null -> stringResource(R.string.update_downloading, percent)
              progress.apk != null -> stringResource(R.string.update_ready)
              progress.failed -> stringResource(R.string.update_failed)
              else -> stringResource(R.string.update_available_message, updateInfo.latestVersion)
            },
          style = MaterialTheme.typography.bodyMedium,
          color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        if (percent != null) {
          LinearProgressIndicator(progress = { percent / 100f }, modifier = Modifier.fillMaxWidth())
        }
      }
    },
    confirmButton = {
      Button(
        onClick = if (progress.apk != null) onInstall else onDownload,
        enabled = percent == null,
        modifier = Modifier.minimumInteractiveComponentSize().testTag("update_download_button"),
      ) {
        Text(
          text =
            stringResource(
              when {
                progress.apk != null -> R.string.update_install_action
                progress.failed -> R.string.update_retry_action
                else -> R.string.update_download_action
              }
            ),
          style = MaterialTheme.typography.labelLarge,
        )
      }
    },
    dismissButton = {
      TextButton(
        onClick = onDismiss,
        modifier = Modifier.minimumInteractiveComponentSize().testTag("update_later_button"),
      ) {
        Text(
          text = stringResource(R.string.update_later_action),
          style = MaterialTheme.typography.labelLarge,
        )
      }
    },
  )
}

@Composable
fun WebDialogPromptHost(
  prompt: WebDialogPrompt,
  onResolve: (confirmed: Boolean, inputValue: String?) -> Unit,
) {
  when (prompt) {
    is WebDialogPrompt.Alert -> {
      AlertDialog(
        onDismissRequest = { onResolve(true, null) },
        title = {
          Text(
            text =
              if (prompt.isImportant) {
                stringResource(R.string.web_alert_title_important)
              } else {
                stringResource(R.string.web_alert_title)
              },
            style = MaterialTheme.typography.headlineSmall,
          )
        },
        text = {
          Text(
            text = prompt.message,
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
          )
        },
        confirmButton = {
          Button(
            onClick = { onResolve(true, null) },
            modifier =
              Modifier.minimumInteractiveComponentSize().testTag("web_alert_confirm_button"),
          ) {
            Text(
              text = stringResource(R.string.web_alert_confirm),
              style = MaterialTheme.typography.labelLarge,
            )
          }
        },
      )
    }
    is WebDialogPrompt.Confirm -> {
      AlertDialog(
        onDismissRequest = { onResolve(false, null) },
        title = {
          Text(
            text = stringResource(R.string.web_alert_title),
            style = MaterialTheme.typography.headlineSmall,
          )
        },
        text = {
          Text(
            text = prompt.message,
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
          )
        },
        confirmButton = {
          Button(
            onClick = { onResolve(true, null) },
            modifier =
              Modifier.minimumInteractiveComponentSize().testTag("web_confirm_ok_button"),
          ) {
            Text(
              text = stringResource(R.string.web_alert_confirm),
              style = MaterialTheme.typography.labelLarge,
            )
          }
        },
        dismissButton = {
          TextButton(
            onClick = { onResolve(false, null) },
            modifier =
              Modifier.minimumInteractiveComponentSize().testTag("web_confirm_cancel_button"),
          ) {
            Text(
              text = stringResource(R.string.web_confirm_cancel),
              style = MaterialTheme.typography.labelLarge,
            )
          }
        },
      )
    }
    is WebDialogPrompt.Prompt -> {
      var inputText by remember(prompt) { mutableStateOf(prompt.defaultValue) }
      AlertDialog(
        onDismissRequest = { onResolve(false, null) },
        title = {
          Text(
            text = stringResource(R.string.web_alert_title),
            style = MaterialTheme.typography.headlineSmall,
          )
        },
        text = {
          Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            if (prompt.message.isNotEmpty()) {
              Text(
                text = prompt.message,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
              )
            }
            OutlinedTextField(
              value = inputText,
              onValueChange = { inputText = it },
              placeholder = { Text(stringResource(R.string.web_prompt_hint)) },
              singleLine = true,
              modifier = Modifier.fillMaxWidth().testTag("web_prompt_input"),
            )
          }
        },
        confirmButton = {
          Button(
            onClick = { onResolve(true, inputText) },
            modifier =
              Modifier.minimumInteractiveComponentSize().testTag("web_prompt_ok_button"),
          ) {
            Text(
              text = stringResource(R.string.web_alert_confirm),
              style = MaterialTheme.typography.labelLarge,
            )
          }
        },
        dismissButton = {
          TextButton(
            onClick = { onResolve(false, null) },
            modifier =
              Modifier.minimumInteractiveComponentSize().testTag("web_prompt_cancel_button"),
          ) {
            Text(
              text = stringResource(R.string.web_confirm_cancel),
              style = MaterialTheme.typography.labelLarge,
            )
          }
        },
      )
    }
  }
}
