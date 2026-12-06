package com.notifalarm;

import android.content.Context;
import android.content.SharedPreferences;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;

public final class AlarmPrefs {
    private static final String PREFS_NAME = "notif_alarm_prefs";
    private static final String KEY_MONITORING_ENABLED = "monitoring_enabled";
    private static final String KEY_ADDED_PACKAGES = "added_packages";
    private static final String KEY_SELECTED_PACKAGES = "selected_packages";
    private static final String KEY_VOLUME_PERCENT = "alarm_volume_percent";
    private static final String KEY_SNOOZE_MINUTES = "snooze_minutes";
    private static final String KEY_VIBRATE_ENABLED = "vibrate_enabled";
    private static final String KEY_THEME_MODE = "theme_mode";
    private static final String KEY_APP_SCHEDULES = "app_schedules_json";
    private static final String KEY_INSTALLED_APPS_CONSENT = "installed_apps_consent";
    private static final String KEY_APP_LIST_LIMIT = "app_list_limit";
    private static final String KEY_ALARM_TONE_URI = "alarm_tone_uri";
    private static final String KEY_ALARM_TONE_TITLE = "alarm_tone_title";
    private static final String KEY_ALARM_TONE_IS_CUSTOM = "alarm_tone_is_custom";
    private static final String KEY_HISTORY = "alarm_history_json";
    private static final int MAX_HISTORY_ENTRIES = 30;

    private AlarmPrefs() {}

    private static SharedPreferences prefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    public static boolean isMonitoringEnabled(Context context) {
        return prefs(context).getBoolean(KEY_MONITORING_ENABLED, true);
    }

    public static void setMonitoringEnabled(Context context, boolean enabled) {
        prefs(context).edit().putBoolean(KEY_MONITORING_ENABLED, enabled).apply();
    }

    public static Set<String> getAddedPackages(Context context) {
        SharedPreferences p = prefs(context);
        if (!p.contains(KEY_ADDED_PACKAGES)) {
            return getSelectedPackages(context);
        }
        Set<String> stored = p.getStringSet(KEY_ADDED_PACKAGES, null);
        if (stored == null) {
            return Collections.emptySet();
        }
        return new HashSet<>(stored);
    }

    public static void setAddedPackages(Context context, Set<String> packages) {
        prefs(context).edit().putStringSet(KEY_ADDED_PACKAGES, new HashSet<>(packages)).apply();
    }

    public static Set<String> getSelectedPackages(Context context) {
        Set<String> stored = prefs(context).getStringSet(KEY_SELECTED_PACKAGES, null);
        if (stored == null) {
            return Collections.emptySet();
        }
        return new HashSet<>(stored);
    }

    public static void setSelectedPackages(Context context, Set<String> packages) {
        prefs(context).edit().putStringSet(KEY_SELECTED_PACKAGES, new HashSet<>(packages)).apply();
    }

    public static int getVolumePercent(Context context) {
        int value = prefs(context).getInt(KEY_VOLUME_PERCENT, 100);
        return Math.max(10, Math.min(100, value));
    }

    public static void setVolumePercent(Context context, int percent) {
        int clamped = Math.max(10, Math.min(100, percent));
        prefs(context).edit().putInt(KEY_VOLUME_PERCENT, clamped).apply();
    }

    public static int getSnoozeMinutes(Context context) {
        int value = prefs(context).getInt(KEY_SNOOZE_MINUTES, 5);
        return Math.max(1, Math.min(60, value));
    }

    public static void setSnoozeMinutes(Context context, int minutes) {
        int clamped = Math.max(1, Math.min(60, minutes));
        prefs(context).edit().putInt(KEY_SNOOZE_MINUTES, clamped).apply();
    }

    public static boolean isVibrateEnabled(Context context) {
        return prefs(context).getBoolean(KEY_VIBRATE_ENABLED, true);
    }

    public static void setVibrateEnabled(Context context, boolean enabled) {
        prefs(context).edit().putBoolean(KEY_VIBRATE_ENABLED, enabled).apply();
    }

    public static String getThemeMode(Context context) {
        String mode = prefs(context).getString(KEY_THEME_MODE, "dark");
        if ("light".equals(mode) || "system".equals(mode) || "dark".equals(mode)) {
            return mode;
        }
        return "dark";
    }

    public static void setThemeMode(Context context, String mode) {
        String normalized = "light".equals(mode) || "system".equals(mode) ? mode : "dark";
        prefs(context).edit().putString(KEY_THEME_MODE, normalized).apply();
    }

    public static boolean hasInstalledAppsConsent(Context context) {
        return prefs(context).getBoolean(KEY_INSTALLED_APPS_CONSENT, false);
    }

    public static void setInstalledAppsConsent(Context context, boolean granted) {
        prefs(context).edit().putBoolean(KEY_INSTALLED_APPS_CONSENT, granted).apply();
    }

    public static int getAppListLimit(Context context) {
        int val = prefs(context).getInt(KEY_APP_LIST_LIMIT, 10);
        return Math.max(0, Math.min(500, val));
    }

    public static void setAppListLimit(Context context, int limit) {
        int clamped = Math.max(0, Math.min(500, limit));
        prefs(context).edit().putInt(KEY_APP_LIST_LIMIT, clamped).apply();
    }

