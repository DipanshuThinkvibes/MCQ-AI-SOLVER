import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { ThemedText } from './ThemedText';

export function SectionHeader({ title, right }: { title: string; right?: ReactNode }) {
  return (
    <View style={styles.row}>
      <ThemedText variant="label" muted accessibilityRole="header">
        {title}
      </ThemedText>
      {right}
    </View>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' } });
