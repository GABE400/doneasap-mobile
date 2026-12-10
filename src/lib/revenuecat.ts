import { NativeModules, Platform } from "react-native";
import type { PurchasesOffering, PurchasesPackage } from "react-native-purchases";

let isConfigured = false;
let configuredUserId: string | null = null;
let lastAttributeSignature: string | null = null;
let initInFlight: Promise<boolean> | null = null;

/**
 * Native StoreKit / Google Play Billing is only available in real native
 * development/production builds (not Web or Expo Go's Browser Mode).
 */
export function isNativePurchasesAvailable(): boolean {
  if (Platform.OS === "web") return false;
  return Boolean(NativeModules.RNPurchases);
}

function getPurchasesModule(): typeof import("react-native-purchases").default | null {
  if (!isNativePurchasesAvailable()) return null;
  try {
    // Lazy require avoids triggering RevenueCat Browser Mode in Expo Go / Web
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("react-native-purchases");
    return mod?.default ?? mod ?? null;
  } catch {
    return null;
  }
}

export function isRevenueCatKeyConfigured(): boolean {
  if (!isNativePurchasesAvailable()) return false;
  const key =
    Platform.OS === "ios"
      ? process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY
      : Platform.OS === "android"
      ? process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY
      : "";
  return Boolean(key && key.trim().length > 5);
}

/**
 * Initializes mobile IAP billing with DoneAsap's canonical `user.id` and attaches
 * `$email` + `$displayName` subscriber attributes in a single batched call so
 * purchases on iOS App Store and Google Play sync reliably with the backend.
 */
export async function initRevenueCat(
  userId: string,
  profile?: { email?: string | null; name?: string | null }
): Promise<boolean> {
  if (!isNativePurchasesAvailable()) return false;
  const Purchases = getPurchasesModule();
  if (!Purchases) return false;

  const apiKey =
    Platform.OS === "ios"
      ? process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY?.trim()
      : process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY?.trim();

  if (!apiKey) return false;

  // Serialize concurrent init calls so backend requests never collide (HTTP 429/529 code 7638)
  if (initInFlight) {
    return initInFlight;
  }

  const run = async (): Promise<boolean> => {
    try {
      const alreadyConfigured = isConfigured || (await Purchases.isConfigured().catch(() => false));
      if (!alreadyConfigured) {
        Purchases.configure({ apiKey, appUserID: userId });
        isConfigured = true;
        configuredUserId = userId;
      } else {
        isConfigured = true;
        if (configuredUserId !== userId) {
          const currentAppUserId = await Purchases.getAppUserID().catch(() => null);
          if (currentAppUserId !== userId) {
            await Purchases.logIn(userId);
          }
          configuredUserId = userId;
        }
      }

      const attrs: Record<string, string> = {};
      const cleanEmail = profile?.email?.trim().toLowerCase();
      const cleanName = profile?.name?.trim();
      if (cleanEmail) attrs.$email = cleanEmail;
      if (cleanName) attrs.$displayName = cleanName;

      const attrSignature = `${userId}:${cleanEmail || ""}:${cleanName || ""}`;
      if (Object.keys(attrs).length > 0 && lastAttributeSignature !== attrSignature) {
        await Purchases.setAttributes(attrs).catch(() => {});
        lastAttributeSignature = attrSignature;
      }
      return true;
    } catch (err) {
      if (__DEV__) {
        console.warn("Mobile billing init skipped:", err);
      }
      return false;
    } finally {
      initInFlight = null;
    }
  };

  initInFlight = run();
  return initInFlight;
}

/**
 * Logs out the current store subscriber when signing out of DoneAsap so
 * switching accounts on a shared device never leaks entitlements.
 */
export async function logoutRevenueCat(): Promise<void> {
  const Purchases = getPurchasesModule();
  if (!isConfigured || !Purchases) return;
  try {
    const isAnon = await Purchases.isAnonymous();
    if (!isAnon) {
      await Purchases.logOut();
    }
  } catch {
    // Non-fatal on offline sign-out
  } finally {
    configuredUserId = null;
    lastAttributeSignature = null;
  }
}

export async function getMobileOfferings(): Promise<PurchasesOffering | null> {
  const Purchases = getPurchasesModule();
  if (!isConfigured || !Purchases) return null;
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
  const Purchases = getPurchasesModule();
  if (!isConfigured || !Purchases) return fallback;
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
  const Purchases = getPurchasesModule();
  if (!Purchases) {
    return {
      success: false,
      error: "In-app purchases require an installed mobile app build.",
    };
  }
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
  const Purchases = getPurchasesModule();
  if (!Purchases) {
    return {
      success: false,
      error: "In-app purchases require an installed mobile app build.",
    };
  }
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

/**
 * Opens Apple's native App Store Offer Code redemption sheet (100% Guideline 3.1.1 compliant).
 */
export async function presentIosOfferCodeRedemption(): Promise<{
  supported: boolean;
  error?: string;
}> {
  if (Platform.OS !== "ios") {
    return { supported: false };
  }
  const Purchases = getPurchasesModule();
  if (!isConfigured || !Purchases) {
    return {
      supported: false,
      error: "App Store offer code redemption requires an installed iOS app build.",
    };
  }
  try {
    await Purchases.presentCodeRedemptionSheet();
    return { supported: true };
  } catch (err: any) {
    return {
      supported: false,
      error: sanitizePurchaseError(err, "Unable to open App Store offer code sheet right now."),
    };
  }
}
