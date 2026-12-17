package com.example.ui.portal

import android.content.Intent
import android.net.Uri
import android.webkit.MimeTypeMap

object WebPortalConfig {
  const val TARGET_URL =
    "https://script.google.com/macros/s/AKfycbycqOT1PR3s36QSPw6upN8OSfbQdrsjqlYKj3z89prwyFNvXap3W65BlnxrrLedSBq6/exec"

  /** Alamat pertama yang dibuka; pintasan "Kirim Menfess" langsung ke halaman menfess. */
  fun urlAwal(halaman: String?): String =
    if (halaman == "menfess") TARGET_URL + (if ('?' in TARGET_URL) "&" else "?") + "page=menfess" else TARGET_URL

  private val IN_APP_SCHEMES = setOf("http", "https", "about", "blob", "data", "javascript")
  private val EXTERNAL_APP_SCHEMES = setOf("tel", "mailto", "sms", "geo", "whatsapp", "market")

  // Hanya Apps Script dan halaman login yang boleh tampil di tampilan utama (punya jembatan DeuaNative).
  private val APP_HOSTS = setOf("script.google.com", "accounts.google.com")
  // Situs milik sendiri: dibuka di dalam aplikasi, tetapi di jendela terpisah TANPA jembatan.
  private val POPUP_HOSTS = setOf("deua-music.servercupwaiserv.workers.dev")

  enum class WebTarget { APP, POPUP, EXTERNAL }

  private fun hostOf(url: String?): String? =
    runCatching { Uri.parse(url?.trim().orEmpty()).host }.getOrNull()?.lowercase()

  /** Tautan di halaman Google sering dibungkus https://www.google.com/url?q=... */
  fun unwrapRedirect(url: String): String {
    val uri = Uri.parse(url)
    if (uri.host?.lowercase() == "www.google.com" && uri.path == "/url") {
      val q = uri.getQueryParameter("q") ?: uri.getQueryParameter("url")
      if (!q.isNullOrBlank() && isWebUrl(q)) return q
    }
    return url
  }

  fun webTarget(url: String?): WebTarget {
    val host = hostOf(url) ?: return WebTarget.EXTERNAL
    return when {
      host in APP_HOSTS || host.endsWith(".googleusercontent.com") -> WebTarget.APP
      host in POPUP_HOSTS -> WebTarget.POPUP
      else -> WebTarget.EXTERNAL // Drive, YouTube, Spotify, dan lainnya
    }
  }

  /** Asal yang boleh meminta kamera/mikrofon. */
  fun isMediaOrigin(url: String?): Boolean {
    val host = hostOf(url) ?: return false
    return host == "script.google.com" || host.endsWith(".googleusercontent.com")
  }

  fun isWebUrl(url: String?): Boolean {
    val scheme = runCatching { Uri.parse(url?.trim().orEmpty()).scheme }.getOrNull()?.lowercase()
    return scheme == "http" || scheme == "https"
  }

  sealed interface UrlRoute {
    data object LoadInWebView : UrlRoute
    data class OpenExternalApp(val uri: Uri) : UrlRoute
    data class OpenIntentUri(val rawUrl: String) : UrlRoute
    data object Ignore : UrlRoute
  }

  fun resolveUrlRoute(url: String?): UrlRoute {
    if (url.isNullOrBlank()) return UrlRoute.Ignore
    val trimmed = url.trim()
    val scheme = Uri.parse(trimmed).scheme?.lowercase() ?: return UrlRoute.Ignore
    return when {
      scheme in IN_APP_SCHEMES -> UrlRoute.LoadInWebView
      scheme == "intent" -> UrlRoute.OpenIntentUri(trimmed)
      scheme in EXTERNAL_APP_SCHEMES -> UrlRoute.OpenExternalApp(Uri.parse(trimmed))
      else -> UrlRoute.OpenExternalApp(Uri.parse(trimmed))
    }
  }

  fun extractBrowserFallbackUrl(intentUri: String): String? {
    return runCatching {
        val parsed = Intent.parseUri(intentUri, Intent.URI_INTENT_SCHEME)
        val fallback = parsed.getStringExtra("browser_fallback_url")
        if (
          !fallback.isNullOrBlank() &&
            (fallback.startsWith("https://", ignoreCase = true) ||
              fallback.startsWith("http://", ignoreCase = true))
        ) {
          fallback
        } else {
          null
        }
      }
      .getOrNull()
  }

  fun normalizeMimeTypes(acceptTypes: Array<String>?): Array<String> {
    if (acceptTypes.isNullOrEmpty()) return arrayOf("*/*")
    val mimeMap = MimeTypeMap.getSingleton()
    val resolved =
      acceptTypes
        .flatMap { it.split(',') }
        .map { it.trim() }
        .filter { it.isNotEmpty() }
        .mapNotNull { token ->
          when {
            token.contains('/') -> token
            token.startsWith('.') -> {
              val ext = token.removePrefix(".").lowercase()
              mimeMap.getMimeTypeFromExtension(ext)
            }
            else -> null
          }
        }
        .distinct()

    return if (resolved.isEmpty()) arrayOf("*/*") else resolved.toTypedArray()
  }
}
