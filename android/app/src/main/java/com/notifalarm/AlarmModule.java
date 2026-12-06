package com.notifalarm;

import android.Manifest;
import android.app.Activity;
import android.app.NotificationManager;
import android.app.TimePickerDialog;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.drawable.Drawable;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.OpenableColumns;
import android.provider.Settings;
import android.text.format.DateFormat;
import android.util.Base64;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import com.facebook.react.bridge.Arguments;
import com.facebook.react.bridge.BaseActivityEventListener;
import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;
import com.facebook.react.bridge.ReadableArray;
import com.facebook.react.bridge.ReadableMap;
import com.facebook.react.bridge.UiThreadUtil;
import com.facebook.react.bridge.WritableArray;
import com.facebook.react.bridge.WritableMap;
import com.facebook.react.modules.core.DeviceEventManagerModule;
import java.io.ByteArrayOutputStream;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import org.json.JSONObject;

public class AlarmModule extends ReactContextBaseJavaModule {

    private static final int PICK_AUDIO_REQUEST_CODE = 4201;

    private final ReactApplicationContext reactContext;
    private final ExecutorService ioExecutor = Executors.newSingleThreadExecutor();
    private boolean receiverRegistered = false;
    private boolean activityListenerRegistered = false;
    private Promise pendingAudioPickerPromise;
    private MediaPlayer previewPlayer;

    private final BroadcastReceiver stateReceiver =
            new BroadcastReceiver() {
                @Override
                public void onReceive(Context context, Intent intent) {
                    emitStateChanged();
                }
            };

    private final BaseActivityEventListener activityEventListener =
            new BaseActivityEventListener() {
                @Override
                public void onActivityResult(
                        Activity activity,
                        int requestCode,
                        int resultCode,
                        @Nullable Intent data) {
                    if (requestCode != PICK_AUDIO_REQUEST_CODE) {
                        return;
                    }
                    Promise promise = pendingAudioPickerPromise;
                    pendingAudioPickerPromise = null;
                    if (promise == null) {
                        return;
                    }
                    if (resultCode != Activity.RESULT_OK || data == null || data.getData() == null) {
                        promise.resolve(null);
                        return;
                    }
                    Uri uri = data.getData();
                    try {
                        reactContext
                                .getContentResolver()
                                .takePersistableUriPermission(
                                        uri, Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    } catch (Exception ignored) {
                    }
                    String displayName = resolveAudioDisplayName(uri);
                    AlarmPrefs.setAlarmTone(reactContext, uri.toString(), displayName, true);
                    promise.resolve(buildStateMap());
                }
            };

    public AlarmModule(ReactApplicationContext reactContext) {
        super(reactContext);
        this.reactContext = reactContext;
    }

    @NonNull
    @Override
    public String getName() {
        return "AlarmModule";
    }

    @Override
    public void initialize() {
        super.initialize();
        if (!receiverRegistered) {
            IntentFilter filter = new IntentFilter(AlarmService.ACTION_ALARM_STATE_CHANGED);
            ContextCompat.registerReceiver(
                    reactContext, stateReceiver, filter, ContextCompat.RECEIVER_NOT_EXPORTED);
            receiverRegistered = true;
        }
        if (!activityListenerRegistered) {
            reactContext.addActivityEventListener(activityEventListener);
            activityListenerRegistered = true;
        }
    }

    @Override
    public void invalidate() {
        stopPreviewInternal();
        if (receiverRegistered) {
            try {
                reactContext.unregisterReceiver(stateReceiver);
            } catch (Exception ignored) {
            }
            receiverRegistered = false;
        }
        if (activityListenerRegistered) {
            reactContext.removeActivityEventListener(activityEventListener);
            activityListenerRegistered = false;
        }
        ioExecutor.shutdownNow();
        super.invalidate();
    }

    @ReactMethod
    public void addListener(String eventName) {
        // Required for RN NativeEventEmitter
    }

    @ReactMethod
    public void removeListeners(int count) {
        // Required for RN NativeEventEmitter
    }

    @ReactMethod
    public void getPermissionStatus(Promise promise) {
        try {
            boolean listenerEnabled =
                    NotificationManagerCompat.getEnabledListenerPackages(reactContext)
                            .contains(reactContext.getPackageName());

            boolean postNotifGranted = true;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                postNotifGranted =
                        ContextCompat.checkSelfPermission(
                                        reactContext, Manifest.permission.POST_NOTIFICATIONS)
                                == PackageManager.PERMISSION_GRANTED;
            }

            boolean batteryIgnored = true;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                PowerManager pm =
                        (PowerManager) reactContext.getSystemService(Context.POWER_SERVICE);
                batteryIgnored =
                        pm != null
                                && pm.isIgnoringBatteryOptimizations(
                                        reactContext.getPackageName());
            }

            boolean fullScreenGranted = true;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                NotificationManager nm = reactContext.getSystemService(NotificationManager.class);
                fullScreenGranted = nm == null || nm.canUseFullScreenIntent();
            }

