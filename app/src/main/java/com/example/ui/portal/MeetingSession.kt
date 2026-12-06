package com.example.ui.portal

import android.Manifest
import android.annotation.SuppressLint
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import android.view.View
import android.webkit.WebView
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import com.example.MainActivity
import com.example.R
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/** Rapat/presentasi yang sedang berjalan, dilaporkan halaman web lewat DeuaNative.sesi(). */
object MeetingSession {
  private val sessions = LinkedHashMap<String, String>()
  private val _active = MutableStateFlow(false)
  val active: StateFlow<Boolean> = _active.asStateFlow()

  val isActive: Boolean get() = _active.value
  val title: String get() = sessions.values.lastOrNull().orEmpty()

  fun set(context: Context, kind: String, on: Boolean, title: String) {
    if (on) sessions[kind] = title.take(80) else sessions.remove(kind)
    sync(context)
  }

  fun clear(context: Context) {
    if (sessions.isEmpty()) return
    sessions.clear()
    sync(context)
  }

  /** Dipanggil juga setelah izin kamera/mikrofon diberikan agar jenis layanan ikut diperbarui. */
  fun sync(context: Context) {
    val app = context.applicationContext
    _active.value = sessions.isNotEmpty()
    val intent = Intent(app, MeetingService::class.java)
    // Android melarang memulai layanan dari latar belakang; kegagalan di sini tidak boleh menutup aplikasi.
    runCatching {
      if (sessions.isEmpty()) app.stopService(intent) else app.startService(intent)
    }
  }
}

class MeetingService : Service() {
  private var wakeLock: PowerManager.WakeLock? = null

  override fun onBind(intent: Intent?): IBinder? = null

  @SuppressLint("WakelockTimeout")
  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      getSystemService(NotificationManager::class.java)?.createNotificationChannel(
        NotificationChannel(
          CHANNEL_ID,
          getString(R.string.meeting_channel_name),
          NotificationManager.IMPORTANCE_LOW,
        )
      )
    }
    val open =
      PendingIntent.getActivity(
        this,
        1,
        Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
      )
    val notification =
      NotificationCompat.Builder(this, CHANNEL_ID)
        .setSmallIcon(R.drawable.ic_notification_deua)
        .setContentTitle(MeetingSession.title.ifEmpty { getString(R.string.app_name) })
        .setContentText(getString(R.string.meeting_running))
        .setOngoing(true)
        .setCategory(NotificationCompat.CATEGORY_CALL)
        .setContentIntent(open)
        .build()

    var type = 0
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      type = ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        if (granted(Manifest.permission.CAMERA)) type = type or ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA
        if (granted(Manifest.permission.RECORD_AUDIO)) {
          type = type or ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
        }
      }
    }
    // Bila jenis kamera/mikrofon ditolak sistem, tetap jalan sebagai pemutar media.
    val started =
      runCatching { ServiceCompat.startForeground(this, NOTIFICATION_ID, notification, type) }
        .recoverCatching {
          val basic =
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
              ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
            } else 0
          ServiceCompat.startForeground(this, NOTIFICATION_ID, notification, basic)
        }
    if (started.isFailure) {
      stopSelf()
      return START_NOT_STICKY
    }

    if (wakeLock == null) {
      wakeLock =
        (getSystemService(POWER_SERVICE) as PowerManager)
          .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "deua:meeting")
          .apply { acquire() }
    }
    return START_NOT_STICKY
  }

  private fun granted(permission: String) =
    ContextCompat.checkSelfPermission(this, permission) == PackageManager.PERMISSION_GRANTED

  override fun onTaskRemoved(rootIntent: Intent?) {
    MeetingSession.clear(this)
    stopSelf()
  }

  override fun onDestroy() {
    wakeLock?.let { if (it.isHeld) it.release() }
    wakeLock = null
    super.onDestroy()
  }

  private companion object {
    const val CHANNEL_ID = "deua_meeting"
    const val NOTIFICATION_ID = 42
  }
}

/** Selama rapat, halaman tetap dianggap terlihat sehingga audio dan jaringan tidak dihentikan WebView. */
class DeuaWebView(context: Context) : WebView(context) {
  override fun onWindowVisibilityChanged(visibility: Int) {
    super.onWindowVisibilityChanged(if (MeetingSession.isActive) View.VISIBLE else visibility)
  }
}
