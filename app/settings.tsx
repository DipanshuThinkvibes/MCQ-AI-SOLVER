import { StyleSheet, Switch, View } from 'react-native';
import { AppButton } from '@/components/AppButton';
import { Badge } from '@/components/Badge';
import { Card } from '@/components/Card';
import { Screen } from '@/components/Screen';
import { SectionHeader } from '@/components/SectionHeader';
import { SegmentedControl } from '@/components/SegmentedControl';
import { Stepper } from '@/components/Stepper';
import { ThemedText } from '@/components/ThemedText';
import { API_BASE_URL, API_BASE_URL_SOURCE } from '@/constants/config';
import { PROVIDER_META } from '@/constants/providers';
import { spacing } from '@/constants/theme';
import { useAppTheme } from '@/hooks/useAppTheme';
import { useBackendStatus } from '@/hooks/useBackendStatus';
import { useSettingsStore } from '@/store/settingsStore';
import { PROVIDER_IDS, type MockScenario, type OcrProviderChoice, type ThemePreference } from '@/types';

const SCENARIOS: { value: MockScenario; label: string }[] = [
  { value: 'auto', label: 'Auto (varies)' },
  { value: 'unanimous', label: 'Unanimous' },
  { value: 'majority', label: 'Majority' },
  { value: 'tie', label: 'Tie' },
  { value: 'failures', label: 'Failures' },
  { value: 'timeout', label: 'Timeout' },
  { value: 'all_fail', label: 'All fail' },
];

