package com.notifalarm;

public class AlarmHistoryEntry {
    public final String id;
    public final String packageName;
    public final String appName;
    public final String title;
    public final String text;
    public final long timestamp;

    public AlarmHistoryEntry(
            String id,
            String packageName,
            String appName,
            String title,
            String text,
            long timestamp) {
        this.id = id;
        this.packageName = packageName;
        this.appName = appName;
        this.title = title;
        this.text = text;
        this.timestamp = timestamp;
    }
}
