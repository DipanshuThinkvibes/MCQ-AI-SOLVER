import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useAppTheme } from '@/hooks/useAppTheme';

export default function RootLayout() {
  const { colors, isDark } = useAppTheme();
  const navTheme = isDark ? DarkTheme : DefaultTheme;
  return (
    <SafeAreaProvider>
      <ThemeProvider
        value={{
          ...navTheme,
          colors: { ...navTheme.colors, background: colors.background, card: colors.background, text: colors.text, primary: colors.primary, border: colors.border },
        }}
      >
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <Stack
          screenOptions={{
            headerShadowVisible: false,
            headerStyle: { backgroundColor: colors.background },
            headerTintColor: colors.text,
            headerTitleStyle: { fontWeight: '700' },
            contentStyle: { backgroundColor: colors.background },
            headerBackButtonDisplayMode: 'minimal',
          }}
        >
          <Stack.Screen name="index" options={{ headerShown: false }} />
          <Stack.Screen name="camera" options={{ headerShown: false, animation: 'fade' }} />
          <Stack.Screen name="image-review" options={{ title: 'Review image' }} />
          <Stack.Screen name="ocr-preview" options={{ title: 'Check question' }} />
          <Stack.Screen name="processing" options={{ title: 'Analyzing', gestureEnabled: false, headerBackVisible: false }} />
          <Stack.Screen name="result" options={{ title: 'Result' }} />
          <Stack.Screen name="history" options={{ title: 'History' }} />
          <Stack.Screen name="settings" options={{ title: 'Settings' }} />
        </Stack>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
