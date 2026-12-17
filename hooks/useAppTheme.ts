import { useColorScheme } from 'react-native';
import { darkColors, lightColors, type ThemeColors } from '@/constants/theme';
import { useSettingsStore } from '@/store/settingsStore';

export function useAppTheme(): { colors: ThemeColors; isDark: boolean } {
  const system = useColorScheme();
  const pref = useSettingsStore((s) => s.theme);
  const isDark = pref === 'system' ? system === 'dark' : pref === 'dark';
  return { colors: isDark ? darkColors : lightColors, isDark };
}
