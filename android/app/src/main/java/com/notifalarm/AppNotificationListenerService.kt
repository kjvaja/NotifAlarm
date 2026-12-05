package com.notifalarm

import android.app.Notification
import android.content.pm.PackageManager
import android.os.Build
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification

class AppNotificationListenerService : NotificationListenerService() {

    private var lastTriggerPkg: String? = null
    private var lastTriggerTimeMs: Long = 0L

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        if (sbn == null) return

        val sourcePackage = sbn.packageName ?: return
        if (sourcePackage == applicationContext.packageName) return

        val notification = sbn.notification ?: return
        val flags = notification.flags
        // Ignore ongoing background indicators (media players, downloads) and group summary headers
        if ((flags and Notification.FLAG_ONGOING_EVENT) != 0) return
        if ((flags and Notification.FLAG_GROUP_SUMMARY) != 0) return

        if (!AlarmPrefs.isMonitoringEnabled(this)) return

        val selectedPackages = AlarmPrefs.getSelectedPackages(this)
        if (!selectedPackages.contains(sourcePackage)) return

        val now = System.currentTimeMillis()
        // Prevent rapid back-to-back updates from the same app within 3 seconds
        if (sourcePackage == lastTriggerPkg && (now - lastTriggerTimeMs) < 3000L) {
            return
        }
        lastTriggerPkg = sourcePackage
        lastTriggerTimeMs = now

        val extras = notification.extras
        val title = extras?.getCharSequence(Notification.EXTRA_TITLE)?.toString()?.trim().orEmpty()
        val text = (extras?.getCharSequence(Notification.EXTRA_BIG_TEXT)
            ?: extras?.getCharSequence(Notification.EXTRA_TEXT))
            ?.toString()?.trim().orEmpty()

        val appName = resolveAppName(sourcePackage)

        AlarmPrefs.addHistory(
            context = this,
            packageName = sourcePackage,
            appName = appName,
            title = title.ifBlank { "Notification" },
            text = text,
            timestamp = now
        )

        AlarmService.startAlarm(
            context = this,
            packageName = sourcePackage,
            appName = appName,
            title = title.ifBlank { "New Notification" },
            text = text.ifBlank { "Notification received from $appName" }
        )
    }

    private fun resolveAppName(pkg: String): String {
        return try {
            val pm = packageManager
            val appInfo = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pm.getApplicationInfo(pkg, PackageManager.ApplicationInfoFlags.of(0))
            } else {
                @Suppress("DEPRECATION")
                pm.getApplicationInfo(pkg, 0)
            }
            pm.getApplicationLabel(appInfo).toString()
        } catch (_: Exception) {
            pkg
        }
    }
}
