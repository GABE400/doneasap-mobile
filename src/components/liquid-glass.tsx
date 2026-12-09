import React from "react";
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type PressableProps,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewProps,
  type ViewStyle,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets, type Edge } from "react-native-safe-area-context";
import {
  GlassContainer,
  GlassView,
  isLiquidGlassAvailable,
  type GlassStyle,
} from "expo-glass-effect";
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg";

export const SUPPORTS_NATIVE_LIQUID_GLASS =
  Platform.OS === "ios" && isLiquidGlassAvailable();

export const GlassColors = {
  bg: "#05070E",
  text: "#F8FAFC",
  textSecondary: "rgba(226, 232, 240, 0.72)",
  textMuted: "rgba(148, 163, 184, 0.75)",
  accent: "#FACC15",
  accentDark: "#07090F",
  success: "#34D399",
  warning: "#FBBF24",
  danger: "#FCA5A5",
  sky: "#38BDF8",
  violet: "#A78BFA",
  rim: "rgba(255, 255, 255, 0.16)",
  rimBright: "rgba(255, 255, 255, 0.28)",
  rimSubtle: "rgba(255, 255, 255, 0.10)",
  surface: "rgba(255, 255, 255, 0.065)",
  surfaceStrong: "rgba(18, 24, 40, 0.78)",
  surfaceInput: "rgba(6, 10, 20, 0.56)",
};

const WEB_BLUR_STYLE: ViewStyle =
  Platform.OS === "web"
    ? ({
        backdropFilter: "blur(12px) saturate(150%)",
        WebkitBackdropFilter: "blur(12px) saturate(150%)",
      } as unknown as ViewStyle)
    : {};

const WEB_BLUR_STRONG_STYLE: ViewStyle =
  Platform.OS === "web"
    ? ({
        backdropFilter: "blur(24px) saturate(180%)",
        WebkitBackdropFilter: "blur(24px) saturate(180%)",
      } as unknown as ViewStyle)
    : {};

/**
 * Returns the bottom scroll clearance needed so content scrolls behind
 * the floating Liquid Glass tab bar while remaining fully reachable.
 */
export function useLiquidTabBottomPadding(extra = 16): number {
  const insets = useSafeAreaInsets();
  if (SUPPORTS_NATIVE_LIQUID_GLASS) {
    return 24 + extra;
  }
  return Math.max(insets.bottom, 12) + 78 + extra;
}

/**
 * Soft luminous obsidian ambient canvas that gives Liquid Glass surfaces
 * subtle depth and light refraction across iOS, Android, and Web.
 * Memoized and GPU-rasterized so scrolling stays at 60/120fps.
 */
export const LiquidBackdrop = React.memo(function LiquidBackdrop() {
  return (
    <View
      pointerEvents="none"
      renderToHardwareTextureAndroid
      shouldRasterizeIOS
      style={StyleSheet.absoluteFill}
    >
      <Svg width="100%" height="100%" preserveAspectRatio="none">
        <Defs>
          <RadialGradient id="goldGlow" cx="88%" cy="8%" rx="65%" ry="42%">
            <Stop offset="0%" stopColor="#FACC15" stopOpacity="0.14" />
            <Stop offset="55%" stopColor="#F59E0B" stopOpacity="0.04" />
            <Stop offset="100%" stopColor="#05070E" stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id="skyGlow" cx="10%" cy="32%" rx="62%" ry="46%">
            <Stop offset="0%" stopColor="#38BDF8" stopOpacity="0.14" />
            <Stop offset="55%" stopColor="#3B82F6" stopOpacity="0.05" />
            <Stop offset="100%" stopColor="#05070E" stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id="violetGlow" cx="78%" cy="88%" rx="68%" ry="45%">
            <Stop offset="0%" stopColor="#818CF8" stopOpacity="0.14" />
            <Stop offset="60%" stopColor="#4F46E5" stopOpacity="0.04" />
            <Stop offset="100%" stopColor="#05070E" stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={GlassColors.bg} />
        <Rect width="100%" height="100%" fill="url(#goldGlow)" />
        <Rect width="100%" height="100%" fill="url(#skyGlow)" />
        <Rect width="100%" height="100%" fill="url(#violetGlow)" />
      </Svg>
    </View>
  );
});

export function LiquidScreen({
  children,
  edges = ["top"],
  style,
}: {
  children: React.ReactNode;
  edges?: Edge[];
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={styles.screenRoot}>
      <LiquidBackdrop />
      <SafeAreaView style={[styles.screenSafe, style]} edges={edges}>
        {children}
      </SafeAreaView>
    </View>
  );
}

