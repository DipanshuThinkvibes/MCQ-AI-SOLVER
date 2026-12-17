import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';
import { radius } from '@/constants/theme';
import { useAppTheme } from '@/hooks/useAppTheme';

export function Logo({ size = 56 }: { size?: number }) {
  const { colors } = useAppTheme();
  return (
    <View
      accessibilityLabel="MCQ AI Solver logo"
      style={[styles.logo, { width: size, height: size, backgroundColor: colors.primary, borderRadius: radius.lg }]}
    >
      <Ionicons name="checkmark-done" size={size * 0.5} color={colors.primaryText} />
      <View style={[styles.spark, { backgroundColor: colors.success, borderColor: colors.background }]}>
        <Ionicons name="sparkles" size={size * 0.2} color="#FFFFFF" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  logo: { alignItems: 'center', justifyContent: 'center' },
  spark: {
    position: 'absolute',
    right: -6,
    top: -6,
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
  },
});
