# Privacy Policy for NotifyRing

**Last updated:** December 6, 2026

**NotifyRing** is an offline-first utility app. All notification monitoring, app selection, scheduling, and alarm playback happen **100% locally on your device**.

## Data Accessed & How It Is Used

1. **Notification Access (`NotificationListenerService`):**
   - Used solely to check whether an incoming notification belongs to an app you explicitly enabled (and falls within that app's configured time frame) so NotifyRing can ring an alarm.
   - Recent notification titles, snippets, and timestamps are stored only in local `SharedPreferences` on your device for the in-app **History** tab and can be cleared anytime.
2. **Installed Applications List:**
   - NotifyRing requests your in-app permission before reading installed launchable apps on your device so you can pick which apps trigger alarms. You can revoke this access anytime in **Settings → Installed Apps Access**.
3. **Audio Files (`ACTION_OPEN_DOCUMENT`):**
   - Only the custom audio file you explicitly select is accessed via Android's document picker with persistable read permission for playing your alarm sound.

## Data Sharing & Network Transmission

- **No accounts, no analytics, no ads, and no remote servers.**
- NotifyRing does **not** collect, transmit, sell, or share notification contents, installed app lists, or any personal data off your device.

## Contact

For questions or issues, please open an issue in the project repository where you downloaded NotifyRing.