export function GlassGroup({
  children,
  spacing = 8,
  style,
}: {
  children: React.ReactNode;
  spacing?: number;
  style?: StyleProp<ViewStyle>;
}) {
  if (SUPPORTS_NATIVE_LIQUID_GLASS) {
    return (
      <GlassContainer spacing={spacing} style={style}>
        {children}
      </GlassContainer>
    );
  }
  return <View style={style}>{children}</View>;
}

type GlassSurfaceVariant = "regular" | "clear" | "elevated" | "accent" | "success" | "warning" | "danger";

export interface GlassCardProps extends ViewProps {
  variant?: GlassSurfaceVariant;
  glassStyle?: GlassStyle;
  interactive?: boolean;
  tintColor?: string;
  radius?: number;
  children?: React.ReactNode;
}

function getFallbackSurfaceStyle(variant: GlassSurfaceVariant): ViewStyle {
  switch (variant) {
    case "clear":
      return {
        backgroundColor: "rgba(255, 255, 255, 0.04)",
        borderColor: "rgba(255, 255, 255, 0.11)",
      };
    case "elevated":
      return {
        backgroundColor: "rgba(15, 21, 36, 0.82)",
        borderColor: "rgba(255, 255, 255, 0.2)",
      };
    case "accent":
      return {
        backgroundColor: "rgba(250, 204, 21, 0.14)",
        borderColor: "rgba(250, 204, 21, 0.42)",
      };
    case "success":
      return {
        backgroundColor: "rgba(16, 185, 129, 0.13)",
        borderColor: "rgba(52, 211, 153, 0.36)",
      };
    case "warning":
      return {
        backgroundColor: "rgba(251, 191, 36, 0.13)",
        borderColor: "rgba(251, 191, 36, 0.36)",
      };
    case "danger":
      return {
        backgroundColor: "rgba(239, 68, 68, 0.14)",
        borderColor: "rgba(252, 165, 165, 0.36)",
      };
    case "regular":
    default:
      return {
        backgroundColor: "rgba(255, 255, 255, 0.075)",
        borderColor: "rgba(255, 255, 255, 0.16)",
      };
  }
}

function getNativeTint(variant: GlassSurfaceVariant, tintColor?: string): string | undefined {
  if (tintColor) return tintColor;
  switch (variant) {
    case "accent":
      return "rgba(250, 204, 21, 0.22)";
    case "success":
      return "rgba(16, 185, 129, 0.22)";
    case "warning":
      return "rgba(251, 191, 36, 0.22)";
    case "danger":
      return "rgba(239, 68, 68, 0.24)";
    case "elevated":
      return "rgba(15, 23, 42, 0.38)";
    default:
      return undefined;
  }
}

/**
 * Core Apple Liquid Glass surface: renders native iOS 26 `GlassView` when available,
 * and a specular translucent frosted glass surface on Android, Web, and earlier iOS.
 */
export function GlassCard({
  variant = "regular",
  glassStyle,
  interactive = false,
  tintColor,
  radius = 24,
  style,
  children,
  ...rest
}: GlassCardProps) {
  const resolvedGlassStyle: GlassStyle =
    glassStyle || (variant === "clear" ? "clear" : "regular");

  if (SUPPORTS_NATIVE_LIQUID_GLASS) {
    return (
      <GlassView
        glassEffectStyle={resolvedGlassStyle}
        isInteractive={interactive}
        colorScheme="dark"
        tintColor={getNativeTint(variant, tintColor)}
        style={[{ borderRadius: radius, overflow: "hidden" }, style]}
        {...rest}
      >
        {children}
      </GlassView>
    );
  }

  return (
    <View
      style={[
        styles.fallbackBase,
        variant === "elevated" && styles.fallbackElevated,
        variant === "elevated" ? WEB_BLUR_STRONG_STYLE : WEB_BLUR_STYLE,
        getFallbackSurfaceStyle(variant),
        { borderRadius: radius },
        style,
      ]}
      {...rest}
    >
      {children}
    </View>
  );
}

export interface GlassPillProps extends Omit<PressableProps, "style"> {
  variant?: GlassSurfaceVariant;
  interactive?: boolean;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

export function GlassPill({
  variant = "regular",
  interactive = true,
  style,
  children,
  onPress,
  disabled,
  ...rest
}: GlassPillProps) {
  if (!onPress) {
    return (
      <GlassCard variant={variant} radius={999} style={[styles.pillBase, style]}>
        {children}
      </GlassCard>
    );
  }

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        { borderRadius: 999 },
        (pressed || disabled) && { opacity: disabled ? 0.55 : 0.82, transform: [{ scale: pressed ? 0.97 : 1 }] },
      ]}
      {...rest}
    >
      <GlassCard
        variant={variant}
        interactive={interactive}
        radius={999}
        style={[styles.pillBase, style]}
      >
        {children}
      </GlassCard>
    </Pressable>
  );
}

