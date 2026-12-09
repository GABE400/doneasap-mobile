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
 * Initializes RevenueCat with DoneAsap's canonical `user.id` so purchases
 * on iOS App Store / Google Play sync cleanly via `/api/billing/revenuecat-webhook`.
 */
export async function initRevenueCat(userId: string): Promise<boolean> {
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
    return true;
  } catch (err) {
    console.warn("[RevenueCat] Init skipped:", err);
    return false;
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

export async function purchaseMobilePackage(
  pkg: PurchasesPackage
): Promise<{ success: boolean; cancelled?: boolean; error?: string }> {
  try {
    await Purchases.purchasePackage(pkg);
    return { success: true };
  } catch (err: any) {
    if (err?.userCancelled) {
      return { success: false, cancelled: true };
    }
    return { success: false, error: err?.message || "Purchase failed" };
  }
}

export async function restoreMobilePurchases(): Promise<{ success: boolean; error?: string }> {
  try {
    await Purchases.restorePurchases();
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Restore failed" };
  }
}
