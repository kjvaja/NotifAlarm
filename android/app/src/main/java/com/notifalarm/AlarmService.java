package com.notifalarm;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.media.Ringtone;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.os.VibrationAttributes;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;
import androidx.core.content.ContextCompat;

public class AlarmService extends Service {

    public static final String ACTION_START_ALARM = "com.notifalarm.ACTION_START_ALARM";
    public static final String ACTION_DISMISS_ALARM = "com.notifalarm.ACTION_DISMISS_ALARM";
    public static final String ACTION_SNOOZE_ALARM = "com.notifalarm.ACTION_SNOOZE_ALARM";
    public static final String ACTION_TRIGGER_SNOOZED = "com.notifalarm.ACTION_TRIGGER_SNOOZED";
    public static final String ACTION_ALARM_STATE_CHANGED = "com.notifalarm.ACTION_ALARM_STATE_CHANGED";

    public static final String EXTRA_PACKAGE_NAME = "extra_package_name";
    public static final String EXTRA_APP_NAME = "extra_app_name";
    public static final String EXTRA_TITLE = "extra_title";
    public static final String EXTRA_TEXT = "extra_text";
    public static final String EXTRA_TIMESTAMP = "extra_timestamp";

    private static final String CHANNEL_ID = "notif_alarm_ringing_channel";
    private static final int NOTIFICATION_ID = 4101;
    private static final int SNOOZE_REQUEST_CODE = 4102;

    public static volatile boolean isRinging = false;
    public static volatile long snoozeUntilMs = 0L;
    public static volatile String currentAppName = "";
    public static volatile String currentPackageName = "";
    public static volatile String currentTitle = "";
    public static volatile String currentText = "";
    public static volatile long currentTimestamp = 0L;

    private MediaPlayer mediaPlayer;
    private Ringtone fallbackRingtone;
    private PowerManager.WakeLock wakeLock;
    private Integer previousAlarmVolume;

    public static void startAlarm(
            Context context,
            String packageName,
            String appName,
            String title,
            String text) {
        Intent intent = new Intent(context, AlarmService.class);
        intent.setAction(ACTION_START_ALARM);
        intent.putExtra(EXTRA_PACKAGE_NAME, packageName);
        intent.putExtra(EXTRA_APP_NAME, appName);
        intent.putExtra(EXTRA_TITLE, title);
        intent.putExtra(EXTRA_TEXT, text);
        intent.putExtra(EXTRA_TIMESTAMP, System.currentTimeMillis());
        ContextCompat.startForegroundService(context, intent);
    }

    public static void dismissAlarm(Context context) {
        Intent intent = new Intent(context, AlarmService.class);
        intent.setAction(ACTION_DISMISS_ALARM);
        context.startService(intent);
    }