            WritableMap map = Arguments.createMap();
            map.putBoolean("notificationListenerEnabled", listenerEnabled);
            map.putBoolean("postNotificationsGranted", postNotifGranted);
            map.putBoolean("batteryOptimizationIgnored", batteryIgnored);
            map.putBoolean("fullScreenIntentGranted", fullScreenGranted);
            promise.resolve(map);
        } catch (Exception e) {
            promise.reject("PERM_STATUS_ERROR", e.getMessage(), e);
        }
    }

    @ReactMethod
    public void openNotificationListenerSettings(Promise promise) {
        try {
            Intent intent = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            reactContext.startActivity(intent);
            promise.resolve(true);
        } catch (Exception e) {
            promise.reject("OPEN_SETTINGS_ERROR", e.getMessage(), e);
        }
    }

    @ReactMethod
    public void openFullScreenIntentSettings(Promise promise) {
        try {
            Intent intent;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                intent = new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT);
            } else {
                intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
            }
            intent.setData(Uri.parse("package:" + reactContext.getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            reactContext.startActivity(intent);
            promise.resolve(true);
        } catch (Exception e) {
            promise.reject("OPEN_FSI_ERROR", e.getMessage(), e);
        }
    }

    @ReactMethod
    public void openBatteryOptimizationSettings(Promise promise) {
        try {
            Intent intent;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
                intent.setData(Uri.parse("package:" + reactContext.getPackageName()));
            } else {
                intent = new Intent(Settings.ACTION_SETTINGS);
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            reactContext.startActivity(intent);
            promise.resolve(true);
        } catch (Exception e) {
            try {
                Intent fallback = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
                fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                reactContext.startActivity(fallback);
                promise.resolve(true);
            } catch (Exception ex) {
                promise.reject("OPEN_BATTERY_ERROR", ex.getMessage(), ex);
            }
        }
    }

    @SuppressWarnings("deprecation")
    @ReactMethod
    public void getInstalledApps(Promise promise) {
        if (!AlarmPrefs.hasInstalledAppsConsent(reactContext)) {
            promise.resolve(Arguments.createArray());
            return;
        }
        ioExecutor.execute(
                () -> {
                    try {
                        PackageManager pm = reactContext.getPackageManager();
                        Intent launcherIntent = new Intent(Intent.ACTION_MAIN);
                        launcherIntent.addCategory(Intent.CATEGORY_LAUNCHER);

                        List<ResolveInfo> resolved;
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                            resolved =
                                    pm.queryIntentActivities(
                                            launcherIntent,
                                            PackageManager.ResolveInfoFlags.of(0));
                        } else {
                            resolved = pm.queryIntentActivities(launcherIntent, 0);
                        }

                        Set<String> seen = new HashSet<>();
                        List<WritableMap> apps = new ArrayList<>();
                        String selfPackage = reactContext.getPackageName();

                        for (ResolveInfo info : resolved) {
                            if (info.activityInfo == null) {
                                continue;
                            }
                            String pkg = info.activityInfo.packageName;
                            if (pkg == null || pkg.equals(selfPackage) || !seen.add(pkg)) {
                                continue;
                            }

                            ApplicationInfo appInfo = info.activityInfo.applicationInfo;
                            CharSequence labelCs = info.loadLabel(pm);
                            String label =
                                    labelCs != null && !labelCs.toString().trim().isEmpty()
                                            ? labelCs.toString().trim()
                                            : pkg;
                            boolean isSystem =
                                    (appInfo.flags & ApplicationInfo.FLAG_SYSTEM) != 0;
                            String iconUri = drawableToBase64Uri(info.loadIcon(pm));

                            WritableMap item = Arguments.createMap();
                            item.putString("packageName", pkg);
                            item.putString("appName", label);
                            item.putBoolean("isSystemApp", isSystem);
                            item.putString("iconUri", iconUri);
                            apps.add(item);
                        }

                        Set<String> selected = AlarmPrefs.getSelectedPackages(reactContext);
                        for (String pkg : selected) {
                            if (pkg.equals(selfPackage) || !seen.add(pkg)) {
                                continue;
                            }
                            try {
                                ApplicationInfo appInfo;
                                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                                    appInfo =
                                            pm.getApplicationInfo(
                                                    pkg, PackageManager.ApplicationInfoFlags.of(0));
                                } else {
                                    appInfo = pm.getApplicationInfo(pkg, 0);
                                }
                                String label = pm.getApplicationLabel(appInfo).toString();
                                String iconUri = drawableToBase64Uri(pm.getApplicationIcon(appInfo));
                                WritableMap item = Arguments.createMap();
                                item.putString("packageName", pkg);
                                item.putString("appName", label);
                                item.putBoolean(
                                        "isSystemApp",
                                        (appInfo.flags & ApplicationInfo.FLAG_SYSTEM) != 0);
                                item.putString("iconUri", iconUri);
                                apps.add(item);
                            } catch (Exception ignored) {
                            }
                        }

                        Collections.sort(
                                apps,
                                (a, b) -> {
                                    String nameA = a.getString("appName");
                                    String nameB = b.getString("appName");
                                    String lowerA =
                                            nameA != null ? nameA.toLowerCase(Locale.ROOT) : "";
                                    String lowerB =
                                            nameB != null ? nameB.toLowerCase(Locale.ROOT) : "";
                                    return lowerA.compareTo(lowerB);
                                });

                        WritableArray result = Arguments.createArray();
                        for (WritableMap item : apps) {
                            result.pushMap(item);
                        }
                        promise.resolve(result);
                    } catch (Exception e) {
                        promise.reject("LIST_APPS_ERROR", e.getMessage(), e);
                    }
                });
    }

    @ReactMethod
    public void getState(Promise promise) {
        try {
            promise.resolve(buildStateMap());
        } catch (Exception e) {
            promise.reject("GET_STATE_ERROR", e.getMessage(), e);
        }
    }

    @ReactMethod
    public void setMonitoringEnabled(boolean enabled, Promise promise) {
        try {
            AlarmPrefs.setMonitoringEnabled(reactContext, enabled);
            promise.resolve(buildStateMap());
        } catch (Exception e) {
            promise.reject("SET_MONITORING_ERROR", e.getMessage(), e);
        }
    }

    @ReactMethod
    public void setSelectedPackages(ReadableArray packages, Promise promise) {
        try {
            Set<String> set = new HashSet<>();
            for (int i = 0; i < packages.size(); i++) {
                String pkg = packages.getString(i);
                if (pkg != null) {
                    set.add(pkg);
                }
            }
            AlarmPrefs.setSelectedPackages(reactContext, set);
            promise.resolve(buildStateMap());
        } catch (Exception e) {
            promise.reject("SET_PACKAGES_ERROR", e.getMessage(), e);
        }
    }

    @ReactMethod
    public void saveAddedPackages(ReadableArray packages, Promise promise) {
        try {
            Set<String> prevAdded = AlarmPrefs.getAddedPackages(reactContext);
            Set<String> prevEnabled = AlarmPrefs.getSelectedPackages(reactContext);
            Set<String> newAdded = new HashSet<>();
            Set<String> newEnabled = new HashSet<>();

            for (int i = 0; i < packages.size(); i++) {
                String pkg = packages.getString(i);
                if (pkg == null) {
                    continue;
                }
                newAdded.add(pkg);
                // Keep existing ON/OFF state; newly added apps default to ON
                if (!prevAdded.contains(pkg) || prevEnabled.contains(pkg)) {
                    newEnabled.add(pkg);
                }
            }

            AlarmPrefs.setAddedPackages(reactContext, newAdded);
            AlarmPrefs.setSelectedPackages(reactContext, newEnabled);
            promise.resolve(buildStateMap());
        } catch (Exception e) {
            promise.reject("SAVE_ADDED_PACKAGES_ERROR", e.getMessage(), e);
        }
    }

    @ReactMethod
    public void updateSettings(ReadableMap settings, Promise promise) {
        try {
            if (settings.hasKey("volumePercent")) {
                AlarmPrefs.setVolumePercent(reactContext, settings.getInt("volumePercent"));
            }
            if (settings.hasKey("snoozeMinutes")) {
                AlarmPrefs.setSnoozeMinutes(reactContext, settings.getInt("snoozeMinutes"));
            }
            if (settings.hasKey("vibrateEnabled")) {
                AlarmPrefs.setVibrateEnabled(reactContext, settings.getBoolean("vibrateEnabled"));
            }
            if (settings.hasKey("themeMode")) {
                AlarmPrefs.setThemeMode(reactContext, settings.getString("themeMode"));
            }
            if (settings.hasKey("appListLimit")) {
                AlarmPrefs.setAppListLimit(reactContext, settings.getInt("appListLimit"));
            }
            promise.resolve(buildStateMap());
        } catch (Exception e) {
            promise.reject("UPDATE_SETTINGS_ERROR", e.getMessage(), e);
        }
    }

    @ReactMethod
    public void setInstalledAppsConsent(boolean granted, Promise promise) {
        try {
            AlarmPrefs.setInstalledAppsConsent(reactContext, granted);
            promise.resolve(buildStateMap());
        } catch (Exception e) {
            promise.reject("SET_CONSENT_ERROR", e.getMessage(), e);
        }
    }

    @ReactMethod
    public void setAppSchedule(
            String packageName,
            boolean enabled,
            int startMinutes,
            int endMinutes,
            Promise promise) {
        try {
            AlarmPrefs.setAppSchedule(reactContext, packageName, enabled, startMinutes, endMinutes);
            promise.resolve(buildStateMap());
        } catch (Exception e) {
            promise.reject("SET_APP_SCHEDULE_ERROR", e.getMessage(), e);
        }
    }

    @ReactMethod
    public void getAlarmRingtones(Promise promise) {
        ioExecutor.execute(
                () -> {
                    try {
                        WritableArray result = Arguments.createArray();
                        Set<String> seenUris = new HashSet<>();

                        WritableMap defItem = Arguments.createMap();
                        defItem.putString("uri", "");
                        defItem.putString("title", "System Default Alarm");
                        defItem.putString("category", "Default");
                        result.pushMap(defItem);

                        collectRingtones(RingtoneManager.TYPE_ALARM, "Alarm", seenUris, result);
                        collectRingtones(
                                RingtoneManager.TYPE_RINGTONE, "Ringtone", seenUris, result);

                        promise.resolve(result);
                    } catch (Exception e) {
                        promise.reject("LIST_RINGTONES_ERROR", e.getMessage(), e);
                    }
                });
    }

    @ReactMethod
    public void setAlarmTone(String uri, String title, boolean isCustom, Promise promise) {
        try {
            stopPreviewInternal();
            AlarmPrefs.setAlarmTone(reactContext, uri, title, isCustom);
            promise.resolve(buildStateMap());
        } catch (Exception e) {
            promise.reject("SET_ALARM_TONE_ERROR", e.getMessage(), e);
        }
    }

    @ReactMethod
    public void pickCustomAlarmTone(Promise promise) {
        UiThreadUtil.runOnUiThread(
                () -> {
                    Activity activity = reactContext.getCurrentActivity();
                    if (activity == null || activity.isFinishing()) {
                        promise.reject("NO_ACTIVITY", "No active screen to open file picker.");
                        return;
                    }
                    if (pendingAudioPickerPromise != null) {
                        pendingAudioPickerPromise.resolve(null);
                        pendingAudioPickerPromise = null;
                    }
                    pendingAudioPickerPromise = promise;
                    try {
                        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                        intent.addCategory(Intent.CATEGORY_OPENABLE);
                        intent.setType("audio/*");
                        intent.addFlags(
                                Intent.FLAG_GRANT_READ_URI_PERMISSION
                                        | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
                        activity.startActivityForResult(intent, PICK_AUDIO_REQUEST_CODE);
                    } catch (Exception e) {
                        pendingAudioPickerPromise = null;
                        promise.reject("OPEN_AUDIO_PICKER_ERROR", e.getMessage(), e);
                    }
                });
    }

    @ReactMethod
    public void previewRingtone(String uriString, Promise promise) {
        ioExecutor.execute(
                () -> {
                    try {
                        stopPreviewInternal();
                        Uri targetUri;
                        if (uriString == null || uriString.trim().isEmpty()) {
                            targetUri =
                                    RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
                            if (targetUri == null) {
                                targetUri =
                                        RingtoneManager.getDefaultUri(
                                                RingtoneManager.TYPE_RINGTONE);
                            }
                        } else {
                            targetUri = Uri.parse(uriString);
                        }
                        if (targetUri == null) {
                            promise.resolve(false);
                            return;
                        }
                        AudioAttributes attrs =
                                new AudioAttributes.Builder()
                                        .setUsage(AudioAttributes.USAGE_ALARM)
                                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                                        .build();
                        MediaPlayer player = new MediaPlayer();
                        player.setAudioAttributes(attrs);
                        player.setDataSource(reactContext, targetUri);
                        player.setOnCompletionListener(mp -> stopPreviewInternal());
                        player.prepare();
                        player.start();
                        synchronized (this) {
                            previewPlayer = player;
                        }
                        promise.resolve(true);
                    } catch (Exception e) {
                        stopPreviewInternal();
                        promise.reject("PREVIEW_RINGTONE_ERROR", e.getMessage(), e);
                    }
                });
    }

    @ReactMethod
    public void stopPreview(Promise promise) {
        stopPreviewInternal();
        promise.resolve(true);
    }

    @ReactMethod
    public void openTimePicker(int initialMinutes, Promise promise) {
        UiThreadUtil.runOnUiThread(
                () -> {
                    Activity activity = reactContext.getCurrentActivity();
                    if (activity == null || activity.isFinishing()) {
                        promise.resolve(-1);
                        return;
                    }
                    int normalized = ((initialMinutes % 1440) + 1440) % 1440;
                    int hour = normalized / 60;
                    int minute = normalized % 60;
                    boolean is24Hour = DateFormat.is24HourFormat(activity);
                    AtomicBoolean settled = new AtomicBoolean(false);

                    TimePickerDialog dialog =
                            new TimePickerDialog(
                                    activity,
                                    (view, selectedHour, selectedMinute) -> {
                                        if (settled.compareAndSet(false, true)) {
                                            promise.resolve(selectedHour * 60 + selectedMinute);
                                        }
                                    },
                                    hour,
                                    minute,
                                    is24Hour);
                    dialog.setOnCancelListener(
                            d -> {
                                if (settled.compareAndSet(false, true)) {
                                    promise.resolve(-1);
                                }
                            });
                    dialog.setOnDismissListener(
                            d -> {
                                if (settled.compareAndSet(false, true)) {
                                    promise.resolve(-1);
                                }
                            });
                    dialog.show();
                });
    }

    @ReactMethod
    public void testAlarm(Promise promise) {
        try {
            AlarmPrefs.addHistory(
                    reactContext,
                    reactContext.getPackageName(),
                    "NotiAlarm Test",
                    "Sample Notification",
                    "This is how a selected app notification will wake you up.",
                    System.currentTimeMillis());
            AlarmService.startAlarm(
                    reactContext,
                    reactContext.getPackageName(),
                    "NotiAlarm Test",
                    "Sample Notification",
                    "Tap Dismiss to stop or Snooze to test the delay.");
            promise.resolve(true);
        } catch (Exception e) {
            promise.reject("TEST_ALARM_ERROR", e.getMessage(), e);
        }
    }

    @ReactMethod
    public void dismissAlarm(Promise promise) {
        try {
            AlarmService.dismissAlarm(reactContext);
            promise.resolve(true);
        } catch (Exception e) {
            promise.reject("DISMISS_ALARM_ERROR", e.getMessage(), e);
        }
    }

    @ReactMethod
    public void snoozeAlarm(Promise promise) {
        try {
            AlarmService.snoozeAlarm(reactContext);
            promise.resolve(true);
        } catch (Exception e) {
            promise.reject("SNOOZE_ALARM_ERROR", e.getMessage(), e);
        }
    }

    @ReactMethod
    public void getHistory(Promise promise) {
        try {
            List<AlarmHistoryEntry> list = AlarmPrefs.getHistory(reactContext);
            WritableArray arr = Arguments.createArray();
            for (AlarmHistoryEntry entry : list) {
                WritableMap map = Arguments.createMap();
                map.putString("id", entry.id);
                map.putString("packageName", entry.packageName);
                map.putString("appName", entry.appName);
                map.putString("title", entry.title);
                map.putString("text", entry.text);
                map.putDouble("timestamp", (double) entry.timestamp);
                arr.pushMap(map);
            }
            promise.resolve(arr);
        } catch (Exception e) {
            promise.reject("GET_HISTORY_ERROR", e.getMessage(), e);
        }
    }

    @ReactMethod
    public void clearHistory(Promise promise) {
        try {
            AlarmPrefs.clearHistory(reactContext);
            promise.resolve(true);
        } catch (Exception e) {
            promise.reject("CLEAR_HISTORY_ERROR", e.getMessage(), e);
        }
    }

    private WritableMap buildStateMap() {
        WritableArray addedArray = Arguments.createArray();
        for (String pkg : AlarmPrefs.getAddedPackages(reactContext)) {
            addedArray.pushString(pkg);
        }

        WritableArray selectedArray = Arguments.createArray();
        for (String pkg : AlarmPrefs.getSelectedPackages(reactContext)) {
            selectedArray.pushString(pkg);
        }

        WritableMap activeAlarm = null;
        if (AlarmService.isRinging || AlarmService.snoozeUntilMs > System.currentTimeMillis()) {
            activeAlarm = Arguments.createMap();
            activeAlarm.putString("packageName", AlarmService.currentPackageName);
            activeAlarm.putString("appName", AlarmService.currentAppName);
            activeAlarm.putString("title", AlarmService.currentTitle);
            activeAlarm.putString("text", AlarmService.currentText);
            activeAlarm.putDouble("timestamp", (double) AlarmService.currentTimestamp);
        }

        WritableMap schedulesMap = Arguments.createMap();
        JSONObject schedulesJson = AlarmPrefs.getAppSchedules(reactContext);
        Iterator<String> keys = schedulesJson.keys();
        while (keys.hasNext()) {
            String pkg = keys.next();
            JSONObject entry = schedulesJson.optJSONObject(pkg);
            if (entry != null) {
                WritableMap item = Arguments.createMap();
                item.putBoolean("enabled", entry.optBoolean("enabled", false));
                item.putInt("startMinutes", entry.optInt("startMinutes", 22 * 60));
                item.putInt("endMinutes", entry.optInt("endMinutes", 7 * 60));
                schedulesMap.putMap(pkg, item);
            }
        }

        WritableMap map = Arguments.createMap();
        map.putBoolean("monitoringEnabled", AlarmPrefs.isMonitoringEnabled(reactContext));
        map.putArray("addedPackages", addedArray);
        map.putArray("selectedPackages", selectedArray);
        map.putMap("appSchedules", schedulesMap);
        map.putInt("volumePercent", AlarmPrefs.getVolumePercent(reactContext));
        map.putInt("snoozeMinutes", AlarmPrefs.getSnoozeMinutes(reactContext));
        map.putBoolean("vibrateEnabled", AlarmPrefs.isVibrateEnabled(reactContext));
        map.putString("themeMode", AlarmPrefs.getThemeMode(reactContext));
        map.putBoolean("installedAppsConsent", AlarmPrefs.hasInstalledAppsConsent(reactContext));
        map.putInt("appListLimit", AlarmPrefs.getAppListLimit(reactContext));
        map.putString("alarmToneUri", AlarmPrefs.getAlarmToneUri(reactContext));
        map.putString("alarmToneTitle", AlarmPrefs.getAlarmToneTitle(reactContext));
        map.putBoolean("alarmToneIsCustom", AlarmPrefs.isAlarmToneCustom(reactContext));
        map.putBoolean("isRinging", AlarmService.isRinging);
        map.putDouble("snoozeUntilMs", (double) AlarmService.snoozeUntilMs);
        if (activeAlarm != null) {
            map.putMap("activeAlarm", activeAlarm);
        } else {
            map.putNull("activeAlarm");
        }
        return map;
    }

    private void emitStateChanged() {
        if (!reactContext.hasActiveReactInstance()) {
            return;
        }
        try {
            reactContext
                    .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter.class)
                    .emit("onAlarmStateChanged", buildStateMap());
        } catch (Exception ignored) {
        }
    }

    private String drawableToBase64Uri(Drawable drawable) {
        if (drawable == null) {
            return "";
        }
        try {
            int size = 72;
            Bitmap bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
            Canvas canvas = new Canvas(bitmap);
            drawable.setBounds(0, 0, size, size);
            drawable.draw(canvas);
            ByteArrayOutputStream stream = new ByteArrayOutputStream();
            bitmap.compress(Bitmap.CompressFormat.PNG, 85, stream);
            bitmap.recycle();
            String encoded = Base64.encodeToString(stream.toByteArray(), Base64.NO_WRAP);
            return "data:image/png;base64," + encoded;
        } catch (Exception e) {
            return "";
        }
    }

    private void collectRingtones(
            int type, String category, Set<String> seenUris, WritableArray out) {
        Cursor cursor = null;
        try {
            RingtoneManager rm = new RingtoneManager(reactContext);
            rm.setType(type);
            cursor = rm.getCursor();
            if (cursor == null) {
                return;
            }
            while (cursor.moveToNext()) {
                int pos = cursor.getPosition();
                Uri uri = rm.getRingtoneUri(pos);
                if (uri == null) {
                    continue;
                }
                String uriStr = uri.toString();
                if (!seenUris.add(uriStr)) {
                    continue;
                }
                String title = cursor.getString(RingtoneManager.TITLE_COLUMN_INDEX);
                if (title == null || title.trim().isEmpty()) {
                    title = category + " Tone";
                }
                WritableMap item = Arguments.createMap();
                item.putString("uri", uriStr);
                item.putString("title", title.trim());
                item.putString("category", category);
                out.pushMap(item);
            }
        } catch (Exception ignored) {
        } finally {
            if (cursor != null && !cursor.isClosed()) {
                try {
                    cursor.close();
                } catch (Exception ignored) {
                }
            }
        }
    }

    private String resolveAudioDisplayName(Uri uri) {
        Cursor cursor = null;
        try {
            cursor =
                    reactContext
                            .getContentResolver()
                            .query(
                                    uri,
                                    new String[] {OpenableColumns.DISPLAY_NAME},
                                    null,
                                    null,
                                    null);
            if (cursor != null && cursor.moveToFirst()) {
                int idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (idx >= 0) {
                    String name = cursor.getString(idx);
                    if (name != null && !name.trim().isEmpty()) {
                        return name.trim();
                    }
                }
            }
        } catch (Exception ignored) {
        } finally {
            if (cursor != null) {
                try {
                    cursor.close();
                } catch (Exception ignored) {
                }
            }
        }
        String last = uri.getLastPathSegment();
        return (last != null && !last.trim().isEmpty()) ? last.trim() : "Custom Alarm Tone";
    }

    private synchronized void stopPreviewInternal() {
        if (previewPlayer != null) {
            try {
                if (previewPlayer.isPlaying()) {
                    previewPlayer.stop();
                }
                previewPlayer.release();
            } catch (Exception ignored) {
            } finally {
                previewPlayer = null;
            }
        }
    }
}
