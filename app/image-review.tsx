import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { AppButton } from '@/components/AppButton';
import { Badge } from '@/components/Badge';
import { Card } from '@/components/Card';
import { DemoModeBanner } from '@/components/DemoModeBanner';
import { Screen } from '@/components/Screen';
import { SkeletonBlock } from '@/components/Skeleton';
import { ThemedText } from '@/components/ThemedText';
import { radius, spacing } from '@/constants/theme';
import { useAppTheme } from '@/hooks/useAppTheme';
import { useBackendStore } from '@/store/backendStore';
import { useSessionStore } from '@/store/sessionStore';
import { useSettingsStore } from '@/store/settingsStore';
import { api, type ApiRequestError } from '@/services/api';
import { compressForOcr, getImageSize, rotateImage } from '@/services/imageService';
import { normalizeQuestion, validateQuestion } from '@/utils/question';

export default function ImageReviewScreen() {
  const { colors } = useAppTheme();
  const { auto } = useLocalSearchParams<{ auto?: string }>();
  const { imageUri, setImage, setOcr, setDraft } = useSessionStore();
  const ocrProvider = useSettingsStore((s) => s.ocrProvider);
  const reviewBeforeAnalyze = useSettingsStore((s) => s.reviewBeforeAnalyze);
  const health = useBackendStore((s) => s.health);
  const ocrProviders = useBackendStore((s) => s.providers?.ocrProviders);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [busy, setBusy] = useState<null | 'rotate' | 'ocr'>(null);
  const autoStarted = useRef(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!imageUri) return;
    getImageSize(imageUri).then(setSize).catch(() => setSize({ width: 3, height: 4 }));
  }, [imageUri]);

  if (!imageUri) {
    return (
      <Screen>
        <ThemedText>No image selected.</ThemedText>
        <AppButton title="Back to home" onPress={() => router.replace('/')} />
      </Screen>
    );
  }

  const rotate = async (deg: number) => {
    setBusy('rotate');
    try {
      setImage(await rotateImage(imageUri, deg));
    } finally {
      setBusy(null);
    }
  };

  const confirm = async () => {
    setBusy('ocr');
    setError(null);
    try {
      const compressed = await compressForOcr(imageUri);
      const ocr = await api.ocr(compressed, ocrProvider);
      setOcr(ocr);
      const first = ocr.questions?.[0] ?? ocr.parsed;
      const draft = {
        question: first.question,
        options: first.options.length ? first.options : [{ label: 'A', text: '' }, { label: 'B', text: '' }],
        multipleAnswer: first.multipleAnswer,
      };
      setDraft(draft);
      // Fast path: exactly one clean question goes straight to the answer.
      const single = (ocr.questions?.length ?? 1) === 1;
      const clean = !ocr.mock && first.parseConfidence >= 0.8 && !validateQuestion(draft);
      if (!reviewBeforeAnalyze && single && clean) {
        setDraft(normalizeQuestion(draft));
        router.replace('/processing');
        return;
      }
      router.push('/ocr-preview');
    } catch (e) {
      const err = e as ApiRequestError;
      setError(err.code ? `${err.message}\n\n[${err.code}${err.status ? ` · HTTP ${err.status}` : ''}]` : err.message);
    } finally {
      setBusy(null);
    }
  };

  // Photos from the scan box (and the gallery) go straight to OCR, no extra tap needed.
  useEffect(() => {
    if (auto === '1' && imageUri && !autoStarted.current) {
      autoStarted.current = true;
      void confirm();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, imageUri]);

  // Which OCR engine will run: an explicit choice in Settings, or the server default.
  const effectiveOcr = ocrProvider === 'default' ? ocrProviders?.find((o) => o.isDefault) : ocrProviders?.find((o) => o.id === ocrProvider);
  const ocrIsMock = ocrProvider === 'mock' || (ocrProvider === 'default' && !!health?.mockOcr);

  const aspect = size ? size.width / size.height : 0.75;

  return (
    <Screen
      footer={
        <>
          <AppButton title={error ? 'Try again' : 'Extract text'} icon="scan" loading={busy === 'ocr'} disabled={!!busy} onPress={confirm} />
          <AppButton title="Retake" icon="camera-reverse-outline" variant="secondary" disabled={!!busy} onPress={() => router.replace('/camera')} />
        </>
      }
    >
      <DemoModeBanner visible={ocrIsMock} detail="Mock OCR is active: a built-in sample question is returned and your photo is not read. Choose a real OCR provider in Settings." />
      {!ocrIsMock && effectiveOcr ? (
        <Badge label={`Real OCR: ${effectiveOcr.label}${effectiveOcr.configured ? '' : ' (not configured on server)'}`} tone={effectiveOcr.configured ? 'success' : 'danger'} />
      ) : null}
      <View style={[styles.imageWrap, { aspectRatio: aspect, borderColor: colors.border }]}>
        <Image source={{ uri: imageUri }} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityLabel="Captured question image" />
        {busy === 'ocr' ? (
          <View style={[styles.loading, { backgroundColor: colors.surface }]}>
            <ThemedText variant="subtitle">Extracting text…</ThemedText>
            <SkeletonBlock lines={4} />
          </View>
        ) : null}
      </View>

      {error ? (
        <Card tone="danger">
          <ThemedText variant="body" color={colors.danger} style={styles.bold}>
            Text extraction failed
          </ThemedText>
          <ThemedText variant="caption" selectable>
            {error}
          </ThemedText>
          <AppButton
            title="Enter the question manually"
            variant="secondary"
            compact
            onPress={() => {
              setDraft({ question: '', options: ['A', 'B', 'C', 'D'].map((label) => ({ label, text: '' })), multipleAnswer: false });
              router.push('/ocr-preview');
            }}
          />
        </Card>
      ) : null}

      <View style={styles.row}>
        <AppButton title="Rotate left" icon="arrow-undo" variant="secondary" compact style={styles.flex} disabled={!!busy} onPress={() => rotate(-90)} />
        <AppButton title="Rotate right" icon="arrow-redo" variant="secondary" compact style={styles.flex} disabled={!!busy} onPress={() => rotate(90)} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  imageWrap: { width: '100%', alignSelf: 'center', borderRadius: radius.lg, overflow: 'hidden', borderWidth: 1 },
  loading: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, padding: spacing.xl, gap: spacing.md, justifyContent: 'center', opacity: 0.94 },
  row: { flexDirection: 'row', gap: spacing.sm },
  flex: { flex: 1 },
  bold: { fontWeight: '700' },
});
