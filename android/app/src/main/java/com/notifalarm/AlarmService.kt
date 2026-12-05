package com.notifalarm

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.MediaPlayer
import android.media.Ringtone
import android.media.RingtoneManager
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import androidx.core.app.NotificationCompat
import kotlin.math.roundToInt

class AlarmService : Service() {

    companion object {
        const val ACTION_START_ALARM = "com.notifalarm.ACTION_START_ALARM"
        const val ACTION_DISMISS_ALARM = "com.notifalarm.ACTION_DISMISS_ALARM"
        const val ACTION_SNOOZE_ALARM = "com.notifalarm.ACTION_SNOOZE_ALARM"
        const val ACTION_TRIGGER_SNOOZED = "com.notifalarm.ACTION_TRIGGER_SNOOZED"
        const val ACTION_ALARM_STATE_CHANGED = "com.notifalarm.ACTION_ALARM_STATE_CHANGED"

        const val EXTRA_PACKAGE_NAME = "extra_package_name"
        const val EXTRA_APP_NAME = "extra_app_name"
        const val EXTRA_TITLE = "extra_title"
        const val EXTRA_TEXT = "extra_text"
        const val EXTRA_TIMESTAMP = "extra_timestamp"

        private const val CHANNEL_ID = "notif_alarm_ringing_channel"
        private const val NOTIFICATION_ID = 4101
        private const val SNOOZE_REQUEST_CODE = 4102

        @Volatile
        var isRinging: Boolean = false
            private set

        @Volatile
        var snoozeUntilMs: Long = 0L
            private set

        @Volatile
        var currentAppName: String = ""
            private set

        @Volatile
        var currentPackageName: String = ""
            private set

        @Volatile
        var currentTitle: String = ""
            private set

        @Volatile
        var currentText: String = ""
            private set

        @Volatile
        var currentTimestamp: Long = 0L
            private set

        fun startAlarm(
            context: Context,
            packageName: String,
            appName: String,
            title: String,
            text: String
        ) {
            val intent = Intent(context, AlarmService::class.java).apply {
                action = ACTION_START_ALARM
                putExtra(EXTRA_PACKAGE_NAME, packageName)
                putExtra(EXTRA_APP_NAME, appName)
                putExtra(EXTRA_TITLE, title)
                putExtra(EXTRA_TEXT, text)
                putExtra(EXTRA_TIMESTAMP, System.currentTimeMillis())
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(intent)
            } else {
                context.startService(intent)
            }
        }

        fun dismissAlarm(context: Context) {
            val intent = Intent(context, AlarmService::class.java).apply {
                action = ACTION_DISMISS_ALARM
            }
            context.startService(intent)
        }

        fun snoozeAlarm(context: Context) {
            val intent = Intent(context, AlarmService::class.java).apply {
                action = ACTION_SNOOZE_ALARM
            }
            context.startService(intent)
        }
    }

    private var mediaPlayer: MediaPlayer? = null
    private var fallbackRingtone: Ringtone? = null
    private var wakeLock: PowerManager.WakeLock? = null
    private var previousAlarmVolume: Int? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        ensureChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_START_ALARM, ACTION_TRIGGER_SNOOZED -> {
                val pkg = intent.getStringExtra(EXTRA_PACKAGE_NAME) ?: currentPackageName.ifEmpty { packageName }
                val app = intent.getStringExtra(EXTRA_APP_NAME) ?: currentAppName.ifEmpty { "Selected App" }
                val title = intent.getStringExtra(EXTRA_TITLE) ?: currentTitle.ifEmpty { "Notification Alert" }
                val text = intent.getStringExtra(EXTRA_TEXT) ?: currentText
                val ts = intent.getLongExtra(EXTRA_TIMESTAMP, System.currentTimeMillis())

                currentPackageName = pkg
                currentAppName = app
                currentTitle = title
                currentText = text
                currentTimestamp = ts
                snoozeUntilMs = 0L

                val notification = buildAlarmNotification(app, title, text)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    startForeground(
                        NOTIFICATION_ID,
                        notification,
                        ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
                    )
                } else {
                    startForeground(NOTIFICATION_ID, notification)
                }

