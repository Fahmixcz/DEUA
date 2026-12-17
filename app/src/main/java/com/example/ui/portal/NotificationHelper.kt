package com.example.ui.portal

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.example.MainActivity
import com.example.R
import java.util.concurrent.atomic.AtomicInteger

object NotificationHelper {
  const val CHANNEL_GENERAL_ID = "deua_general_updates"
  const val CHANNEL_IMPORTANT_ID = "deua_important_alerts"

  private val IMPORTANT_PATTERN = longArrayOf(0L, 140L, 80L, 240L)
  private val IMPORTANT_AMPLITUDES = intArrayOf(0, 220, 0, 255)
  private val notificationSeq = AtomicInteger(1000)

  // Cegah notifikasi dobel: pesan yang sama dalam beberapa detik hanya ditampilkan sekali.
  private const val DUPLICATE_WINDOW_MS = 8_000L
  private var lastNotificationKey: String = ""
  private var lastNotificationAt: Long = 0L

  private val IMPORTANT_KEYWORDS =
    listOf(
      "penting",
      "urgent",
      "darurat",
      "segera",
      "peringatan",
      "important",
      "alert",
      "deadline",
      "kritis",
      "wajib",
      "emergency",
    )

  fun ensureChannels(context: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
      ?: return

    val generalChannel =
      NotificationChannel(
          CHANNEL_GENERAL_ID,
          context.getString(R.string.notification_channel_general_name),
          NotificationManager.IMPORTANCE_DEFAULT,
        )
        .apply {
          description = context.getString(R.string.notification_channel_general_desc)
        }

    val importantChannel =
      NotificationChannel(
          CHANNEL_IMPORTANT_ID,
          context.getString(R.string.notification_channel_important_name),
          NotificationManager.IMPORTANCE_HIGH,
        )
        .apply {
          description = context.getString(R.string.notification_channel_important_desc)
          enableVibration(true)
          vibrationPattern = IMPORTANT_PATTERN
          enableLights(true)
        }

    manager.createNotificationChannel(generalChannel)
    manager.createNotificationChannel(importantChannel)
  }

  fun isImportantMessage(title: String?, body: String?): Boolean {
    val combined = "${title.orEmpty()} ${body.orEmpty()}".lowercase()
    return IMPORTANT_KEYWORDS.any { combined.contains(it) }
  }

  fun hasNotificationPermission(context: Context): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return true
    return ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) ==
      PackageManager.PERMISSION_GRANTED
  }

  @Suppress("DEPRECATION")
  fun triggerImportantVibration(context: Context) {
    runCatching {
      val vibrator: Vibrator? =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
          val vm =
            context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
          vm?.defaultVibrator
        } else {
          context.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
        }

      if (vibrator == null || !vibrator.hasVibrator()) return

      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        val effect =
          if (vibrator.hasAmplitudeControl()) {
            VibrationEffect.createWaveform(IMPORTANT_PATTERN, IMPORTANT_AMPLITUDES, -1)
          } else {
            VibrationEffect.createWaveform(IMPORTANT_PATTERN, -1)
          }
        vibrator.vibrate(effect)
      } else {
        vibrator.vibrate(IMPORTANT_PATTERN, -1)
      }
    }
  }

  fun showWebSyncedNotification(
    context: Context,
    title: String?,
    body: String?,
    forceImportant: Boolean = false,
  ) {
    val safeTitle =
      title?.trim()?.takeIf { it.isNotEmpty() } ?: context.getString(R.string.app_name)
    val safeBody = body?.trim()?.takeIf { it.isNotEmpty() } ?: safeTitle
    val isImportant = forceImportant || isImportantMessage(safeTitle, safeBody)

    val key = "$safeTitle|$safeBody"
    val now = android.os.SystemClock.elapsedRealtime()
    if (key == lastNotificationKey && now - lastNotificationAt < DUPLICATE_WINDOW_MS) return
    lastNotificationKey = key
    lastNotificationAt = now

    ensureChannels(context)

    if (isImportant) {
      triggerImportantVibration(context)
    }

    if (!hasNotificationPermission(context)) return

    val launchIntent =
      Intent(context, MainActivity::class.java).apply {
        flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
      }

    val pendingIntent =
      PendingIntent.getActivity(
        context,
        0,
        launchIntent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
      )

    val channelId = if (isImportant) CHANNEL_IMPORTANT_ID else CHANNEL_GENERAL_ID
    val priority =
      if (isImportant) NotificationCompat.PRIORITY_HIGH else NotificationCompat.PRIORITY_DEFAULT

    val builder =
      NotificationCompat.Builder(context, channelId)
        .setSmallIcon(R.drawable.ic_notification_deua)
        .setContentTitle(safeTitle)
        .setContentText(safeBody)
        .setStyle(NotificationCompat.BigTextStyle().bigText(safeBody))
        .setPriority(priority)
        .setAutoCancel(true)
        .setContentIntent(pendingIntent)

    runCatching {
      val teks = "$safeTitle $safeBody".lowercase()
      val res =
        when {
          Regex("menfess|foto|kenangan|galeri|komentar|suka|momen").containsMatchIn(teks) -> R.drawable.mk_kam
          Regex("poster|desain|karya|tema|warna").containsMatchIn(teks) -> R.drawable.mk_pal
          else -> R.drawable.mk_tel
        }
      android.graphics.BitmapFactory.decodeResource(context.resources, res)?.let { builder.setLargeIcon(it) }
    }

    if (isImportant) {
      builder.setVibrate(IMPORTANT_PATTERN)
      builder.setCategory(NotificationCompat.CATEGORY_ALARM)
    }

    runCatching {
      NotificationManagerCompat.from(context)
        .notify(notificationSeq.incrementAndGet(), builder.build())
    }
  }
}
