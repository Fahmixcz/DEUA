package com.example.ui.portal

import android.content.Intent
import android.net.Uri
import android.webkit.MimeTypeMap

object WebPortalConfig {
  const val TARGET_URL =
    "https://script.google.com/macros/s/AKfycbycqOT1PR3s36QSPw6upN8OSfbQdrsjqlYKj3z89prwyFNvXap3W65BlnxrrLedSBq6/exec"

  private val IN_APP_SCHEMES = setOf("http", "https", "about", "blob", "data", "javascript")
  private val EXTERNAL_APP_SCHEMES = setOf("tel", "mailto", "sms", "geo", "whatsapp", "market")

  // Hanya situs Google (Apps Script, login, aset) yang boleh tampil di dalam aplikasi.
  // Situs lain dibuka di browser agar tidak mendapat akses ke jembatan DeuaNative.
  private val TRUSTED_HOST_SUFFIXES =
    listOf("google.com", "googleusercontent.com", "gstatic.com", "googleapis.com")

  fun isTrustedHost(url: String?): Boolean {
    val host = runCatching { Uri.parse(url?.trim().orEmpty()).host }.getOrNull()?.lowercase()
      ?: return false
    return TRUSTED_HOST_SUFFIXES.any { host == it || host.endsWith(".$it") }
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
