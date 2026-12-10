import { Platform } from "react-native";
import Purchases, { type PurchasesOffering, type PurchasesPackage } from "react-native-purchases";

let isConfigured = false;

export function isRevenueCatKeyConfigured(): boolean {
  const key =
    Platform.OS === "ios"
      ? process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY
      : Platform.OS === "android"
      ? process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY
      : "";
  return Boolean(key && key.trim().length > 5);
}

/**
 * Initializes RevenueCat with DoneAsap's canonical `user.id` and attaches
 * `$email` + `$displayName` subscriber attributes so purchases on iOS App Store
 * and Google Play sync reliably via `/api/billing/revenuecat-webhook`.
 */
export async function initRevenueCat(
  userId: string,
  profile?: { email?: string | null; name?: string | null }
): Promise<boolean> {
  if (Platform.OS === "web") return false;
  const apiKey =
    Platform.OS === "ios"
      ? process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY?.trim()
      : process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY?.trim();

  if (!apiKey) return false;

  try {
    if (!isConfigured) {
      Purchases.configure({ apiKey, appUserID: userId });
      isConfigured = true;
    } else {
      await Purchases.logIn(userId);
    }
    if (profile?.email?.trim()) {
      await Purchases.setEmail(profile.email.trim().toLowerCase()).catch(() => {});
    }
    if (profile?.name?.trim()) {
      await Purchases.setDisplayName(profile.name.trim()).catch(() => {});
    }
    return true;
  } catch (err) {
    if (__DEV__) {
      console.warn("Mobile billing init skipped:", err);
    }
    return false;
  }
}

/**
 * Logs out the current RevenueCat user when signing out of DoneAsap so
 * switching accounts on a shared device never leaks entitlements.
 */
export async function logoutRevenueCat(): Promise<void> {
  if (!isConfigured || Platform.OS === "web") return;
  try {
    const isAnon = await Purchases.isAnonymous();
    if (!isAnon) {
      await Purchases.logOut();
    }
  } catch {
    // Non-fatal on offline sign-out
  }
}

export async function getMobileOfferings(): Promise<PurchasesOffering | null> {
  if (!isConfigured || Platform.OS === "web") return null;
  try {
    const offerings = await Purchases.getOfferings();
    return offerings.current || null;
  } catch {
    return null;
  }
}

export async function getMobileManagementUrl(): Promise<string> {
  const fallback =
    Platform.OS === "ios"
      ? "https://apps.apple.com/account/subscriptions"
      : "https://play.google.com/store/account/subscriptions";
  if (!isConfigured || Platform.OS === "web") return fallback;
  try {
    const info = await Purchases.getCustomerInfo();
    return info.managementURL || fallback;
  } catch {
    return fallback;
  }
}

function sanitizePurchaseError(err: any, fallback: string): string {
  const raw = typeof err?.message === "string" ? err.message : "";
  if (!raw || /revenuecat|purchases|offering|sdk|api[\s_-]?key|sqlite|expo/i.test(raw)) {
    return fallback;
  }
  return raw;
}

export async function purchaseMobilePackage(
  pkg: PurchasesPackage
): Promise<{
  success: boolean;
  hasActiveEntitlement?: boolean;
  cancelled?: boolean;
  error?: string;
}> {
  try {
    const { customerInfo } = await Purchases.purchasePackage(pkg);
    const hasActiveEntitlement = Object.keys(customerInfo?.entitlements?.active || {}).length > 0;
    return { success: true, hasActiveEntitlement };
  } catch (err: any) {
    if (err?.userCancelled) {
      return { success: false, cancelled: true };
    }
    return {
      success: false,
      error: sanitizePurchaseError(err, "Unable to complete purchase right now. Please try again."),
    };
  }
}

export async function restoreMobilePurchases(): Promise<{
  success: boolean;
  hasActiveEntitlement?: boolean;
  error?: string;
}> {
  try {
    const customerInfo = await Purchases.restorePurchases();
    const hasActiveEntitlement = Object.keys(customerInfo?.entitlements?.active || {}).length > 0;
    return { success: true, hasActiveEntitlement };
  } catch (err: any) {
    return {
      success: false,
      error: sanitizePurchaseError(err, "Unable to restore purchases right now. Please try again."),
    };
  }
}
