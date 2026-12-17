import { router } from 'expo-router';
import { useState } from 'react';
import { Image, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { AppButton } from '@/components/AppButton';
import { Badge } from '@/components/Badge';
import { Card } from '@/components/Card';
import { DemoModeBanner } from '@/components/DemoModeBanner';
import { IconButton } from '@/components/IconButton';
import { Screen } from '@/components/Screen';
import { SectionHeader } from '@/components/SectionHeader';
import { VoiceInputButton } from '@/components/VoiceInputButton';
import { ThemedText } from '@/components/ThemedText';
import { MIN_TOUCH, fontSize, radius, spacing } from '@/constants/theme';
import { useAppTheme } from '@/hooks/useAppTheme';
import { api, type ApiRequestError, type VoiceResponse } from '@/services/api';
import { compressForOcr } from '@/services/imageService';
import { useSessionStore } from '@/store/sessionStore';
import { useSettingsStore } from '@/store/settingsStore';
import type { McqQuestion, ParsedMcq } from '@/types';
import { MAX_OPTIONS, isMultiAnswer, normalizeQuestion, relabel, validateQuestion } from '@/utils/question';

const toDraft = (q: ParsedMcq): McqQuestion => ({
  question: q.question,
  options: q.options.length ? q.options : [{ label: 'A', text: '' }, { label: 'B', text: '' }],
  multipleAnswer: q.multipleAnswer,
});

export default function OcrPreviewScreen() {
  const { colors } = useAppTheme();
  const { draft, updateDraft, setDraft, imageUri, ocr, setOcr } = useSessionStore();
  const ocrProvider = useSettingsStore((s) => s.ocrProvider);
  const [error, setError] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [selected, setSelected] = useState(0);
  // Edits made to each detected question, so switching between them keeps the user's corrections.
  const [edits, setEdits] = useState<Record<number, McqQuestion>>({});
  const questions = ocr?.questions?.length ? ocr.questions : ocr ? [ocr.parsed] : [];
  const current = questions[selected];

  const selectQuestion = (i: number) => {
    if (i === selected) return;
    setEdits((e) => ({ ...e, [selected]: draft }));
    setDraft(edits[i] ?? toDraft(questions[i]!));
    setSelected(i);
  };

  const inputStyle = [styles.input, { color: colors.text, backgroundColor: colors.surface, borderColor: colors.border }];

  const setOptionText = (i: number, text: string) =>
    updateDraft({ options: draft.options.map((o, idx) => (idx === i ? { ...o, text } : o)) });
  const removeOption = (i: number) => updateDraft({ options: relabel(draft.options.filter((_, idx) => idx !== i)) });
  const addOption = () => updateDraft({ options: relabel([...draft.options, { label: '', text: '' }]) });

  const analyze = () => {
    const problem = validateQuestion(draft);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    setDraft(normalizeQuestion(draft));
    router.push('/processing');
  };

  const retryOcr = async () => {
    if (!imageUri) return;
    setRetrying(true);
    setError(null);
    try {
      const res = await api.ocr(await compressForOcr(imageUri), ocrProvider);
      setOcr(res);
      setEdits({});
      setSelected(0);
      setDraft(toDraft(res.questions?.[0] ?? res.parsed));
    } catch (e) {
      const err = e as ApiRequestError;
      setError(err.code ? `${err.message} [${err.code}${err.status ? ` · HTTP ${err.status}` : ''}]` : err.message);
    } finally {
      setRetrying(false);
    }
  };

  const onVoice = (r: VoiceResponse) => {
    if (!r.question || (!r.question.question && r.question.options.length === 0)) {
      setError(`Could not find a question in what you said${r.transcript ? `: "${r.transcript.slice(0, 160)}"` : '.'} Please try again or type it.`);
      return;
    }
    setError(null);
    setOcr(null);
    setEdits({});
    setSelected(0);
    setDraft(toDraft(r.question));
  };

  return (
    <Screen
      footer={
        <>
          <AppButton title="Analyze Question" icon="sparkles" onPress={analyze} disabled={retrying} />
          {imageUri ? <AppButton title="Retry OCR" icon="refresh" variant="secondary" loading={retrying} onPress={retryOcr} /> : null}
        </>
      }
    >
      <DemoModeBanner visible={!!ocr?.mock} detail="This text came from mock OCR (a built-in sample question), not from your photo." />
      {ocr && !ocr.mock ? <Badge label={`Real OCR · ${ocr.providerLabel ?? ocr.provider}`} tone="success" /> : null}
      <VoiceInputButton onResult={onVoice} />

      {imageUri ? (
        <>
          <ThemedText variant="caption" muted>
            This is exactly the part of the photo that was read:
          </ThemedText>
          <View style={[styles.thumbWrap, { borderColor: colors.border }]}>
            <Image source={{ uri: imageUri }} style={styles.thumb} resizeMode="contain" accessibilityLabel="Cropped image that was read" />
          </View>
        </>
      ) : (
        <ThemedText variant="caption" muted>
          Type or paste the question and its answer options.
        </ThemedText>
      )}

      {questions.length > 1 ? (
        <Card tone="primary">
          <ThemedText variant="body" style={styles.bold}>
            {questions.length} questions found. Choose one to analyze.
          </ThemedText>
          {questions.map((q, i) => {
            const active = i === selected;
            return (
              <Pressable
                key={i}
                onPress={() => selectQuestion(i)}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`Question ${i + 1}: ${q.question}`}
                style={[styles.pick, { borderColor: active ? colors.primary : colors.border, backgroundColor: active ? colors.surface : 'transparent' }]}
              >
                <ThemedText variant="caption" color={active ? colors.primary : colors.textMuted} style={styles.bold}>
                  Q{i + 1}
                </ThemedText>
                <ThemedText variant="caption" numberOfLines={2} style={styles.flex}>
                  {(edits[i]?.question ?? q.question) || '(no question text detected)'}
                </ThemedText>
              </Pressable>
            );
          })}
        </Card>
      ) : null}

      {current?.warnings.length ? (
        <Card tone="warning">
          {current.warnings.map((w) => (
            <ThemedText key={w} variant="caption">
              • {w}
            </ThemedText>
          ))}
          <ThemedText variant="caption" muted>
            Please check the text below and fix any OCR mistakes.
          </ThemedText>
        </Card>
      ) : ocr ? (
        <ThemedText variant="caption" muted>
          Extracted with {ocr.providerLabel ?? ocr.provider} in {(ocr.processingTimeMs / 1000).toFixed(1)} s. Fix any OCR mistakes before analyzing.
        </ThemedText>
      ) : null}

      <SectionHeader title="Question" />
      <TextInput
        style={[...inputStyle, styles.question]}
        multiline
        value={draft.question}
        onChangeText={(question) => updateDraft({ question })}
        placeholder="Enter the question text"
        placeholderTextColor={colors.textMuted}
        accessibilityLabel="Question text"
        textAlignVertical="top"
      />

      <ThemedText variant="caption" muted>
        {isMultiAnswer(draft)
          ? 'Detected automatically: this question can have more than one correct answer.'
          : 'Detected automatically: one correct answer (the AI picks more only if the question asks for it).'}
      </ThemedText>

      <SectionHeader title={`Options (${draft.options.length})`} right={isMultiAnswer(draft) ? <Badge label="Multi-answer" tone="primary" /> : null} />
      {draft.options.map((o, i) => (
        <View key={`${o.label}-${i}`} style={styles.optionRow}>
          <View style={[styles.letter, { backgroundColor: colors.primarySoft }]}>
            <ThemedText variant="body" color={colors.primary} style={styles.bold}>
              {o.label}
            </ThemedText>
          </View>
          <TextInput
            style={[...inputStyle, styles.flex]}
            value={o.text}
            onChangeText={(t) => setOptionText(i, t)}
            placeholder={`Option ${o.label}`}
            placeholderTextColor={colors.textMuted}
            accessibilityLabel={`Option ${o.label}`}
            multiline
          />
          <IconButton icon="close" label={`Remove option ${o.label}`} size={18} color={colors.danger} onPress={() => removeOption(i)} />
        </View>
      ))}
      {draft.options.length < MAX_OPTIONS ? <AppButton title="Add option" icon="add" variant="ghost" onPress={addOption} /> : null}

      {error ? (
        <Card tone="danger">
          <ThemedText variant="caption" color={colors.danger}>
            {error}
          </ThemedText>
        </Card>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  thumbWrap: { height: 180, borderRadius: radius.lg, borderWidth: 1, overflow: 'hidden' },
  thumb: { width: '100%', height: '100%' },
  input: { borderWidth: 1, borderRadius: radius.md, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, fontSize: fontSize.md, minHeight: MIN_TOUCH },
  question: { minHeight: 110 },
  optionRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  letter: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1 },
  bold: { fontWeight: '700' },
  pick: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderWidth: 1, borderRadius: radius.md, padding: spacing.sm, minHeight: MIN_TOUCH },
});
