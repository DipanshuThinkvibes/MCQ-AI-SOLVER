import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { PROVIDER_META } from '@/constants/providers';
import { spacing } from '@/constants/theme';
import { useAppTheme } from '@/hooks/useAppTheme';
import type { ProviderResult } from '@/types';
import { STATUS_LABEL } from '@/utils/format';
import { Badge } from './Badge';
import { Card } from './Card';
import { ThemedText } from './ThemedText';

/** One provider's answer, explanation, self-reported confidence and response time. */
export function ProviderResultCard({ result, agreesWithRecommended }: { result: ProviderResult; agreesWithRecommended?: boolean }) {
  const { colors } = useAppTheme();
  const [expanded, setExpanded] = useState(false);
  const meta = PROVIDER_META[result.provider];
  const ok = result.status === 'completed' && result.answer;

  return (
    <Card>
      <View style={styles.header}>
        <View style={[styles.dot, { backgroundColor: meta.color }]} />
        <View style={styles.flex}>
          <ThemedText variant="subtitle">{meta.label}</ThemedText>
          {result.model ? (
            <ThemedText variant="caption" muted numberOfLines={1}>
              {result.model}
            </ThemedText>
          ) : null}
        </View>
        {ok ? (
          <Badge label={agreesWithRecommended ? 'Agrees' : 'Differs'} tone={agreesWithRecommended ? 'success' : 'warning'} />
        ) : (
          <Badge label={STATUS_LABEL[result.status]} tone={result.status === 'disabled' || result.status === 'not_configured' ? 'neutral' : 'danger'} />
        )}
      </View>

      {ok && result.answer ? (
        <>
          <ThemedText variant="body">
            Answer:{' '}
            <ThemedText variant="body" style={styles.bold}>
              {result.answer.selectedOptions.join(', ') || 'Abstained'}
            </ThemedText>
            {result.answer.answerText ? ` · ${result.answer.answerText}` : ''}
          </ThemedText>
          <View style={styles.meta}>
            <ThemedText variant="caption" muted>
              Self-reported confidence {result.answer.confidence}%
            </ThemedText>
            {result.repaired ? <Badge label="Repaired JSON" tone="neutral" /> : null}
            {result.answer.isAmbiguous ? <Badge label="Model unsure" tone="warning" /> : null}
          </View>
          {result.answer.explanation ? (
            <Pressable
              onPress={() => setExpanded((e) => !e)}
              accessibilityRole="button"
              accessibilityLabel={expanded ? 'Collapse explanation' : 'Expand explanation'}
            >
              <ThemedText variant="caption" muted numberOfLines={expanded ? undefined : 3}>
                {result.answer.explanation}
              </ThemedText>
              <ThemedText variant="caption" color={colors.primary} style={styles.more}>
                {expanded ? 'Show less' : 'Show more'}
              </ThemedText>
            </Pressable>
          ) : null}
        </>
      ) : result.error ? (
        <ThemedText variant="caption" color={result.status === 'disabled' || result.status === 'not_configured' ? colors.textMuted : colors.danger}>
          {result.error}
        </ThemedText>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  dot: { width: 12, height: 12, borderRadius: 6 },
  flex: { flex: 1 },
  bold: { fontWeight: '800' },
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.xs },
  more: { marginTop: 2, fontWeight: '700' },
});
