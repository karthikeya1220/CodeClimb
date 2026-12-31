import { Tabs } from 'expo-router';
import { BarChart3, Code2, House, Trophy, User } from 'lucide-react-native';

import { GlassTabBar } from '@/components/tab-bar';

/**
 * Five-tab LeetCode-only shell rendered inside the floating Soft Modern Luxury
 * glass capsule (`GlassTabBar`).
 */
export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{ headerShown: false, animation: 'none' }}
      tabBar={(props) => <GlassTabBar {...props} />}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarIcon: ({ color, focused }) => (
            <House size={19} color={color} strokeWidth={focused ? 2.1 : 1.6} />
          ),
        }}
      />
      <Tabs.Screen
        name="practice"
        options={{
          title: 'Practice',
          tabBarIcon: ({ color, focused }) => (
            <Code2 size={19} color={color} strokeWidth={focused ? 2.1 : 1.6} />
          ),
        }}
      />
      <Tabs.Screen
        name="contests"
        options={{
          title: 'Contests',
          tabBarIcon: ({ color, focused }) => (
            <Trophy size={19} color={color} strokeWidth={focused ? 2.1 : 1.6} />
          ),
        }}
      />
      <Tabs.Screen
        name="progress"
        options={{
          title: 'Progress',
          tabBarIcon: ({ color, focused }) => (
            <BarChart3 size={19} color={color} strokeWidth={focused ? 2.1 : 1.6} />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profile',
          tabBarIcon: ({ color, focused }) => (
            <User size={19} color={color} strokeWidth={focused ? 2.1 : 1.6} />
          ),
        }}
      />
    </Tabs>
  );
}
