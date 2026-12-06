import { NativeEventEmitter, NativeModules, Platform } from 'react-native';

export interface InstalledApp {
  packageName: string;
  appName: string;
  isSystemApp: boolean;
  iconUri: string;
}

export interface PermissionStatus {
  notificationListenerEnabled: boolean;
  postNotificationsGranted: boolean;
  batteryOptimizationIgnored: boolean;
  fullScreenIntentGranted: boolean;
}

export interface ActiveAlarmInfo {
  packageName: string;
  appName: string;
  title: string;
  text: string;
  timestamp: number;
}

export type ThemeMode = 'system' | 'dark' | 'light';

export interface AppSchedule {
  enabled: boolean;
  startMinutes: number;
  endMinutes: number;
}

export interface AlarmToneItem {
  uri: string;
  title: string;
  category: string;
}

export interface AlarmState {
  monitoringEnabled: boolean;
  addedPackages: string[];
  selectedPackages: string[];
  appSchedules: Record<string, AppSchedule>;
  volumePercent: number;
  snoozeMinutes: number;
  vibrateEnabled: boolean;
  themeMode: ThemeMode;
  installedAppsConsent: boolean;
  appListLimit: number;
  alarmToneUri: string;
  alarmToneTitle: string;
  alarmToneIsCustom: boolean;
  isRinging: boolean;
  snoozeUntilMs: number;
  activeAlarm: ActiveAlarmInfo | null;
}

export interface AlarmHistoryItem {
  id: string;
  packageName: string;
  appName: string;
  title: string;
  text: string;
  timestamp: number;
}

const { AlarmModule } = NativeModules;

const emitter =
  Platform.OS === 'android' && AlarmModule
    ? new NativeEventEmitter(AlarmModule)
    : null;

export const AlarmNative = {
  isAvailable(): boolean {
    return Platform.OS === 'android' && Boolean(AlarmModule);
  },

  async getPermissionStatus(): Promise<PermissionStatus> {
    return AlarmModule.getPermissionStatus();
  },

  async openNotificationListenerSettings(): Promise<boolean> {
    return AlarmModule.openNotificationListenerSettings();
  },

  async openFullScreenIntentSettings(): Promise<boolean> {
    return AlarmModule.openFullScreenIntentSettings();
  },

  async openBatteryOptimizationSettings(): Promise<boolean> {
    return AlarmModule.openBatteryOptimizationSettings();
  },

  async getInstalledApps(): Promise<InstalledApp[]> {
    return AlarmModule.getInstalledApps();
  },

  async getState(): Promise<AlarmState> {
    return AlarmModule.getState();
  },

  async setMonitoringEnabled(enabled: boolean): Promise<AlarmState> {
    return AlarmModule.setMonitoringEnabled(enabled);
  },

  async setSelectedPackages(packages: string[]): Promise<AlarmState> {
    return AlarmModule.setSelectedPackages(packages);
  },

  async saveAddedPackages(packages: string[]): Promise<AlarmState> {
    return AlarmModule.saveAddedPackages(packages);
  },

  async updateSettings(settings: {
    volumePercent?: number;
    snoozeMinutes?: number;
    vibrateEnabled?: boolean;
    themeMode?: ThemeMode;
    appListLimit?: number;
  }): Promise<AlarmState> {
    return AlarmModule.updateSettings(settings);
  },

  async setInstalledAppsConsent(granted: boolean): Promise<AlarmState> {
    return AlarmModule.setInstalledAppsConsent(granted);
  },

  async setAppSchedule(
    packageName: string,
    enabled: boolean,
    startMinutes: number,
    endMinutes: number,
  ): Promise<AlarmState> {
    return AlarmModule.setAppSchedule(
      packageName,
      enabled,
      startMinutes,
      endMinutes,
    );
  },

  async openTimePicker(initialMinutes: number): Promise<number> {
    return AlarmModule.openTimePicker(initialMinutes);
  },

  async getAlarmRingtones(): Promise<AlarmToneItem[]> {
    return AlarmModule.getAlarmRingtones();
  },

  async setAlarmTone(
    uri: string,
    title: string,
    isCustom: boolean,
  ): Promise<AlarmState> {
    return AlarmModule.setAlarmTone(uri, title, isCustom);
  },

  async pickCustomAlarmTone(): Promise<AlarmState | null> {
    return AlarmModule.pickCustomAlarmTone();
  },

  async previewRingtone(uri: string): Promise<boolean> {
    return AlarmModule.previewRingtone(uri);
  },

  async stopPreview(): Promise<boolean> {
    return AlarmModule.stopPreview();
  },

  async testAlarm(): Promise<boolean> {
    return AlarmModule.testAlarm();
  },

  async dismissAlarm(): Promise<boolean> {
    return AlarmModule.dismissAlarm();
  },

  async snoozeAlarm(): Promise<boolean> {
    return AlarmModule.snoozeAlarm();
  },

  async getHistory(): Promise<AlarmHistoryItem[]> {
    return AlarmModule.getHistory();
  },

  async clearHistory(): Promise<boolean> {
    return AlarmModule.clearHistory();
  },

  subscribeAlarmState(callback: (state: AlarmState) => void): () => void {
    if (!emitter) {
      return () => {};
    }
    const subscription = emitter.addListener('onAlarmStateChanged', event => {
      callback(event as AlarmState);
    });
    return () => subscription.remove();
  },
};