export default function SettingsScreen() {
  const { colors } = useAppTheme();
  const s = useSettingsStore();
  const backend = useBackendStatus(0);
  const providerInfo = (id: string) => backend.providers?.providers.find((p) => p.id === id);
  const isMock = !!backend.health?.mockAi;
  const serverOcr = backend.providers?.ocrProviders.find((o) => o.isDefault);
  const selectedOcr = s.ocrProvider === 'default' ? serverOcr : backend.providers?.ocrProviders.find((o) => o.id === s.ocrProvider);

  const statusTone = backend.status === 'online' ? 'success' : backend.status === 'offline' ? 'danger' : 'neutral';
  const statusLabel = { online: 'Connected', offline: 'Unreachable', checking: 'Checking…', unknown: 'Unknown' }[backend.status];

  return (
    <Screen>
      <SectionHeader title="Backend" />
      <Card>
        <View style={styles.row}>
          <ThemedText variant="subtitle" style={styles.flex}>
            Connectivity
          </ThemedText>
          <Badge label={statusLabel} tone={statusTone} />
        </View>
        <ThemedText variant="caption" muted selectable>
          {API_BASE_URL}
          {API_BASE_URL_SOURCE === 'auto' ? ' (found automatically)' : API_BASE_URL_SOURCE === 'env' ? ' (from mobile/.env)' : ''}
          {backend.latencyMs != null ? ` · ${backend.latencyMs} ms` : ''}
        </ThemedText>
        {backend.health ? (
          <View style={styles.badges}>
            <Badge label={backend.health.mockAi ? 'AI: Demo Mode' : 'AI: live providers'} tone={backend.health.mockAi ? 'primary' : 'success'} />
            <Badge
              label={`OCR: ${serverOcr?.label ?? backend.health.ocrProvider}${backend.health.mockOcr ? ' (demo)' : ' (real)'}`}
              tone={backend.health.mockOcr ? 'primary' : 'success'}
            />
          </View>
        ) : null}
        {backend.error ? (
          <ThemedText variant="caption" color={colors.danger}>
            {backend.error}
          </ThemedText>
        ) : null}
        <AppButton title="Test connection" icon="pulse" variant="secondary" compact loading={backend.status === 'checking'} onPress={() => backend.refresh()} />
      </Card>

      <SectionHeader title="AI providers" />
      <ThemedText variant="caption" muted>
        API keys are configured only on the backend (.env) and are never stored in this app. Weights control each provider&apos;s vote.
      </ThemedText>
      {PROVIDER_IDS.map((id) => {
        const info = providerInfo(id);
        return (
          <Card key={id}>
            <View style={styles.row}>
              <View style={[styles.dot, { backgroundColor: PROVIDER_META[id].color }]} />
              <View style={styles.flex}>
                <ThemedText variant="subtitle">{PROVIDER_META[id].label}</ThemedText>
                {info ? (
                  <ThemedText variant="caption" color={info.configured ? colors.textMuted : colors.warning}>
                    {info.mock ? 'Simulated (mock mode)' : info.configured ? `Model: ${info.model}` : info.hint ?? 'Not configured'}
                  </ThemedText>
                ) : null}
              </View>
              <Switch
                value={s.enabledProviders[id]}
                onValueChange={(v) => s.setProviderEnabled(id, v)}
                trackColor={{ true: colors.primary, false: colors.border }}
                accessibilityLabel={`Enable ${PROVIDER_META[id].label}`}
              />
            </View>
            <View style={styles.row}>
              <ThemedText variant="caption" muted style={styles.flex}>
                Voting weight
              </ThemedText>
              <Stepper label={`${PROVIDER_META[id].label} weight`} value={s.weights[id]} onChange={(v) => s.setWeight(id, v)} step={0.5} min={0} max={5} format={(v) => v.toFixed(1)} />
            </View>
          </Card>
        );
      })}

      <SectionHeader title="Request timeout" />
      <Card style={styles.row}>
        <ThemedText variant="body" style={styles.flex}>
          Per-provider timeout
        </ThemedText>
        <Stepper label="timeout" value={s.timeoutMs / 1000} onChange={(v) => s.setTimeoutMs(v * 1000)} step={5} min={5} max={120} format={(v) => `${v}s`} />
      </Card>

      <SectionHeader title="OCR provider" />
      <SegmentedControl<OcrProviderChoice>
        wrap
        value={s.ocrProvider}
        onChange={s.setOcrProvider}
        options={[
          { value: 'default', label: `Server default${serverOcr ? ` (${serverOcr.label})` : ''}` },
          { value: 'python', label: 'Python OCR (free)' },
          { value: 'gemini-vision', label: 'Gemini Vision' },
          { value: 'google-vision', label: 'Google Vision' },
          { value: 'mock', label: 'Mock (demo)' },
        ]}
      />
      {selectedOcr ? (
        <ThemedText variant="caption" color={selectedOcr.mock ? colors.primary : selectedOcr.configured ? colors.success : colors.warning}>
          {selectedOcr.mock
            ? 'Mock OCR: returns built-in sample questions and does not read your photo.'
            : selectedOcr.configured
              ? `Real OCR active: ${selectedOcr.label}.`
              : `${selectedOcr.label} is not configured on the backend. ${selectedOcr.hint ?? ''}`}
        </ThemedText>
      ) : null}

      <SectionHeader title="Theme" />
      <SegmentedControl<ThemePreference>
        value={s.theme}
        onChange={s.setTheme}
        options={[
          { value: 'system', label: 'System' },
          { value: 'light', label: 'Light' },
          { value: 'dark', label: 'Dark' },
        ]}
      />

      <SectionHeader title="History" />
      <Card style={styles.row}>
        <ThemedText variant="body" style={styles.flex}>
          Save results automatically
        </ThemedText>
        <Switch value={s.autoSave} onValueChange={s.setAutoSave} trackColor={{ true: colors.primary, false: colors.border }} accessibilityLabel="Save results automatically" />
      </Card>
      <Card style={styles.row}>
        <ThemedText variant="body" style={styles.flex}>
          Review question before analyzing
        </ThemedText>
        <Switch
          value={s.reviewBeforeAnalyze}
          onValueChange={s.setReviewBeforeAnalyze}
          trackColor={{ true: colors.primary, false: colors.border }}
          accessibilityLabel="Review question before analyzing"
        />
      </Card>

      {isMock ? (
        <>
          <SectionHeader title="Demo Mode scenario" />
          <ThemedText variant="caption" muted>
            Choose what the simulated providers do. Only used while the backend runs with MOCK_AI_ENABLED=true.
          </ThemedText>
          <SegmentedControl<MockScenario> wrap value={s.mockScenario} onChange={s.setMockScenario} options={SCENARIOS} />
        </>
      ) : null}

      <AppButton title="Reset to defaults" variant="ghost" onPress={s.resetDefaults} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  flex: { flex: 1 },
  dot: { width: 12, height: 12, borderRadius: 6 },
  badges: { flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' },
});
