import React, { useEffect, useRef, useState } from "react";
import { Animated, Easing, Image, StyleSheet, Text, View } from "react-native";
import * as SplashScreen from "expo-splash-screen";
import { Sparkles } from "lucide-react-native";
import { GlassCard, GlassColors, LiquidBackdrop } from "./liquid-glass";

interface LiquidSplashOverlayProps {
  ready: boolean;
}

export function LiquidSplashOverlay({ ready }: LiquidSplashOverlayProps) {
  const [hidden, setHidden] = useState(false);
  const [minDelayDone, setMinDelayDone] = useState(false);

  const containerOpacity = useRef(new Animated.Value(1)).current;
  const emblemScale = useRef(new Animated.Value(0.88)).current;
  const emblemOpacity = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(0.45)).current;

  useEffect(() => {
    // Hide the static native splash screen immediately once our Liquid Glass splash is mounted
    SplashScreen.hideAsync().catch(() => {});

    Animated.parallel([
      Animated.timing(emblemOpacity, {
        toValue: 1,
        duration: 420,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.spring(emblemScale, {
        toValue: 1,
        friction: 7,
        tension: 65,
        useNativeDriver: true,
      }),
    ]).start();

    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 900,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0.45,
          duration: 900,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();

    const timer = setTimeout(() => setMinDelayDone(true), 850);
    return () => {
      clearTimeout(timer);
      loop.stop();
    };
  }, [emblemOpacity, emblemScale, pulse]);

  useEffect(() => {
    if (ready && minDelayDone && !hidden) {
      Animated.timing(containerOpacity, {
        toValue: 0,
        duration: 340,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished) setHidden(true);
      });
    }
  }, [ready, minDelayDone, hidden, containerOpacity]);

  if (hidden) return null;

  return (
    <Animated.View
      pointerEvents={ready && minDelayDone ? "none" : "auto"}
      style={[styles.overlay, { opacity: containerOpacity }]}
    >
      <LiquidBackdrop />

      <Animated.View
        style={[
          styles.centerWrap,
          {
            opacity: emblemOpacity,
            transform: [{ scale: emblemScale }],
          },
        ]}
      >
        <GlassCard variant="accent" radius={30} style={styles.emblemCard}>
          <Image
            source={require("@/assets/images/app-icon.png")}
            style={styles.appIcon}
            resizeMode="contain"
          />
        </GlassCard>

        <Image
          source={require("@/assets/images/logo-dark.png")}
          style={styles.wordmark}
          resizeMode="contain"
        />

        <View style={styles.taglinePill}>
          <Sparkles size={12} color={GlassColors.accent} />
          <Text style={styles.taglineText}>OFFLINE-FIRST POS · CRM · AI OS</Text>
        </View>
      </Animated.View>

      <Animated.View style={[styles.footer, { opacity: pulse }]}>
        <View style={styles.dot} />
        <Text style={styles.footerText}>Preparing encrypted workspace...</Text>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 999,
    backgroundColor: GlassColors.bg,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 28,
  },
  centerWrap: {
    alignItems: "center",
    gap: 16,
  },
  emblemCard: {
    width: 96,
    height: 96,
    alignItems: "center",
    justifyContent: "center",
    padding: 14,
  },
  appIcon: {
    width: 64,
    height: 64,
    borderRadius: 16,
  },
  wordmark: {
    width: 176,
    height: 42,
    marginTop: 4,
  },
  taglinePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: "rgba(255, 255, 255, 0.06)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.14)",
  },
  taglineText: {
    color: GlassColors.textSecondary,
    fontSize: 10.5,
    fontWeight: "800",
    letterSpacing: 1.1,
  },
  footer: {
    position: "absolute",
    bottom: 52,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 999,
    backgroundColor: GlassColors.accent,
  },
  footerText: {
    color: GlassColors.textMuted,
    fontSize: 12,
    fontWeight: "600",
  },
});