                startRinging()
                launchFullScreenAlarmActivity(pkg, app, title, text, ts)
                notifyStateChanged()
            }

            ACTION_SNOOZE_ALARM -> {
                scheduleSnooze()
                stopAudioAndVibration()
                releaseWakeLock()
                isRinging = false
                notifyStateChanged()
                stopForegroundCompat()
                stopSelf()
            }

            ACTION_DISMISS_ALARM -> {
                cancelPendingSnooze()
                snoozeUntilMs = 0L
                stopAudioAndVibration()
                releaseWakeLock()
                isRinging = false
                notifyStateChanged()
                stopForegroundCompat()
                stopSelf()
            }
        }
        return START_NOT_STICKY
    }

    override fun onDestroy() {
        stopAudioAndVibration()
        releaseWakeLock()
        isRinging = false
        super.onDestroy()
    }

    private fun startRinging() {
        if (isRinging) return
        isRinging = true
        acquireWakeLock()
        applyAlarmVolume()
        startAlarmAudio()
        if (AlarmPrefs.isVibrateEnabled(this)) {
            startVibration()
        }
    }

    private fun acquireWakeLock() {
        if (wakeLock?.isHeld == true) return
        val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager ?: return
        wakeLock = pm.newWakeLock(
            PowerManager.PARTIAL_WAKE_LOCK,
            "NotifAlarm:AlarmServiceWakeLock"
        ).apply {
            setReferenceCounted(false)
            acquire(10 * 60 * 1000L)
        }
    }

    private fun releaseWakeLock() {
        try {
            if (wakeLock?.isHeld == true) {
                wakeLock?.release()
            }
        } catch (_: Exception) {
        } finally {
            wakeLock = null
        }
    }

    private fun applyAlarmVolume() {
        try {
            val am = getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return
            if (previousAlarmVolume == null) {
                previousAlarmVolume = am.getStreamVolume(AudioManager.STREAM_ALARM)
            }
            val maxVol = am.getStreamMaxVolume(AudioManager.STREAM_ALARM)
            val pct = AlarmPrefs.getVolumePercent(this)
            val targetVol = ((maxVol * pct) / 100f).roundToInt().coerceIn(1, maxVol)
            am.setStreamVolume(AudioManager.STREAM_ALARM, targetVol, 0)
        } catch (_: Exception) {
        }
    }

    private fun restoreAlarmVolume() {
        try {
            val prev = previousAlarmVolume ?: return
            val am = getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return
            am.setStreamVolume(AudioManager.STREAM_ALARM, prev, 0)
        } catch (_: Exception) {
        } finally {
            previousAlarmVolume = null
        }
    }

    private fun startAlarmAudio() {
        stopAudioOnly()
        val alarmUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
            ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)
            ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)

        if (alarmUri == null) return

        val attrs = AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ALARM)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build()

        try {
            val player = MediaPlayer().apply {
                setAudioAttributes(attrs)
                setDataSource(this@AlarmService, alarmUri)
                isLooping = true
                prepare()
                start()
            }
            mediaPlayer = player
        } catch (_: Exception) {
            try {
                val ringtone = RingtoneManager.getRingtone(this, alarmUri)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                    ringtone?.audioAttributes = attrs
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    ringtone?.isLooping = true
                }
                ringtone?.play()
                fallbackRingtone = ringtone
            } catch (_: Exception) {
            }
        }
    }

    private fun startVibration() {
        try {
            val pattern = longArrayOf(0L, 650L, 350L)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val vm = getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
                val vibrator = vm?.defaultVibrator
                val effect = VibrationEffect.createWaveform(pattern, 0)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    val vibAttrs = VibrationAttributes.Builder()
                        .setUsage(VibrationAttributes.USAGE_ALARM)
                        .build()
                    vibrator?.vibrate(effect, vibAttrs)
                } else {
                    vibrator?.vibrate(effect)
                }
            } else {
                @Suppress("DEPRECATION")
                val vibrator = getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    vibrator?.vibrate(VibrationEffect.createWaveform(pattern, 0))
                } else {
                    @Suppress("DEPRECATION")
                    vibrator?.vibrate(pattern, 0)
                }
            }
        } catch (_: Exception) {
        }
    }

    private fun stopAudioOnly() {
        try {
            mediaPlayer?.let {
                if (it.isPlaying) it.stop()
                it.release()
            }
        } catch (_: Exception) {
        } finally {
            mediaPlayer = null
        }

        try {
            fallbackRingtone?.stop()
        } catch (_: Exception) {
        } finally {
            fallbackRingtone = null
        }
    }

    private fun stopAudioAndVibration() {
        stopAudioOnly()
        restoreAlarmVolume()
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val vm = getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
                vm?.defaultVibrator?.cancel()
            } else {
                @Suppress("DEPRECATION")
                val vibrator = getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
                vibrator?.cancel()
            }
        } catch (_: Exception) {
        }
    }

    private fun scheduleSnooze() {
        val snoozeMinutes = AlarmPrefs.getSnoozeMinutes(this)
        val triggerAt = System.currentTimeMillis() + snoozeMinutes * 60_000L
        snoozeUntilMs = triggerAt

        val alarmManager = getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
        val pendingIntent = buildSnoozePendingIntent()

        val canExact = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            alarmManager.canScheduleExactAlarms()
        } else {
            true
        }

        if (canExact) {
            alarmManager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pendingIntent)
        } else {
            alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pendingIntent)
        }
    }

    private fun cancelPendingSnooze() {
        val alarmManager = getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
        val pendingIntent = buildSnoozePendingIntent()
        alarmManager.cancel(pendingIntent)
    }

    private fun buildSnoozePendingIntent(): PendingIntent {
        val intent = Intent(this, AlarmService::class.java).apply {
            action = ACTION_TRIGGER_SNOOZED
            putExtra(EXTRA_PACKAGE_NAME, currentPackageName)
            putExtra(EXTRA_APP_NAME, currentAppName)
            putExtra(EXTRA_TITLE, currentTitle)
            putExtra(EXTRA_TEXT, currentText)
            putExtra(EXTRA_TIMESTAMP, System.currentTimeMillis())
        }
        val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            PendingIntent.getForegroundService(this, SNOOZE_REQUEST_CODE, intent, flags)
        } else {
            PendingIntent.getService(this, SNOOZE_REQUEST_CODE, intent, flags)
        }
    }

    private fun ensureChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            val channel = NotificationChannel(
                CHANNEL_ID,
                "Notification Alarms",
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "Full-screen alarm alerts triggered by selected app notifications"
                setBypassDnd(true)
                lockscreenVisibility = Notification.VISIBILITY_PUBLIC
                setSound(null, null)
                enableVibration(false)
            }
            nm.createNotificationChannel(channel)
        }
    }

    private fun buildAlarmNotification(appName: String, title: String, text: String): Notification {
        val fullScreenIntent = buildAlarmActivityIntent(
            currentPackageName,
            appName,
            title,
            text,
            currentTimestamp
        )
        val fullScreenPendingIntent = PendingIntent.getActivity(
            this,
            100,
            fullScreenIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val dismissIntent = Intent(this, AlarmService::class.java).apply {
            action = ACTION_DISMISS_ALARM
        }
        val dismissPendingIntent = PendingIntent.getService(
            this,
            101,
            dismissIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val snoozeIntent = Intent(this, AlarmService::class.java).apply {
            action = ACTION_SNOOZE_ALARM
        }
        val snoozePendingIntent = PendingIntent.getService(
            this,
            102,
            snoozeIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val summary = if (text.isNotBlank()) "$title — $text" else title

        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle("Alarm: $appName")
            .setContentText(summary.ifBlank { "Notification received from $appName" })
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOngoing(true)
            .setAutoCancel(false)
            .setContentIntent(fullScreenPendingIntent)
            .setFullScreenIntent(fullScreenPendingIntent, true)
            .addAction(0, "Dismiss", dismissPendingIntent)
            .addAction(0, "Snooze (${AlarmPrefs.getSnoozeMinutes(this)}m)", snoozePendingIntent)
            .build()
    }

    private fun buildAlarmActivityIntent(
        pkg: String,
        app: String,
        title: String,
        text: String,
        timestamp: Long
    ): Intent {
        return Intent(this, AlarmActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or
                Intent.FLAG_ACTIVITY_SINGLE_TOP or
                Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra(EXTRA_PACKAGE_NAME, pkg)
            putExtra(EXTRA_APP_NAME, app)
            putExtra(EXTRA_TITLE, title)
            putExtra(EXTRA_TEXT, text)
            putExtra(EXTRA_TIMESTAMP, timestamp)
        }
    }

    private fun launchFullScreenAlarmActivity(
        pkg: String,
        app: String,
        title: String,
        text: String,
        timestamp: Long
    ) {
        try {
            startActivity(buildAlarmActivityIntent(pkg, app, title, text, timestamp))
        } catch (_: Exception) {
            // Full-screen intent on the foreground notification remains active as fallback
        }
    }

    private fun notifyStateChanged() {
        val intent = Intent(ACTION_ALARM_STATE_CHANGED).apply {
            `package` = applicationContext.packageName
        }
        sendBroadcast(intent)
    }

    private fun stopForegroundCompat() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            stopForeground(STOP_FOREGROUND_REMOVE)
        } else {
            @Suppress("DEPRECATION")
            stopForeground(true)
        }
    }
}
