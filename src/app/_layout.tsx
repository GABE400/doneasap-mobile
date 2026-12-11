import React, { useEffect } from "react";
import { Platform, View } from "react-native";
import { Stack, useRouter, useSegments } from "expo-router";
import * as Notifications from "expo-notifications";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider, initialWindowMetrics } from "react-native-safe-area-context";
import { AuthProvider, useAuth } from "@/lib/auth-context";
import { GlassColors } from "@/components/liquid-glass";
import { LiquidSplashOverlay } from "@/components/splash-overlay";
import { resolveNotificationRoute } from "@/lib/notifications";

SplashScreen.preventAutoHideAsync().catch(() => {});

function AuthGate() {
  const { user, entitlement, isLoading } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (isLoading) return;
    const inAuthRoute =
      segments[0] === "login" ||
      segments[0] === "signup" ||
      segments[0] === "forgot-password";
    const inOnboarding = segments[0] === "onboarding";
    const inBilling = segments[0] === "billing";

    const needsActivation = Boolean(
      user &&
        user.onboardingCompleted !== false &&
        user.role !== "admin" &&
        entitlement &&
        !entitlement.hasAccess &&
        entitlement.accessMode === "activation_required"
    );

    if (!user && !inAuthRoute) {
      router.replace("/login");
    } else if (user && user.onboardingCompleted === false && !inOnboarding) {
      router.replace("/onboarding");
    } else if (needsActivation && !inBilling) {
      router.replace("/billing");
    } else if (
      user &&
      user.onboardingCompleted !== false &&
      !needsActivation &&
      (inAuthRoute || inOnboarding)
    ) {
      router.replace("/(tabs)");
    }
  }, [user, entitlement, isLoading, segments, router]);

  useEffect(() => {
    if (Platform.OS === "web" || !user || isLoading) return;

    const handleNotificationResponse = (response: Notifications.NotificationResponse | null) => {
      if (!response) return;
      const data = response.notification.request.content.data as Record<string, unknown> | undefined;
      const route = resolveNotificationRoute(data);
      if (route) {
        router.push(route as never);
      }
      Notifications.clearLastNotificationResponse();
    };

    handleNotificationResponse(Notifications.getLastNotificationResponse());

    const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
      handleNotificationResponse(response);
    });

    return () => {
      subscription.remove();
    };
  }, [user, isLoading, router]);

  return (
    <View style={{ flex: 1, backgroundColor: GlassColors.bg }}>
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: GlassColors.bg },
        }}
      >
        <Stack.Screen name="(tabs)" />
        <Stack.Screen
          name="billing"
          options={{
            presentation: "modal",
            animation: "slide_from_bottom",
          }}
        />
        <Stack.Screen
          name="settings"
          options={{
            presentation: "modal",
            animation: "slide_from_bottom",
          }}
        />
        <Stack.Screen
          name="email-dispatch"
          options={{
            presentation: "modal",
            animation: "slide_from_bottom",
          }}
        />
        <Stack.Screen
          name="integrations"
          options={{
            presentation: "modal",
            animation: "slide_from_bottom",
          }}
        />
        <Stack.Screen
          name="team"
          options={{
            presentation: "modal",
            animation: "slide_from_bottom",
          }}
        />
        <Stack.Screen
          name="projects"
          options={{
            presentation: "modal",
            animation: "slide_from_bottom",
          }}
        />
        <Stack.Screen
          name="receipts"
          options={{
            presentation: "modal",
            animation: "slide_from_bottom",
          }}
        />
        <Stack.Screen name="login" />
        <Stack.Screen name="signup" />
        <Stack.Screen name="forgot-password" />
        <Stack.Screen name="onboarding" />
      </Stack>
      <LiquidSplashOverlay ready={!isLoading} />
    </View>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <AuthProvider>
        <StatusBar style="light" />
        <AuthGate />
      </AuthProvider>
    </SafeAreaProvider>
  );
}
