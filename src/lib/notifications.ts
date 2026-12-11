import { Platform } from "react-native";
import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { apiFetch } from "./api";
import { getSyncMeta, setSyncMeta } from "./db";

const META_PUSH_TOKEN = "expo_push_token";
const META_PUSH_ENABLED = "push_notifications_enabled";

if (Platform.OS !== "web") {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
    }),
  });
}

export type PushPermissionState = "granted" | "denied" | "undetermined" | "unsupported";

export interface PushRegistrationResult {
  ok: boolean;
  token?: string;
  permission: PushPermissionState;
  reason?: "unsupported" | "simulator" | "denied" | "missing_project_id" | "backend_error" | "error";
  message?: string;
}

const ALLOWED_ROUTES = new Set<string>([
  "/(tabs)",
  "/(tabs)/approvals",
  "/(tabs)/clients",
  "/(tabs)/finance",
  "/(tabs)/pos",
  "/billing",
  "/email-dispatch",
  "/integrations",
  "/projects",
  "/receipts",
  "/settings",
  "/team",
]);

const TYPE_TO_ROUTE: Record<string, string> = {
  approval: "/(tabs)/approvals",
  approvals: "/(tabs)/approvals",
  invoice: "/(tabs)/finance",
  payment: "/(tabs)/finance",
  finance: "/(tabs)/finance",
  pos: "/(tabs)/pos",
  sale: "/(tabs)/pos",
  client: "/(tabs)/clients",
  clients: "/(tabs)/clients",
  receipt: "/receipts",
  receipts: "/receipts",
  team: "/team",
  project: "/projects",
  projects: "/projects",
  billing: "/billing",
  email: "/email-dispatch",
};

export function resolveNotificationRoute(data: Record<string, unknown> | undefined): string | null {
  if (!data) return null;
  const rawRoute = typeof data.route === "string" ? data.route.trim() : "";
  if (rawRoute && ALLOWED_ROUTES.has(rawRoute)) {
    return rawRoute;
  }
  const rawType = typeof data.type === "string" ? data.type.trim().toLowerCase() : "";
  if (rawType && TYPE_TO_ROUTE[rawType]) {
    return TYPE_TO_ROUTE[rawType];
  }
  return null;
}

export function getEasProjectId(): string | null {
  const fromExpoConfig = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)
    ?.eas?.projectId;
  const fromEasConfig = Constants.easConfig?.projectId;
  return fromExpoConfig || fromEasConfig || null;
}

export async function ensureAndroidChannelsAsync(): Promise<void> {
  if (Platform.OS !== "android") return;
  await Promise.all([
    Notifications.setNotificationChannelAsync("default", {
      name: "General",
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: "#FACC15",
    }),
    Notifications.setNotificationChannelAsync("approvals", {
      name: "Approvals & Requests",
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: "#FACC15",
    }),
    Notifications.setNotificationChannelAsync("finance", {
      name: "Invoices & POS Payments",
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 200, 150, 200],
      lightColor: "#34D399",
    }),
  ]).catch(() => {});
}

export async function getNotificationPermissionState(): Promise<PushPermissionState> {
  if (Platform.OS === "web") return "unsupported";
  try {
    const { status } = await Notifications.getPermissionsAsync();
    if (status === "granted") return "granted";
    if (status === "denied") return "denied";
    return "undetermined";
  } catch {
    return "unsupported";
  }
}

export async function getPushPreferenceEnabled(): Promise<boolean> {
  const val = await getSyncMeta(META_PUSH_ENABLED).catch(() => null);
  return val !== "false";
}

export async function getStoredPushToken(): Promise<string | null> {
  return getSyncMeta(META_PUSH_TOKEN).catch(() => null);
}

/**
 * Registers this device for Expo push notifications and syncs the Expo Push Token
 * to the DoneAsap backend (`/api/push-tokens`).
 */