    public static String getAlarmToneUri(Context context) {
        return prefs(context).getString(KEY_ALARM_TONE_URI, "");
    }

    public static String getAlarmToneTitle(Context context) {
        String title = prefs(context).getString(KEY_ALARM_TONE_TITLE, "System Default Alarm");
        return (title == null || title.trim().isEmpty()) ? "System Default Alarm" : title;
    }

    public static boolean isAlarmToneCustom(Context context) {
        return prefs(context).getBoolean(KEY_ALARM_TONE_IS_CUSTOM, false);
    }

    public static void setAlarmTone(
            Context context, String uri, String title, boolean isCustom) {
        String safeUri = uri != null ? uri : "";
        String safeTitle =
                (title != null && !title.trim().isEmpty()) ? title.trim() : "System Default Alarm";
        prefs(context)
                .edit()
                .putString(KEY_ALARM_TONE_URI, safeUri)
                .putString(KEY_ALARM_TONE_TITLE, safeTitle)
                .putBoolean(KEY_ALARM_TONE_IS_CUSTOM, isCustom && !safeUri.isEmpty())
                .apply();
    }

    public static synchronized JSONObject getAppSchedules(Context context) {
        String raw = prefs(context).getString(KEY_APP_SCHEDULES, null);
        if (raw == null || raw.isEmpty()) {
            return new JSONObject();
        }
        try {
            return new JSONObject(raw);
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    public static synchronized void setAppSchedule(
            Context context,
            String packageName,
            boolean enabled,
            int startMinutes,
            int endMinutes) {
        if (packageName == null || packageName.isEmpty()) {
            return;
        }
        int start = ((startMinutes % 1440) + 1440) % 1440;
        int end = ((endMinutes % 1440) + 1440) % 1440;
        JSONObject root = getAppSchedules(context);
        try {
            JSONObject entry = new JSONObject();
            entry.put("enabled", enabled);
            entry.put("startMinutes", start);
            entry.put("endMinutes", end);
            root.put(packageName, entry);
            prefs(context).edit().putString(KEY_APP_SCHEDULES, root.toString()).apply();
        } catch (Exception ignored) {
        }
    }

    public static boolean isWithinAppSchedule(Context context, String packageName, long timestampMs) {
        JSONObject root = getAppSchedules(context);
        JSONObject entry = root.optJSONObject(packageName);
        if (entry == null || !entry.optBoolean("enabled", false)) {
            return true;
        }
        int start = entry.optInt("startMinutes", 0);
        int end = entry.optInt("endMinutes", 0);
        if (start == end) {
            return true;
        }
        Calendar cal = Calendar.getInstance();
        cal.setTimeInMillis(timestampMs);
        int nowMinutes = cal.get(Calendar.HOUR_OF_DAY) * 60 + cal.get(Calendar.MINUTE);
        if (start < end) {
            return nowMinutes >= start && nowMinutes < end;
        }
        // Overnight window (e.g. 22:00 to 07:00)
        return nowMinutes >= start || nowMinutes < end;
    }

    public static synchronized void addHistory(
            Context context,
            String packageName,
            String appName,
            String title,
            String text,
            long timestamp) {
        List<AlarmHistoryEntry> current = new ArrayList<>(getHistory(context));
        current.add(
                0,
                new AlarmHistoryEntry(
                        timestamp + "_" + packageName,
                        packageName,
                        appName,
                        title,
                        text,
                        timestamp));

        int limit = Math.min(current.size(), MAX_HISTORY_ENTRIES);
        JSONArray array = new JSONArray();
        for (int i = 0; i < limit; i++) {
            AlarmHistoryEntry item = current.get(i);
            try {
                JSONObject obj = new JSONObject();
                obj.put("id", item.id);
                obj.put("packageName", item.packageName);
                obj.put("appName", item.appName);
                obj.put("title", item.title);
                obj.put("text", item.text);
                obj.put("timestamp", item.timestamp);
                array.put(obj);
            } catch (Exception ignored) {
            }
        }
        prefs(context).edit().putString(KEY_HISTORY, array.toString()).apply();
    }

    public static synchronized List<AlarmHistoryEntry> getHistory(Context context) {
        String raw = prefs(context).getString(KEY_HISTORY, null);
        if (raw == null || raw.isEmpty()) {
            return Collections.emptyList();
        }
        try {
            JSONArray array = new JSONArray(raw);
            List<AlarmHistoryEntry> list = new ArrayList<>(array.length());
            for (int i = 0; i < array.length(); i++) {
                JSONObject obj = array.getJSONObject(i);
                list.add(
                        new AlarmHistoryEntry(
                                obj.optString("id", String.valueOf(i)),
                                obj.optString("packageName", ""),
                                obj.optString("appName", ""),
                                obj.optString("title", ""),
                                obj.optString("text", ""),
                                obj.optLong("timestamp", 0L)));
            }
            return list;
        } catch (Exception e) {
            return Collections.emptyList();
        }
    }

    public static synchronized void clearHistory(Context context) {
        prefs(context).edit().remove(KEY_HISTORY).apply();
    }
}
