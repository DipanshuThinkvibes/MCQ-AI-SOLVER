import { StyleSheet, Text, type TextProps } from 'react-native';
import { fontSize } from '@/constants/theme';
import { useAppTheme } from '@/hooks/useAppTheme';

type Variant = 'title' | 'heading' | 'subtitle' | 'body' | 'caption' | 'label';

export function ThemedText({
  variant = 'body',
  muted,
  color,
  style,
  ...rest
}: TextProps & { variant?: Variant; muted?: boolean; color?: string }) {
  const { colors } = useAppTheme();
  return (
    <Text
      style={[styles[variant], { color: color ?? (muted ? colors.textMuted : colors.text) }, style]}
      maxFontSizeMultiplier={1.6}
      {...rest}
    />
  );
}

const styles = StyleSheet.create({
  title: { fontSize: fontSize.xxl, fontWeight: '800', letterSpacing: -0.5 },
  heading: { fontSize: fontSize.xl, fontWeight: '700', letterSpacing: -0.3 },
  subtitle: { fontSize: fontSize.lg, fontWeight: '600' },
  body: { fontSize: fontSize.md, lineHeight: 22 },
  caption: { fontSize: fontSize.sm, lineHeight: 19 },
  label: { fontSize: fontSize.xs, fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase' },
});
