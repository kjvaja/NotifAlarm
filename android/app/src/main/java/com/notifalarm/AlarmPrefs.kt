package com.notifalarm

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONArray
import org.json.JSONObject

data class AlarmHistoryEntry(
    val id: String,
    val packageName: String,
    val appName: String,
    val title: String,
    val text: String,
    val timestamp: Long
)

object AlarmPrefs {
    private const val PREFS_NAME = "notif_alarm_prefs"
    private const val KEY_MONITORING_ENABLED = "monitoring_enabled"
    private const val KEY_SELECTED_PACKAGES = "selected_packages"
    private const val KEY_VOLUME_PERCENT = "alarm_volume_percent"
    private const val KEY_SNOOZE_MINUTES = "snooze_minutes"
    private const val KEY_VIBRATE_ENABLED = "vibrate_enabled"
    private const val KEY_HISTORY = "alarm_history_json"
    private const val MAX_HISTORY_ENTRIES = 30

    private fun prefs(context: Context): SharedPreferences =
        context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    fun isMonitoringEnabled(context: Context): Boolean =
        prefs(context).getBoolean(KEY_MONITORING_ENABLED, true)

    fun setMonitoringEnabled(context: Context, enabled: Boolean) {
        prefs(context).edit().putBoolean(KEY_MONITORING_ENABLED, enabled).apply()
    }

    fun getSelectedPackages(context: Context): Set<String> =
        prefs(context).getStringSet(KEY_SELECTED_PACKAGES, emptySet())?.toSet() ?: emptySet()

    fun setSelectedPackages(context: Context, packages: Set<String>) {
        prefs(context).edit().putStringSet(KEY_SELECTED_PACKAGES, packages.toSet()).apply()
    }

    fun getVolumePercent(context: Context): Int =
        prefs(context).getInt(KEY_VOLUME_PERCENT, 100).coerceIn(10, 100)

    fun setVolumePercent(context: Context, percent: Int) {
        prefs(context).edit().putInt(KEY_VOLUME_PERCENT, percent.coerceIn(10, 100)).apply()
    }

    fun getSnoozeMinutes(context: Context): Int =
        prefs(context).getInt(KEY_SNOOZE_MINUTES, 5).coerceIn(1, 60)

    fun setSnoozeMinutes(context: Context, minutes: Int) {
        prefs(context).edit().putInt(KEY_SNOOZE_MINUTES, minutes.coerceIn(1, 60)).apply()
    }

    fun isVibrateEnabled(context: Context): Boolean =
        prefs(context).getBoolean(KEY_VIBRATE_ENABLED, true)

    fun setVibrateEnabled(context: Context, enabled: Boolean) {
        prefs(context).edit().putBoolean(KEY_VIBRATE_ENABLED, enabled).apply()
    }

    @Synchronized
    fun addHistory(
        context: Context,
        packageName: String,
        appName: String,
        title: String,
        text: String,
        timestamp: Long = System.currentTimeMillis()
    ) {
        val current = getHistory(context).toMutableList()
        current.add(
            0,
            AlarmHistoryEntry(
                id = "${timestamp}_${packageName}",
                packageName = packageName,
                appName = appName,
                title = title,
                text = text,
                timestamp = timestamp
            )
        )
        val trimmed = current.take(MAX_HISTORY_ENTRIES)
        val array = JSONArray()
        for (item in trimmed) {
            val obj = JSONObject()
            obj.put("id", item.id)
            obj.put("packageName", item.packageName)
            obj.put("appName", item.appName)
            obj.put("title", item.title)
            obj.put("text", item.text)
            obj.put("timestamp", item.timestamp)
            array.put(obj)
        }
        prefs(context).edit().putString(KEY_HISTORY, array.toString()).apply()
    }

    @Synchronized
    fun getHistory(context: Context): List<AlarmHistoryEntry> {
        val raw = prefs(context).getString(KEY_HISTORY, null) ?: return emptyList()
        return try {
            val array = JSONArray(raw)
            val list = ArrayList<AlarmHistoryEntry>(array.length())
            for (i in 0 until array.length()) {
                val obj = array.getJSONObject(i)
                list.add(
                    AlarmHistoryEntry(
                        id = obj.optString("id", "$i"),
                        packageName = obj.optString("packageName", ""),
                        appName = obj.optString("appName", ""),
                        title = obj.optString("title", ""),
                        text = obj.optString("text", ""),
                        timestamp = obj.optLong("timestamp", 0L)
                    )
                )
            }
            list
        } catch (_: Exception) {
            emptyList()
        }
    }

    @Synchronized
    fun clearHistory(context: Context) {
        prefs(context).edit().remove(KEY_HISTORY).apply()
    }
}
