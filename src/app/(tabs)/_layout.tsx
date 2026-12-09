import React from "react";
import { Tabs } from "expo-router";
import {
  LayoutDashboard,
  ShoppingBag,
  Receipt,
  Bot,
  Users,
} from "lucide-react-native";

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: "#090C14",
          borderTopColor: "#1E293B",
          height: 64,
          paddingBottom: 8,
          paddingTop: 6,
        },
        tabBarActiveTintColor: "#FACC15",
        tabBarInactiveTintColor: "#64748B",
        tabBarLabelStyle: {
          fontSize: 10,
          fontWeight: "700",
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Home",
          tabBarIcon: ({ color, size }) => <LayoutDashboard color={color} size={size - 2} />,
        }}
      />
      <Tabs.Screen
        name="pos"
        options={{
          title: "POS",
          tabBarIcon: ({ color, size }) => <ShoppingBag color={color} size={size - 2} />,
        }}
      />
      <Tabs.Screen
        name="finance"
        options={{
          title: "Finance",
          tabBarIcon: ({ color, size }) => <Receipt color={color} size={size - 2} />,
        }}
      />
      <Tabs.Screen
        name="approvals"
        options={{
          title: "AI Queue",
          tabBarIcon: ({ color, size }) => <Bot color={color} size={size - 2} />,
        }}
      />
      <Tabs.Screen
        name="clients"
        options={{
          title: "Clients",
          tabBarIcon: ({ color, size }) => <Users color={color} size={size - 2} />,
        }}
      />
      <Tabs.Screen
        name="billing"
        options={{
          href: null,
        }}
      />
    </Tabs>
  );
}
