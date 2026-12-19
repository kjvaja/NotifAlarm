import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  FlatList,
  Image,
  Modal,
  PermissionsAndroid,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  useColorScheme,
  View,
} from 'react-native';
import {
  SafeAreaProvider,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import {
  AlarmHistoryItem,
  AlarmNative,
  AlarmState,
  AlarmToneItem,
  AppSchedule,
  InstalledApp,
  PermissionStatus,
  ThemeMode,
} from './src/native/AlarmNative';

type TabKey = 'apps' | 'settings' | 'history';
type PickerFilter = 'all' | 'user' | 'picked';

interface ThemePalette {
  bg: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentText: string;
  accentBg: string;
  switchTrackOff: string;
  switchThumb: string;
  chipBg: string;
  chipBorder: string;
  grantedBg: string;
  grantedText: string;
  bannerBg: string;
  bannerBorder: string;
  backdrop: string;
}

const DARK_PALETTE: ThemePalette = {
  bg: '#090D16',
  surface: '#111827',
  surfaceAlt: '#1E293B',
  border: '#1F2937',
  text: '#F8FAFC',
  textSecondary: '#CBD5E1',
  textMuted: '#94A3B8',
  accent: '#FF3B5C',
  accentText: '#FF758F',
  accentBg: '#2B121D',
  switchTrackOff: '#334155',
  switchThumb: '#F8FAFC',
  chipBg: '#0F172A',
  chipBorder: '#334155',
  grantedBg: '#14532D',
  grantedText: '#86EFAC',
  bannerBg: '#2B121D',
  bannerBorder: '#FF4D6D',
  backdrop: 'rgba(2, 6, 23, 0.72)',
};

const LIGHT_PALETTE: ThemePalette = {
  bg: '#F1F5F9',
  surface: '#FFFFFF',
  surfaceAlt: '#E2E8F0',
  border: '#E2E8F0',
  text: '#0F172A',
  textSecondary: '#334155',
  textMuted: '#64748B',
  accent: '#E11D48',
  accentText: '#BE123C',
  accentBg: '#FFE4E6',
  switchTrackOff: '#CBD5E1',
  switchThumb: '#FFFFFF',
  chipBg: '#F8FAFC',
  chipBorder: '#CBD5E1',
  grantedBg: '#DCFCE7',
  grantedText: '#166534',
  bannerBg: '#FFE4E6',
  bannerBorder: '#FB7185',
  backdrop: 'rgba(15, 23, 42, 0.45)',
};

const SNOOZE_OPTIONS = [1, 3, 5, 10, 15];
const VOLUME_PRESETS = [25, 50, 75, 100];
const THEME_OPTIONS: { key: ThemeMode; label: string }[] = [
  { key: 'system', label: 'System' },
  { key: 'dark', label: 'Dark' },
  { key: 'light', label: 'Light' },
];

const SCHEDULE_PRESETS = [
  { label: 'Night (10 PM–7 AM)', startMinutes: 22 * 60, endMinutes: 7 * 60 },
  { label: 'Work (9 AM–6 PM)', startMinutes: 9 * 60, endMinutes: 18 * 60 },
  { label: 'Evening (6 PM–11 PM)', startMinutes: 18 * 60, endMinutes: 23 * 60 },
];

const DEFAULT_SCHEDULE: AppSchedule = {
  enabled: false,
  startMinutes: 22 * 60,
  endMinutes: 7 * 60,
};

const DEFAULT_STATE: AlarmState = {
  monitoringEnabled: true,
  addedPackages: [],
  selectedPackages: [],
  appSchedules: {},
  volumePercent: 100,
  snoozeMinutes: 5,
  vibrateEnabled: true,
  themeMode: 'dark',
  installedAppsConsent: false,
  appListLimit: 10,
  alarmToneUri: '',
  alarmToneTitle: 'System Default Alarm',
  alarmToneIsCustom: false,
  isRinging: false,
  snoozeUntilMs: 0,
  activeAlarm: null,
};

const DEFAULT_PERMISSIONS: PermissionStatus = {
  notificationListenerEnabled: false,
  postNotificationsGranted: false,
  batteryOptimizationIgnored: false,
  fullScreenIntentGranted: true,
};

function formatTime(timestamp: number): string {
  if (!timestamp) return '';
  try {
    return new Date(timestamp).toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function formatMinutesOfDay(totalMinutes: number): string {
  const norm = ((totalMinutes % 1440) + 1440) % 1440;
  const h24 = Math.floor(norm / 60);
  const mins = norm % 60;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${mins.toString().padStart(2, '0')} ${period}`;
}

export default function App() {
  return (
    <SafeAreaProvider>
      <MainScreen />
    </SafeAreaProvider>
  );
}

function MainScreen() {
  const insets = useSafeAreaInsets();
  const systemScheme = useColorScheme();
  const [activeTab, setActiveTab] = useState<TabKey>('apps');
  const [alarmState, setAlarmState] = useState<AlarmState>(DEFAULT_STATE);
  const [permissions, setPermissions] =
    useState<PermissionStatus>(DEFAULT_PERMISSIONS);
  const [apps, setApps] = useState<InstalledApp[]>([]);
  const [history, setHistory] = useState<AlarmHistoryItem[]>([]);
  const [loadingApps, setLoadingApps] = useState<boolean>(false);
  const [showAllPermissions, setShowAllPermissions] = useState<boolean>(false);
  const [showConsentModal, setShowConsentModal] = useState<boolean>(false);
  const [showPickerModal, setShowPickerModal] = useState<boolean>(false);
  const [pickerSearch, setPickerSearch] = useState<string>('');
  const [pickerFilter, setPickerFilter] = useState<PickerFilter>('all');
  const [pickerDraft, setPickerDraft] = useState<Set<string>>(new Set());
  const [scheduleApp, setScheduleApp] = useState<InstalledApp | null>(null);
  const [scheduleDraft, setScheduleDraft] =
    useState<AppSchedule>(DEFAULT_SCHEDULE);
  const [showToneModal, setShowToneModal] = useState<boolean>(false);
  const [ringtones, setRingtones] = useState<AlarmToneItem[]>([]);
  const [loadingRingtones, setLoadingRingtones] = useState<boolean>(false);
  const [previewingUri, setPreviewingUri] = useState<string | null>(null);

  const isDark =
    alarmState.themeMode === 'system'
      ? systemScheme !== 'light'
      : alarmState.themeMode === 'dark';
  const theme = isDark ? DARK_PALETTE : LIGHT_PALETTE;
  const styles = useMemo(() => createStyles(theme), [theme]);

  const loadApps = useCallback(async () => {
    if (!AlarmNative.isAvailable()) {
      setLoadingApps(false);
      return;
    }
    setLoadingApps(true);
    try {
      const installed = await AlarmNative.getInstalledApps();
      setApps(installed);
    } catch (err) {
      console.warn('Failed to load installed apps', err);
    } finally {
      setLoadingApps(false);
    }
  }, []);

  const refreshStatusAndHistory = useCallback(async () => {
    if (!AlarmNative.isAvailable()) return;
    try {
      const [nextState, nextPerms, nextHistory] = await Promise.all([
        AlarmNative.getState(),
        AlarmNative.getPermissionStatus(),
        AlarmNative.getHistory(),
      ]);
      setAlarmState(nextState);
      setPermissions(nextPerms);
      setHistory(nextHistory);
      if (nextState.installedAppsConsent && nextState.addedPackages.length > 0) {
        loadApps();
      } else if (!nextState.installedAppsConsent) {
        setApps([]);
      }
    } catch (err) {
      console.warn('Failed to refresh alarm status', err);
    }
  }, [loadApps]);

  useEffect(() => {
    refreshStatusAndHistory();

    const unsubscribe = AlarmNative.subscribeAlarmState(nextState => {
      setAlarmState(nextState);
      AlarmNative.getHistory()
        .then(setHistory)
        .catch(() => {});
    });

    const appStateSub = AppState.addEventListener('change', state => {
      if (state === 'active') {
        refreshStatusAndHistory();
      }
    });

    return () => {
      unsubscribe();
      appStateSub.remove();
    };
  }, [refreshStatusAndHistory]);

  const addedSet = useMemo(
    () => new Set(alarmState.addedPackages),
    [alarmState.addedPackages],
  );

  const selectedSet = useMemo(
    () => new Set(alarmState.selectedPackages),
    [alarmState.selectedPackages],
  );

  const appsByPackage = useMemo(() => {
    const map = new Map<string, InstalledApp>();
    for (const app of apps) {
      map.set(app.packageName, app);
    }
    return map;
  }, [apps]);

  // Main list strictly contains ONLY the user's saved/picked apps
  const myApps = useMemo(() => {
    const list: InstalledApp[] = alarmState.addedPackages.map(pkg => {
      const found = appsByPackage.get(pkg);
      if (found) return found;
      return {
        packageName: pkg,
        appName: pkg.split('.').pop() || pkg,
        isSystemApp: false,
        iconUri: '',
      };
    });
    list.sort((a, b) => a.appName.localeCompare(b.appName));
    return list;
  }, [alarmState.addedPackages, appsByPackage]);

  // Picker modal shows ALL installed apps so the user can choose which ones to save
  const pickerApps = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    return apps.filter(app => {
      if (pickerFilter === 'user' && app.isSystemApp) {
        return false;
      }
      if (pickerFilter === 'picked' && !pickerDraft.has(app.packageName)) {
        return false;
      }
      if (
        q &&
        !app.appName.toLowerCase().includes(q) &&
        !app.packageName.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [apps, pickerDraft, pickerFilter, pickerSearch]);

  const missingCoreCount =
    (permissions.notificationListenerEnabled ? 0 : 1) +
    (permissions.postNotificationsGranted ? 0 : 1) +
    (permissions.fullScreenIntentGranted ? 0 : 1);
  const missingCorePermission = missingCoreCount > 0;

  const isSnoozed =
    !alarmState.isRinging && alarmState.snoozeUntilMs > Date.now();

  const handleToggleMonitoring = async (value: boolean) => {
    try {
      const next = await AlarmNative.setMonitoringEnabled(value);
      setAlarmState(next);
    } catch (err: any) {
      Alert.alert('Error', err?.message ?? 'Could not update monitoring state.');
    }
  };

  const handleToggleAppAlarm = async (
    packageName: string,
    enabled: boolean,
  ) => {
    const nextSet = new Set(alarmState.selectedPackages);
    if (enabled) {
      nextSet.add(packageName);
    } else {
      nextSet.delete(packageName);
    }
    const nextPackages = Array.from(nextSet);
    setAlarmState(prev => ({ ...prev, selectedPackages: nextPackages }));
    try {
      if (enabled && !permissions.notificationListenerEnabled) {
        Alert.alert(
          'Notification Access Needed',
          'Enable "NotifyRing Listener" in Android Notification Access settings so alarms can trigger for your selected apps.',
          [
            { text: 'Later', style: 'cancel' },
            {
              text: 'Enable Now',
              onPress: () => AlarmNative.openNotificationListenerSettings(),
            },
          ],
        );
      }
      const synced = await AlarmNative.setSelectedPackages(nextPackages);
      setAlarmState(synced);
    } catch (err: any) {
      Alert.alert('Error', err?.message ?? 'Could not update app alarm.');
      refreshStatusAndHistory();
    }
  };

  const handleOpenAppPicker = () => {
    setPickerDraft(new Set(addedSet));
    setPickerSearch('');
    setPickerFilter('all');
    if (!alarmState.installedAppsConsent) {
      setShowConsentModal(true);
      return;
    }
    setShowPickerModal(true);
    if (apps.length === 0) {
      loadApps();
    }
  };

  const handleGrantConsentAndOpenPicker = async () => {
    setShowConsentModal(false);
    setAlarmState(prev => ({ ...prev, installedAppsConsent: true }));
    if (AlarmNative.isAvailable()) {
      try {
        const synced = await AlarmNative.setInstalledAppsConsent(true);
        setAlarmState(synced);
      } catch (err: any) {
        Alert.alert('Error', err?.message ?? 'Could not save permission.');
        return;
      }
    }
    setShowPickerModal(true);
    loadApps();
  };

  const handleRevokeInstalledAppsAccess = async () => {
    setApps([]);
    setAlarmState(prev => ({ ...prev, installedAppsConsent: false }));
    if (!AlarmNative.isAvailable()) return;
    try {
      const synced = await AlarmNative.setInstalledAppsConsent(false);
      setAlarmState(synced);
    } catch (err: any) {
      Alert.alert('Error', err?.message ?? 'Could not update access.');
    }
  };

  const handleTogglePickerItem = (packageName: string) => {
    setPickerDraft(prev => {
      const next = new Set(prev);
      if (next.has(packageName)) {
        next.delete(packageName);
      } else {
        next.add(packageName);
      }
      return next;
    });
  };

  const handleSavePickerSelection = async () => {
    const nextAdded = Array.from(pickerDraft);
    setShowPickerModal(false);
    if (!AlarmNative.isAvailable()) return;
    try {
      const synced = await AlarmNative.saveAddedPackages(nextAdded);
      setAlarmState(synced);
      if (nextAdded.length > 0 && !permissions.notificationListenerEnabled) {
        Alert.alert(
          'Notification Access Needed',
          'Enable "NotifyRing Listener" in Android Notification Access settings so alarms can ring for your saved apps.',
          [
            { text: 'Later', style: 'cancel' },
            {
              text: 'Enable Now',
              onPress: () => AlarmNative.openNotificationListenerSettings(),
            },
          ],
        );
      }
    } catch (err: any) {
      Alert.alert('Error', err?.message ?? 'Could not save selected apps.');
      refreshStatusAndHistory();
    }
  };

  const handleRequestNotificationPermission = async () => {
    if (Platform.OS !== 'android') return;
    try {
      if (Number(Platform.Version) >= 33) {
        await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
        );
      }
      await refreshStatusAndHistory();
    } catch (err) {
      console.warn('POST_NOTIFICATIONS request error', err);
    }
  };

  const handleTestAlarm = async () => {
    try {
      if (
        !permissions.postNotificationsGranted &&
        Number(Platform.Version) >= 33
      ) {
        await handleRequestNotificationPermission();
      }
      await AlarmNative.testAlarm();
    } catch (err: any) {
      Alert.alert(
        'Test Alarm Failed',
        err?.message ?? 'Unable to start alarm.',
      );
    }
  };

  const handleDismissAlarm = async () => {
    await AlarmNative.dismissAlarm();
  };

  const handleSnoozeAlarm = async () => {
    await AlarmNative.snoozeAlarm();
  };

  const handleUpdateSettings = async (patch: {
    volumePercent?: number;
    snoozeMinutes?: number;
    vibrateEnabled?: boolean;
    themeMode?: ThemeMode;
  }) => {
    setAlarmState(prev => ({ ...prev, ...patch }));
    if (!AlarmNative.isAvailable()) return;
    try {
      const synced = await AlarmNative.updateSettings(patch);
      setAlarmState(synced);
    } catch (err: any) {
      Alert.alert('Error', err?.message ?? 'Could not save settings.');
    }
  };

  const handleQuickToggleTheme = () => {
    handleUpdateSettings({ themeMode: isDark ? 'light' : 'dark' });
  };

  const handleClearHistory = async () => {
    await AlarmNative.clearHistory();
    setHistory([]);
  };

  const openToneModal = async () => {
    setShowToneModal(true);
    if (!AlarmNative.isAvailable()) return;
    setLoadingRingtones(true);
    try {
      const list = await AlarmNative.getAlarmRingtones();
      setRingtones(list);
    } catch (err) {
      console.warn('Failed to load ringtones', err);
    } finally {
      setLoadingRingtones(false);
    }
  };

  const closeToneModal = () => {
    setShowToneModal(false);
    setPreviewingUri(null);
    if (AlarmNative.isAvailable()) {
      AlarmNative.stopPreview().catch(() => {});
    }
  };

  const handleSelectTone = async (tone: AlarmToneItem) => {
    setPreviewingUri(null);
    if (!AlarmNative.isAvailable()) return;
    try {
      const synced = await AlarmNative.setAlarmTone(
        tone.uri,
        tone.title,
        false,
      );
      setAlarmState(synced);
    } catch (err: any) {
      Alert.alert('Error', err?.message ?? 'Could not update alarm sound.');
    }
  };

  const handlePickCustomTone = async () => {
    setPreviewingUri(null);
    if (!AlarmNative.isAvailable()) return;
    try {
      await AlarmNative.stopPreview().catch(() => {});
      const synced = await AlarmNative.pickCustomAlarmTone();
      if (synced) {
        setAlarmState(synced);
      }
    } catch (err: any) {
      Alert.alert('Error', err?.message ?? 'Could not pick custom audio file.');
    }
  };

  const handleTogglePreview = async (uri: string) => {
    if (!AlarmNative.isAvailable()) return;
    if (previewingUri === uri) {
      setPreviewingUri(null);
      await AlarmNative.stopPreview().catch(() => {});
      return;
    }
    setPreviewingUri(uri);
    try {
      await AlarmNative.previewRingtone(uri);
    } catch (err: any) {
      setPreviewingUri(null);
      Alert.alert(
        'Preview Failed',
        err?.message ?? 'Could not play this tone.',
      );
    }
  };

  const openAppScheduleModal = (app: InstalledApp) => {
    const existing = alarmState.appSchedules[app.packageName];
    setScheduleDraft(existing ? { ...existing } : { ...DEFAULT_SCHEDULE });
    setScheduleApp(app);
  };

  const handlePickTime = async (field: 'startMinutes' | 'endMinutes') => {
    if (!AlarmNative.isAvailable()) return;
    try {
      const picked = await AlarmNative.openTimePicker(scheduleDraft[field]);
      if (picked >= 0) {
        setScheduleDraft(prev => ({ ...prev, [field]: picked }));
      }
    } catch (err) {
      console.warn('Time picker failed', err);
    }
  };

  const handleSaveAppSchedule = async () => {
    if (!scheduleApp) return;
    const pkg = scheduleApp.packageName;
    const nextSchedule = { ...scheduleDraft };
    setAlarmState(prev => ({
      ...prev,
      appSchedules: { ...prev.appSchedules, [pkg]: nextSchedule },
    }));
    setScheduleApp(null);
    if (!AlarmNative.isAvailable()) return;
    try {
      const synced = await AlarmNative.setAppSchedule(
        pkg,
        nextSchedule.enabled,
        nextSchedule.startMinutes,
        nextSchedule.endMinutes,
      );
      setAlarmState(synced);
    } catch (err: any) {
      Alert.alert('Error', err?.message ?? 'Could not save app time frame.');
      refreshStatusAndHistory();
    }
  };

  return (
    <View
      style={[
        styles.root,
        { paddingTop: insets.top + 8, paddingBottom: insets.bottom },
      ]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />

      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>NotifyRing</Text>
          <Text style={styles.headerSubtitle}>
            {alarmState.monitoringEnabled
              ? `Watching ${alarmState.selectedPackages.length} active ${
                  alarmState.selectedPackages.length === 1 ? 'app' : 'apps'
                }`
              : 'Alarm monitoring paused'}
          </Text>
        </View>
        <View style={styles.headerActions}>
          <Pressable
            onPress={handleQuickToggleTheme}
            style={({ pressed }) => [
              styles.themeToggleBtn,
              pressed && styles.pressed,
            ]}>
            <Text style={styles.themeToggleText}>
              {isDark ? 'Light' : 'Dark'}
            </Text>
          </Pressable>
          <Pressable
            onPress={handleTestAlarm}
            style={({ pressed }) => [
              styles.testButton,
              pressed && styles.pressed,
            ]}>
            <Text style={styles.testButtonText}>Test Alarm</Text>
          </Pressable>
        </View>
      </View>

      {/* Active Ringing / Snooze Banner */}
      {(alarmState.isRinging || isSnoozed) && (
        <View style={styles.activeBanner}>
          <View style={styles.activeBannerTextWrap}>
            <Text style={styles.activeBannerTag}>
              {alarmState.isRinging ? 'ALARM RINGING' : 'ALARM SNOOZED'}
            </Text>
            <Text style={styles.activeBannerTitle} numberOfLines={1}>
              {alarmState.activeAlarm?.appName ?? 'Notification Alarm'}
            </Text>
            <Text style={styles.activeBannerSub} numberOfLines={1}>
              {alarmState.isRinging
                ? alarmState.activeAlarm?.title ?? 'Notification received'
                : `Ringing again at ${formatTime(alarmState.snoozeUntilMs)}`}
            </Text>
          </View>
          <View style={styles.activeBannerActions}>
            {alarmState.isRinging && (
              <Pressable
                onPress={handleSnoozeAlarm}
                style={({ pressed }) => [
                  styles.bannerSnoozeBtn,
                  pressed && styles.pressed,
                ]}>
                <Text style={styles.bannerSnoozeText}>Snooze</Text>
              </Pressable>
            )}
            <Pressable
              onPress={handleDismissAlarm}
              style={({ pressed }) => [
                styles.bannerDismissBtn,
                pressed && styles.pressed,
              ]}>
              <Text style={styles.bannerDismissText}>Dismiss</Text>
            </Pressable>
          </View>
        </View>
      )}

      {/* Compact Master Toggle & Permissions Strip */}
      <View style={styles.guardCard}>
        <View style={styles.guardRow}>
          <Text style={styles.guardTitle}>Enable Notification Alarm</Text>
          <Switch
            value={alarmState.monitoringEnabled}
            onValueChange={handleToggleMonitoring}
            trackColor={{ false: theme.switchTrackOff, true: theme.accent }}
            thumbColor={theme.switchThumb}
          />
        </View>

        <Pressable
          onPress={() => setShowAllPermissions(true)}
          style={styles.permSummaryRow}>
          <View
            style={[
              styles.statusDot,
              missingCorePermission ? styles.dotWarn : styles.dotOk,
            ]}
          />
          <Text style={styles.permSummaryText} numberOfLines={1}>
            {missingCorePermission
              ? `${missingCoreCount} permission${
                  missingCoreCount === 1 ? '' : 's'
                } needed to trigger alarms`
              : 'All core alarm permissions active'}
          </Text>
          <Text style={styles.permToggleLink}>
            {missingCorePermission ? 'Setup' : 'Details'}
          </Text>
        </Pressable>
      </View>

      {/* Permissions Modal */}
      <Modal
        visible={showAllPermissions}
        transparent
        animationType="slide"
        onRequestClose={() => setShowAllPermissions(false)}>
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setShowAllPermissions(false)}>
          <Pressable
            style={[
              styles.modalSheet,
              { paddingBottom: Math.max(20, insets.bottom + 12) },
            ]}
            onPress={() => {}}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalTitle}>Alarm Permissions</Text>
                <Text style={styles.modalSub}>
                  Required for background & lock-screen alarms
                </Text>
              </View>
              <Pressable
                onPress={() => setShowAllPermissions(false)}
                style={styles.modalCloseBtn}>
                <Text style={styles.modalCloseText}>Done</Text>
              </Pressable>
            </View>
            <View style={styles.permList}>
              <PermissionRow
                label="Notification Access"
                detail="Reads notifications from selected apps"
                granted={permissions.notificationListenerEnabled}
                actionLabel="Enable"
                onPress={() => AlarmNative.openNotificationListenerSettings()}
                styles={styles}
              />
              <PermissionRow
                label="Alarm Notifications"
                detail="Shows full-screen & lock-screen alerts"
                granted={permissions.postNotificationsGranted}
                actionLabel="Allow"
                onPress={handleRequestNotificationPermission}
                styles={styles}
              />
              <PermissionRow
                label="Full-Screen Intent"
                detail="Wakes screen over lock screen (Android 14+)"
                granted={permissions.fullScreenIntentGranted}
                actionLabel="Allow"
                onPress={() => AlarmNative.openFullScreenIntentSettings()}
                styles={styles}
              />
              <PermissionRow
                label="Unrestricted Battery"
                detail="Prevents OS from killing listener in background"
                granted={permissions.batteryOptimizationIgnored}
                actionLabel="Exempt"
                onPress={() => AlarmNative.openBatteryOptimizationSettings()}
                styles={styles}
              />
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Permission Request Modal Before Reading Installed Apps */}
      <Modal
        visible={showConsentModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowConsentModal(false)}>
        <Pressable
          style={styles.centerModalBackdrop}
          onPress={() => setShowConsentModal(false)}>
          <Pressable style={styles.consentDialog} onPress={() => {}}>
            <Text style={styles.consentBadge}>PERMISSION REQUIRED</Text>
            <Text style={styles.consentTitle}>
              Allow Access to Installed Apps?
            </Text>
            <Text style={styles.consentDesc}>
              NotifyRing needs your permission to view installed apps on your
              device so you can pick which apps to add to your alarm list. This
              list stays strictly on your phone.
            </Text>
            <View style={styles.consentActions}>
              <Pressable
                onPress={() => setShowConsentModal(false)}
                style={({ pressed }) => [
                  styles.modalSecondaryBtn,
                  styles.consentBtnFlex,
                  pressed && styles.pressed,
                ]}>
                <Text style={styles.modalSecondaryText}>Deny</Text>
              </Pressable>
              <Pressable
                onPress={handleGrantConsentAndOpenPicker}
                style={({ pressed }) => [
                  styles.modalCloseBtn,
                  styles.consentBtnFlex,
                  pressed && styles.pressed,
                ]}>
                <Text style={styles.modalCloseText}>Allow</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* All-Apps Picker Modal (Choose & Save apps to Main List) */}
      <Modal
        visible={showPickerModal}
        animationType="slide"
        onRequestClose={() => setShowPickerModal(false)}>
        <View
          style={[
            styles.pickerRoot,
            {
              paddingTop: insets.top + 10,
              paddingBottom: Math.max(14, insets.bottom + 10),
            },
          ]}>
          <View style={styles.pickerHeader}>
            <View style={styles.guardLabelWrap}>
              <Text style={styles.modalTitle}>Select Apps</Text>
              <Text style={styles.modalSub}>
                {pickerDraft.size} selected · Tap Save to show only these apps
              </Text>
            </View>
            <Pressable
              onPress={() => setShowPickerModal(false)}
              style={styles.modalSecondaryBtn}>
              <Text style={styles.modalSecondaryText}>Cancel</Text>
            </Pressable>
          </View>

          <View style={styles.searchRow}>
            <TextInput
              value={pickerSearch}
              onChangeText={setPickerSearch}
              placeholder="Search all installed apps..."
              placeholderTextColor={theme.textMuted}
              style={styles.searchInput}
              autoCorrect={false}
            />
            <Pressable
              onPress={loadApps}
              style={({ pressed }) => [
                styles.refreshBtn,
                pressed && styles.pressed,
              ]}>
              <Text style={styles.refreshBtnText}>Refresh</Text>
            </Pressable>
          </View>

          <View style={styles.filterRow}>
            <FilterChip
              label={`All (${apps.length})`}
              active={pickerFilter === 'all'}
              onPress={() => setPickerFilter('all')}
              styles={styles}
            />
            <FilterChip
              label="User Apps"
              active={pickerFilter === 'user'}
              onPress={() => setPickerFilter('user')}
              styles={styles}
            />
            <FilterChip
              label={`Selected (${pickerDraft.size})`}
              active={pickerFilter === 'picked'}
              onPress={() => setPickerFilter('picked')}
              styles={styles}
            />
          </View>

          {loadingApps ? (
            <View style={styles.centerBox}>
              <ActivityIndicator size="large" color={theme.accent} />
              <Text style={styles.emptyText}>Loading installed apps...</Text>
            </View>
          ) : (
            <FlatList
              data={pickerApps}
              keyExtractor={item => item.packageName}
              contentContainerStyle={styles.listContent}
              initialNumToRender={18}
              maxToRenderPerBatch={24}
              renderItem={({ item }) => {
                const checked = pickerDraft.has(item.packageName);
                return (
                  <Pressable
                    onPress={() => handleTogglePickerItem(item.packageName)}
                    style={[
                      styles.appRow,
                      checked && styles.appRowSelected,
                    ]}>
                    {item.iconUri ? (
                      <Image
                        source={{ uri: item.iconUri }}
                        style={styles.appIcon}
                      />
                    ) : (
                      <View style={styles.appIconFallback}>
                        <Text style={styles.appIconLetter}>
                          {item.appName.slice(0, 1).toUpperCase()}
                        </Text>
                      </View>
                    )}
                    <View style={styles.appInfo}>
                      <Text style={styles.appName} numberOfLines={1}>
                        {item.appName}
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.checkBox,
                        checked && styles.checkBoxChecked,
                      ]}>
                      {checked && <Text style={styles.checkMark}>✓</Text>}
                    </View>
                  </Pressable>
                );
              }}
              ListEmptyComponent={
                <View style={styles.centerBox}>
                  <Text style={styles.emptyTitle}>No matching apps</Text>
                  <Text style={styles.emptyText}>
                    Try clearing your search or switching filters.
                  </Text>
                </View>
              }
            />
          )}

          <View style={styles.pickerFooter}>
            <Pressable
              onPress={handleSavePickerSelection}
              style={({ pressed }) => [
                styles.savePickerBtn,
                pressed && styles.pressed,
              ]}>
              <Text style={styles.saveScheduleText}>
                Save Selected Apps ({pickerDraft.size})
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Per-App Time Frame Modal */}
      <Modal
        visible={Boolean(scheduleApp)}
        transparent
        animationType="slide"
        onRequestClose={() => setScheduleApp(null)}>
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setScheduleApp(null)}>
          <Pressable
            style={[
              styles.modalSheet,
              { paddingBottom: Math.max(20, insets.bottom + 12) },
            ]}
            onPress={() => {}}>
            <View style={styles.modalHeader}>
              <View style={styles.guardLabelWrap}>
                <Text style={styles.modalTitle} numberOfLines={1}>
                  Time Frame · {scheduleApp?.appName ?? ''}
                </Text>
                <Text style={styles.modalSub}>
                  Alarm rings only within this daily time window
                </Text>
              </View>
              <Pressable
                onPress={() => setScheduleApp(null)}
                style={styles.modalSecondaryBtn}>
                <Text style={styles.modalSecondaryText}>Cancel</Text>
              </Pressable>
            </View>

            <View style={styles.scheduleToggleBox}>
              <View style={styles.guardLabelWrap}>
                <Text style={styles.permLabel}>Limit to custom time frame</Text>
                <Text style={styles.permDetail}>
                  {scheduleDraft.enabled
                    ? 'Active only between Start and End time'
                    : 'Off — rings anytime (24/7)'}
                </Text>
              </View>
              <Switch
                value={scheduleDraft.enabled}
                onValueChange={val =>
                  setScheduleDraft(prev => ({ ...prev, enabled: val }))
                }
                trackColor={{
                  false: theme.switchTrackOff,
                  true: theme.accent,
                }}
                thumbColor={theme.switchThumb}
              />
            </View>

            {scheduleDraft.enabled && (
              <View style={styles.scheduleSection}>
                <View style={styles.timeBoxRow}>
                  <Pressable
                    onPress={() => handlePickTime('startMinutes')}
                    style={({ pressed }) => [
                      styles.timeBox,
                      pressed && styles.pressed,
                    ]}>
                    <Text style={styles.timeBoxLabel}>Start Time</Text>
                    <Text style={styles.timeBoxValue}>
                      {formatMinutesOfDay(scheduleDraft.startMinutes)}
                    </Text>
                    <Text style={styles.timeBoxHint}>Tap to change</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => handlePickTime('endMinutes')}
                    style={({ pressed }) => [
                      styles.timeBox,
                      pressed && styles.pressed,
                    ]}>
                    <Text style={styles.timeBoxLabel}>End Time</Text>
                    <Text style={styles.timeBoxValue}>
                      {formatMinutesOfDay(scheduleDraft.endMinutes)}
                    </Text>
                    <Text style={styles.timeBoxHint}>Tap to change</Text>
                  </Pressable>
                </View>

                <Text style={styles.scheduleSummaryNote}>
                  {scheduleDraft.startMinutes === scheduleDraft.endMinutes
                    ? 'Same start and end time means active all day (24h).'
                    : scheduleDraft.startMinutes > scheduleDraft.endMinutes
                    ? `Overnight: rings from ${formatMinutesOfDay(
                        scheduleDraft.startMinutes,
                      )} until ${formatMinutesOfDay(
                        scheduleDraft.endMinutes,
                      )} next morning.`
                    : `Daily: rings from ${formatMinutesOfDay(
                        scheduleDraft.startMinutes,
                      )} until ${formatMinutesOfDay(scheduleDraft.endMinutes)}.`}
                </Text>

                <View style={styles.chipWrap}>
                  {SCHEDULE_PRESETS.map(preset => {
                    const active =
                      scheduleDraft.startMinutes === preset.startMinutes &&
                      scheduleDraft.endMinutes === preset.endMinutes;
                    return (
                      <Pressable
                        key={preset.label}
                        onPress={() =>
                          setScheduleDraft(prev => ({
                            ...prev,
                            startMinutes: preset.startMinutes,
                            endMinutes: preset.endMinutes,
                          }))
                        }
                        style={[
                          styles.presetChip,
                          active && styles.presetChipActive,
                        ]}>
                        <Text
                          style={[
                            styles.presetChipText,
                            active && styles.presetChipTextActive,
                          ]}>
                          {preset.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            )}

            <Pressable
              onPress={handleSaveAppSchedule}
              style={({ pressed }) => [
                styles.saveScheduleBtn,
                pressed && styles.pressed,
              ]}>
              <Text style={styles.saveScheduleText}>Save Time Frame</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Alarm Sound & Custom Tone Modal */}
      <Modal
        visible={showToneModal}
        animationType="slide"
        onRequestClose={closeToneModal}>
        <View
          style={[
            styles.pickerRoot,
            {
              paddingTop: insets.top + 10,
              paddingBottom: Math.max(14, insets.bottom + 10),
            },
          ]}>
          <View style={styles.pickerHeader}>
            <View style={styles.guardLabelWrap}>
              <Text style={styles.modalTitle}>Alarm Sound</Text>
              <Text style={styles.modalSub} numberOfLines={1}>
                Current: {alarmState.alarmToneTitle}
              </Text>
            </View>
            <Pressable
              onPress={closeToneModal}
              style={styles.modalCloseBtn}>
              <Text style={styles.modalCloseText}>Done</Text>
            </Pressable>
          </View>

          <View style={styles.customToneCard}>
            <View style={styles.guardLabelWrap}>
              <Text style={styles.permLabel}>Custom Audio File</Text>
              <Text style={styles.permDetail} numberOfLines={1}>
                {alarmState.alarmToneIsCustom
                  ? `Selected: ${alarmState.alarmToneTitle}`
                  : 'Pick any MP3, WAV, M4A, or OGG from your phone'}
              </Text>
            </View>
            {alarmState.alarmToneIsCustom && (
              <Pressable
                onPress={() => handleTogglePreview(alarmState.alarmToneUri)}
                style={styles.previewBtn}>
                <Text style={styles.previewBtnText}>
                  {previewingUri === alarmState.alarmToneUri ? 'Stop' : 'Play'}
                </Text>
              </Pressable>
            )}
            <Pressable
              onPress={handlePickCustomTone}
              style={({ pressed }) => [
                styles.chooseAppsBtn,
                pressed && styles.pressed,
              ]}>
              <Text style={styles.chooseAppsBtnText}>Browse</Text>
            </Pressable>
          </View>

          <Text style={styles.toneSectionLabel}>
            Device Default Alarm & Ringtone Sounds
          </Text>

          {loadingRingtones ? (
            <View style={styles.centerBox}>
              <ActivityIndicator size="large" color={theme.accent} />
              <Text style={styles.emptyText}>Loading system tones...</Text>
            </View>
          ) : (
            <FlatList
              data={ringtones}
              keyExtractor={item => `${item.category}_${item.uri}`}
              contentContainerStyle={styles.listContent}
              renderItem={({ item }) => {
                const isSelected =
                  !alarmState.alarmToneIsCustom &&
                  alarmState.alarmToneUri === item.uri;
                const isPlaying = previewingUri === item.uri;
                return (
                  <Pressable
                    onPress={() => handleSelectTone(item)}
                    style={[
                      styles.appRow,
                      isSelected && styles.appRowSelected,
                    ]}>
                    <View
                      style={[
                        styles.radioOuter,
                        isSelected && styles.radioOuterActive,
                      ]}>
                      {isSelected && <View style={styles.radioInner} />}
                    </View>
                    <View style={styles.appInfo}>
                      <Text style={styles.appName} numberOfLines={1}>
                        {item.title}
                      </Text>
                      <Text style={styles.permDetail}>{item.category}</Text>
                    </View>
                    <Pressable
                      onPress={e => {
                        e.stopPropagation();
                        handleTogglePreview(item.uri);
                      }}
                      style={({ pressed }) => [
                        styles.previewBtn,
                        isPlaying && styles.previewBtnActive,
                        pressed && styles.pressed,
                      ]}>
                      <Text
                        style={[
                          styles.previewBtnText,
                          isPlaying && styles.previewBtnTextActive,
                        ]}>
                        {isPlaying ? 'Stop' : 'Play'}
                      </Text>
                    </Pressable>
                  </Pressable>
                );
              }}
              ListEmptyComponent={
                <View style={styles.centerBox}>
                  <Text style={styles.emptyTitle}>No system tones found</Text>
                  <Text style={styles.emptyText}>
                    Tap Browse above to pick a custom audio file.
                  </Text>
                </View>
              }
            />
          )}
        </View>
      </Modal>

      {/* Tab Content */}
      <View style={styles.contentArea}>
        {activeTab === 'apps' && (
          <View style={styles.tabFill}>
            <View style={styles.mainListBar}>
              <Text style={styles.mainListHeading}>
                Your Saved Apps ({myApps.length})
              </Text>
              <Pressable
                onPress={handleOpenAppPicker}
                style={({ pressed }) => [
                  styles.chooseAppsBtn,
                  pressed && styles.pressed,
                ]}>
                <Text style={styles.chooseAppsBtnText}>
                  {myApps.length > 0 ? '+ Edit Apps' : '+ Select Apps'}
                </Text>
              </Pressable>
            </View>

            <FlatList
              data={myApps}
              keyExtractor={item => item.packageName}
              contentContainerStyle={
                myApps.length === 0 ? styles.emptyListFill : styles.listContent
              }
              renderItem={({ item }) => {
                const isAlarmEnabled = selectedSet.has(item.packageName);
                const schedule = alarmState.appSchedules[item.packageName];
                const hasSchedule = Boolean(schedule?.enabled);
                return (
                  <Pressable
                    onPress={() =>
                      handleToggleAppAlarm(item.packageName, !isAlarmEnabled)
                    }
                    style={[
                      styles.appRow,
                      isAlarmEnabled && styles.appRowSelected,
                    ]}>
                    {item.iconUri ? (
                      <Image
                        source={{ uri: item.iconUri }}
                        style={styles.appIcon}
                      />
                    ) : (
                      <View style={styles.appIconFallback}>
                        <Text style={styles.appIconLetter}>
                          {item.appName.slice(0, 1).toUpperCase()}
                        </Text>
                      </View>
                    )}
                    <View style={styles.appInfo}>
                      <Text style={styles.appName} numberOfLines={1}>
                        {item.appName}
                      </Text>
                    </View>
                    <Pressable
                      onPress={e => {
                        e.stopPropagation();
                        openAppScheduleModal(item);
                      }}
                      style={({ pressed }) => [
                        styles.schedulePill,
                        hasSchedule && styles.schedulePillActive,
                        pressed && styles.pressed,
                      ]}>
                      <Text
                        style={[
                          styles.schedulePillText,
                          hasSchedule && styles.schedulePillTextActive,
                        ]}>
                        {hasSchedule && schedule
                          ? `${formatMinutesOfDay(
                              schedule.startMinutes,
                            )} – ${formatMinutesOfDay(schedule.endMinutes)}`
                          : '24/7'}
                      </Text>
                    </Pressable>
                    <Switch
                      value={isAlarmEnabled}
                      onValueChange={val =>
                        handleToggleAppAlarm(item.packageName, val)
                      }
                      trackColor={{
                        false: theme.switchTrackOff,
                        true: theme.accent,
                      }}
                      thumbColor={theme.switchThumb}
                    />
                  </Pressable>
                );
              }}
              ListEmptyComponent={
                <View style={styles.emptyCard}>
                  <Text style={styles.emptyTitle}>No apps added yet</Text>
                  <Text style={styles.emptyText}>
                    Tap "+ Select Apps" to choose the apps you want in NotifyRing
                    (for example, 5 apps). Only your saved apps appear here.
                  </Text>
                  <Pressable
                    onPress={handleOpenAppPicker}
                    style={({ pressed }) => [
                      styles.emptyActionBtn,
                      pressed && styles.pressed,
                    ]}>
                    <Text style={styles.saveScheduleText}>+ Select Apps</Text>
                  </Pressable>
                </View>
              }
            />
          </View>
        )}

        {activeTab === 'settings' && (
          <ScrollView contentContainerStyle={styles.settingsScroll}>
            <View style={styles.settingCard}>
              <View style={styles.settingHeader}>
                <Text style={styles.settingTitle}>Alarm Sound</Text>
                <Text style={styles.settingValue} numberOfLines={1}>
                  {alarmState.alarmToneIsCustom ? 'Custom' : 'Default'}
                </Text>
              </View>
              <Text style={styles.settingDesc} numberOfLines={1}>
                {alarmState.alarmToneTitle}
              </Text>
              <View style={styles.toneBtnRow}>
                <Pressable
                  onPress={openToneModal}
                  style={({ pressed }) => [
                    styles.tonePrimaryBtn,
                    pressed && styles.pressed,
                  ]}>
                  <Text style={styles.tonePrimaryBtnText}>
                    Default Ringtones
                  </Text>
                </Pressable>
                <Pressable
                  onPress={handlePickCustomTone}
                  style={({ pressed }) => [
                    styles.toneSecondaryBtn,
                    pressed && styles.pressed,
                  ]}>
                  <Text style={styles.toneSecondaryBtnText}>Custom Tone</Text>
                </Pressable>
              </View>
            </View>

            <View style={styles.settingCard}>
              <View style={styles.settingHeader}>
                <Text style={styles.settingTitle}>App Theme</Text>
                <Text style={styles.settingValue}>
                  {alarmState.themeMode === 'system'
                    ? 'System'
                    : alarmState.themeMode === 'light'
                    ? 'Light'
                    : 'Dark'}
                </Text>
              </View>
              <Text style={styles.settingDesc}>
                Choose Dark, Light, or automatically match your phone theme.
              </Text>
              <View style={styles.chipWrap}>
                {THEME_OPTIONS.map(opt => {
                  const active = alarmState.themeMode === opt.key;
                  return (
                    <Pressable
                      key={opt.key}
                      onPress={() =>
                        handleUpdateSettings({ themeMode: opt.key })
                      }
                      style={[
                        styles.presetChip,
                        active && styles.presetChipActive,
                      ]}>
                      <Text
                        style={[
                          styles.presetChipText,
                          active && styles.presetChipTextActive,
                        ]}>
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.settingCard}>
              <View style={styles.settingHeader}>
                <Text style={styles.settingTitle}>Alarm Volume</Text>
                <Text style={styles.settingValue}>
                  {alarmState.volumePercent}%
                </Text>
              </View>
              <Text style={styles.settingDesc}>
                Overrides the alarm stream volume while ringing and restores it
                afterward.
              </Text>
              <View style={styles.stepperRow}>
                <Pressable
                  onPress={() =>
                    handleUpdateSettings({
                      volumePercent: Math.max(10, alarmState.volumePercent - 10),
                    })
                  }
                  style={styles.stepBtn}>
                  <Text style={styles.stepBtnText}>-10%</Text>
                </Pressable>
                <View style={styles.presetRow}>
                  {VOLUME_PRESETS.map(v => (
                    <Pressable
                      key={v}
                      onPress={() => handleUpdateSettings({ volumePercent: v })}
                      style={[
                        styles.presetChip,
                        alarmState.volumePercent === v && styles.presetChipActive,
                      ]}>
                      <Text
                        style={[
                          styles.presetChipText,
                          alarmState.volumePercent === v &&
                            styles.presetChipTextActive,
                        ]}>
                        {v}%
                      </Text>
                    </Pressable>
                  ))}
                </View>
                <Pressable
                  onPress={() =>
                    handleUpdateSettings({
                      volumePercent: Math.min(
                        100,
                        alarmState.volumePercent + 10,
                      ),
                    })
                  }
                  style={styles.stepBtn}>
                  <Text style={styles.stepBtnText}>+10%</Text>
                </Pressable>
              </View>
            </View>

            <View style={styles.settingCard}>
              <View style={styles.settingHeader}>
                <Text style={styles.settingTitle}>Snooze Duration</Text>
                <Text style={styles.settingValue}>
                  {alarmState.snoozeMinutes} min
                </Text>
              </View>
              <Text style={styles.settingDesc}>
                How long the alarm pauses when you tap Snooze on the full-screen
                alarm.
              </Text>
              <View style={styles.chipWrap}>
                {SNOOZE_OPTIONS.map(mins => (
                  <Pressable
                    key={mins}
                    onPress={() => handleUpdateSettings({ snoozeMinutes: mins })}
                    style={[
                      styles.presetChip,
                      alarmState.snoozeMinutes === mins &&
                        styles.presetChipActive,
                    ]}>
                    <Text
                      style={[
                        styles.presetChipText,
                        alarmState.snoozeMinutes === mins &&
                          styles.presetChipTextActive,
                      ]}>
                      {mins} min
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>

            <View style={styles.settingCard}>
              <View style={styles.guardRow}>
                <View style={styles.guardLabelWrap}>
                  <Text style={styles.settingTitle}>Vibrate on Alarm</Text>
                  <Text style={styles.settingDesc}>
                    Pulses device vibration alongside the alarm ringtone.
                  </Text>
                </View>
                <Switch
                  value={alarmState.vibrateEnabled}
                  onValueChange={val =>
                    handleUpdateSettings({ vibrateEnabled: val })
                  }
                  trackColor={{
                    false: theme.switchTrackOff,
                    true: theme.accent,
                  }}
                  thumbColor={theme.switchThumb}
                />
              </View>
            </View>

            <View style={styles.settingCard}>
              <View style={styles.guardRow}>
                <View style={styles.guardLabelWrap}>
                  <Text style={styles.settingTitle}>Installed Apps Access</Text>
                  <Text style={styles.settingDesc}>
                    Required when opening the full app picker to add apps.
                  </Text>
                </View>
                <Switch
                  value={alarmState.installedAppsConsent}
                  onValueChange={val => {
                    if (val) {
                      handleGrantConsentAndOpenPicker();
                    } else {
                      handleRevokeInstalledAppsAccess();
                    }
                  }}
                  trackColor={{
                    false: theme.switchTrackOff,
                    true: theme.accent,
                  }}
                  thumbColor={theme.switchThumb}
                />
              </View>
            </View>
          </ScrollView>
        )}

        {activeTab === 'history' && (
          <View style={styles.tabFill}>
            <View style={styles.historyHeader}>
              <Text style={styles.historyCount}>
                {history.length} recent{' '}
                {history.length === 1 ? 'trigger' : 'triggers'}
              </Text>
              {history.length > 0 && (
                <Pressable onPress={handleClearHistory}>
                  <Text style={styles.clearLink}>Clear All</Text>
                </Pressable>
              )}
            </View>
            <FlatList
              data={history}
              keyExtractor={item => item.id}
              contentContainerStyle={styles.listContent}
              renderItem={({ item }) => (
                <View style={styles.historyCard}>
                  <View style={styles.historyTopRow}>
                    <Text style={styles.historyApp}>{item.appName}</Text>
                    <Text style={styles.historyTime}>
                      {formatTime(item.timestamp)}
                    </Text>
                  </View>
                  <Text style={styles.historyTitle} numberOfLines={1}>
                    {item.title || 'Notification'}
                  </Text>
                  {!!item.text && (
                    <Text style={styles.historyBody} numberOfLines={2}>
                      {item.text}
                    </Text>
                  )}
                </View>
              )}
              ListEmptyComponent={
                <View style={styles.centerBox}>
                  <Text style={styles.emptyTitle}>No alarms triggered yet</Text>
                  <Text style={styles.emptyText}>
                    Select apps with "+ Select Apps", or tap Test Alarm above.
                  </Text>
                </View>
              }
            />
          </View>
        )}
      </View>

      {/* Bottom Tab Bar */}
      <View style={styles.tabBar}>
        <TabButton
          label="Apps"
          badge={myApps.length}
          active={activeTab === 'apps'}
          onPress={() => setActiveTab('apps')}
          styles={styles}
        />
        <TabButton
          label="Settings"
          active={activeTab === 'settings'}
          onPress={() => setActiveTab('settings')}
          styles={styles}
        />
        <TabButton
          label="History"
          badge={history.length}
          active={activeTab === 'history'}
          onPress={() => setActiveTab('history')}
          styles={styles}
        />
      </View>
    </View>
  );
}

type AppStyles = ReturnType<typeof createStyles>;

function PermissionRow({
  label,
  detail,
  granted,
  actionLabel,
  onPress,
  styles,
}: {
  label: string;
  detail: string;
  granted: boolean;
  actionLabel: string;
  onPress: () => void;
  styles: AppStyles;
}) {
  return (
    <View style={styles.permRow}>
      <View style={styles.permInfo}>
        <Text style={styles.permLabel}>{label}</Text>
        <Text style={styles.permDetail}>{detail}</Text>
      </View>
      {granted ? (
        <View style={styles.permGrantedPill}>
          <Text style={styles.permGrantedText}>Granted</Text>
        </View>
      ) : (
        <Pressable
          onPress={onPress}
          style={({ pressed }) => [
            styles.permActionBtn,
            pressed && styles.pressed,
          ]}>
          <Text style={styles.permActionText}>{actionLabel}</Text>
        </Pressable>
      )}
    </View>
  );
}

function FilterChip({
  label,
  active,
  onPress,
  styles,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
  styles: AppStyles;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.filterChip, active && styles.filterChipActive]}>
      <Text
        style={[styles.filterChipText, active && styles.filterChipTextActive]}>
        {label}
      </Text>
    </Pressable>
  );
}

function TabButton({
  label,
  badge,
  active,
  onPress,
  styles,
}: {
  label: string;
  badge?: number;
  active: boolean;
  onPress: () => void;
  styles: AppStyles;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.tabBtn, active && styles.tabBtnActive]}>
      <Text style={[styles.tabBtnText, active && styles.tabBtnTextActive]}>
        {label}
        {badge ? ` (${badge})` : ''}
      </Text>
    </Pressable>
  );
}

function createStyles(t: ThemePalette) {
  return StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: t.bg,
    },
    pressed: {
      opacity: 0.78,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 18,
      paddingBottom: 8,
    },
    headerTitle: {
      color: t.text,
      fontSize: 22,
      fontWeight: '800',
      letterSpacing: -0.3,
    },
    headerSubtitle: {
      color: t.textMuted,
      fontSize: 12,
      marginTop: 1,
    },
    headerActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    themeToggleBtn: {
      backgroundColor: t.surface,
      borderWidth: 1,
      borderColor: t.border,
      paddingHorizontal: 11,
      paddingVertical: 8,
      borderRadius: 11,
    },
    themeToggleText: {
      color: t.textSecondary,
      fontWeight: '700',
      fontSize: 12,
    },
    testButton: {
      backgroundColor: t.accent,
      paddingHorizontal: 14,
      paddingVertical: 9,
      borderRadius: 12,
    },
    testButtonText: {
      color: '#FFFFFF',
      fontWeight: '700',
      fontSize: 13,
    },
    activeBanner: {
      marginHorizontal: 16,
      marginBottom: 10,
      padding: 14,
      borderRadius: 16,
      backgroundColor: t.bannerBg,
      borderWidth: 1,
      borderColor: t.bannerBorder,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
    },
    activeBannerTextWrap: {
      flex: 1,
    },
    activeBannerTag: {
      color: t.accentText,
      fontSize: 11,
      fontWeight: '800',
      letterSpacing: 0.8,
    },
    activeBannerTitle: {
      color: t.text,
      fontSize: 16,
      fontWeight: '700',
      marginTop: 2,
    },
    activeBannerSub: {
      color: t.textSecondary,
      fontSize: 12,
      marginTop: 2,
    },
    activeBannerActions: {
      flexDirection: 'row',
      gap: 8,
    },
    bannerSnoozeBtn: {
      backgroundColor: t.surfaceAlt,
      borderWidth: 1,
      borderColor: t.chipBorder,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 10,
    },
    bannerSnoozeText: {
      color: t.text,
      fontWeight: '700',
      fontSize: 13,
    },
    bannerDismissBtn: {
      backgroundColor: t.accent,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 10,
    },
    bannerDismissText: {
      color: '#FFFFFF',
      fontWeight: '700',
      fontSize: 13,
    },
    guardCard: {
      marginHorizontal: 16,
      marginBottom: 8,
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: 14,
      backgroundColor: t.surface,
      borderWidth: 1,
      borderColor: t.border,
    },
    guardRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
    },
    guardLabelWrap: {
      flex: 1,
    },
    guardTitle: {
      color: t.text,
      fontSize: 15,
      fontWeight: '700',
    },
    permSummaryRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginTop: 6,
      paddingTop: 7,
      borderTopWidth: 1,
      borderTopColor: t.border,
      gap: 8,
    },
    modalBackdrop: {
      flex: 1,
      backgroundColor: t.backdrop,
      justifyContent: 'flex-end',
    },
    centerModalBackdrop: {
      flex: 1,
      backgroundColor: t.backdrop,
      justifyContent: 'center',
      paddingHorizontal: 22,
    },
    consentDialog: {
      backgroundColor: t.surface,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: t.border,
      padding: 20,
    },
    consentBadge: {
      alignSelf: 'flex-start',
      backgroundColor: t.accentBg,
      color: t.accentText,
      fontSize: 11,
      fontWeight: '800',
      letterSpacing: 0.7,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 999,
    },
    consentTitle: {
      color: t.text,
      fontSize: 19,
      fontWeight: '800',
      marginTop: 12,
    },
    consentDesc: {
      color: t.textSecondary,
      fontSize: 13,
      lineHeight: 19,
      marginTop: 8,
    },
    consentActions: {
      flexDirection: 'row',
      gap: 10,
      marginTop: 18,
    },
    consentBtnFlex: {
      flex: 1,
      alignItems: 'center',
      paddingVertical: 11,
    },
    modalSheet: {
      backgroundColor: t.surface,
      borderTopLeftRadius: 22,
      borderTopRightRadius: 22,
      borderTopWidth: 1,
      borderColor: t.border,
      paddingHorizontal: 16,
      paddingTop: 16,
    },
    modalHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 8,
    },
    modalTitle: {
      color: t.text,
      fontSize: 18,
      fontWeight: '800',
    },
    modalSub: {
      color: t.textMuted,
      fontSize: 12,
      marginTop: 2,
    },
    modalCloseBtn: {
      backgroundColor: t.accent,
      paddingHorizontal: 14,
      paddingVertical: 7,
      borderRadius: 10,
    },
    modalCloseText: {
      color: '#FFFFFF',
      fontSize: 13,
      fontWeight: '700',
    },
    modalSecondaryBtn: {
      backgroundColor: t.surfaceAlt,
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 10,
    },
    modalSecondaryText: {
      color: t.textSecondary,
      fontSize: 13,
      fontWeight: '700',
    },
    pickerRoot: {
      flex: 1,
      backgroundColor: t.bg,
    },
    pickerHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingBottom: 10,
      gap: 10,
    },
    pickerFooter: {
      paddingHorizontal: 16,
      paddingTop: 10,
      borderTopWidth: 1,
      borderTopColor: t.border,
      backgroundColor: t.surface,
    },
    savePickerBtn: {
      backgroundColor: t.accent,
      borderRadius: 14,
      paddingVertical: 13,
      alignItems: 'center',
    },
    checkBox: {
      width: 24,
      height: 24,
      borderRadius: 7,
      borderWidth: 2,
      borderColor: t.chipBorder,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: t.chipBg,
    },
    checkBoxChecked: {
      backgroundColor: t.accent,
      borderColor: t.accent,
    },
    checkMark: {
      color: '#FFFFFF',
      fontSize: 14,
      fontWeight: '800',
    },
    statusDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
    },
    dotOk: {
      backgroundColor: '#22C55E',
    },
    dotWarn: {
      backgroundColor: '#F59E0B',
    },
    permSummaryText: {
      flex: 1,
      color: t.textSecondary,
      fontSize: 12,
    },
    permToggleLink: {
      color: t.accentText,
      fontSize: 12,
      fontWeight: '700',
    },
    permList: {
      marginTop: 10,
      gap: 8,
    },
    permRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: t.chipBg,
      borderRadius: 12,
      padding: 10,
      gap: 10,
    },
    permInfo: {
      flex: 1,
    },
    permLabel: {
      color: t.text,
      fontSize: 13,
      fontWeight: '600',
    },
    permDetail: {
      color: t.textMuted,
      fontSize: 11,
      marginTop: 1,
    },
    permGrantedPill: {
      backgroundColor: t.grantedBg,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 999,
    },
    permGrantedText: {
      color: t.grantedText,
      fontSize: 11,
      fontWeight: '700',
    },
    permActionBtn: {
      backgroundColor: t.surfaceAlt,
      borderWidth: 1,
      borderColor: t.accent,
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 8,
    },
    permActionText: {
      color: t.accentText,
      fontSize: 12,
      fontWeight: '700',
    },
    contentArea: {
      flex: 1,
    },
    tabFill: {
      flex: 1,
    },
    mainListBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 18,
      paddingVertical: 6,
    },
    mainListHeading: {
      color: t.textSecondary,
      fontSize: 13,
      fontWeight: '700',
    },
    chooseAppsBtn: {
      backgroundColor: t.accentBg,
      borderWidth: 1,
      borderColor: t.accent,
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 999,
    },
    chooseAppsBtnText: {
      color: t.accentText,
      fontSize: 12,
      fontWeight: '700',
    },
    customToneCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      marginHorizontal: 16,
      marginBottom: 12,
      padding: 12,
      borderRadius: 14,
      backgroundColor: t.surface,
      borderWidth: 1,
      borderColor: t.border,
    },
    toneSectionLabel: {
      color: t.textMuted,
      fontSize: 12,
      fontWeight: '700',
      paddingHorizontal: 18,
      marginBottom: 8,
    },
    radioOuter: {
      width: 20,
      height: 20,
      borderRadius: 10,
      borderWidth: 2,
      borderColor: t.chipBorder,
      alignItems: 'center',
      justifyContent: 'center',
    },
    radioOuterActive: {
      borderColor: t.accent,
    },
    radioInner: {
      width: 10,
      height: 10,
      borderRadius: 5,
      backgroundColor: t.accent,
    },
    previewBtn: {
      backgroundColor: t.surfaceAlt,
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 999,
    },
    previewBtnActive: {
      backgroundColor: t.accent,
    },
    previewBtnText: {
      color: t.textSecondary,
      fontSize: 12,
      fontWeight: '700',
    },
    previewBtnTextActive: {
      color: '#FFFFFF',
    },
    toneBtnRow: {
      flexDirection: 'row',
      gap: 10,
      marginTop: 12,
    },
    tonePrimaryBtn: {
      flex: 1,
      backgroundColor: t.accentBg,
      borderWidth: 1,
      borderColor: t.accent,
      paddingVertical: 10,
      borderRadius: 10,
      alignItems: 'center',
    },
    tonePrimaryBtnText: {
      color: t.accentText,
      fontSize: 13,
      fontWeight: '700',
    },
    toneSecondaryBtn: {
      flex: 1,
      backgroundColor: t.surfaceAlt,
      paddingVertical: 10,
      borderRadius: 10,
      alignItems: 'center',
    },
    toneSecondaryBtnText: {
      color: t.text,
      fontSize: 13,
      fontWeight: '700',
    },
    searchRow: {
      flexDirection: 'row',
      paddingHorizontal: 16,
      gap: 8,
      marginBottom: 8,
    },
    searchInput: {
      flex: 1,
      backgroundColor: t.surface,
      borderWidth: 1,
      borderColor: t.border,
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: 10,
      color: t.text,
      fontSize: 14,
    },
    refreshBtn: {
      backgroundColor: t.surfaceAlt,
      borderRadius: 12,
      paddingHorizontal: 14,
      justifyContent: 'center',
    },
    refreshBtnText: {
      color: t.text,
      fontSize: 13,
      fontWeight: '600',
    },
    filterRow: {
      flexDirection: 'row',
      paddingHorizontal: 16,
      gap: 8,
      marginBottom: 8,
    },
    filterChip: {
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 999,
      backgroundColor: t.surface,
      borderWidth: 1,
      borderColor: t.border,
    },
    filterChipActive: {
      backgroundColor: t.accentBg,
      borderColor: t.accent,
    },
    filterChipText: {
      color: t.textMuted,
      fontSize: 12,
      fontWeight: '600',
    },
    filterChipTextActive: {
      color: t.accentText,
    },
    listContent: {
      paddingHorizontal: 16,
      paddingBottom: 16,
      gap: 8,
    },
    emptyListFill: {
      flexGrow: 1,
      justifyContent: 'center',
      padding: 20,
    },
    emptyCard: {
      backgroundColor: t.surface,
      borderWidth: 1,
      borderColor: t.border,
      borderRadius: 18,
      padding: 22,
      alignItems: 'center',
      gap: 10,
    },
    emptyActionBtn: {
      backgroundColor: t.accent,
      borderRadius: 12,
      paddingHorizontal: 20,
      paddingVertical: 11,
      marginTop: 6,
    },
    appRow: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: t.surface,
      borderWidth: 1,
      borderColor: t.border,
      borderRadius: 12,
      paddingHorizontal: 12,
      paddingVertical: 9,
      gap: 10,
    },
    appRowSelected: {
      borderColor: t.accent,
      backgroundColor: t.accentBg,
    },
    appIcon: {
      width: 36,
      height: 36,
      borderRadius: 9,
    },
    appIconFallback: {
      width: 36,
      height: 36,
      borderRadius: 9,
      backgroundColor: t.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
    },
    appIconLetter: {
      color: t.text,
      fontWeight: '700',
      fontSize: 16,
    },
    appInfo: {
      flex: 1,
    },
    appName: {
      color: t.text,
      fontSize: 15,
      fontWeight: '600',
    },
    schedulePill: {
      backgroundColor: t.chipBg,
      borderWidth: 1,
      borderColor: t.chipBorder,
      paddingHorizontal: 9,
      paddingVertical: 5,
      borderRadius: 999,
    },
    schedulePillActive: {
      backgroundColor: t.surface,
      borderColor: t.accent,
    },
    schedulePillText: {
      color: t.textMuted,
      fontSize: 11,
      fontWeight: '700',
    },
    schedulePillTextActive: {
      color: t.accentText,
    },
    scheduleToggleBox: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: t.chipBg,
      borderRadius: 12,
      padding: 12,
      marginTop: 6,
      gap: 10,
    },
    scheduleSection: {
      marginTop: 12,
    },
    timeBoxRow: {
      flexDirection: 'row',
      gap: 10,
    },
    timeBox: {
      flex: 1,
      backgroundColor: t.chipBg,
      borderWidth: 1,
      borderColor: t.chipBorder,
      borderRadius: 14,
      padding: 12,
      alignItems: 'center',
    },
    timeBoxLabel: {
      color: t.textMuted,
      fontSize: 11,
      fontWeight: '700',
      textTransform: 'uppercase',
      letterSpacing: 0.6,
    },
    timeBoxValue: {
      color: t.text,
      fontSize: 20,
      fontWeight: '800',
      marginTop: 4,
    },
    timeBoxHint: {
      color: t.accentText,
      fontSize: 11,
      fontWeight: '600',
      marginTop: 3,
    },
    scheduleSummaryNote: {
      color: t.textSecondary,
      fontSize: 12,
      marginTop: 10,
      textAlign: 'center',
    },
    saveScheduleBtn: {
      backgroundColor: t.accent,
      borderRadius: 14,
      paddingVertical: 13,
      alignItems: 'center',
      marginTop: 16,
    },
    saveScheduleText: {
      color: '#FFFFFF',
      fontSize: 15,
      fontWeight: '800',
    },
    centerBox: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: 32,
      gap: 8,
    },
    emptyTitle: {
      color: t.text,
      fontSize: 16,
      fontWeight: '700',
    },
    emptyText: {
      color: t.textMuted,
      fontSize: 13,
      textAlign: 'center',
      lineHeight: 19,
    },
    settingsScroll: {
      paddingHorizontal: 16,
      paddingBottom: 20,
      gap: 12,
    },
    settingCard: {
      backgroundColor: t.surface,
      borderWidth: 1,
      borderColor: t.border,
      borderRadius: 16,
      padding: 16,
    },
    settingHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    settingTitle: {
      color: t.text,
      fontSize: 16,
      fontWeight: '700',
    },
    settingValue: {
      color: t.accentText,
      fontSize: 15,
      fontWeight: '800',
    },
    settingDesc: {
      color: t.textMuted,
      fontSize: 12,
      marginTop: 4,
    },
    stepperRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 14,
      gap: 6,
    },
    stepBtn: {
      backgroundColor: t.surfaceAlt,
      paddingHorizontal: 10,
      paddingVertical: 8,
      borderRadius: 10,
    },
    stepBtnText: {
      color: t.text,
      fontSize: 12,
      fontWeight: '700',
    },
    presetRow: {
      flexDirection: 'row',
      gap: 6,
      flex: 1,
      justifyContent: 'center',
    },
    chipWrap: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      marginTop: 14,
    },
    presetChip: {
      backgroundColor: t.chipBg,
      borderWidth: 1,
      borderColor: t.chipBorder,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 10,
    },
    presetChipActive: {
      backgroundColor: t.accentBg,
      borderColor: t.accent,
    },
    presetChipText: {
      color: t.textSecondary,
      fontSize: 12,
      fontWeight: '600',
    },
    presetChipTextActive: {
      color: t.accentText,
      fontWeight: '700',
    },
    historyHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingHorizontal: 18,
      paddingBottom: 8,
    },
    historyCount: {
      color: t.textMuted,
      fontSize: 13,
      fontWeight: '600',
    },
    clearLink: {
      color: t.accentText,
      fontSize: 13,
      fontWeight: '700',
    },
    historyCard: {
      backgroundColor: t.surface,
      borderWidth: 1,
      borderColor: t.border,
      borderRadius: 14,
      padding: 14,
    },
    historyTopRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    historyApp: {
      color: t.accentText,
      fontSize: 13,
      fontWeight: '700',
    },
    historyTime: {
      color: t.textMuted,
      fontSize: 11,
    },
    historyTitle: {
      color: t.text,
      fontSize: 15,
      fontWeight: '600',
      marginTop: 4,
    },
    historyBody: {
      color: t.textSecondary,
      fontSize: 13,
      marginTop: 3,
    },
    tabBar: {
      flexDirection: 'row',
      backgroundColor: t.surface,
      borderTopWidth: 1,
      borderTopColor: t.border,
      paddingHorizontal: 12,
      paddingVertical: 8,
      gap: 8,
    },
    tabBtn: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 10,
      borderRadius: 12,
    },
    tabBtnActive: {
      backgroundColor: t.surfaceAlt,
    },
    tabBtnText: {
      color: t.textMuted,
      fontSize: 13,
      fontWeight: '600',
    },
    tabBtnTextActive: {
      color: t.text,
      fontWeight: '700',
    },
  });
}
