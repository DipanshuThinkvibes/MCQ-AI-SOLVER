import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';
import { radius, spacing } from '@/constants/theme';
import { useAppTheme } from '@/hooks/useAppTheme';
import { ThemedText } from './ThemedText';

export type OptionState = 'default' | 'recommended' | 'competing';

export function OptionRow({ label, text, state = 'default', votes }: { label: string; text: string; state?: OptionState; votes?: number }) {
  const { colors } = useAppTheme();
  const styleFor = {
    default: { bg: colors.surface, border: colors.border, fg: colors.text, badge: colors.surfaceAlt, badgeFg: colors.textMuted },
    recommended: { bg: colors.successSoft, border: colors.success, fg: colors.text, badge: colors.success, badgeFg: '#FFFFFF' },
    competing: { bg: colors.warningSoft, border: colors.warning, fg: colors.text, badge: colors.warning, badgeFg: '#FFFFFF' },
  }[state];
  return (
    <View
      style={[styles.row, { backgroundColor: styleFor.bg, borderColor: styleFor.border, borderWidth: state === 'default' ? 1 : 2 }]}
      accessibilityLabel={`Option ${label}: ${text}${state === 'recommended' ? ', recommended answer' : state === 'competing' ? ', competing answer' : ''}`}
    >
      <View style={[styles.letter, { backgroundColor: styleFor.badge }]}>
        <ThemedText variant="body" color={styleFor.badgeFg} style={styles.bold}>
          {label}
        </ThemedText>
      </View>
      <ThemedText variant="body" style={styles.text} color={styleFor.fg}>
        {text}
      </ThemedText>
      {state === 'recommended' ? <Ionicons name="checkmark-circle" size={22} color={colors.success} /> : null}
      {state === 'competing' ? <Ionicons name="alert-circle" size={22} color={colors.warning} /> : null}
      {votes !== undefined && votes > 0 ? (
        <ThemedText variant="caption" muted>
          {votes} vote{votes === 1 ? '' : 's'}
        </ThemedText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderRadius: radius.md },
  letter: { width: 34, height: 34, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1 },
  bold: { fontWeight: '800' },
});