    public static void snoozeAlarm(Context context) {
        Intent intent = new Intent(context, AlarmService.class);
        intent.setAction(ACTION_SNOOZE_ALARM);
        context.startService(intent);
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        ensureChannel();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : null;
        if (ACTION_START_ALARM.equals(action) || ACTION_TRIGGER_SNOOZED.equals(action)) {
            String pkg = intent.getStringExtra(EXTRA_PACKAGE_NAME);
            if (pkg == null || pkg.isEmpty()) {
                pkg = !currentPackageName.isEmpty() ? currentPackageName : getPackageName();
            }
            String app = intent.getStringExtra(EXTRA_APP_NAME);
            if (app == null || app.isEmpty()) {
                app = !currentAppName.isEmpty() ? currentAppName : "Selected App";
            }
            String title = intent.getStringExtra(EXTRA_TITLE);
            if (title == null || title.isEmpty()) {
                title = !currentTitle.isEmpty() ? currentTitle : "Notification Alert";
            }
            String text = intent.getStringExtra(EXTRA_TEXT);
            if (text == null) {
                text = currentText;
            }
            long ts = intent.getLongExtra(EXTRA_TIMESTAMP, System.currentTimeMillis());

            currentPackageName = pkg;
            currentAppName = app;
            currentTitle = title;
            currentText = text;
            currentTimestamp = ts;
            snoozeUntilMs = 0L;

            Notification notification = buildAlarmNotification(app, title, text);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(
                        NOTIFICATION_ID,
                        notification,
                        ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
            } else {
                startForeground(NOTIFICATION_ID, notification);
            }

            startRinging();
            launchFullScreenAlarmActivity(pkg, app, title, text, ts);
            notifyStateChanged();
        } else if (ACTION_SNOOZE_ALARM.equals(action)) {
            scheduleSnooze();
            stopAudioAndVibration();
            releaseWakeLock();
            isRinging = false;
            notifyStateChanged();
            ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE);
            stopSelf();
        } else if (ACTION_DISMISS_ALARM.equals(action)) {
            cancelPendingSnooze();
            snoozeUntilMs = 0L;
            stopAudioAndVibration();
            releaseWakeLock();
            isRinging = false;
            notifyStateChanged();
            ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE);
            stopSelf();
        }
        return START_NOT_STICKY;
    }

    @Override
    public void onDestroy() {
        stopAudioAndVibration();
        releaseWakeLock();
        isRinging = false;
        super.onDestroy();
    }

    private void startRinging() {
        if (isRinging) {
            return;
        }
        isRinging = true;
        acquireWakeLock();
        applyAlarmVolume();
        startAlarmAudio();
        if (AlarmPrefs.isVibrateEnabled(this)) {
            startVibration();
        }
    }

    private void acquireWakeLock() {
        if (wakeLock != null && wakeLock.isHeld()) {
            return;
        }
        PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
        if (pm == null) {
            return;
        }
        wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "NotifyRing:AlarmServiceWakeLock");
        wakeLock.setReferenceCounted(false);
        wakeLock.acquire(10 * 60 * 1000L);
    }

    private void releaseWakeLock() {
        try {
            if (wakeLock != null && wakeLock.isHeld()) {
                wakeLock.release();
            }
        } catch (Exception ignored) {
        } finally {
            wakeLock = null;
        }
    }

    private void applyAlarmVolume() {
        try {
            AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
            if (am == null) {
                return;
            }
            if (previousAlarmVolume == null) {
                previousAlarmVolume = am.getStreamVolume(AudioManager.STREAM_ALARM);
            }
            int maxVol = am.getStreamMaxVolume(AudioManager.STREAM_ALARM);
            int pct = AlarmPrefs.getVolumePercent(this);
            int targetVol = Math.max(1, Math.min(maxVol, Math.round((maxVol * pct) / 100f)));
            am.setStreamVolume(AudioManager.STREAM_ALARM, targetVol, 0);
        } catch (Exception ignored) {
        }
    }

    private void restoreAlarmVolume() {
        try {
            if (previousAlarmVolume == null) {
                return;
            }
            AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
            if (am != null) {
                am.setStreamVolume(AudioManager.STREAM_ALARM, previousAlarmVolume, 0);
            }
        } catch (Exception ignored) {
        } finally {
            previousAlarmVolume = null;
        }
    }

    private void startAlarmAudio() {
        stopAudioOnly();
        Uri defaultUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
        if (defaultUri == null) {
            defaultUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE);
        }
        if (defaultUri == null) {
            defaultUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
        }

        String savedToneUri = AlarmPrefs.getAlarmToneUri(this);
        Uri preferredUri = null;
        if (savedToneUri != null && !savedToneUri.trim().isEmpty()) {
            try {
                preferredUri = Uri.parse(savedToneUri);
            } catch (Exception ignored) {
            }
        }
        Uri alarmUri = preferredUri != null ? preferredUri : defaultUri;
        if (alarmUri == null) {
            return;
        }

        AudioAttributes attrs =
                new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_ALARM)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .build();

        if (tryStartMediaPlayer(alarmUri, attrs)) {
            return;
        }
        if (preferredUri != null && defaultUri != null && !preferredUri.equals(defaultUri)) {
            if (tryStartMediaPlayer(defaultUri, attrs)) {
                return;
            }
            alarmUri = defaultUri;
        }
        try {
            Ringtone ringtone = RingtoneManager.getRingtone(this, alarmUri);
            if (ringtone != null) {
                ringtone.setAudioAttributes(attrs);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    ringtone.setLooping(true);
                }
                ringtone.play();
                fallbackRingtone = ringtone;
            }
        } catch (Exception ignored) {
        }
    }

    private boolean tryStartMediaPlayer(Uri uri, AudioAttributes attrs) {
        MediaPlayer player = new MediaPlayer();
        try {
            player.setAudioAttributes(attrs);
            player.setDataSource(this, uri);
            player.setLooping(true);
            player.prepare();
            player.start();
            mediaPlayer = player;
            return true;
        } catch (Exception e) {
            try {
                player.release();
            } catch (Exception ignored) {
            }
            return false;
        }
    }

    @SuppressWarnings("deprecation")
    private void startVibration() {
        try {
            long[] pattern = new long[] {0L, 650L, 350L};
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                VibratorManager vm =
                        (VibratorManager) getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
                Vibrator vibrator = vm != null ? vm.getDefaultVibrator() : null;
                if (vibrator == null) {
                    return;
                }
                VibrationEffect effect = VibrationEffect.createWaveform(pattern, 0);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    VibrationAttributes vibAttrs =
                            new VibrationAttributes.Builder()
                                    .setUsage(VibrationAttributes.USAGE_ALARM)
                                    .build();
                    vibrator.vibrate(effect, vibAttrs);
                } else {
                    vibrator.vibrate(effect);
                }
            } else {
                Vibrator vibrator = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
                if (vibrator == null) {
                    return;
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    vibrator.vibrate(VibrationEffect.createWaveform(pattern, 0));
                } else {
                    vibrator.vibrate(pattern, 0);
                }
            }
        } catch (Exception ignored) {
        }
    }

    private void stopAudioOnly() {
        try {
            if (mediaPlayer != null) {
                if (mediaPlayer.isPlaying()) {
                    mediaPlayer.stop();
                }
                mediaPlayer.release();
            }
        } catch (Exception ignored) {
        } finally {
            mediaPlayer = null;
        }

        try {
            if (fallbackRingtone != null) {
                fallbackRingtone.stop();
            }
        } catch (Exception ignored) {
        } finally {
            fallbackRingtone = null;
        }
    }

    @SuppressWarnings("deprecation")
    private void stopAudioAndVibration() {
        stopAudioOnly();
        restoreAlarmVolume();
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                VibratorManager vm =
                        (VibratorManager) getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
                if (vm != null) {
                    vm.getDefaultVibrator().cancel();
                }
            } else {
                Vibrator vibrator = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
                if (vibrator != null) {
                    vibrator.cancel();
                }
            }
        } catch (Exception ignored) {
        }
    }

    private void scheduleSnooze() {
        int snoozeMinutes = AlarmPrefs.getSnoozeMinutes(this);
        long triggerAt = System.currentTimeMillis() + snoozeMinutes * 60_000L;
        snoozeUntilMs = triggerAt;

        AlarmManager alarmManager = (AlarmManager) getSystemService(Context.ALARM_SERVICE);
        if (alarmManager == null) {
            return;
        }
        PendingIntent pendingIntent = buildSnoozePendingIntent();

        boolean canExact =
                Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarmManager.canScheduleExactAlarms();

        if (canExact) {
            alarmManager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pendingIntent);
        } else {
            alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pendingIntent);
        }
    }

    private void cancelPendingSnooze() {
        AlarmManager alarmManager = (AlarmManager) getSystemService(Context.ALARM_SERVICE);
        if (alarmManager != null) {
            alarmManager.cancel(buildSnoozePendingIntent());
        }
    }

    private PendingIntent buildSnoozePendingIntent() {
        Intent intent = new Intent(this, AlarmService.class);
        intent.setAction(ACTION_TRIGGER_SNOOZED);
        intent.putExtra(EXTRA_PACKAGE_NAME, currentPackageName);
        intent.putExtra(EXTRA_APP_NAME, currentAppName);
        intent.putExtra(EXTRA_TITLE, currentTitle);
        intent.putExtra(EXTRA_TEXT, currentText);
        intent.putExtra(EXTRA_TIMESTAMP, System.currentTimeMillis());

        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            return PendingIntent.getForegroundService(this, SNOOZE_REQUEST_CODE, intent, flags);
        }
        return PendingIntent.getService(this, SNOOZE_REQUEST_CODE, intent, flags);
    }

    private void ensureChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager nm =
                    (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) {
                return;
            }
            NotificationChannel channel =
                    new NotificationChannel(
                            CHANNEL_ID, "Notification Alarms", NotificationManager.IMPORTANCE_HIGH);
            channel.setDescription(
                    "Full-screen alarm alerts triggered by selected app notifications");
            channel.setBypassDnd(true);
            channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            channel.setSound(null, null);
            channel.enableVibration(false);
            nm.createNotificationChannel(channel);
        }
    }

    private Notification buildAlarmNotification(String appName, String title, String text) {
        Intent fullScreenIntent =
                buildAlarmActivityIntent(
                        currentPackageName, appName, title, text, currentTimestamp);
        PendingIntent fullScreenPendingIntent =
                PendingIntent.getActivity(
                        this,
                        100,
                        fullScreenIntent,
                        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        Intent dismissIntent = new Intent(this, AlarmService.class);
        dismissIntent.setAction(ACTION_DISMISS_ALARM);
        PendingIntent dismissPendingIntent =
                PendingIntent.getService(
                        this,
                        101,
                        dismissIntent,
                        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        Intent snoozeIntent = new Intent(this, AlarmService.class);
        snoozeIntent.setAction(ACTION_SNOOZE_ALARM);
        PendingIntent snoozePendingIntent =
                PendingIntent.getService(
                        this,
                        102,
                        snoozeIntent,
                        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        String summary = (text != null && !text.trim().isEmpty()) ? title + " — " + text : title;
        if (summary == null || summary.trim().isEmpty()) {
            summary = "Notification received from " + appName;
        }

        return new NotificationCompat.Builder(this, CHANNEL_ID)
                .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
                .setContentTitle("Alarm: " + appName)
                .setContentText(summary)
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setOngoing(true)
                .setAutoCancel(false)
                .setContentIntent(fullScreenPendingIntent)
                .setFullScreenIntent(fullScreenPendingIntent, true)
                .addAction(0, "Dismiss", dismissPendingIntent)
                .addAction(
                        0,
                        "Snooze (" + AlarmPrefs.getSnoozeMinutes(this) + "m)",
                        snoozePendingIntent)
                .build();
    }

    private Intent buildAlarmActivityIntent(
            String pkg, String app, String title, String text, long timestamp) {
        Intent intent = new Intent(this, AlarmActivity.class);
        intent.setFlags(
                Intent.FLAG_ACTIVITY_NEW_TASK
                        | Intent.FLAG_ACTIVITY_SINGLE_TOP
                        | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        intent.putExtra(EXTRA_PACKAGE_NAME, pkg);
        intent.putExtra(EXTRA_APP_NAME, app);
        intent.putExtra(EXTRA_TITLE, title);
        intent.putExtra(EXTRA_TEXT, text);
        intent.putExtra(EXTRA_TIMESTAMP, timestamp);
        return intent;
    }

    private void launchFullScreenAlarmActivity(
            String pkg, String app, String title, String text, long timestamp) {
        try {
            startActivity(buildAlarmActivityIntent(pkg, app, title, text, timestamp));
        } catch (Exception ignored) {
            // Full-screen intent on the foreground notification remains active as fallback
        }
    }

    private void notifyStateChanged() {
        Intent intent = new Intent(ACTION_ALARM_STATE_CHANGED);
        intent.setPackage(getApplicationContext().getPackageName());
        sendBroadcast(intent);
    }
}
