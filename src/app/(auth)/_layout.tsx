import { Stack } from 'expo-router';

export const unstable_settings = {
  initialRouteName: 'welcome',
};

/** Unauthenticated stack: welcome showcase, sign in, create account, password reset. */
export default function AuthLayout() {
  return (
    <Stack screenOptions={{ headerShown: false, animation: 'fade' }}>
      <Stack.Screen name="welcome" />
      <Stack.Screen name="login" />
      <Stack.Screen name="register" />
      <Stack.Screen name="reset-password" />
    </Stack>
  );
}
