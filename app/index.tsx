import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { Alert, StyleSheet, View } from 'react-native';
import { AppButton } from '@/components/AppButton';
import { Card } from '@/components/Card';
import { DemoModeBanner } from '@/components/DemoModeBanner';
import { EmptyState } from '@/components/EmptyState';
import { HistoryItemCard } from '@/components/HistoryItemCard';
import { IconButton } from '@/components/IconButton';
import { Logo } from '@/components/Logo';
import { Screen } from '@/components/Screen';
import { SectionHeader } from '@/components/SectionHeader';
import { SkeletonBlock } from '@/components/Skeleton';
import { ThemedText } from '@/components/ThemedText';
import { API_URL_LOOKS_UNSET } from '@/constants/config';
import { spacing } from '@/constants/theme';
import { useAppTheme } from '@/hooks/useAppTheme';
import { useBackendStatus } from '@/hooks/useBackendStatus';
import { useHistoryStore } from '@/store/historyStore';
import { useSessionStore } from '@/store/sessionStore';

export default function HomeScreen() {
  const { colors } = useAppTheme();
  const backend = useBackendStatus();
  const items = useHistoryStore((s) => s.items);
  const hydrated = useHistoryStore((s) => s.hydrated);
  const removeItem = useHistoryStore((s) => s.remove);
  const clearAll = useHistoryStore((s) => s.clear);

  const confirmClear = () =>
    Alert.alert('Clear all results?', 'This deletes every saved result on this phone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Clear all', style: 'destructive', onPress: clearAll },
    ]);
  const { setImage, setOcr, startManual } = useSessionStore();

  const pickFromGallery = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Photo access needed', 'Allow photo access in your device settings to upload a question image.');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    if (res.canceled || !res.assets[0]) return;
    setOcr(null);
    setImage(res.assets[0].uri);
    router.push({ pathname: '/image-review', params: { auto: '1' } });
  };

  const isDemo = !!backend.health && (backend.health.mockAi || backend.health.mockOcr);

  return (
    <Screen edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Logo />
        <View style={styles.flex}>
          <ThemedText variant="title" accessibilityRole="header">
            MCQ AI Solver
          </ThemedText>
          <ThemedText variant="caption" muted>
            Snap a question. Compare four AI models.
          </ThemedText>
        </View>
        <IconButton icon="settings-outline" label="Settings" onPress={() => router.push('/settings')} />
      </View>

      <DemoModeBanner
        visible={isDemo}
        detail={
          backend.health?.mockAi && backend.health?.mockOcr
            ? 'OCR and AI answers are simulated. Great for testing without API credits.'
            : backend.health?.mockAi
              ? 'AI answers are simulated.'
              : 'Mock OCR is active: photos are not read, a sample question is returned. Set OCR_PROVIDER=python on the backend for free real OCR.'
        }
      />

      {backend.status === 'offline' ? (
        <Card tone="danger">
          <ThemedText variant="body" style={styles.bold} color={colors.danger}>
            Backend not reachable
          </ThemedText>
          <ThemedText variant="caption">
            {API_URL_LOOKS_UNSET
              ? 'Start the backend (npm run dev) on the same PC as Expo, and keep the phone on the same Wi-Fi.'
              : backend.error}
          </ThemedText>
          <AppButton title="Retry connection" variant="secondary" compact icon="refresh" onPress={() => backend.refresh()} />
        </Card>
      ) : null}

      <View style={styles.actions}>
        <AppButton title="Capture Question" icon="camera" onPress={() => router.push('/camera')} />
        <AppButton title="Upload from Gallery" icon="images-outline" variant="secondary" onPress={pickFromGallery} />
        <AppButton
          title="Enter Question Manually"
          icon="create-outline"
          variant="secondary"
          onPress={() => {
            startManual();
            router.push('/ocr-preview');
          }}
        />
      </View>

      <SectionHeader
        title="Recent questions"
        right={
          items.length > 0 ? (
            <View style={styles.headerButtons}>
              <AppButton title="Clear all" variant="ghost" compact onPress={confirmClear} />
              <AppButton title="See all" variant="ghost" compact onPress={() => router.push('/history')} />
            </View>
          ) : null
        }
      />
      {!hydrated ? (
        <Card>
          <SkeletonBlock lines={2} />
        </Card>
      ) : items.length === 0 ? (
        <EmptyState icon="time-outline" title="No questions yet" message="Your analyzed questions will appear here." />
      ) : (
        items.slice(0, 5).map((item) => (
          <HistoryItemCard
            key={item.id}
            item={item}
            onPress={() => router.push({ pathname: '/result', params: { id: item.id } })}
            onDelete={() => removeItem(item.id)}
          />
        ))
      )}

      <ThemedText variant="caption" muted style={styles.disclaimer}>
        For study purposes. AI answers can be wrong, and agreement between models is not a guarantee of accuracy.
      </ThemedText>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingTop: spacing.sm },
  flex: { flex: 1 },
  actions: { gap: spacing.md },
  headerButtons: { flexDirection: 'row' },
  bold: { fontWeight: '700' },
  disclaimer: { textAlign: 'center' },
});
