import { Pressable, StyleSheet, View } from 'react-native';
import { MIN_TOUCH, radius, spacing } from '@/constants/theme';
import { useAppTheme } from '@/hooks/useAppTheme';
import { ThemedText } from './ThemedText';

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  wrap,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  wrap?: boolean;
}) {
  const { colors } = useAppTheme();
  return (
    <View
      style={[styles.row, wrap && styles.wrap, !wrap && { backgroundColor: colors.surfaceAlt }]}
      accessibilityRole="radiogroup"
    >
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            accessibilityLabel={o.label}
            onPress={() => onChange(o.value)}
            style={[
              styles.item,
              wrap && [styles.chip, { borderColor: selected ? colors.primary : colors.border }],
              selected && { backgroundColor: wrap ? colors.primarySoft : colors.surface },
            ]}
          >
            <ThemedText variant="caption" color={selected ? colors.primary : colors.textMuted} style={styles.text} numberOfLines={1}>
              {o.label}
            </ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', borderRadius: radius.md, padding: 3, gap: 3 },
  wrap: { flexWrap: 'wrap', padding: 0, gap: spacing.sm },
  item: { flexGrow: 1, minHeight: MIN_TOUCH - 8, borderRadius: radius.sm + 2, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.sm },
  chip: { flexGrow: 0, borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: spacing.md },
  text: { fontWeight: '700' },
});
