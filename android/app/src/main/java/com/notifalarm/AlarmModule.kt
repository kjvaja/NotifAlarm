package com.notifalarm

import android.Manifest
import android.app.NotificationManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.drawable.Drawable
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import android.util.Base64
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.bridge.WritableMap
import com.facebook.react.modules.core.DeviceEventManagerModule
import java.io.ByteArrayOutputStream
import java.util.concurrent.Executors

class AlarmModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    private val ioExecutor = Executors.newSingleThreadExecutor()
    private var receiverRegistered = false

    private val stateReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            emitStateChanged()
        }
    }

    override fun getName(): String = "AlarmModule"

    override fun initialize() {
        super.initialize()
        if (!receiverRegistered) {
            val filter = IntentFilter(AlarmService.ACTION_ALARM_STATE_CHANGED)
            ContextCompat.registerReceiver(
                reactContext,
                stateReceiver,
                filter,
                ContextCompat.RECEIVER_NOT_EXPORTED
            )
            receiverRegistered = true
        }
    }

    override fun invalidate() {
        if (receiverRegistered) {
            try {
                reactContext.unregisterReceiver(stateReceiver)
            } catch (_: Exception) {
            }
            receiverRegistered = false
        }
        ioExecutor.shutdownNow()
        super.invalidate()
    }

    @ReactMethod
    fun addListener(eventName: String) {
        // Required for RN NativeEventEmitter
    }

    @ReactMethod
    fun removeListeners(count: Int) {
        // Required for RN NativeEventEmitter
    }

    @ReactMethod
    fun getPermissionStatus(promise: Promise) {
        try {
            val listenerEnabled = NotificationManagerCompat
                .getEnabledListenerPackages(reactContext)
                .contains(reactContext.packageName)

            val postNotifGranted = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                ContextCompat.checkSelfPermission(
                    reactContext,
                    Manifest.permission.POST_NOTIFICATIONS
                ) == PackageManager.PERMISSION_GRANTED
            } else {
                true
            }

            val batteryIgnored = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                val pm = reactContext.getSystemService(Context.POWER_SERVICE) as? PowerManager
                pm?.isIgnoringBatteryOptimizations(reactContext.packageName) ?: false
            } else {
                true
            }

            val fullScreenGranted = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                val nm = reactContext.getSystemService(NotificationManager::class.java)
                nm?.canUseFullScreenIntent() ?: true
            } else {
                true
            }

            val map = Arguments.createMap().apply {
                putBoolean("notificationListenerEnabled", listenerEnabled)
                putBoolean("postNotificationsGranted", postNotifGranted)
                putBoolean("batteryOptimizationIgnored", batteryIgnored)
                putBoolean("fullScreenIntentGranted", fullScreenGranted)
            }
            promise.resolve(map)
        } catch (e: Exception) {
            promise.reject("PERM_STATUS_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun openNotificationListenerSettings(promise: Promise) {
        try {
            val intent = Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            reactContext.startActivity(intent)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("OPEN_SETTINGS_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun openFullScreenIntentSettings(promise: Promise) {
        try {
            val intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT).apply {
                    data = Uri.parse("package:${reactContext.packageName}")
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
            } else {
                Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                    data = Uri.parse("package:${reactContext.packageName}")
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
            }
            reactContext.startActivity(intent)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("OPEN_FSI_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun openBatteryOptimizationSettings(promise: Promise) {
        try {
            val intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
                    data = Uri.parse("package:${reactContext.packageName}")
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
            } else {
                Intent(Settings.ACTION_SETTINGS).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
            }
            reactContext.startActivity(intent)
            promise.resolve(true)
        } catch (_: Exception) {
            try {
                val fallback = Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                reactContext.startActivity(fallback)
                promise.resolve(true)
            } catch (e: Exception) {
                promise.reject("OPEN_BATTERY_ERROR", e.message, e)
            }
        }
    }

    @ReactMethod
    fun getInstalledApps(promise: Promise) {
        ioExecutor.execute {
            try {
                val pm = reactContext.packageManager
                val launcherIntent = Intent(Intent.ACTION_MAIN).apply {
                    addCategory(Intent.CATEGORY_LAUNCHER)
                }
                val resolved = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    pm.queryIntentActivities(launcherIntent, PackageManager.ResolveInfoFlags.of(0))
                } else {
                    @Suppress("DEPRECATION")
                    pm.queryIntentActivities(launcherIntent, 0)
                }

                val seen = HashSet<String>()
                val apps = ArrayList<WritableMap>()

                for (info in resolved) {
                    val pkg = info.activityInfo?.packageName ?: continue
                    if (pkg == reactContext.packageName || !seen.add(pkg)) continue

                    val appInfo = info.activityInfo.applicationInfo
                    val label = info.loadLabel(pm)?.toString()?.trim().takeUnless { it.isNullOrEmpty() }
                        ?: pkg
                    val isSystem = (appInfo.flags and ApplicationInfo.FLAG_SYSTEM) != 0
                    val iconUri = drawableToBase64Uri(info.loadIcon(pm))

                    val item = Arguments.createMap().apply {
                        putString("packageName", pkg)
                        putString("appName", label)
                        putBoolean("isSystemApp", isSystem)
                        putString("iconUri", iconUri)
                    }
                    apps.add(item)
                }

                // Also ensure any previously selected packages remain visible even if non-launcher
                val selected = AlarmPrefs.getSelectedPackages(reactContext)
                for (pkg in selected) {
                    if (pkg == reactContext.packageName || !seen.add(pkg)) continue
                    try {
                        val appInfo = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                            pm.getApplicationInfo(pkg, PackageManager.ApplicationInfoFlags.of(0))
                        } else {
                            @Suppress("DEPRECATION")
                            pm.getApplicationInfo(pkg, 0)
                        }
                        val label = pm.getApplicationLabel(appInfo).toString()
                        val iconUri = drawableToBase64Uri(pm.getApplicationIcon(appInfo))
                        val item = Arguments.createMap().apply {
                            putString("packageName", pkg)
                            putString("appName", label)
                            putBoolean("isSystemApp", (appInfo.flags and ApplicationInfo.FLAG_SYSTEM) != 0)
                            putString("iconUri", iconUri)
                        }
                        apps.add(item)
                    } catch (_: Exception) {
                    }
                }

                apps.sortBy { it.getString("appName")?.lowercase() ?: "" }

                val result = Arguments.createArray()
                for (item in apps) {
                    result.pushMap(item)
                }
                promise.resolve(result)
            } catch (e: Exception) {
                promise.reject("LIST_APPS_ERROR", e.message, e)
            }
        }
    }

    @ReactMethod
    fun getState(promise: Promise) {
        try {
            promise.resolve(buildStateMap())
        } catch (e: Exception) {
            promise.reject("GET_STATE_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun setMonitoringEnabled(enabled: Boolean, promise: Promise) {
        try {
            AlarmPrefs.setMonitoringEnabled(reactContext, enabled)
            promise.resolve(buildStateMap())
        } catch (e: Exception) {
            promise.reject("SET_MONITORING_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun setSelectedPackages(packages: ReadableArray, promise: Promise) {
        try {
            val set = HashSet<String>()
            for (i in 0 until packages.size()) {
                packages.getString(i)?.let { set.add(it) }
            }
            AlarmPrefs.setSelectedPackages(reactContext, set)
            promise.resolve(buildStateMap())
        } catch (e: Exception) {
            promise.reject("SET_PACKAGES_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun updateSettings(settings: ReadableMap, promise: Promise) {
        try {
            if (settings.hasKey("volumePercent")) {
                AlarmPrefs.setVolumePercent(reactContext, settings.getInt("volumePercent"))
            }
            if (settings.hasKey("snoozeMinutes")) {
                AlarmPrefs.setSnoozeMinutes(reactContext, settings.getInt("snoozeMinutes"))
            }
            if (settings.hasKey("vibrateEnabled")) {
                AlarmPrefs.setVibrateEnabled(reactContext, settings.getBoolean("vibrateEnabled"))
            }
            promise.resolve(buildStateMap())
        } catch (e: Exception) {
            promise.reject("UPDATE_SETTINGS_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun testAlarm(promise: Promise) {
        try {
            AlarmPrefs.addHistory(
                context = reactContext,
                packageName = reactContext.packageName,
                appName = "NotifAlarm Test",
                title = "Sample Notification",
                text = "This is how a selected app notification will wake you up."
            )
            AlarmService.startAlarm(
                context = reactContext,
                packageName = reactContext.packageName,
                appName = "NotifAlarm Test",
                title = "Sample Notification",
                text = "Tap Dismiss to stop or Snooze to test the delay."
            )
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("TEST_ALARM_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun dismissAlarm(promise: Promise) {
        try {
            AlarmService.dismissAlarm(reactContext)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("DISMISS_ALARM_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun snoozeAlarm(promise: Promise) {
        try {
            AlarmService.snoozeAlarm(reactContext)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("SNOOZE_ALARM_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun getHistory(promise: Promise) {
        try {
            val list = AlarmPrefs.getHistory(reactContext)
            val arr = Arguments.createArray()
            for (entry in list) {
                val map = Arguments.createMap().apply {
                    putString("id", entry.id)
                    putString("packageName", entry.packageName)
                    putString("appName", entry.appName)
                    putString("title", entry.title)
                    putString("text", entry.text)
                    putDouble("timestamp", entry.timestamp.toDouble())
                }
                arr.pushMap(map)
            }
            promise.resolve(arr)
        } catch (e: Exception) {
            promise.reject("GET_HISTORY_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun clearHistory(promise: Promise) {
        try {
            AlarmPrefs.clearHistory(reactContext)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("CLEAR_HISTORY_ERROR", e.message, e)
        }
    }

    private fun buildStateMap(): WritableMap {
        val selectedArray = Arguments.createArray()
        for (pkg in AlarmPrefs.getSelectedPackages(reactContext)) {
            selectedArray.pushString(pkg)
        }

        val activeAlarm = if (AlarmService.isRinging || AlarmService.snoozeUntilMs > System.currentTimeMillis()) {
            Arguments.createMap().apply {
                putString("packageName", AlarmService.currentPackageName)
                putString("appName", AlarmService.currentAppName)
                putString("title", AlarmService.currentTitle)
                putString("text", AlarmService.currentText)
                putDouble("timestamp", AlarmService.currentTimestamp.toDouble())
            }
        } else {
            null
        }

        return Arguments.createMap().apply {
            putBoolean("monitoringEnabled", AlarmPrefs.isMonitoringEnabled(reactContext))
            putArray("selectedPackages", selectedArray)
            putInt("volumePercent", AlarmPrefs.getVolumePercent(reactContext))
            putInt("snoozeMinutes", AlarmPrefs.getSnoozeMinutes(reactContext))
            putBoolean("vibrateEnabled", AlarmPrefs.isVibrateEnabled(reactContext))
            putBoolean("isRinging", AlarmService.isRinging)
            putDouble("snoozeUntilMs", AlarmService.snoozeUntilMs.toDouble())
            if (activeAlarm != null) {
                putMap("activeAlarm", activeAlarm)
            } else {
                putNull("activeAlarm")
            }
        }
    }

    private fun emitStateChanged() {
        if (!reactContext.hasActiveReactInstance()) return
        try {
            reactContext
                .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                .emit("onAlarmStateChanged", buildStateMap())
        } catch (_: Exception) {
        }
    }

    private fun drawableToBase64Uri(drawable: Drawable): String {
        return try {
            val size = 72
            val bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
            val canvas = Canvas(bitmap)
            drawable.setBounds(0, 0, size, size)
            drawable.draw(canvas)
            val stream = ByteArrayOutputStream()
            bitmap.compress(Bitmap.CompressFormat.PNG, 85, stream)
            bitmap.recycle()
            val encoded = Base64.encodeToString(stream.toByteArray(), Base64.NO_WRAP)
            "data:image/png;base64,$encoded"
        } catch (_: Exception) {
            ""
        }
    }
}
