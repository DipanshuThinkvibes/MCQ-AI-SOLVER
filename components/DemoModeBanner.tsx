import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';
import { radius, spacing } from '@/constants/theme';
import { useAppTheme } from '@/hooks/useAppTheme';
import { ThemedText } from './ThemedText';

/** Shown whenever simulated (mock) OCR or AI responses are in use. */
export function DemoModeBanner({ visible, detail }: { visible: boolean; detail?: string }) {
  const { colors } = useAppTheme();
  if (!visible) return null;
  return (
    <View
      style={[styles.banner, { backgroundColor: colors.primarySoft, borderColor: colors.primary }]}
      accessibilityRole="alert"
      accessibilityLabel="Demo Mode. Responses are simulated."
    >
      <Ionicons name="flask" size={18} color={colors.primary} />
      <View style={styles.flex}>
        <ThemedText variant="caption" color={colors.primary} style={styles.bold}>
          Demo Mode
        </ThemedText>
        <ThemedText variant="caption" color={colors.primary}>
          {detail ?? 'Responses are simulated. No real AI provider was called.'}
        </ThemedText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    gap: spacing.sm,
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  flex: { flex: 1 },
  bold: { fontWeight: '800' },
});
