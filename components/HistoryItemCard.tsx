import { Pressable, StyleSheet, View } from 'react-native';
import { spacing } from '@/constants/theme';
import { useAppTheme } from '@/hooks/useAppTheme';
import type { HistoryItem } from '@/types';
import { CATEGORY_LABEL, relativeTime } from '@/utils/format';
import { Badge, type BadgeTone } from './Badge';
import { Card } from './Card';
import { IconButton } from './IconButton';
import { ThemedText } from './ThemedText';

const CATEGORY_TONE: Record<string, BadgeTone> = { strong: 'success', moderate: 'primary', low: 'warning', insufficient: 'danger' };

export function HistoryItemCard({ item, onPress, onDelete }: { item: HistoryItem; onPress: () => void; onDelete?: () => void }) {
  const { colors } = useAppTheme();
  const answer = item.consensus.recommended?.key ?? item.consensus.leading?.key;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`Open result: ${item.question.question}`}>
      {({ pressed }) => (
        <Card style={{ opacity: pressed ? 0.85 : 1 }}>
          <View style={styles.row}>
            <View style={styles.flex}>
              <ThemedText variant="body" numberOfLines={2} style={styles.q}>
                {item.question.question}
              </ThemedText>
              <View style={styles.meta}>
                {answer ? (
                  <ThemedText variant="caption" color={item.consensus.recommended ? colors.success : colors.warning} style={styles.bold}>
                    {item.consensus.recommended ? `Answer ${answer}` : `Uncertain (${answer}?)`}
                  </ThemedText>
                ) : (
                  <ThemedText variant="caption" color={colors.danger}>
                    No answer
                  </ThemedText>
                )}
                <ThemedText variant="caption" muted>
                  · {relativeTime(item.createdAt)}
                </ThemedText>
              </View>
              <View style={styles.meta}>
                <Badge label={CATEGORY_LABEL[item.consensus.category]} tone={CATEGORY_TONE[item.consensus.category]} />
                {item.mock ? <Badge label="Demo" tone="primary" /> : null}
              </View>
            </View>
            {onDelete ? <IconButton icon="trash-outline" label="Delete result" color={colors.danger} onPress={onDelete} size={18} /> : null}
          </View>
        </Card>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.md, alignItems: 'center' },
  flex: { flex: 1, gap: spacing.xs },
  q: { fontWeight: '600' },
  meta: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, flexWrap: 'wrap' },
  bold: { fontWeight: '800' },
});
