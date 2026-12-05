package com.notifalarm;

import android.content.Context;
import android.content.SharedPreferences;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;

public final class AlarmPrefs {
    private static final String PREFS_NAME = "notif_alarm_prefs";
    private static final String KEY_MONITORING_ENABLED = "monitoring_enabled";
    private static final String KEY_SELECTED_PACKAGES = "selected_packages";
    private static final String KEY_VOLUME_PERCENT = "alarm_volume_percent";
    private static final String KEY_SNOOZE_MINUTES = "snooze_minutes";
    private static final String KEY_VIBRATE_ENABLED = "vibrate_enabled";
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
