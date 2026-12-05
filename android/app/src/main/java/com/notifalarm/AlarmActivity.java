package com.notifalarm;

import android.app.KeyguardManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.TextView;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.content.ContextCompat;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

public class AlarmActivity extends AppCompatActivity {

    private TextView appNameText;
    private TextView notifTitleText;
    private TextView notifBodyText;
    private TextView timeText;
    private Button snoozeButton;
    private Button dismissButton;

    private final BroadcastReceiver stateReceiver =
            new BroadcastReceiver() {
                @Override
                public void onReceive(Context context, Intent intent) {
                    if (!AlarmService.isRinging) {
                        finish();
                    } else {
                        bindAlarmDetails(intent);
                    }
                }
            };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        configureLockScreenWindow();
        setContentView(R.layout.activity_alarm);

        appNameText = findViewById(R.id.alarm_app_name);
        notifTitleText = findViewById(R.id.alarm_notif_title);
        notifBodyText = findViewById(R.id.alarm_notif_body);
        timeText = findViewById(R.id.alarm_time_text);
        snoozeButton = findViewById(R.id.btn_snooze);
        dismissButton = findViewById(R.id.btn_dismiss);

        bindAlarmDetails(getIntent());

        dismissButton.setOnClickListener(
                v -> {
                    AlarmService.dismissAlarm(AlarmActivity.this);
                    finish();
                });

        snoozeButton.setOnClickListener(
                v -> {
                    AlarmService.snoozeAlarm(AlarmActivity.this);
                    finish();
                });
    }

    @Override
    protected void onStart() {
        super.onStart();
        IntentFilter filter = new IntentFilter(AlarmService.ACTION_ALARM_STATE_CHANGED);
        ContextCompat.registerReceiver(
                this, stateReceiver, filter, ContextCompat.RECEIVER_NOT_EXPORTED);
        if (!AlarmService.isRinging) {
            finish();
        }
    }

    @Override
    protected void onStop() {
        try {
            unregisterReceiver(stateReceiver);
        } catch (Exception ignored) {
        }
        super.onStop();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        bindAlarmDetails(intent);
    }

    @SuppressWarnings("deprecation")
    private void configureLockScreenWindow() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
            KeyguardManager km = (KeyguardManager) getSystemService(Context.KEYGUARD_SERVICE);
            if (km != null) {
                km.requestDismissKeyguard(this, null);
            }
        } else {
            getWindow()
                    .addFlags(
                            WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
                                    | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
                                    | WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD);
        }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }

    private void bindAlarmDetails(Intent sourceIntent) {
        String appName =
                sourceIntent != null
                        ? sourceIntent.getStringExtra(AlarmService.EXTRA_APP_NAME)
                        : null;
        if (appName == null || appName.trim().isEmpty()) {
            appName =
                    !AlarmService.currentAppName.trim().isEmpty()
                            ? AlarmService.currentAppName
                            : "Selected App";
        }

        String title =
                sourceIntent != null ? sourceIntent.getStringExtra(AlarmService.EXTRA_TITLE) : null;
        if (title == null || title.trim().isEmpty()) {
            title =
                    !AlarmService.currentTitle.trim().isEmpty()
                            ? AlarmService.currentTitle
                            : "New Notification";
        }

        String body =
                sourceIntent != null ? sourceIntent.getStringExtra(AlarmService.EXTRA_TEXT) : null;
        if (body == null || body.trim().isEmpty()) {
            body =
                    !AlarmService.currentText.trim().isEmpty()
                            ? AlarmService.currentText
                            : "Notification triggered your alarm.";
        }

        long ts =
                sourceIntent != null
                        ? sourceIntent.getLongExtra(AlarmService.EXTRA_TIMESTAMP, 0L)
                        : 0L;
        if (ts <= 0L) {
            ts =
                    AlarmService.currentTimestamp > 0L
                            ? AlarmService.currentTimestamp
                            : System.currentTimeMillis();
        }

        String formattedTime =
                new SimpleDateFormat("hh:mm a", Locale.getDefault()).format(new Date(ts));
        int snoozeMins = AlarmPrefs.getSnoozeMinutes(this);

        appNameText.setText(appName);
        notifTitleText.setText(title);
        notifBodyText.setText(body);
        timeText.setText("Triggered at " + formattedTime);
        snoozeButton.setText("Snooze (" + snoozeMins + " min)");
    }
}
