package com.example.ui.portal

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import org.json.JSONObject

data class AppUpdateInfo(
  val latestVersion: String,
  val apkUrl: String,
  val sha256: String? = null,
  val sizeBytes: Long = 0,
)

object AppUpdateChecker {
  private const val CONNECT_TIMEOUT_MS = 10_000
  private const val READ_TIMEOUT_MS = 20_000

  private fun open(url: String, accept: String): HttpURLConnection =
    (URL(url).openConnection() as HttpURLConnection).apply {
      connectTimeout = CONNECT_TIMEOUT_MS
      readTimeout = READ_TIMEOUT_MS
      setRequestProperty("Accept", accept)
      setRequestProperty("User-Agent", "DEUA-Android-App")
    }

  suspend fun checkForLatestRelease(
    repository: String,
    currentVersionName: String,
  ): AppUpdateInfo? =
    withContext(Dispatchers.IO) {
      val repo = repository.trim()
      if (repo.isEmpty() || !repo.contains('/')) return@withContext null
      runCatching {
          val connection =
            open("https://api.github.com/repos/$repo/releases/latest", "application/vnd.github+json")
          try {
            if (connection.responseCode !in 200..299) return@runCatching null
            val json = JSONObject(connection.inputStream.bufferedReader().use { it.readText() })
            val tag = json.optString("tag_name").trim()
            if (tag.isEmpty() || !isNewerVersion(tag, currentVersionName)) return@runCatching null
            val assets = json.optJSONArray("assets") ?: return@runCatching null
            (0 until assets.length())
              .mapNotNull { assets.optJSONObject(it) }
              .firstOrNull {
                it.optString("name").endsWith(".apk", ignoreCase = true) &&
                  it.optString("browser_download_url").startsWith("https://")
              }
              ?.let {
                AppUpdateInfo(
                  latestVersion = tag,
                  apkUrl = it.optString("browser_download_url"),
                  sha256 =
                    it.optString("digest").takeIf { d -> d.startsWith("sha256:") }?.substring(7),
                  sizeBytes = it.optLong("size"),
                )
              }
          } finally {
            connection.disconnect()
          }
        }
        .getOrNull()
    }

  /** Mengunduh APK ke cache aplikasi dan memeriksa sidik SHA-256 dari GitHub. */
  suspend fun download(context: Context, info: AppUpdateInfo, onProgress: (Int) -> Unit): File? =
    withContext(Dispatchers.IO) {
      val dir = File(context.cacheDir, "updates").apply { mkdirs() }
      dir.listFiles()?.forEach { it.delete() }
      val target = File(dir, "Deua.apk")
      runCatching {
          val connection = open(info.apkUrl, "application/octet-stream")
          try {
            check(connection.responseCode in 200..299)
            val total = connection.contentLengthLong.takeIf { it > 0 } ?: info.sizeBytes
            val digest = MessageDigest.getInstance("SHA-256")
            var done = 0L
            var shown = -1
            connection.inputStream.use { input ->
              target.outputStream().use { output ->
                val buffer = ByteArray(64 * 1024)
                while (true) {
                  ensureActive()
                  val read = input.read(buffer)
                  if (read < 0) break
                  output.write(buffer, 0, read)
                  digest.update(buffer, 0, read)
                  done += read
                  val percent = if (total > 0) (done * 100 / total).toInt().coerceIn(0, 100) else 0
                  if (percent != shown) {
                    shown = percent
                    onProgress(percent)
                  }
                }
              }
            }
            val actual = digest.digest().joinToString("") { "%02x".format(it) }
            check(info.sha256 == null || actual.equals(info.sha256, ignoreCase = true))
            target
          } finally {
            connection.disconnect()
          }
        }
        .onFailure { target.delete() }
        .getOrNull()
    }

  /** Membuka pemasang sistem. Bila izin "pasang aplikasi" belum aktif, buka pengaturannya dulu. */
  fun install(context: Context, apk: File): Boolean =
    runCatching {
        if (
          Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
            !context.packageManager.canRequestPackageInstalls()
        ) {
          context.startActivity(
            Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:${context.packageName}"),
              )
              .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
          )
        } else {
          val uri = FileProvider.getUriForFile(context, "${context.packageName}.updates", apk)
          context.startActivity(
            Intent(Intent.ACTION_VIEW)
              .setDataAndType(uri, "application/vnd.android.package-archive")
              .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION)
          )
        }
        true
      }
      .getOrDefault(false)

  fun isNewerVersion(remoteTag: String, currentVersion: String): Boolean {
    val remoteParts = parseVersionSegments(remoteTag)
    val currentParts = parseVersionSegments(currentVersion)
    if (remoteParts.isEmpty() || currentParts.isEmpty()) return false

    for (i in 0 until maxOf(remoteParts.size, currentParts.size)) {
      val remoteVal = remoteParts.getOrElse(i) { 0 }
      val currentVal = currentParts.getOrElse(i) { 0 }
      if (remoteVal != currentVal) return remoteVal > currentVal
    }
    return false
  }

  private fun parseVersionSegments(raw: String): List<Int> {
    val cleaned = raw.trim().removePrefix("v").removePrefix("V")
    if (cleaned.isEmpty()) return emptyList()
    return cleaned.split('.').mapNotNull { part -> part.takeWhile { it.isDigit() }.toIntOrNull() }
  }
}
