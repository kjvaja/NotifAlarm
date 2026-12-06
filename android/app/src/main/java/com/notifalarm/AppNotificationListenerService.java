package com.notifalarm;

import android.app.Notification;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import java.util.Set;

public class AppNotificationListenerService extends NotificationListenerService {

    private String lastTriggerPkg;
    private long lastTriggerTimeMs = 0L;

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        if (sbn == null) {
            return;
        }

        String sourcePackage = sbn.getPackageName();
        if (sourcePackage == null || sourcePackage.equals(getApplicationContext().getPackageName())) {
            return;
        }

        Notification notification = sbn.getNotification();
        if (notification == null) {
            return;
        }

        int flags = notification.flags;
        // Ignore ongoing background indicators (media players, downloads) and group summary headers
        if ((flags & Notification.FLAG_ONGOING_EVENT) != 0) {
            return;
        }
        if ((flags & Notification.FLAG_GROUP_SUMMARY) != 0) {
            return;
        }

        if (!AlarmPrefs.isMonitoringEnabled(this)) {
            return;
        }

        Set<String> selectedPackages = AlarmPrefs.getSelectedPackages(this);
        if (!selectedPackages.contains(sourcePackage)) {
            return;
        }

        long now = System.currentTimeMillis();
        if (!AlarmPrefs.isWithinAppSchedule(this, sourcePackage, now)) {
            return;
        }

        // Prevent rapid back-to-back updates from the same app within 3 seconds
        if (sourcePackage.equals(lastTriggerPkg) && (now - lastTriggerTimeMs) < 3000L) {
            return;
        }
        lastTriggerPkg = sourcePackage;
        lastTriggerTimeMs = now;

        Bundle extras = notification.extras;
        String title = "";
        String text = "";
        if (extras != null) {
            CharSequence titleCs = extras.getCharSequence(Notification.EXTRA_TITLE);
            if (titleCs != null) {
                title = titleCs.toString().trim();
            }
            CharSequence textCs = extras.getCharSequence(Notification.EXTRA_BIG_TEXT);
            if (textCs == null) {
                textCs = extras.getCharSequence(Notification.EXTRA_TEXT);
            }
            if (textCs != null) {
                text = textCs.toString().trim();
            }
        }

        String appName = resolveAppName(sourcePackage);
        String historyTitle = title.isEmpty() ? "Notification" : title;
        String alarmTitle = title.isEmpty() ? "New Notification" : title;
        String alarmText = text.isEmpty() ? "Notification received from " + appName : text;

        AlarmPrefs.addHistory(this, sourcePackage, appName, historyTitle, text, now);
        AlarmService.startAlarm(this, sourcePackage, appName, alarmTitle, alarmText);
    }

    @SuppressWarnings("deprecation")
    private String resolveAppName(String pkg) {
        try {
            PackageManager pm = getPackageManager();
            ApplicationInfo appInfo;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                appInfo = pm.getApplicationInfo(pkg, PackageManager.ApplicationInfoFlags.of(0));
            } else {
                appInfo = pm.getApplicationInfo(pkg, 0);
            }
            return pm.getApplicationLabel(appInfo).toString();
        } catch (Exception e) {
            return pkg;
        }
    }
}
