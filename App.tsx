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
  AppSchedule,
  InstalledApp,
  PermissionStatus,
  ThemeMode,
} from './src/native/AlarmNative';

type TabKey = 'apps' | 'settings' | 'history';
type AppFilter = 'all' | 'user' | 'selected';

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

const APP_LIMIT_OPTIONS: { value: number; label: string }[] = [
  { value: 5, label: '5' },
  { value: 10, label: '10' },
  { value: 20, label: '20' },
  { value: 50, label: '50' },
  { value: 0, label: 'Unlimited' },
];

const DEFAULT_SCHEDULE: AppSchedule = {
  enabled: false,
  startMinutes: 22 * 60,
  endMinutes: 7 * 60,
};

const DEFAULT_STATE: AlarmState = {
  monitoringEnabled: true,
  selectedPackages: [],
  appSchedules: {},
  volumePercent: 100,
  snoozeMinutes: 5,
  vibrateEnabled: true,
  themeMode: 'dark',
  installedAppsConsent: false,
  appListLimit: 10,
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
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [appFilter, setAppFilter] = useState<AppFilter>('all');
  const [showAllPermissions, setShowAllPermissions] = useState<boolean>(false);
  const [showLimitModal, setShowLimitModal] = useState<boolean>(false);
  const [customLimitInput, setCustomLimitInput] = useState<string>('10');
  const [scheduleApp, setScheduleApp] = useState<InstalledApp | null>(null);
  const [scheduleDraft, setScheduleDraft] =
    useState<AppSchedule>(DEFAULT_SCHEDULE);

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
      setCustomLimitInput(
        nextState.appListLimit > 0 ? String(nextState.appListLimit) : '',
      );
      setPermissions(nextPerms);
      setHistory(nextHistory);
      if (nextState.installedAppsConsent) {
        loadApps();
      } else {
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

  const selectedSet = useMemo(
    () => new Set(alarmState.selectedPackages),
    [alarmState.selectedPackages],
  );

  const filteredApps = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matched = apps.filter(app => {
      if (appFilter === 'selected' && !selectedSet.has(app.packageName)) {
        return false;
      }
      if (appFilter === 'user' && app.isSystemApp) {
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
    if (selectedSet.size > 0) {
      matched.sort((a, b) => {
        const aSel = selectedSet.has(a.packageName) ? 0 : 1;
        const bSel = selectedSet.has(b.packageName) ? 0 : 1;
        if (aSel !== bSel) return aSel - bSel;
        return a.appName.localeCompare(b.appName);
      });
    }
    return matched;
  }, [appFilter, apps, searchQuery, selectedSet]);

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

  const handleToggleApp = async (packageName: string, enabled: boolean) => {
    if (
      enabled &&
      alarmState.appListLimit > 0 &&
      !selectedSet.has(packageName) &&
      alarmState.selectedPackages.length >= alarmState.appListLimit
    ) {
      Alert.alert(
        'Selection Limit Reached',
        `You set a limit of ${alarmState.appListLimit} selected ${
          alarmState.appListLimit === 1 ? 'app' : 'apps'
        }. Unselect an app or raise your limit to add more.`,
        [
          { text: 'OK', style: 'cancel' },
          { text: 'Change Limit', onPress: () => setShowLimitModal(true) },
        ],
      );
      return;
    }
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
          'Enable "NotiAlarm Listener" in Android Notification Access settings so alarms can trigger for your selected apps.',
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
    appListLimit?: number;
  }) => {
    setAlarmState(prev => ({ ...prev, ...patch }));
    if (patch.appListLimit !== undefined) {
      setCustomLimitInput(
        patch.appListLimit > 0 ? String(patch.appListLimit) : '',
      );
    }
    if (!AlarmNative.isAvailable()) return;
    try {
      const synced = await AlarmNative.updateSettings(patch);
      setAlarmState(synced);
    } catch (err: any) {
      Alert.alert('Error', err?.message ?? 'Could not save settings.');
    }
  };

  const handleGrantInstalledAppsAccess = async () => {
    setAlarmState(prev => ({ ...prev, installedAppsConsent: true }));
    if (!AlarmNative.isAvailable()) return;
    try {
      const synced = await AlarmNative.setInstalledAppsConsent(true);
      setAlarmState(synced);
      await loadApps();
    } catch (err: any) {
      Alert.alert('Error', err?.message ?? 'Could not enable app list access.');
    }
  };

  const handleRevokeInstalledAppsAccess = async () => {
    setShowLimitModal(false);
    setApps([]);
    setAlarmState(prev => ({ ...prev, installedAppsConsent: false }));
    if (!AlarmNative.isAvailable()) return;
    try {
      const synced = await AlarmNative.setInstalledAppsConsent(false);
      setAlarmState(synced);
    } catch (err: any) {
      Alert.alert('Error', err?.message ?? 'Could not update app list access.');
    }
  };

  const handleApplyCustomLimit = () => {
    const parsed = parseInt(customLimitInput.trim(), 10);
    if (Number.isNaN(parsed) || parsed < 1) {
      handleUpdateSettings({ appListLimit: 0 });
    } else {
      handleUpdateSettings({ appListLimit: Math.min(500, parsed) });
    }
    setShowLimitModal(false);
  };

  const handleQuickToggleTheme = () => {
    handleUpdateSettings({ themeMode: isDark ? 'light' : 'dark' });
  };

  const handleClearHistory = async () => {
    await AlarmNative.clearHistory();
    setHistory([]);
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
          <Text style={styles.headerTitle}>NotiAlarm</Text>
          <Text style={styles.headerSubtitle}>
            {alarmState.monitoringEnabled
              ? `Watching ${alarmState.selectedPackages.length} selected ${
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

      {/* Apps List Limit & Access Modal */}
      <Modal
        visible={showLimitModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowLimitModal(false)}>
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setShowLimitModal(false)}>
          <Pressable
            style={[
              styles.modalSheet,
              { paddingBottom: Math.max(20, insets.bottom + 12) },
            ]}
            onPress={() => {}}>
            <View style={styles.modalHeader}>
              <View style={styles.guardLabelWrap}>
                <Text style={styles.modalTitle}>App Selection Limit</Text>
                <Text style={styles.modalSub}>
                  Choose how many apps you can select from all installed apps
                </Text>
              </View>
              <Pressable
                onPress={() => setShowLimitModal(false)}
                style={styles.modalCloseBtn}>
                <Text style={styles.modalCloseText}>Done</Text>
              </Pressable>
            </View>

            <View style={styles.chipWrap}>
              {APP_LIMIT_OPTIONS.map(opt => {
                const active = alarmState.appListLimit === opt.value;
                return (
                  <Pressable
                    key={opt.label}
                    onPress={() => {
                      handleUpdateSettings({ appListLimit: opt.value });
                      setShowLimitModal(false);
                    }}
                    style={[
                      styles.presetChip,
                      active && styles.presetChipActive,
                    ]}>
                    <Text
                      style={[
                        styles.presetChipText,
                        active && styles.presetChipTextActive,
                      ]}>
                      {opt.label === 'Unlimited'
                        ? 'Unlimited'
                        : `Max ${opt.label} Apps`}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.customLimitRow}>
              <TextInput
                value={customLimitInput}
                onChangeText={setCustomLimitInput}
                keyboardType="number-pad"
                placeholder="Custom number (e.g. 15)"
                placeholderTextColor={theme.textMuted}
                style={styles.searchInput}
              />
              <Pressable
                onPress={handleApplyCustomLimit}
                style={({ pressed }) => [
                  styles.modalCloseBtn,
                  pressed && styles.pressed,
                ]}>
                <Text style={styles.modalCloseText}>Apply</Text>
              </Pressable>
            </View>

            {alarmState.installedAppsConsent && (
              <Pressable
                onPress={handleRevokeInstalledAppsAccess}
                style={({ pressed }) => [
                  styles.revokeBtn,
                  pressed && styles.pressed,
                ]}>
                <Text style={styles.revokeBtnText}>
                  Revoke Installed Apps Access
                </Text>
              </Pressable>
            )}
          </Pressable>
        </Pressable>
      </Modal>

      {/* Tab Content */}
      <View style={styles.contentArea}>
        {activeTab === 'apps' && (
          <View style={styles.tabFill}>
            {!alarmState.installedAppsConsent ? (
              <ScrollView contentContainerStyle={styles.consentContainer}>
                <View style={styles.consentCard}>
                  <Text style={styles.consentBadge}>PERMISSION REQUIRED</Text>
                  <Text style={styles.consentTitle}>
                    Allow Access to Installed Apps
                  </Text>
                  <Text style={styles.consentDesc}>
                    NotiAlarm needs your permission to read installed apps on
                    this device so you can choose which apps trigger alarms. Your
                    app list stays strictly on your phone.
                  </Text>

                  <Text style={styles.consentLabel}>
                    Max apps you want to select
                  </Text>
                  <View style={styles.chipWrap}>
                    {APP_LIMIT_OPTIONS.map(opt => {
                      const active = alarmState.appListLimit === opt.value;
                      return (
                        <Pressable
                          key={opt.label}
                          onPress={() =>
                            handleUpdateSettings({ appListLimit: opt.value })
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

                  <View style={styles.customLimitRow}>
                    <TextInput
                      value={customLimitInput}
                      onChangeText={text => {
                        setCustomLimitInput(text);
                        const parsed = parseInt(text.trim(), 10);
                        if (!Number.isNaN(parsed) && parsed >= 1) {
                          handleUpdateSettings({
                            appListLimit: Math.min(500, parsed),
                          });
                        }
                      }}
                      keyboardType="number-pad"
                      placeholder="Or enter custom max (e.g. 15)"
                      placeholderTextColor={theme.textMuted}
                      style={styles.searchInput}
                    />
                  </View>

                  <Pressable
                    onPress={handleGrantInstalledAppsAccess}
                    style={({ pressed }) => [
                      styles.saveScheduleBtn,
                      pressed && styles.pressed,
                    ]}>
                    <Text style={styles.saveScheduleText}>
                      Allow & Browse All Apps
                    </Text>
                  </Pressable>
                </View>
              </ScrollView>
            ) : (
              <>
                <View style={styles.searchRow}>
                  <TextInput
                    value={searchQuery}
                    onChangeText={setSearchQuery}
                    placeholder="Search installed apps..."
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
                    active={appFilter === 'all'}
                    onPress={() => setAppFilter('all')}
                    styles={styles}
                  />
                  <FilterChip
                    label={
                      alarmState.appListLimit > 0
                        ? `Selected (${alarmState.selectedPackages.length}/${alarmState.appListLimit})`
                        : `Selected (${alarmState.selectedPackages.length})`
                    }
                    active={appFilter === 'selected'}
                    onPress={() => setAppFilter('selected')}
                    styles={styles}
                  />
                  <FilterChip
                    label="User"
                    active={appFilter === 'user'}
                    onPress={() => setAppFilter('user')}
                    styles={styles}
                  />
                  <Pressable
                    onPress={() => setShowLimitModal(true)}
                    style={[
                      styles.filterChip,
                      alarmState.appListLimit > 0 && styles.filterChipActive,
                    ]}>
                    <Text
                      style={[
                        styles.filterChipText,
                        alarmState.appListLimit > 0 &&
                          styles.filterChipTextActive,
                      ]}>
                      {alarmState.appListLimit > 0
                        ? `Max: ${alarmState.appListLimit}`
                        : 'Max: All'}
                    </Text>
                  </Pressable>
                </View>

                {loadingApps ? (
                  <View style={styles.centerBox}>
                    <ActivityIndicator size="large" color={theme.accent} />
                    <Text style={styles.emptyText}>
                      Loading installed apps...
                    </Text>
                  </View>
                ) : (
                  <FlatList
                    data={filteredApps}
                    keyExtractor={item => item.packageName}
                    contentContainerStyle={styles.listContent}
                    initialNumToRender={16}
                    maxToRenderPerBatch={20}
                    renderItem={({ item }) => {
                      const isSelected = selectedSet.has(item.packageName);
                      const schedule =
                        alarmState.appSchedules[item.packageName];
                      const hasSchedule = Boolean(schedule?.enabled);
                      return (
                        <Pressable
                          onPress={() =>
                            handleToggleApp(item.packageName, !isSelected)
                          }
                          style={[
                            styles.appRow,
                            isSelected && styles.appRowSelected,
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
                          {isSelected && (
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
                                    )} – ${formatMinutesOfDay(
                                      schedule.endMinutes,
                                    )}`
                                  : '24/7'}
                              </Text>
                            </Pressable>
                          )}
                          <Switch
                            value={isSelected}
                            onValueChange={val =>
                              handleToggleApp(item.packageName, val)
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
                      <View style={styles.centerBox}>
                        <Text style={styles.emptyTitle}>No matching apps</Text>
                        <Text style={styles.emptyText}>
                          Try clearing your search or switching filters.
                        </Text>
                      </View>
                    }
                  />
                )}
              </>
            )}
          </View>
        )}

        {activeTab === 'settings' && (
          <ScrollView contentContainerStyle={styles.settingsScroll}>
            <View style={styles.settingCard}>
              <View style={styles.settingHeader}>
                <Text style={styles.settingTitle}>Max Selectable Apps</Text>
                <Text style={styles.settingValue}>
                  {alarmState.appListLimit > 0
                    ? `${alarmState.appListLimit} apps`
                    : 'Unlimited'}
                </Text>
              </View>
              <Text style={styles.settingDesc}>
                Maximum number of apps you can enable for alarms from the full
                app list.
              </Text>
              <View style={styles.chipWrap}>
                {APP_LIMIT_OPTIONS.map(opt => {
                  const active = alarmState.appListLimit === opt.value;
                  return (
                    <Pressable
                      key={opt.label}
                      onPress={() =>
                        handleUpdateSettings({ appListLimit: opt.value })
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
              <View style={styles.guardRowSpaced}>
                <Text style={styles.settingDesc}>Installed apps access</Text>
                <Switch
                  value={alarmState.installedAppsConsent}
                  onValueChange={val => {
                    if (val) {
                      handleGrantInstalledAppsAccess();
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
                    Select one or more apps in the Apps tab, or tap Test Alarm
                    above.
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
          badge={alarmState.selectedPackages.length}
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
    customLimitRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginTop: 12,
    },
    revokeBtn: {
      marginTop: 14,
      paddingVertical: 11,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: t.border,
      alignItems: 'center',
    },
    revokeBtnText: {
      color: t.accentText,
      fontSize: 13,
      fontWeight: '700',
    },
    consentContainer: {
      padding: 16,
    },
    consentCard: {
      backgroundColor: t.surface,
      borderWidth: 1,
      borderColor: t.border,
      borderRadius: 18,
      padding: 18,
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
      marginTop: 6,
    },
    consentLabel: {
      color: t.text,
      fontSize: 14,
      fontWeight: '700',
      marginTop: 16,
    },
    listFooterBtn: {
      paddingVertical: 12,
      alignItems: 'center',
    },
    listFooterText: {
      color: t.accentText,
      fontSize: 12,
      fontWeight: '700',
    },
    guardRowSpaced: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 14,
      paddingTop: 12,
      borderTopWidth: 1,
      borderTopColor: t.border,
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
