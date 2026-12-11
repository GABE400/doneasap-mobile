import { Linking, Platform } from "react-native";
import * as StoreReview from "expo-store-review";
import { apiFetch } from "./api";
import { getSyncMeta, setSyncMeta } from "./db";

const META_REVIEW_SUBMITTED_AT = "review_submitted_at";
const META_LAST_RATING = "review_last_rating";

export interface SubmitTestimonialInput {
  rating: number;
  comment: string;
  authorName?: string;
  roleTitle?: string;
  companyName?: string;
  allowPublicDisplay?: boolean;
}

export interface SubmitTestimonialResult {
  ok: boolean;
  error?: string;
  promptedStoreReview?: boolean;
}

/**
 * Triggers the native App Store / Google Play in-app review sheet when supported.
 * Both Apple and Google strictly throttle display frequency; this safely no-ops
 * on unsupported platforms or when OS quotas suppress the sheet.
 */
export async function requestNativeStoreReview(): Promise<boolean> {
  if (Platform.OS === "web") return false;
  try {
    const available = await StoreReview.isAvailableAsync();
    if (!available) return false;
    await StoreReview.requestReview();
    return true;
  } catch {
    return false;
  }
}

/**
 * Opens the App Store / Play Store listing URL directly if configured.
 */
export async function openStoreReviewPage(): Promise<boolean> {
  try {
    const url = StoreReview.storeUrl();
    if (!url) return false;
    await Linking.openURL(url);
    return true;
  } catch {
    return false;
  }
}

/**
 * Submits a star rating and optional testimonial/feedback to the DoneAsap backend.
 * High ratings (4-5 stars) are marked eligible for public web testimonials when
 * the user opts in, and can follow up with the native store review sheet.
 */
export async function submitTestimonial(
  input: SubmitTestimonialInput
): Promise<SubmitTestimonialResult> {
  const clampedRating = Math.max(1, Math.min(5, Math.round(input.rating)));
  const trimmedComment = input.comment.trim();
  const isPositive = clampedRating >= 4;

  const res = await apiFetch<{ id?: string; testimonial?: unknown }>("/api/testimonials", {
    method: "POST",
    body: JSON.stringify({
      rating: clampedRating,
      comment: trimmedComment,
      authorName: input.authorName?.trim() || undefined,
      roleTitle: input.roleTitle?.trim() || undefined,
      companyName: input.companyName?.trim() || undefined,
      allowPublicDisplay: isPositive ? input.allowPublicDisplay !== false : false,
      source: "mobile",
      platform: Platform.OS,
    }),
  });

  if (!res.ok) {
    return {
      ok: false,
      error: res.error || "Could not submit your rating right now.",
    };
  }

  await Promise.all([
    setSyncMeta(META_REVIEW_SUBMITTED_AT, new Date().toISOString()),
    setSyncMeta(META_LAST_RATING, String(clampedRating)),
  ]).catch(() => {});

  let promptedStoreReview = false;
  if (isPositive) {
    promptedStoreReview = await requestNativeStoreReview();
  }

  return { ok: true, promptedStoreReview };
}

export async function getLastSubmittedRating(): Promise<{
  rating: number | null;
  submittedAt: string | null;
}> {
  const [ratingRaw, submittedAt] = await Promise.all([
    getSyncMeta(META_LAST_RATING),
    getSyncMeta(META_REVIEW_SUBMITTED_AT),
  ]).catch(() => [null, null] as const);

  const parsed = ratingRaw ? Number(ratingRaw) : NaN;
  return {
    rating: Number.isFinite(parsed) && parsed >= 1 && parsed <= 5 ? parsed : null,
    submittedAt: submittedAt || null,
  };
}
