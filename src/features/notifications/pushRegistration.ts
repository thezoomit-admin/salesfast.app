import { isRunningInExpoGo } from 'expo';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

import { api } from '@/api/client';
import { blue } from '@/theme';

/** Must match PUSH_CHANNEL_ID on the backend (utils/pushNotification). */
export const PUSH_CHANNEL_ID = 'default';

export type PushSetupResult =
  | { status: 'registered'; token: string }
  | {
      status: 'denied' | 'unsupported' | 'error';
      reason: string;
    };

// ─── Last setup result, for the "notifications are off" banner ─────────────
let lastStatus: PushSetupResult | null = null;
const statusListeners = new Set<() => void>();

const statusKey = (r: PushSetupResult | null) =>
  r ? `${r.status}:${'reason' in r ? r.reason : ''}` : '';

const publish = (result: PushSetupResult) => {
  const changed = statusKey(lastStatus) !== statusKey(result);
  lastStatus = result;
  if (changed) statusListeners.forEach((l) => l());
  return result;
};

/** Latest push setup outcome on this install (null = not tried yet). */
export function usePushStatus() {
  return useSyncExternalStore(
    (listener) => {
      statusListeners.add(listener);
      return () => statusListeners.delete(listener);
    },
    () => lastStatus,
  );
}

/** Remote push needs a real device and a dev/preview/production build. */
export function isPushSupported() {
  if (Platform.OS === 'web') return false;
  if (!Device.isDevice) return false;
  // Expo Go (SDK 53+) throws on Android remote-push APIs — never call them there.
  if (Platform.OS === 'android' && isRunningInExpoGo()) {
    return false;
  }
  return true;
}

/**
 * Android 8+ shows heads-up (pop-up) banners only for HIGH/MAX channels, and
 * Android 13+ shows the permission prompt only once a channel exists.
 */
export async function ensureNotificationChannel() {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(PUSH_CHANNEL_ID, {
    name: 'CRM alerts',
    description: 'Lead assignments, follow-up reminders and CRM updates',
    importance: Notifications.AndroidImportance.MAX,
    vibrationPattern: [0, 250, 250, 250],
    lightColor: blue[500],
    sound: 'default',
    showBadge: true,
  });
}

async function ensurePermission() {
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  const next = await Notifications.requestPermissionsAsync();
  return next.granted;
}

function easProjectId() {
  const extra = Constants.expoConfig?.extra as
    { eas?: { projectId?: string } } | undefined;
  return extra?.eas?.projectId ?? Constants.easConfig?.projectId;
}

/**
 * Last token bound on the server this app session, and for which account.
 * Foreground re-checks (permission just granted, token rotated) then cost no
 * request when nothing changed. Only the latest binding is remembered: the
 * server keeps one session per device token, so switching accounts (and
 * back) must bind again.
 */
let lastRegistration: { accountId: string; token: string } | null = null;

/**
 * Ask for permission (first run only), fetch this install's Expo push token
 * and bind it to the signed-in session on the backend.
 */
export async function registerForPushNotifications(
  accountId?: string,
): Promise<PushSetupResult> {
  if (!isPushSupported()) {
    return publish({
      status: 'unsupported',
      reason:
        'Push needs a physical device and an installed (non-Expo Go) build.',
    });
  }
  try {
    await ensureNotificationChannel();
    const granted = await ensurePermission();
    if (!granted) {
      return publish({
        status: 'denied',
        reason: 'Notifications are turned off for this app in system settings.',
      });
    }
    const projectId = easProjectId();
    const { data: token } = await Notifications.getExpoPushTokenAsync(
      projectId ? { projectId } : undefined,
    );
    if (
      accountId &&
      lastRegistration?.accountId === accountId &&
      lastRegistration.token === token
    ) {
      return publish({ status: 'registered', token });
    }
    await api.put('/auth/mobile/push-token', {
      token,
      platform: Platform.OS === 'ios' ? 'ios' : 'android',
    });
    lastRegistration = accountId ? { accountId, token } : null;
    return publish({ status: 'registered', token });
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'Push setup failed';
    // Callers ignore the result, so this log (adb logcat) is the only trace.
    console.warn('[Push] Setup failed:', reason);
    return publish({ status: 'error', reason });
  }
}

/** Stop pushes to this install for the current session (best-effort). */
export async function unregisterPushNotifications() {
  // A later sign-in (new session) must bind the token again.
  lastRegistration = null;
  lastStatus = null;
  statusListeners.forEach((l) => l());
  if (!isPushSupported()) return;
  try {
    await api.delete('/auth/mobile/push-token');
  } catch {
    // Server also clears the token when the session is revoked on logout.
  }
}

/** Remove delivered notifications + badge (e.g. after sign-out). */
export async function clearDeliveredNotifications() {
  if (Platform.OS === 'web') return;
  try {
    await Notifications.dismissAllNotificationsAsync();
    await Notifications.setBadgeCountAsync(0);
  } catch {
    // Not fatal.
  }
}