export interface GlassButtonProps extends Omit<PressableProps, "style"> {
  variant?: "primary" | "secondary" | "danger" | "success";
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  children: React.ReactNode;
}

export function GlassButton({
  variant = "primary",
  style,
  disabled,
  children,
  ...rest
}: GlassButtonProps) {
  const isPrimary = variant === "primary";
  const surfaceVariant: GlassSurfaceVariant =
    variant === "danger" ? "danger" : variant === "success" ? "success" : "regular";

  return (
    <Pressable
      disabled={disabled}
      style={({ pressed }) => [
        styles.buttonWrap,
        (pressed || disabled) && {
          opacity: disabled ? 0.55 : 0.88,
          transform: [{ scale: pressed ? 0.98 : 1 }],
        },
      ]}
      {...rest}
    >
      {isPrimary ? (
        SUPPORTS_NATIVE_LIQUID_GLASS ? (
          <GlassView
            glassEffectStyle="regular"
            isInteractive
            colorScheme="light"
            tintColor="#FACC15"
            style={[styles.buttonBase, styles.primaryButtonFallback, style]}
          >
            {children}
          </GlassView>
        ) : (
          <View style={[styles.buttonBase, styles.primaryButtonFallback, style]}>
            <View pointerEvents="none" style={styles.primaryHighlight} />
            {children}
          </View>
        )
      ) : (
        <GlassCard
          variant={surfaceVariant}
          interactive
          radius={18}
          style={[styles.buttonBase, style]}
        >
          {children}
        </GlassCard>
      )}
    </Pressable>
  );
}

export function GlassInput({ style, ...props }: TextInputProps) {
  return (
    <TextInput
      placeholderTextColor="rgba(148, 163, 184, 0.72)"
      selectionColor={GlassColors.accent}
      style={[styles.input, style]}
      {...props}
    />
  );
}

export function GlassSheet({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const insets = useSafeAreaInsets();
  const bottomPad = Math.max(insets.bottom, 20);

  if (SUPPORTS_NATIVE_LIQUID_GLASS) {
    return (
      <GlassView
        glassEffectStyle="regular"
        colorScheme="dark"
        tintColor="rgba(10, 14, 26, 0.55)"
        style={[styles.sheetBase, { paddingBottom: bottomPad }, style]}
      >
        <View style={styles.grabber} />
        {children}
      </GlassView>
    );
  }

  return (
    <View
      style={[
        styles.sheetBase,
        styles.sheetFallback,
        WEB_BLUR_STRONG_STYLE,
        { paddingBottom: bottomPad },
        style,
      ]}
    >
      <View style={styles.grabber} />
      {children}
    </View>
  );
}

export function GlassSectionHeader({ title }: { title: string }) {
  return <Text style={styles.sectionHeader}>{title}</Text>;
}

const styles = StyleSheet.create({
  screenRoot: {
    flex: 1,
    backgroundColor: GlassColors.bg,
  },
  screenSafe: {
    flex: 1,
  },
  fallbackBase: {
    borderWidth: 1,
    borderTopColor: "rgba(255, 255, 255, 0.24)",
    overflow: "hidden",
  },
  fallbackElevated: {
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.32,
    shadowRadius: 20,
    elevation: 8,
  },
  pillBase: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  buttonWrap: {
    borderRadius: 18,
  },
  buttonBase: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 18,
    paddingVertical: 14,
    paddingHorizontal: 16,
    overflow: "hidden",
  },
  primaryButtonFallback: {
    backgroundColor: "#FACC15",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.45)",
    shadowColor: "#FACC15",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.28,
    shadowRadius: 16,
    elevation: 5,
  },
  primaryHighlight: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: "rgba(255, 255, 255, 0.65)",
  },
  input: {
    backgroundColor: GlassColors.surfaceInput,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.14)",
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: GlassColors.text,
    fontSize: 14,
  },
  sheetBase: {
    maxHeight: "88%",
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    paddingHorizontal: 20,
    paddingTop: 10,
    gap: 12,
    overflow: "hidden",
  },
  sheetFallback: {
    backgroundColor: "rgba(12, 17, 30, 0.9)",
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.2)",
  },
  grabber: {
    alignSelf: "center",
    width: 38,
    height: 4,
    borderRadius: 999,
    backgroundColor: "rgba(255, 255, 255, 0.28)",
    marginBottom: 4,
  },
  sectionHeader: {
    color: GlassColors.text,
    fontSize: 16,
    fontWeight: "700",
    letterSpacing: -0.2,
    marginBottom: 10,
  },
});