export async function registerForPushNotificationsAsync(options?: {
  requestPermission?: boolean;
}): Promise<PushRegistrationResult> {
  const shouldRequest = options?.requestPermission ?? false;

  if (Platform.OS === "web") {
    return {
      ok: false,
      permission: "unsupported",
      reason: "unsupported",
      message: "Push notifications are only supported on iOS and Android devices.",
    };
  }

  await ensureAndroidChannelsAsync();

  const current = await Notifications.getPermissionsAsync();
  let finalStatus = current.status;

  if (finalStatus !== "granted" && shouldRequest) {
    const requested = await Notifications.requestPermissionsAsync();
    finalStatus = requested.status;
  }

  if (finalStatus !== "granted") {
    return {
      ok: false,
      permission: finalStatus === "denied" ? "denied" : "undetermined",
      reason: "denied",
      message:
        finalStatus === "denied"
          ? "Notifications are turned off in your device settings."
          : "Notification permission has not been granted yet.",
    };
  }

  await setSyncMeta(META_PUSH_ENABLED, "true").catch(() => {});

  if (!Device.isDevice) {
    return {
      ok: false,
      permission: "granted",
      reason: "simulator",
      message: "Permissions granted. Use a physical iOS or Android device to receive remote push tokens.",
    };
  }

  const projectId = getEasProjectId();
  if (!projectId) {
    return {
      ok: false,
      permission: "granted",
      reason: "missing_project_id",
      message:
        "Permissions granted, but EAS projectId is not linked in app.json yet. Run `npx eas-cli init` to enable remote push tokens.",
    };
  }

  try {
    const tokenRes = await Notifications.getExpoPushTokenAsync({ projectId });
    const token = tokenRes.data;
    await setSyncMeta(META_PUSH_TOKEN, token).catch(() => {});

    const syncRes = await apiFetch("/api/push-tokens", {
      method: "POST",
      body: JSON.stringify({
        token,
        platform: Platform.OS,
        deviceName: Device.deviceName || undefined,
      }),
    });

    if (!syncRes.ok) {
      return {
        ok: true,
        token,
        permission: "granted",
        reason: "backend_error",
        message: "Push token generated on device (waiting for /api/push-tokens on backend).",
      };
    }

    return {
      ok: true,
      token,
      permission: "granted",
    };
  } catch (err) {
    return {
      ok: false,
      permission: "granted",
      reason: "error",
      message: err instanceof Error ? err.message : "Could not register push token.",
    };
  }
}

/**
 * Unregisters this device's Expo Push Token from the backend (e.g. on logout or toggle off).
 */
export async function unregisterPushTokenAsync(options?: {
  disablePreference?: boolean;
}): Promise<void> {
  if (options?.disablePreference) {
    await setSyncMeta(META_PUSH_ENABLED, "false").catch(() => {});
  }
  const token = await getSyncMeta(META_PUSH_TOKEN).catch(() => null);
  if (token) {
    await apiFetch("/api/push-tokens", {
      method: "DELETE",
      body: JSON.stringify({ token }),
    }).catch(() => {});
    await setSyncMeta(META_PUSH_TOKEN, "").catch(() => {});
  }
}

/**
 * Fires an immediate local notification so you can verify banners, sound,
 * and tap-to-navigate deep linking on-device right away.
 */
export async function sendLocalTestNotificationAsync(): Promise<{
  ok: boolean;
  error?: string;
}> {
  if (Platform.OS === "web") {
    return { ok: false, error: "Local notifications are only available on iOS and Android." };
  }
  await ensureAndroidChannelsAsync();
  const perm = await Notifications.getPermissionsAsync();
  if (perm.status !== "granted") {
    const req = await Notifications.requestPermissionsAsync();
    if (req.status !== "granted") {
      return { ok: false, error: "Please allow notifications first." };
    }
  }
  await Notifications.scheduleNotificationAsync({
    content: {
      title: "DoneAsap Notifications Active",
      body: "Tap to jump straight to Approvals.",
      data: { route: "/(tabs)/approvals", type: "approval" },
      sound: true,
    },
    trigger: null,
  });
  return { ok: true };
}
