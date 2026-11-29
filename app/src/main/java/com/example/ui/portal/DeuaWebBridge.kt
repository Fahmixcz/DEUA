package com.example.ui.portal

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.os.Handler
import android.os.Looper
import android.webkit.JavascriptInterface
import androidx.core.graphics.ColorUtils
import com.example.R
import org.json.JSONObject

class DeuaWebBridge(
  private val context: Context,
  private val onUiNotify: (title: String, body: String, important: Boolean) -> Unit,
  private val onThemeSynced: (isDark: Boolean, backgroundArgb: Int?, primaryArgb: Int?) -> Unit,
  private val onSaveDataUrlRequested: (dataUrl: String, fileName: String, mimeType: String) -> Unit,
  private val onToastMessage: (String) -> Unit,
) {
  private val mainHandler = Handler(Looper.getMainLooper())

  @JavascriptInterface
  fun notify(title: String?, body: String?) {
    notify(title, body, false)
  }

  @JavascriptInterface
  fun notify(title: String?, body: String?, important: Boolean) {
    val safeTitle = title?.trim().orEmpty().ifEmpty { "DEUA" }
    val safeBody = body?.trim().orEmpty()
    val isUrgent = important || NotificationHelper.isImportantMessage(safeTitle, safeBody)
    mainHandler.post {
      NotificationHelper.showWebSyncedNotification(
        context = context,
        title = safeTitle,
        body = safeBody,
        forceImportant = isUrgent,
      )
      onUiNotify(safeTitle, safeBody, isUrgent)
    }
  }

  @JavascriptInterface
  fun vibrate(important: Boolean) {
    mainHandler.post {
      if (important) {
        NotificationHelper.triggerImportantVibration(context)
      }
    }
  }

  @JavascriptInterface
  fun syncTheme(isDark: Boolean, backgroundHex: String?, primaryHex: String?) {
    val bgArgb = WebPortalViewModel.parseCssColorArgb(backgroundHex)
    val primaryArgb = WebPortalViewModel.parseCssColorArgb(primaryHex)
    val effectiveDark =
      if (bgArgb != null) ColorUtils.calculateLuminance(bgArgb) < 0.4 else isDark
    mainHandler.post { onThemeSynced(effectiveDark, bgArgb, primaryArgb) }
  }

  @JavascriptInterface
  fun setTheme(themeName: String?) {
    val normalized = themeName?.trim()?.lowercase().orEmpty()
    if (normalized.isEmpty()) return
    val isDark = normalized.contains("dark") || normalized.contains("night")
    mainHandler.post { onThemeSynced(isDark, null, null) }
  }

  @JavascriptInterface
  fun share(title: String?, text: String?, url: String?) {
    val parts = listOfNotNull(
      text?.trim()?.takeIf { it.isNotEmpty() },
      url?.trim()?.takeIf { it.isNotEmpty() },
    )
    val fallbackTitle = title?.trim()?.takeIf { it.isNotEmpty() }
    val combined = if (parts.isNotEmpty()) parts.joinToString("\n") else fallbackTitle ?: return
    mainHandler.post {
      runCatching {
        val shareIntent =
          Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_SUBJECT, title?.trim().orEmpty())
            putExtra(Intent.EXTRA_TEXT, combined)
          }
        val chooser =
          Intent.createChooser(shareIntent, title?.trim().takeIf { !it.isNullOrEmpty() } ?: "DEUA")
            .apply { addFlags(Intent.FLAG_ACTIVITY_NEW_TASK) }
        context.startActivity(chooser)
      }
    }
  }

  @JavascriptInterface
  fun copyText(text: String?) {
    val content = text ?: return
    mainHandler.post {
      runCatching {
        val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
        clipboard?.setPrimaryClip(ClipData.newPlainText("DEUA", content))
        onToastMessage(context.getString(R.string.copied_to_clipboard))
      }
    }
  }

  @JavascriptInterface
  fun saveDataUrl(dataUrl: String?, fileName: String?, mimeType: String?) {
    if (dataUrl.isNullOrBlank()) return
    val safeName = fileName?.trim().takeIf { !it.isNullOrEmpty() } ?: "unduhan_deua"
    val safeMime = mimeType?.trim().takeIf { !it.isNullOrEmpty() } ?: "*/*"
    mainHandler.post { onSaveDataUrlRequested(dataUrl, safeName, safeMime) }
  }

  @JavascriptInterface
  fun postMessage(jsonPayload: String?) {
    if (jsonPayload.isNullOrBlank()) return
    runCatching {
      val json = JSONObject(jsonPayload)
      val type = json.optString("type").lowercase()
      when (type) {
        "theme" -> {
          val bg = json.optString("backgroundColor", json.optString("background", ""))
          val primary = json.optString("primaryColor", json.optString("accentColor", ""))
          val isDark = json.optBoolean("isDark", json.optString("theme") == "dark")
          syncTheme(isDark, bg, primary)
        }
        "share" -> {
          share(json.optString("title"), json.optString("text"), json.optString("url"))
        }
        "copy" -> {
          copyText(json.optString("text"))
        }
        "vibrate" -> {
          vibrate(json.optBoolean("important", true))
        }
        else -> {
          val title = json.optString("title", "DEUA")
          val body = json.optString("body", json.optString("message", ""))
          val important =
            json.optBoolean("important", false) ||
              json.optBoolean("urgent", false) ||
              json.optBoolean("vibrate", false)
          notify(title, body, important)
        }
      }
    }
  }
}
