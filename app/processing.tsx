import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppButton } from '@/components/AppButton';
import { Card } from '@/components/Card';
import { DemoModeBanner } from '@/components/DemoModeBanner';
import { ProgressBar } from '@/components/ProgressBar';
import { ProviderStatusCard } from '@/components/ProviderStatusCard';
import { Screen } from '@/components/Screen';
import { ThemedText } from '@/components/ThemedText';
import { spacing } from '@/constants/theme';
import { useAppTheme } from '@/hooks/useAppTheme';
import { ApiRequestError } from '@/services/api';
import { runAnalysis } from '@/services/analysisRunner';
import { useBackendStore } from '@/store/backendStore';
import { useHistoryStore } from '@/store/historyStore';
import { useSessionStore, type ProviderProgress } from '@/store/sessionStore';
import { useSettingsStore } from '@/store/settingsStore';
import { PROVIDER_IDS, type ProviderId } from '@/types';

const FINAL = new Set(['completed', 'failed', 'timed_out', 'malformed', 'not_configured', 'disabled']);

export default function ProcessingScreen() {
  const { colors } = useAppTheme();
  const { draft, imageUri, progress, setProgress, resetProgress, setCurrentResult } = useSessionStore();
  const settings = useSettingsStore();
  const saveToHistory = useHistoryStore((s) => s.save);
  const health = useBackendStore((s) => s.health);
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<'running' | 'consensus' | 'error'>('running');
  const abortRef = useRef<AbortController | null>(null);

  const start = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setError(null);
    setPhase('running');
    const initial: Partial<Record<ProviderId, ProviderProgress>> = {};
    for (const id of PROVIDER_IDS) if (settings.enabledProviders[id]) initial[id] = { status: 'waiting' };
    resetProgress(initial);

    try {
      const result = await runAnalysis(
        draft,
        {
          enabled: settings.enabledProviders,
          weights: settings.weights,
          timeoutMs: settings.timeoutMs,
          mockScenario: settings.mockScenario,
          signal: controller.signal,
        },
        (id, p) => {
          setProgress(id, p);
          if (Object.values(useSessionStore.getState().progress).every((x) => x && FINAL.has(x.status))) setPhase('consensus');
        },
      );
      if (controller.signal.aborted) return;
      setCurrentResult(result);
      if (settings.autoSave) saveToHistory(result, imageUri ?? undefined);
      router.replace({ pathname: '/result', params: { id: result.id } });
    } catch (e) {
      if (e instanceof ApiRequestError && e.code === 'CANCELLED') return;
      setError((e as Error).message);
      setPhase('error');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft]);

  useEffect(() => {
    const t = setTimeout(start, 250);
    return () => {
      clearTimeout(t);
      abortRef.current?.abort();
    };
  }, [start]);

  const enabled = PROVIDER_IDS.filter((id) => settings.enabledProviders[id]);
  const done = enabled.filter((id) => progress[id] && FINAL.has(progress[id]!.status)).length;
  const anyMock = health?.mockAi || Object.values(progress).some((p) => p?.result?.mock);

  return (
    <Screen
      footer={
        phase === 'error' ? (
          <>
            <AppButton title="Try again" icon="refresh" onPress={start} />
            <AppButton title="Edit question" variant="secondary" onPress={() => router.back()} />
          </>
        ) : (
          <AppButton
            title="Cancel"
            variant="secondary"
            onPress={() => {
              abortRef.current?.abort();
              router.back();
            }}
          />
        )
      }
    >
      <DemoModeBanner visible={!!anyMock} detail={`Simulated answers. Scenario: ${settings.mockScenario}.`} />
      <Card>
        <ThemedText variant="label" muted>
          Question
        </ThemedText>
        <ThemedText variant="body" numberOfLines={4}>
          {draft.question}
        </ThemedText>
        <ThemedText variant="caption" muted>
          {draft.options.length} options · {draft.multipleAnswer ? 'multiple answers allowed' : 'single answer'}
        </ThemedText>
      </Card>

      <View style={styles.summary}>
        <ThemedText variant="subtitle">
          {phase === 'consensus' ? 'Comparing answers…' : `Asking ${enabled.length} AI models`}
        </ThemedText>
        <ThemedText variant="caption" muted>
          {done}/{enabled.length} finished
        </ThemedText>
      </View>
      <ProgressBar value={enabled.length ? done / enabled.length : 0} />

      {enabled.map((id) => (
        <ProviderStatusCard key={id} id={id} progress={progress[id]} timeoutMs={settings.timeoutMs} />
      ))}

      {error ? (
        <Card tone="danger">
          <ThemedText variant="body" color={colors.danger} style={styles.bold}>
            Analysis could not be completed
          </ThemedText>
          <ThemedText variant="caption">{error}</ThemedText>
        </Card>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  summary: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: spacing.sm },
  bold: { fontWeight: '700' },
});
