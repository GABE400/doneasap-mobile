import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

const TOKEN_STORAGE_KEY = "doneasap_bearer_token";

export const API_BASE_URL = (
  process.env.EXPO_PUBLIC_API_URL || "https://doneasap.app"
).replace(/\/+$/, "");

let memoryToken: string | null = null;

export async function getStoredToken(): Promise<string | null> {
  if (memoryToken) return memoryToken;
  try {
    if (Platform.OS === "web") {
      memoryToken = typeof window !== "undefined" ? window.localStorage.getItem(TOKEN_STORAGE_KEY) : null;
    } else {
      memoryToken = await SecureStore.getItemAsync(TOKEN_STORAGE_KEY);
    }
  } catch {
    memoryToken = null;
  }
  return memoryToken;
}

export async function saveStoredToken(token: string | null): Promise<void> {
  memoryToken = token;
  try {
    if (Platform.OS === "web") {
      if (typeof window !== "undefined") {
        if (token) window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
        else window.localStorage.removeItem(TOKEN_STORAGE_KEY);
      }
      return;
    }
    if (token) {
      await SecureStore.setItemAsync(TOKEN_STORAGE_KEY, token);
    } else {
      await SecureStore.deleteItemAsync(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Non-fatal storage error
  }
}

export interface ApiFetchOptions extends RequestInit {
  skipAuth?: boolean;
}

export async function apiFetch<T = any>(
  path: string,
  options: ApiFetchOptions = {}
): Promise<{ ok: boolean; status: number; data: T; error?: string }> {
  const { skipAuth, headers: customHeaders, ...rest } = options;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "x-client-platform": "mobile",
    ...(customHeaders as Record<string, string> | undefined),
  };

  if (!skipAuth) {
    const token = await getStoredToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }

  const url = path.startsWith("http") ? path : `${API_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;
  const method = (rest.method || "GET").toUpperCase();
  const canRetry = (method === "GET" || method === "HEAD") && !rest.signal;

  let res: Response | null = null;
  let lastNetworkError: unknown = null;

  for (let attempt = 0; attempt < (canRetry ? 2 : 1); attempt++) {
    try {
      res = await fetch(url, {
        ...rest,
        headers,
      });
      lastNetworkError = null;
      break;
    } catch (err) {
      lastNetworkError = err;
      if (canRetry && attempt === 0) {
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
    }
  }

  if (!res) {
    const isAbort =
      lastNetworkError instanceof Error && lastNetworkError.name === "AbortError";
    return {
      ok: false,
      status: 0,
      data: {} as T,
      error: isAbort
        ? "Request timed out. Please try again."
        : "Network connection lost. Please check your internet and try again.",
    };
  }

  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  return {
    ok: res.ok,
    status: res.status,
    data,
    error: !res.ok ? data?.error || `Request failed (${res.status})` : undefined,
  };
}
