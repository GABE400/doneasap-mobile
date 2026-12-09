import React, { useEffect, useState } from "react";
import { Keyboard, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { Tabs } from "expo-router";
import { NativeTabs } from "expo-router/native-tabs";
import {
  LayoutDashboard,
  ShoppingBag,
  Receipt,
  Sparkles,
  Users,
} from "lucide-react-native";

type FloatingTabBarProps = Parameters<NonNullable<React.ComponentProps<typeof Tabs>["tabBar"]>>[0];
import {
  GlassCard,
  GlassColors,
  SUPPORTS_NATIVE_LIQUID_GLASS,
} from "@/components/liquid-glass";

const TAB_CONFIG = [
  { name: "index", title: "Home", Icon: LayoutDashboard },
  { name: "pos", title: "POS", Icon: ShoppingBag },
  { name: "finance", title: "Finance", Icon: Receipt },
  { name: "approvals", title: "AI Queue", Icon: Sparkles },
  { name: "clients", title: "Clients", Icon: Users },
] as const;

function FloatingLiquidTabBar({
  state,
  descriptors,
  emitter,
  navigateToTab,
  insets,
}: FloatingTabBarProps) {
  const [keyboardVisible, setKeyboardVisible] = useState(false);

  useEffect(() => {
    if (Platform.OS !== "android") return;
    const showSub = Keyboard.addListener("keyboardDidShow", () => setKeyboardVisible(true));
    const hideSub = Keyboard.addListener("keyboardDidHide", () => setKeyboardVisible(false));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  if (keyboardVisible) return null;

  const bottomOffset = Math.max(insets.bottom, 10);

  return (
    <View pointerEvents="box-none" style={[styles.dockWrapper, { bottom: bottomOffset }]}>
      <GlassCard variant="elevated" radius={999} style={styles.dockCapsule}>
        {state.routes.map((route, index) => {
          const tabMeta = TAB_CONFIG.find((t) => t.name === route.name);
          if (!tabMeta) return null;
          const isFocused = state.index === index;
          const { options } = descriptors[route.key];
          const label =
            typeof options.tabBarLabel === "string"
              ? options.tabBarLabel
              : options.title || tabMeta.title;
          const IconComponent = tabMeta.Icon;

          const onPress = () => {
            const event = emitter.emit({
              type: "tabPress",
              target: route.key,
              canPreventDefault: true,
            });
            if (!isFocused && !event.defaultPrevented) {
              navigateToTab(route.key);
            }
          };

          const onLongPress = () => {
            emitter.emit({
              type: "tabLongPress",
              target: route.key,
            });
          };

          return (
            <Pressable
              key={route.key}
              accessibilityRole="button"
              accessibilityState={isFocused ? { selected: true } : {}}
              accessibilityLabel={options.tabBarAccessibilityLabel}
              onPress={onPress}
              onLongPress={onLongPress}
              style={({ pressed }) => [
                styles.tabItem,
                isFocused && styles.tabItemActive,
                pressed && { opacity: 0.78 },
              ]}
            >
              <IconComponent
                size={19}
                color={isFocused ? GlassColors.accent : "rgba(226, 232, 240, 0.65)"}
                strokeWidth={isFocused ? 2.2 : 1.8}
              />
              <Text
                style={[styles.tabLabel, isFocused && styles.tabLabelActive]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </GlassCard>
    </View>
  );
}

export default function TabsLayout() {
  if (SUPPORTS_NATIVE_LIQUID_GLASS) {
    return (
      <NativeTabs tintColor={GlassColors.accent} minimizeBehavior="onScrollDown">
        <NativeTabs.Trigger name="index">
          <NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf={{ default: "house", selected: "house.fill" }} md="home" />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="pos">
          <NativeTabs.Trigger.Label>POS</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf={{ default: "bag", selected: "bag.fill" }} md="shopping_bag" />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="finance">
          <NativeTabs.Trigger.Label>Finance</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf={{ default: "doc.text", selected: "doc.text.fill" }} md="receipt_long" />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="approvals">
          <NativeTabs.Trigger.Label>AI Queue</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf={{ default: "sparkles", selected: "sparkles" }} md="auto_awesome" />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="clients">
          <NativeTabs.Trigger.Label>Clients</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf={{ default: "person.2", selected: "person.2.fill" }} md="group" />
        </NativeTabs.Trigger>
      </NativeTabs>
    );
  }

  return (
    <Tabs
      tabBar={(props) => <FloatingLiquidTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        tabBarHideOnKeyboard: true,
        sceneStyle: { backgroundColor: GlassColors.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: "Home" }} />
      <Tabs.Screen name="pos" options={{ title: "POS" }} />
      <Tabs.Screen name="finance" options={{ title: "Finance" }} />
      <Tabs.Screen name="approvals" options={{ title: "AI Queue" }} />
      <Tabs.Screen name="clients" options={{ title: "Clients" }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  dockWrapper: {
    position: "absolute",
    left: 12,
    right: 12,
    alignItems: "center",
  },
  dockCapsule: {
    width: "100%",
    maxWidth: 460,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 6,
    paddingVertical: 6,
    gap: 2,
    backgroundColor: "rgba(14, 20, 34, 0.84)",
    borderColor: "rgba(255, 255, 255, 0.22)",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.45,
    shadowRadius: 24,
    elevation: 12,
  },
  tabItem: {
    flex: 1,
    minWidth: 0,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 7,
    paddingHorizontal: 4,
    borderRadius: 999,
    gap: 3,
  },
  tabItemActive: {
    backgroundColor: "rgba(250, 204, 21, 0.16)",
    borderWidth: 1,
    borderColor: "rgba(250, 204, 21, 0.32)",
  },
  tabLabel: {
    color: "rgba(226, 232, 240, 0.65)",
    fontSize: 10,
    fontWeight: "600",
    letterSpacing: 0.1,
  },
  tabLabelActive: {
    color: GlassColors.accent,
    fontWeight: "800",
  },
});
