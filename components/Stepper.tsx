import { StyleSheet, View } from 'react-native';
import { spacing } from '@/constants/theme';
import { IconButton } from './IconButton';
import { ThemedText } from './ThemedText';

export function Stepper({
  value,
  onChange,
  step,
  min,
  max,
  format,
  label,
}: {
  value: number;
  onChange: (v: number) => void;
  step: number;
  min: number;
  max: number;
  format?: (v: number) => string;
  label: string;
}) {
  const clamp = (v: number) => Math.min(max, Math.max(min, Math.round(v * 100) / 100));
  return (
    <View style={styles.row} accessibilityLabel={`${label}: ${format ? format(value) : value}`}>
      <IconButton icon="remove" label={`Decrease ${label}`} size={18} onPress={() => onChange(clamp(value - step))} />
      <ThemedText variant="body" style={styles.value}>
        {format ? format(value) : value}
      </ThemedText>
      <IconButton icon="add" label={`Increase ${label}`} size={18} onPress={() => onChange(clamp(value + step))} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  value: { minWidth: 56, textAlign: 'center', fontWeight: '700' },
});
