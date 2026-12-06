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
  InstalledApp,
  PermissionStatus,
} from './src/native/AlarmNative';

type TabKey = 'apps' | 'settings' | 'history';
type AppFilter = 'all' | 'user' | 'selected';

const SNOOZE_OPTIONS = [1, 3, 5, 10, 15];
const VOLUME_PRESETS = [25, 50, 75, 100];

const DEFAULT_STATE: AlarmState = {
  monitoringEnabled: true,
  selectedPackages: [],
  volumePercent: 100,
  snoozeMinutes: 5,
  vibrateEnabled: true,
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

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar barStyle="light-content" />
      <MainScreen />
    </SafeAreaProvider>
  );
}

function MainScreen() {
  const insets = useSafeAreaInsets();
  const [activeTab, setActiveTab] = useState<TabKey>('apps');
  const [alarmState, setAlarmState] = useState<AlarmState>(DEFAULT_STATE);
  const [permissions, setPermissions] =
    useState<PermissionStatus>(DEFAULT_PERMISSIONS);
  const [apps, setApps] = useState<InstalledApp[]>([]);
  const [history, setHistory] = useState<AlarmHistoryItem[]>([]);
  const [loadingApps, setLoadingApps] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [appFilter, setAppFilter] = useState<AppFilter>('all');
  const [showAllPermissions, setShowAllPermissions] = useState<boolean>(false);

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
    } catch (err) {
      console.warn('Failed to refresh alarm status', err);
    }
  }, []);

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

  useEffect(() => {
    refreshStatusAndHistory();
    loadApps();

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
  }, [loadApps, refreshStatusAndHistory]);

  const selectedSet = useMemo(
    () => new Set(alarmState.selectedPackages),
    [alarmState.selectedPackages],
  );

  const filteredApps = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return apps.filter(app => {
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
      if (!permissions.postNotificationsGranted && Number(Platform.Version) >= 33) {
        await handleRequestNotificationPermission();
      }
      await AlarmNative.testAlarm();
    } catch (err: any) {
      Alert.alert('Test Alarm Failed', err?.message ?? 'Unable to start alarm.');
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
  }) => {
    setAlarmState(prev => ({ ...prev, ...patch }));
    try {
      const synced = await AlarmNative.updateSettings(patch);
      setAlarmState(synced);
    } catch (err: any) {
      Alert.alert('Error', err?.message ?? 'Could not save settings.');
    }
  };

  const handleClearHistory = async () => {
    await AlarmNative.clearHistory();
    setHistory([]);
  };

  return (
    <View
      style={[
        styles.root,
        { paddingTop: insets.top + 8, paddingBottom: insets.bottom },
      ]}>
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
        <Pressable
          onPress={handleTestAlarm}
          style={({ pressed }) => [
            styles.testButton,
            pressed && styles.pressed,
          ]}>
          <Text style={styles.testButtonText}>Test Alarm</Text>
        </Pressable>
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
            trackColor={{ false: '#334155', true: '#FF3B5C' }}
            thumbColor="#F8FAFC"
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
              />
              <PermissionRow
                label="Alarm Notifications"
                detail="Shows full-screen & lock-screen alerts"
                granted={permissions.postNotificationsGranted}
                actionLabel="Allow"
                onPress={handleRequestNotificationPermission}
              />
              <PermissionRow
                label="Full-Screen Intent"
                detail="Wakes screen over lock screen (Android 14+)"
                granted={permissions.fullScreenIntentGranted}
                actionLabel="Allow"
                onPress={() => AlarmNative.openFullScreenIntentSettings()}
              />
              <PermissionRow
                label="Unrestricted Battery"
                detail="Prevents OS from killing listener in background"
                granted={permissions.batteryOptimizationIgnored}
                actionLabel="Exempt"
                onPress={() => AlarmNative.openBatteryOptimizationSettings()}
              />
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Tab Content */}
      <View style={styles.contentArea}>
        {activeTab === 'apps' && (
          <View style={styles.tabFill}>
            <View style={styles.searchRow}>
              <TextInput
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder="Search installed apps..."
                placeholderTextColor="#64748B"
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
              />
              <FilterChip
                label={`Selected (${alarmState.selectedPackages.length})`}
                active={appFilter === 'selected'}
                onPress={() => setAppFilter('selected')}
              />
              <FilterChip
                label="User Apps"
                active={appFilter === 'user'}
                onPress={() => setAppFilter('user')}
              />
            </View>

            {loadingApps ? (
              <View style={styles.centerBox}>
                <ActivityIndicator size="large" color="#FF3B5C" />
                <Text style={styles.emptyText}>Loading installed apps...</Text>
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
                      <Switch
                        value={isSelected}
                        onValueChange={val =>
                          handleToggleApp(item.packageName, val)
                        }
                        trackColor={{ false: '#334155', true: '#FF3B5C' }}
                        thumbColor="#F8FAFC"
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
          </View>
        )}

        {activeTab === 'settings' && (
          <ScrollView contentContainerStyle={styles.settingsScroll}>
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
                      volumePercent: Math.min(100, alarmState.volumePercent + 10),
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
                  trackColor={{ false: '#334155', true: '#FF3B5C' }}
                  thumbColor="#F8FAFC"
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
        />
        <TabButton
          label="Settings"
          active={activeTab === 'settings'}
          onPress={() => setActiveTab('settings')}
        />
        <TabButton
          label="History"
          badge={history.length}
          active={activeTab === 'history'}
          onPress={() => setActiveTab('history')}
        />
      </View>
    </View>
  );
}

function PermissionRow({
  label,
  detail,
  granted,
  actionLabel,
  onPress,
}: {
  label: string;
  detail: string;
  granted: boolean;
  actionLabel: string;
  onPress: () => void;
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
}: {
  label: string;
  active: boolean;
  onPress: () => void;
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
}: {
  label: string;
  badge?: number;
  active: boolean;
  onPress: () => void;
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

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#090D16',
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
    color: '#F8FAFC',
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  headerSubtitle: {
    color: '#94A3B8',
    fontSize: 12,
    marginTop: 1,
  },
  testButton: {
    backgroundColor: '#FF3B5C',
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
    backgroundColor: '#2B121D',
    borderWidth: 1,
    borderColor: '#FF4D6D',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  activeBannerTextWrap: {
    flex: 1,
  },
  activeBannerTag: {
    color: '#FF758F',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  activeBannerTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
    marginTop: 2,
  },
  activeBannerSub: {
    color: '#CBD5E1',
    fontSize: 12,
    marginTop: 2,
  },
  activeBannerActions: {
    flexDirection: 'row',
    gap: 8,
  },
  bannerSnoozeBtn: {
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#475569',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  bannerSnoozeText: {
    color: '#E2E8F0',
    fontWeight: '700',
    fontSize: 13,
  },
  bannerDismissBtn: {
    backgroundColor: '#FF3B5C',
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
    backgroundColor: '#111827',
    borderWidth: 1,
    borderColor: '#1F2937',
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
    color: '#F1F5F9',
    fontSize: 15,
    fontWeight: '700',
  },
  guardSubtitle: {
    color: '#94A3B8',
    fontSize: 12,
    marginTop: 2,
  },
  permSummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 6,
    paddingTop: 7,
    borderTopWidth: 1,
    borderTopColor: '#1F2937',
    gap: 8,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.72)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: '#111827',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderTopWidth: 1,
    borderColor: '#1F2937',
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
    color: '#F8FAFC',
    fontSize: 18,
    fontWeight: '800',
  },
  modalSub: {
    color: '#94A3B8',
    fontSize: 12,
    marginTop: 2,
  },
  modalCloseBtn: {
    backgroundColor: '#FF3B5C',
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
    color: '#CBD5E1',
    fontSize: 12,
  },
  permToggleLink: {
    color: '#FF758F',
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
    backgroundColor: '#0F172A',
    borderRadius: 12,
    padding: 10,
    gap: 10,
  },
  permInfo: {
    flex: 1,
  },
  permLabel: {
    color: '#F1F5F9',
    fontSize: 13,
    fontWeight: '600',
  },
  permDetail: {
    color: '#64748B',
    fontSize: 11,
    marginTop: 1,
  },
  permGrantedPill: {
    backgroundColor: '#14532D',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  permGrantedText: {
    color: '#86EFAC',
    fontSize: 11,
    fontWeight: '700',
  },
  permActionBtn: {
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#FF4D6D',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  permActionText: {
    color: '#FF758F',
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
    backgroundColor: '#111827',
    borderWidth: 1,
    borderColor: '#1F2937',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    color: '#F8FAFC',
    fontSize: 14,
  },
  refreshBtn: {
    backgroundColor: '#1E293B',
    borderRadius: 12,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  refreshBtnText: {
    color: '#E2E8F0',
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
    backgroundColor: '#111827',
    borderWidth: 1,
    borderColor: '#1F2937',
  },
  filterChipActive: {
    backgroundColor: '#2B121D',
    borderColor: '#FF3B5C',
  },
  filterChipText: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '600',
  },
  filterChipTextActive: {
    color: '#FF758F',
  },
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 16,
    gap: 8,
  },
  appRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#111827',
    borderWidth: 1,
    borderColor: '#1F2937',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    gap: 10,
  },
  appRowSelected: {
    borderColor: '#FF3B5C',
    backgroundColor: '#1A1320',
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
    backgroundColor: '#1E293B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  appIconLetter: {
    color: '#F8FAFC',
    fontWeight: '700',
    fontSize: 16,
  },
  appInfo: {
    flex: 1,
  },
  appName: {
    color: '#F1F5F9',
    fontSize: 15,
    fontWeight: '600',
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    gap: 8,
  },
  emptyTitle: {
    color: '#E2E8F0',
    fontSize: 16,
    fontWeight: '700',
  },
  emptyText: {
    color: '#64748B',
    fontSize: 13,
    textAlign: 'center',
  },
  settingsScroll: {
    paddingHorizontal: 16,
    paddingBottom: 20,
    gap: 12,
  },
  settingCard: {
    backgroundColor: '#111827',
    borderWidth: 1,
    borderColor: '#1F2937',
    borderRadius: 16,
    padding: 16,
  },
  settingHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  settingTitle: {
    color: '#F1F5F9',
    fontSize: 16,
    fontWeight: '700',
  },
  settingValue: {
    color: '#FF758F',
    fontSize: 15,
    fontWeight: '800',
  },
  settingDesc: {
    color: '#94A3B8',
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
    backgroundColor: '#1E293B',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
  },
  stepBtnText: {
    color: '#E2E8F0',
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
    backgroundColor: '#0F172A',
    borderWidth: 1,
    borderColor: '#334155',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  presetChipActive: {
    backgroundColor: '#2B121D',
    borderColor: '#FF3B5C',
  },
  presetChipText: {
    color: '#CBD5E1',
    fontSize: 12,
    fontWeight: '600',
  },
  presetChipTextActive: {
    color: '#FF758F',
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
    color: '#94A3B8',
    fontSize: 13,
    fontWeight: '600',
  },
  clearLink: {
    color: '#FF758F',
    fontSize: 13,
    fontWeight: '700',
  },
  historyCard: {
    backgroundColor: '#111827',
    borderWidth: 1,
    borderColor: '#1F2937',
    borderRadius: 14,
    padding: 14,
  },
  historyTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  historyApp: {
    color: '#FF758F',
    fontSize: 13,
    fontWeight: '700',
  },
  historyTime: {
    color: '#64748B',
    fontSize: 11,
  },
  historyTitle: {
    color: '#F1F5F9',
    fontSize: 15,
    fontWeight: '600',
    marginTop: 4,
  },
  historyBody: {
    color: '#94A3B8',
    fontSize: 13,
    marginTop: 3,
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: '#111827',
    borderTopWidth: 1,
    borderTopColor: '#1F2937',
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
    backgroundColor: '#1E293B',
  },
  tabBtnText: {
    color: '#94A3B8',
    fontSize: 13,
    fontWeight: '600',
  },
  tabBtnTextActive: {
    color: '#F8FAFC',
    fontWeight: '700',
  },
});
