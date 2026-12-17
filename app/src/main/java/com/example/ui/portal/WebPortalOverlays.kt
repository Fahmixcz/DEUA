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
import androidx.compose.foundation.isSystemInDarkTheme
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

/** Latar gradien senada dengan layar loading di web, supaya peralihan dari aplikasi ke web mulus. */
@Composable
private fun deuaLatar(gelap: Boolean): Brush =
  if (gelap) Brush.verticalGradient(listOf(Color(0xFF020617), Color(0xFF0B1B3A)))
  else Brush.verticalGradient(listOf(Color(0xFFF8FBFF), Color(0xFFEAF1FF)))

/**
 * Layar pembuka: gradien lembut + dua cahaya di sudut, logo di dalam cincin yang berputar,
 * bilah progres tipis. Hanya dua animasi ringan (putar + napas) agar tetap mulus di HP biasa.
 */
@Composable
fun EpicDeuaLoadingOverlay(progress: Int) {
  val gelap = isSystemInDarkTheme()
  val aksen = if (gelap) Color(0xFF7DD3FC) else Color(0xFF0284C7)
  val aksen2 = if (gelap) Color(0xFF818CF8) else Color(0xFF6366F1)
  val transition = rememberInfiniteTransition(label = "deua_loading")
  val putar by
    transition.animateFloat(
      initialValue = 0f,
      targetValue = 360f,
      animationSpec = infiniteRepeatable(animation = tween(1500, easing = LinearEasing)),
      label = "cincin_putar",
    )
  val napas by
    transition.animateFloat(
      initialValue = 0.97f,
      targetValue = 1.03f,
      animationSpec =
        infiniteRepeatable(
          animation = tween(1300, easing = FastOutSlowInEasing),
          repeatMode = RepeatMode.Reverse,
        ),
      label = "logo_napas",
    )
  val maju by
    animateFloatAsState(
      targetValue = (progress / 100f).coerceIn(0.04f, 1f),
      animationSpec = tween(260),
      label = "progres",
    )
  val status =
    when {
      progress < 35 -> stringResource(R.string.loading_connecting)
      progress < 75 -> stringResource(R.string.loading_rendering)
      else -> stringResource(R.string.loading_almost_ready)
    }
  val teksUtama = if (gelap) Color(0xFFF1F5F9) else Color(0xFF0F172A)
  val teksRedup = if (gelap) Color(0xFF94A3B8) else Color(0xFF64748B)

  Box(
    modifier = Modifier.fillMaxSize().background(deuaLatar(gelap)).testTag("loading_overlay"),
    contentAlignment = Alignment.Center,
  ) {
    Canvas(modifier = Modifier.fillMaxSize()) {
      val r = size.minDimension * 0.85f
      val c1 = Offset(size.width * 0.1f, size.height * 0.06f)
      val c2 = Offset(size.width * 0.92f, size.height * 0.94f)
      drawCircle(
        brush = Brush.radialGradient(listOf(aksen.copy(alpha = 0.26f), Color.Transparent), center = c1, radius = r),
        radius = r,
        center = c1,
      )
      drawCircle(
        brush = Brush.radialGradient(listOf(aksen2.copy(alpha = 0.24f), Color.Transparent), center = c2, radius = r),
        radius = r,
        center = c2,
      )
    }
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
      Box(modifier = Modifier.size(132.dp), contentAlignment = Alignment.Center) {
        Canvas(modifier = Modifier.fillMaxSize()) {
          val tebal = 4.dp.toPx()
          val sisi = size.minDimension - tebal
          val kiriAtas = Offset(tebal / 2f, tebal / 2f)
          drawArc(
            color = aksen.copy(alpha = 0.16f),
            startAngle = 0f,
            sweepAngle = 360f,
            useCenter = false,
            topLeft = kiriAtas,
            size = Size(sisi, sisi),
            style = Stroke(width = tebal),
          )
          drawArc(
            brush = Brush.linearGradient(listOf(aksen, aksen2)),
            startAngle = putar,
            sweepAngle = 96f,
            useCenter = false,
            topLeft = kiriAtas,
            size = Size(sisi, sisi),
            style = Stroke(width = tebal, cap = StrokeCap.Round),
          )
        }
        Image(
          painter = painterResource(R.drawable.deua_app_icon),
          contentDescription = stringResource(R.string.app_name),
          contentScale = ContentScale.Fit,
          modifier = Modifier.size(86.dp).scale(napas).clip(RoundedCornerShape(26.dp)),
        )
      }
      Spacer(Modifier.height(20.dp))
      Text(
        text = stringResource(R.string.app_name),
        style = MaterialTheme.typography.headlineSmall,
        fontWeight = FontWeight.ExtraBold,
        color = teksUtama,
      )
      Text(
        text = stringResource(R.string.loading_tagline),
        style = MaterialTheme.typography.labelSmall,
        color = teksRedup,
        modifier = Modifier.padding(top = 2.dp),
      )
      Spacer(Modifier.height(26.dp))
      LinearProgressIndicator(
        progress = { maju },
        modifier = Modifier.width(150.dp).height(4.dp).clip(RoundedCornerShape(2.dp)),
        color = aksen,
        trackColor = aksen.copy(alpha = 0.16f),
      )
      Text(
        text = status,
        style = MaterialTheme.typography.bodySmall,
        color = teksRedup,
        textAlign = TextAlign.Center,
        modifier = Modifier.padding(top = 12.dp),
      )
    }
  }
}

@Composable
fun ConnectionErrorOverlay(onRetry: () -> Unit) {
  Box(
    modifier =
      Modifier.fillMaxSize()
        .background(deuaLatar(isSystemInDarkTheme()))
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
