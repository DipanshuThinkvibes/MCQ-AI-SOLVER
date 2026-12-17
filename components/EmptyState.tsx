import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { StyleSheet, View } from 'react-native';
import { spacing } from '@/constants/theme';
import { useAppTheme } from '@/hooks/useAppTheme';
import { ThemedText } from './ThemedText';

export function EmptyState({ icon, title, message }: { icon: ComponentProps<typeof Ionicons>['name']; title: string; message?: string }) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.wrap}>
      <Ionicons name={icon} size={40} color={colors.textMuted} />
      <ThemedText variant="subtitle">{title}</ThemedText>
      {message ? (
        <ThemedText variant="caption" muted style={styles.center}>
          {message}
        </ThemedText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xxl },
  center: { textAlign: 'center', maxWidth: 300 },
});
