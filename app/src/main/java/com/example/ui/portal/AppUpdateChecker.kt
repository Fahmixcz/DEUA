package com.example.ui.portal

import java.net.HttpURLConnection
import java.net.URL
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject

data class AppUpdateInfo(
  val latestVersion: String,
  val releasePageUrl: String,
)

object AppUpdateChecker {
  private const val CONNECT_TIMEOUT_MS = 6_000
  private const val READ_TIMEOUT_MS = 6_000

  suspend fun checkForLatestRelease(
    repository: String,
    currentVersionName: String,
  ): AppUpdateInfo? =
    withContext(Dispatchers.IO) {
      val trimmedRepo = repository.trim()
      if (trimmedRepo.isEmpty() || !trimmedRepo.contains('/')) {
        return@withContext null
      }

      runCatching {
          val apiUrl = URL("https://api.github.com/repos/$trimmedRepo/releases/latest")
          val connection =
            (apiUrl.openConnection() as HttpURLConnection).apply {
              requestMethod = "GET"
              connectTimeout = CONNECT_TIMEOUT_MS
              readTimeout = READ_TIMEOUT_MS
              setRequestProperty("Accept", "application/vnd.github+json")
              setRequestProperty("User-Agent", "DEUA-Android-App")
            }

          try {
            if (connection.responseCode !in 200..299) return@runCatching null
            val body = connection.inputStream.bufferedReader().use { it.readText() }
            val json = JSONObject(body)
            val tagName = json.optString("tag_name").trim()
            val downloadUrl = extractReleaseDownloadUrl(json)
            if (
              tagName.isNotEmpty() &&
                downloadUrl.startsWith("https://") &&
                isNewerVersion(remoteTag = tagName, currentVersion = currentVersionName)
            ) {
              AppUpdateInfo(latestVersion = tagName, releasePageUrl = downloadUrl)
            } else {
              null
            }
          } finally {
            connection.disconnect()
          }
        }
        .getOrNull()
    }

  fun isNewerVersion(remoteTag: String, currentVersion: String): Boolean {
    val remoteParts = parseVersionSegments(remoteTag)
    val currentParts = parseVersionSegments(currentVersion)
    if (remoteParts.isEmpty() || currentParts.isEmpty()) return false

    val maxLen = maxOf(remoteParts.size, currentParts.size)
    for (i in 0 until maxLen) {
      val remoteVal = remoteParts.getOrElse(i) { 0 }
      val currentVal = currentParts.getOrElse(i) { 0 }
      if (remoteVal > currentVal) return true
      if (remoteVal < currentVal) return false
    }
    return false
  }

  private fun extractReleaseDownloadUrl(json: JSONObject): String {
    val assets = json.optJSONArray("assets")
    if (assets != null) {
      for (i in 0 until assets.length()) {
        val asset = assets.optJSONObject(i) ?: continue
        val name = asset.optString("name").trim()
        val url = asset.optString("browser_download_url").trim()
        if (name.endsWith(".apk", ignoreCase = true) && url.startsWith("https://")) {
          return url
        }
      }
    }
    return json.optString("html_url").trim()
  }

  private fun parseVersionSegments(raw: String): List<Int> {
    val cleaned = raw.trim().removePrefix("v").removePrefix("V")
    if (cleaned.isEmpty()) return emptyList()
    return cleaned.split('.').mapNotNull { part ->
      part.takeWhile { it.isDigit() }.toIntOrNull()
    }
  }
}
