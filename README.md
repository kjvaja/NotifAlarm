# NotifyRing

**NotifyRing** turns incoming Android notifications from your chosen apps into loud, full-screen alarms with **Dismiss** and **Snooze** controls—so you never miss critical messages, alerts, or calls.

![NotifyRing Feature Graphic](assets/store/notifyring-feature-graphic.png)

## Features

- **Curated App List:** Grant installed-apps access once, pick only the apps you care about from the searchable list, and save them to your clean main list.
- **Per-App Alarm Time Frames:** Optionally restrict each app to a daily or overnight schedule (e.g., `10:00 PM – 7:00 AM` or `9:00 AM – 6:00 PM`), or keep it `24/7`.
- **Full-Screen Lock-Screen Alarm:** Launches an instant native alarm screen over the lock screen with **Dismiss** and configurable **Snooze** buttons.
- **Default & Custom Alarm Tones:** Choose any built-in device alarm/ringtone with live **Play/Stop** preview, or browse your phone for a custom `.mp3`, `.wav`, `.m4a`, or `.ogg` audio file.
- **Volume Override & Vibration:** Temporarily sets the `STREAM_ALARM` volume while ringing and restores your previous volume when dismissed or snoozed.
- **Theme Switcher:** Switch between **Dark**, **Light**, and **System** themes.
- **Trigger History:** Logs recent notification alarm triggers locally on-device.

## Installing the APK (Android)

1. Download `app-release.apk` and open it on your Android phone (allow *Install unknown apps* if prompted).
2. Open **NotifyRing** and tap **Setup** on the permission bar to grant:
   - **Notification Access** (*NotifyRing Listener*)
   - **Alarm Notifications** (`POST_NOTIFICATIONS`)
   - **Full-Screen Intent** (Android 14+, if prompted)
   - **Unrestricted Battery** (recommended so your phone OS doesn't pause background listening)
3. **Android 13+ sideload note:** If *NotifyRing Listener* is grayed out in Notification Access with *"Restricted setting"*, open **Settings → Apps → NotifyRing → ⋮ (top-right) → Allow restricted settings**, then return and enable **NotifyRing Listener**.
4. Tap **+ Select Apps**, choose the apps you want to watch, and tap **Save Selected Apps**.
5. Tap **Test Alarm** to verify the full-screen alarm and sound.

## Building from Source

### Prerequisites
- Node.js `>= 22.11`
- JDK 17
- Android SDK (API 36 / 37, Build-Tools 37.0.0, NDK 27.1.12297006)

### Release Signing Setup
1. Copy `android/keystore.properties.example` to `android/keystore.properties`.
2. Generate or point `storeFile` to your `.keystore` inside `android/app/` and fill in `storePassword`, `keyAlias`, and `keyPassword` (never commit `android/keystore.properties` or your release `.keystore`).
3. Build the signed release APK:

```powershell
npm install
cd android
.\gradlew.bat assembleRelease
```

The signed APK is output to `android/app/build/outputs/apk/release/app-release.apk`.
