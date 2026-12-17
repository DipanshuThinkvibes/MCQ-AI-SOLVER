import { Ionicons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions, type FlashMode } from 'expo-camera';
import { router } from 'expo-router';
import { useRef, useState, type RefObject } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, StyleSheet, View, type HostInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppButton } from '@/components/AppButton';
import { Card } from '@/components/Card';
import { IconButton } from '@/components/IconButton';
import { Screen } from '@/components/Screen';
import { ThemedText } from '@/components/ThemedText';
import { radius, spacing } from '@/constants/theme';
import { useAppTheme } from '@/hooks/useAppTheme';
import { useSessionStore } from '@/store/sessionStore';
import { cropToFrameForOcr, type Rect } from '@/services/imageService';

const FLASH_CYCLE: FlashMode[] = ['off', 'on', 'auto'];
/** Scan box shapes (width / height). Wide suits one question on a screen; tall suits long printed ones. */
const BOX_SHAPES = [
  { label: 'Wide', aspect: 1.5 },
  { label: 'Medium', aspect: 1.05 },
  { label: 'Tall', aspect: 0.75 },
] as const;
// On Android a fixed 4:3 ratio makes the preview show exactly what the photo contains ("fit"),
// so the box on screen lines up with the saved photo.
const PREVIEW_FIT = Platform.OS === 'android' ? 'contain' : 'cover';
const FLASH_ICON = { off: 'flash-off', on: 'flash', auto: 'flash-outline', screen: 'flash' } as const;

