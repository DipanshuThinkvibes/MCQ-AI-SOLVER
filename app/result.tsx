import * as Speech from 'expo-speech';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppButton } from '@/components/AppButton';
import { Card } from '@/components/Card';
import { DemoModeBanner } from '@/components/DemoModeBanner';
import { EmptyState } from '@/components/EmptyState';
import { ProviderResultCard } from '@/components/ProviderResultCard';
import { Screen } from '@/components/Screen';
import { ThemedText } from '@/components/ThemedText';
import { spacing } from '@/constants/theme';
import { useAppTheme } from '@/hooks/useAppTheme';
import { useHistoryStore } from '@/store/historyStore';
import { useSessionStore } from '@/store/sessionStore';
import type { AnalysisResult } from '@/types';
import { STATUS_LABEL } from '@/utils/format';

/** Seconds the answer stays on screen before the camera opens again for the next question. */
const AUTO_NEXT_SECONDS = 30;

export default function ResultScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useAppTheme();
  const currentResult = useSessionStore((s) => s.currentResult);
  const historyItems = useHistoryStore((s) => s.items);
  const [speaking, setSpeaking] = useState(false);
  const [details, setDetails] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(AUTO_NEXT_SECONDS);
  const spokenFor = useRef<string | null>(null);

  const isLive = currentResult?.id === id;
  const result: AnalysisResult | undefined = isLive ? currentResult : historyItems.find((h) => h.id === id);
  const rec = result?.consensus.recommended ?? null;
  const fallback = rec ?? result?.consensus.leading ?? null;

  const answerSentence = !result
    ? ''
    : fallback
      ? `${rec ? 'The answer is' : 'Most likely'} option ${fallback.options.join(' and ')}${fallback.answerText ? `: ${fallback.answerText}` : ''}.`
      : 'No clear answer. Please try again.';

  const speak = () => {
    setSpeaking(true);
    Speech.speak(answerSentence, {
      rate: 0.95,
      onDone: () => setSpeaking(false),
      onStopped: () => setSpeaking(false),
      onError: () => setSpeaking(false),
    });
  };

  const next = () => {
    void Speech.stop();
    router.replace('/camera');
  };

  // Speak the answer once as soon as a fresh result opens.
  useEffect(() => {
    if (!isLive || !result || spokenFor.current === result.id) return;
    spokenFor.current = result.id;
    speak();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLive, result?.id]);

  // Count down, then go back to the camera. Paused while details are open.
  useEffect(() => {
    if (!isLive || details) return;
    if (secondsLeft <= 0) {
      next();
      return;
    }
    const t = setTimeout(() => setSecondsLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLive, details, secondsLeft]);

  // Stop talking when leaving the screen.
  useEffect(() => () => void Speech.stop(), []);

  if (!result) {
    return (
      <Screen>
        <EmptyState icon="alert-circle-outline" title="Result not found" message="It may have been deleted from history." />
        <AppButton title="Back to home" onPress={() => router.replace('/')} />
      </Screen>
    );
  }

  return (
    <Screen
      footer={
        <>
          <AppButton title={isLive && !details ? `Next question (${secondsLeft}s)` : 'Next question'} icon="camera" onPress={next} />
          <View style={styles.row}>
            <AppButton
              title={speaking ? 'Stop' : 'Speak again'}
              icon={speaking ? 'stop-circle-outline' : 'volume-high'}
              variant="secondary"
              compact
              style={styles.flex}
              onPress={() => (speaking ? void Speech.stop() : speak())}
            />
            <AppButton
              title={details ? 'Hide details' : 'Details'}
              icon={details ? 'chevron-up' : 'chevron-down'}
              variant="secondary"
              compact
              style={styles.flex}
              onPress={() => setDetails((d) => !d)}
            />
          </View>
        </>
      }
    >
      <DemoModeBanner visible={result.mock} detail="These answers were simulated by mock mode, not produced by real AI models." />

      <Card tone={rec ? 'success' : 'warning'} style={styles.answerCard}>
        <ThemedText variant="label" color={rec ? colors.success : colors.warning}>
          {rec ? 'Answer' : fallback ? 'Most likely answer (models did not agree)' : 'No clear answer'}
        </ThemedText>
        {fallback ? (
          <>
            <ThemedText style={[styles.letter, { color: rec ? colors.success : colors.warning }]}>{fallback.options.join(', ')}</ThemedText>
            <ThemedText variant="heading" style={styles.center}>
              {fallback.answerText}
            </ThemedText>
          </>
        ) : (
          <ThemedText variant="body">{result.consensus.summary}</ThemedText>
        )}
      </Card>

      {!fallback ? (
        <Card tone="danger">
          <ThemedText variant="label" color={colors.danger}>
            Why each AI failed
          </ThemedText>
          {result.results
            .filter((r) => r.status !== 'disabled')
            .map((r) => (
              <ThemedText key={r.provider} variant="caption" selectable>
                <ThemedText variant="caption" style={styles.bold}>
                  {r.label}: {STATUS_LABEL[r.status]}
                </ThemedText>
                {r.error ? ` - ${r.error}` : ''}
              </ThemedText>
            ))}
        </Card>
      ) : null}

      {details ? (
        <>
          <Card>
            <ThemedText variant="label">Question</ThemedText>
            <ThemedText variant="body">{result.question.question}</ThemedText>
            {result.question.options.map((o) => (
              <ThemedText key={o.label} variant="caption" muted>
                {o.label}. {o.text}
              </ThemedText>
            ))}
          </Card>
          {result.consensus.explanation ? (
            <Card>
              <ThemedText variant="label">Why</ThemedText>
              <ThemedText variant="body">{result.consensus.explanation}</ThemedText>
            </Card>
          ) : null}
          {result.results
            .filter((r) => r.status !== 'disabled')
            .map((r) => (
              <ProviderResultCard
                key={r.provider}
                result={r}
                agreesWithRecommended={!!rec && !!r.answer && rec.key === [...r.answer.selectedOptions].join(',')}
              />
            ))}
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.sm },
  flex: { flex: 1 },
  answerCard: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xl },
  letter: { fontSize: 64, lineHeight: 72, fontWeight: '900' },
  center: { textAlign: 'center' },
  bold: { fontWeight: '700' },
});
