import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder, useAudioRecorderState } from 'expo-audio';
import { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { AppButton } from '@/components/AppButton';
import { ThemedText } from '@/components/ThemedText';
import { spacing } from '@/constants/theme';
import { useAppTheme } from '@/hooks/useAppTheme';
import { api, type ApiRequestError, type VoiceResponse } from '@/services/api';

/**
 * Tap to record, tap again to stop. The recording is sent to the backend, which turns speech
 * into a question with options (Gemini; the key stays on the backend).
 */
export function VoiceInputButton({ onResult }: { onResult: (r: VoiceResponse) => void }) {
  const { colors } = useAppTheme();
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const state = useAudioRecorderState(recorder, 250);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [blocked, setBlocked] = useState(false);

  const start = async () => {
    setError(null);
    const perm = await requestRecordingPermissionsAsync();
    if (!perm.granted) {
      setBlocked(!perm.canAskAgain);
      setError('Microphone access is needed to speak your question.');
      return;
    }
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    await recorder.prepareToRecordAsync();
    recorder.record();
  };

  const stop = async () => {
    setBusy(true);
    try {
      await recorder.stop();
      await setAudioModeAsync({ allowsRecording: false });
      if (!recorder.uri) throw new Error('The recording was not saved. Please try again.');
      onResult(await api.transcribe(recorder.uri));
    } catch (e) {
      const err = e as ApiRequestError;
      setError(err.code ? `${err.message} [${err.code}]` : err.message);
    } finally {
      setBusy(false);
    }
  };

  const seconds = Math.floor((state.durationMillis ?? 0) / 1000);
  return (
    <View style={styles.wrap}>
      <AppButton
        title={busy ? 'Understanding your voice…' : state.isRecording ? `Stop (${seconds}s)` : 'Speak the question'}
        icon={state.isRecording ? 'stop-circle' : 'mic'}
        variant={state.isRecording ? 'danger' : 'secondary'}
        loading={busy}
        disabled={busy}
        onPress={state.isRecording ? stop : start}
        accessibilityHint="Read the question and its options aloud, for example: option A Paris, option B London"
      />
      {state.isRecording ? (
        <ThemedText variant="caption" muted>
          Read the question, then say each option, like "option A ..., option B ...". Tap Stop when done.
        </ThemedText>
      ) : null}
      {error ? (
        <ThemedText variant="caption" color={colors.danger}>
          {error}
        </ThemedText>
      ) : null}
      {blocked ? <AppButton title="Open settings" variant="ghost" compact onPress={() => Linking.openSettings()} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({ wrap: { gap: spacing.xs } });
