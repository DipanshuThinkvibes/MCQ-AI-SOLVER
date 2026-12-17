import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { PROVIDER_META } from '@/constants/providers';
import { spacing } from '@/constants/theme';
import { useAppTheme } from '@/hooks/useAppTheme';
import type { ProviderProgress } from '@/store/sessionStore';
import type { ProviderId } from '@/types';
import { formatMs, STATUS_LABEL } from '@/utils/format';
import { Badge, type BadgeTone } from './Badge';
import { Card } from './Card';
import { ProgressBar } from './ProgressBar';
import { Skeleton } from './Skeleton';
import { ThemedText } from './ThemedText';

const TONE: Record<string, BadgeTone> = {
  waiting: 'neutral',
  processing: 'primary',
  completed: 'success',
  failed: 'danger',
  timed_out: 'warning',
  malformed: 'danger',
  not_configured: 'neutral',
  disabled: 'neutral',
};

/** Live status for one provider on the processing screen. */
export function ProviderStatusCard({ id, progress, timeoutMs }: { id: ProviderId; progress?: ProviderProgress; timeoutMs: number }) {
  const { colors } = useAppTheme();
  const meta = PROVIDER_META[id];
  const status = progress?.status ?? 'waiting';
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (status !== 'processing') return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [status]);

  const elapsed = progress?.startedAt ? now - progress.startedAt : 0;
  const result = progress?.result;

  return (
    <Card accessibilityLabel={`${meta.label}: ${STATUS_LABEL[status]}`}>
      <View style={styles.header}>
        <View style={[styles.dot, { backgroundColor: meta.color }]} />
        <ThemedText variant="subtitle" style={styles.flex}>
          {meta.label}
        </ThemedText>
        {status === 'processing' ? <ActivityIndicator size="small" color={colors.primary} /> : null}
        <Badge label={STATUS_LABEL[status]} tone={TONE[status]} />
      </View>

      {status === 'processing' ? (
        <>
          <ProgressBar value={Math.min(0.95, elapsed / timeoutMs)} />
          <ThemedText variant="caption" muted>
            {formatMs(elapsed)} elapsed · timeout {formatMs(timeoutMs)}
          </ThemedText>
          <Skeleton width="70%" />
        </>
      ) : null}

      {status === 'completed' && result?.answer ? (
        <View style={styles.answer}>
          <Ionicons name="checkmark-circle" size={18} color={colors.success} />
          <ThemedText variant="body" style={styles.flex} numberOfLines={2}>
            <ThemedText variant="body" style={styles.bold}>
              {result.answer.selectedOptions.join(', ') || 'Abstained'}
            </ThemedText>
            {result.answer.answerText ? ` · ${result.answer.answerText}` : ''}
          </ThemedText>
          <ThemedText variant="caption" muted>
            {formatMs(result.responseTimeMs)}
          </ThemedText>
        </View>
      ) : null}

      {result?.error && status !== 'completed' ? (
        <ThemedText variant="caption" color={status === 'not_configured' || status === 'disabled' ? colors.textMuted : colors.danger}>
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
  answer: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  bold: { fontWeight: '800' },
});
