import { Tabs } from 'expo-router';
import { Code2, House, RefreshCw, Trophy, User } from 'lucide-react-native';

import { GlassTabBar } from '@/components/tab-bar';

/**
 * Five-tab shell. The bar itself is a floating glass capsule
 * (`GlassTabBar`); this file only declares routes, icons and titles.
 */
export default function TabsLayout() {
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <GlassTabBar {...props} />}>
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarIcon: ({ color, focused }) => (
            <House size={22} color={color} strokeWidth={focused ? 2.1 : 1.6} />
          ),
        }}
      />
      <Tabs.Screen
        name="practice"
        options={{
          title: 'Practice',
          tabBarIcon: ({ color, focused }) => (
            <Code2 size={22} color={color} strokeWidth={focused ? 2.1 : 1.6} />
          ),
        }}
      />
      <Tabs.Screen
        name="contests"
        options={{
          title: 'Contests',
          tabBarIcon: ({ color, focused }) => (
            <Trophy size={22} color={color} strokeWidth={focused ? 2.1 : 1.6} />
          ),
        }}
      />
      <Tabs.Screen
        name="upsolve"
        options={{
          title: 'Upsolve',
          tabBarIcon: ({ color, focused }) => (
            <RefreshCw size={22} color={color} strokeWidth={focused ? 2.1 : 1.6} />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profile',
          tabBarIcon: ({ color, focused }) => (
            <User size={22} color={color} strokeWidth={focused ? 2.1 : 1.6} />
          ),
        }}
      />
    </Tabs>
  );
}
