import { StyleSheet, View, type ViewProps } from 'react-native';
import { radius, spacing } from '@/constants/theme';
import { useAppTheme } from '@/hooks/useAppTheme';

export function Card({
  style,
  tone,
  ...rest
}: ViewProps & { tone?: 'default' | 'success' | 'warning' | 'danger' | 'primary' }) {
  const { colors } = useAppTheme();
  const toneStyle =
    tone === 'success'
      ? { backgroundColor: colors.successSoft, borderColor: colors.success }
      : tone === 'warning'
        ? { backgroundColor: colors.warningSoft, borderColor: colors.warning }
        : tone === 'danger'
          ? { backgroundColor: colors.dangerSoft, borderColor: colors.danger }
          : tone === 'primary'
            ? { backgroundColor: colors.primarySoft, borderColor: colors.primary }
            : { backgroundColor: colors.surface, borderColor: colors.border };
  return <View style={[styles.card, toneStyle, style]} {...rest} />;
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth * 2,
    padding: spacing.lg,
    gap: spacing.sm,
  },
});