export default function CameraScreen() {
  const { colors } = useAppTheme();
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);
  const rootRef = useRef<HostInstance>(null);
  const frameRef = useRef<HostInstance>(null);
  const [flash, setFlash] = useState<FlashMode>('off');
  const [ready, setReady] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const { setImage, setOcr } = useSessionStore();
  const [error, setError] = useState<string | null>(null);
  const [shape, setShape] = useState(0);

  if (!permission) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (!permission.granted) {
    return (
      <Screen edges={['top', 'bottom']} contentStyle={styles.permission}>
        <Card>
          <Ionicons name="camera-outline" size={40} color={colors.primary} />
          <ThemedText variant="heading">Camera access needed</ThemedText>
          <ThemedText variant="body" muted>
            MCQ AI Solver uses the camera only to photograph the question you want to solve. Photos are sent to your own backend for text
            extraction and are deleted after processing.
          </ThemedText>
          {permission.canAskAgain ? (
            <AppButton title="Allow camera" icon="camera" onPress={requestPermission} />
          ) : (
            <AppButton title="Open settings" icon="settings-outline" onPress={() => Linking.openSettings()} />
          )}
          <AppButton title="Go back" variant="ghost" onPress={() => router.back()} />
        </Card>
      </Screen>
    );
  }

  const measure = (ref: RefObject<HostInstance | null>) =>
    new Promise<Rect | null>((resolve) => {
      if (!ref.current) return resolve(null);
      ref.current.measureInWindow((x, y, width, height) => resolve(width > 0 && height > 0 ? { x, y, width, height } : null));
    });

  const capture = async () => {
    if (!cameraRef.current || capturing) return;
    setCapturing(true);
    setError(null);
    try {
      const [root, frame] = await Promise.all([measure(rootRef), measure(frameRef)]);
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.85, skipProcessing: false, exif: false });
      if (!photo?.uri) return;
      if (!root || !frame) throw new Error('Could not find the scan box on screen. Try again.');
      // Keep only what is inside the on-screen box, already resized for fast OCR.
      const uri = await cropToFrameForOcr(
        photo.uri,
        { width: root.width, height: root.height },
        { x: frame.x - root.x, y: frame.y - root.y, width: frame.width, height: frame.height },
        PREVIEW_FIT,
      );
      setOcr(null);
      setImage(uri);
      router.replace({ pathname: '/image-review', params: { auto: '1' } });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not take the photo. Try again.');
    } finally {
      setCapturing(false);
    }
  };

  return (
    <View ref={rootRef} style={styles.fill} collapsable={false}>
      <CameraView ref={cameraRef} style={StyleSheet.absoluteFill} facing="back" ratio="4:3" flash={flash} onCameraReady={() => setReady(true)} />
      <SafeAreaView style={styles.overlay} edges={['top', 'bottom']} pointerEvents="box-none">
        <View style={styles.topBar}>
          <IconButton icon="close" label="Close camera" color="#fff" background="rgba(0,0,0,0.45)" onPress={() => router.back()} />
          <IconButton
            icon={FLASH_ICON[flash]}
            label={`Flash ${flash}. Tap to change.`}
            color="#fff"
            background="rgba(0,0,0,0.45)"
            onPress={() => setFlash(FLASH_CYCLE[(FLASH_CYCLE.indexOf(flash) + 1) % FLASH_CYCLE.length]!)}
          />
        </View>

        <View style={styles.frameWrap} pointerEvents="none">
          <View ref={frameRef} style={[styles.frame, { aspectRatio: BOX_SHAPES[shape]!.aspect }]} collapsable={false}>
            {(['tl', 'tr', 'bl', 'br'] as const).map((c) => (
              <View key={c} style={[styles.corner, cornerStyle[c]]} />
            ))}
          </View>
          <ThemedText variant="caption" color="#fff" style={styles.hint}>
            {error ?? 'Fit the question and all options inside the box. Only the box is read.'}
          </ThemedText>
        </View>

        <View style={styles.bottomBar}>
          <ThemedText variant="caption" color="#fff" style={styles.flashLabel}>
            Flash: {flash}
          </ThemedText>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Capture photo"
            disabled={!ready || capturing}
            onPress={capture}
            style={({ pressed }) => [styles.shutter, { opacity: !ready || capturing ? 0.5 : pressed ? 0.8 : 1 }]}
          >
            {capturing ? <ActivityIndicator color={colors.primary} /> : <View style={styles.shutterInner} />}
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Box shape ${BOX_SHAPES[shape]!.label}. Tap to change.`}
            onPress={() => setShape((i) => (i + 1) % BOX_SHAPES.length)}
            style={styles.shapeButton}
          >
            <Ionicons name="crop-outline" size={22} color="#fff" />
            <ThemedText variant="caption" color="#fff">
              {BOX_SHAPES[shape]!.label}
            </ThemedText>
          </Pressable>
        </View>
      </SafeAreaView>
    </View>
  );
}

const CORNER = 28;
const cornerStyle = StyleSheet.create({
  tl: { top: -2, left: -2, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: radius.md },
  tr: { top: -2, right: -2, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: radius.md },
  bl: { bottom: -2, left: -2, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: radius.md },
  br: { bottom: -2, right: -2, borderBottomWidth: 4, borderRightWidth: 4, borderBottomRightRadius: radius.md },
});

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: '#000' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  permission: { flexGrow: 1, justifyContent: 'center' },
  overlay: { flex: 1, justifyContent: 'space-between' },
  topBar: { flexDirection: 'row', justifyContent: 'space-between', padding: spacing.lg },
  frameWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, paddingHorizontal: spacing.md },
  frame: { width: '100%', maxHeight: '75%', borderRadius: radius.lg, borderWidth: 1, borderColor: 'rgba(255,255,255,0.5)' },
  corner: { position: 'absolute', width: CORNER, height: CORNER, borderColor: '#fff' },
  hint: { backgroundColor: 'rgba(0,0,0,0.5)', paddingHorizontal: spacing.md, paddingVertical: spacing.xs, borderRadius: radius.pill, overflow: 'hidden' },
  bottomBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.xl, paddingBottom: spacing.xl },
  flashLabel: { width: 72, textTransform: 'capitalize' },
  shutter: { width: 78, height: 78, borderRadius: 39, borderWidth: 5, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  shapeButton: { width: 72, alignItems: 'center', gap: 2 },
  shutterInner: { width: 58, height: 58, borderRadius: 29, backgroundColor: '#fff' },
});
