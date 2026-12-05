package com.notifalarm

import android.app.KeyguardManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Build
import android.os.Bundle
import android.view.WindowManager
import android.widget.Button
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

class AlarmActivity : AppCompatActivity() {

    private lateinit var appNameText: TextView
    private lateinit var notifTitleText: TextView
    private lateinit var notifBodyText: TextView
    private lateinit var timeText: TextView
    private lateinit var snoozeButton: Button
    private lateinit var dismissButton: Button

    private val stateReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            if (!AlarmService.isRinging) {
                finish()
            } else {
                bindAlarmDetails(intent)
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        configureLockScreenWindow()
        setContentView(R.layout.activity_alarm)

        appNameText = findViewById(R.id.alarm_app_name)
        notifTitleText = findViewById(R.id.alarm_notif_title)
        notifBodyText = findViewById(R.id.alarm_notif_body)
        timeText = findViewById(R.id.alarm_time_text)
        snoozeButton = findViewById(R.id.btn_snooze)
        dismissButton = findViewById(R.id.btn_dismiss)

        bindAlarmDetails(intent)

        dismissButton.setOnClickListener {
            AlarmService.dismissAlarm(this)
            finish()
        }

        snoozeButton.setOnClickListener {
            AlarmService.snoozeAlarm(this)
            finish()
        }
    }

    override fun onStart() {
        super.onStart()
        val filter = IntentFilter(AlarmService.ACTION_ALARM_STATE_CHANGED)
        ContextCompat.registerReceiver(
            this,
            stateReceiver,
            filter,
            ContextCompat.RECEIVER_NOT_EXPORTED
        )
        if (!AlarmService.isRinging) {
            finish()
        }
    }

    override fun onStop() {
        try {
            unregisterReceiver(stateReceiver)
        } catch (_: Exception) {
        }
        super.onStop()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        bindAlarmDetails(intent)
    }

    @Suppress("DEPRECATION")
    private fun configureLockScreenWindow() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true)
            setTurnScreenOn(true)
            val km = getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager
            km?.requestDismissKeyguard(this, null)
        } else {
            window.addFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
                    WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON or
                    WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD
            )
        }
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    }

    private fun bindAlarmDetails(sourceIntent: Intent?) {
        val appName = sourceIntent?.getStringExtra(AlarmService.EXTRA_APP_NAME)
            ?.takeIf { it.isNotBlank() }
            ?: AlarmService.currentAppName.ifBlank { "Selected App" }

        val title = sourceIntent?.getStringExtra(AlarmService.EXTRA_TITLE)
            ?.takeIf { it.isNotBlank() }
            ?: AlarmService.currentTitle.ifBlank { "New Notification" }

        val body = sourceIntent?.getStringExtra(AlarmService.EXTRA_TEXT)
            ?.takeIf { it.isNotBlank() }
            ?: AlarmService.currentText.ifBlank { "Notification triggered your alarm." }

        val ts = sourceIntent?.getLongExtra(AlarmService.EXTRA_TIMESTAMP, 0L)
            ?.takeIf { it > 0L }
            ?: AlarmService.currentTimestamp.takeIf { it > 0L }
            ?: System.currentTimeMillis()

        val formattedTime = SimpleDateFormat("hh:mm a", Locale.getDefault()).format(Date(ts))
        val snoozeMins = AlarmPrefs.getSnoozeMinutes(this)

        appNameText.text = appName
        notifTitleText.text = title
        notifBodyText.text = body
        timeText.text = "Triggered at $formattedTime"
        snoozeButton.text = "Snooze ($snoozeMins min)"
    }
}
