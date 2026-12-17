import { Image } from 'react-native';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

/** Longest edge after compression. Large enough for OCR on small print, small enough to upload fast. */
const MAX_EDGE = 1024;
const JPEG_QUALITY = 0.6;

export interface CropInsets {
  /** Fractions 0-1 to trim from each edge. */
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export function getImageSize(uri: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => Image.getSize(uri, (width, height) => resolve({ width, height }), reject));
}

/** Downscales and re-encodes the image as JPEG while keeping text legible. */
export async function compressForOcr(uri: string): Promise<string> {
  const probe = await ImageManipulator.manipulate(uri).renderAsync();
  const ctx = ImageManipulator.manipulate(uri);
  if (Math.max(probe.width, probe.height) > MAX_EDGE) {
    ctx.resize(probe.width >= probe.height ? { width: MAX_EDGE } : { height: MAX_EDGE });
  }
  const ref = await ctx.renderAsync();
  const saved = await ref.saveAsync({ format: SaveFormat.JPEG, compress: JPEG_QUALITY });
  return saved.uri;
}

export async function rotateImage(uri: string, degrees: number): Promise<string> {
  const ref = await ImageManipulator.manipulate(uri).rotate(degrees).renderAsync();
  const saved = await ref.saveAsync({ format: SaveFormat.JPEG, compress: 0.95 });
  return saved.uri;
}

export async function cropImage(uri: string, insets: CropInsets): Promise<string> {
  const probe = await ImageManipulator.manipulate(uri).renderAsync();
  const originX = Math.round(probe.width * insets.left);
  const originY = Math.round(probe.height * insets.top);
  const width = Math.max(16, Math.round(probe.width * (1 - insets.left - insets.right)));
  const height = Math.max(16, Math.round(probe.height * (1 - insets.top - insets.bottom)));
  const ref = await ImageManipulator.manipulate(uri).crop({ originX, originY, width, height }).renderAsync();
  const saved = await ref.saveAsync({ format: SaveFormat.JPEG, compress: 0.95 });
  return saved.uri;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Crops a camera photo to the on-screen scan box and shrinks it for OCR in one pass.
 *
 * `fit` is how the camera preview is drawn inside its view:
 * - "contain": the whole photo is shown, with black bars (Android with ratio="4:3").
 * - "cover": the photo fills the view and the overflow is cut off (iOS).
 * A point on screen maps to photo pixels by undoing that scale and the centred offset.
 * The real pixel size is read from the saved file (not trusted from the camera), and if the file is
 * still sideways compared with the screen it is turned upright first.
 */
export async function cropToFrameForOcr(
  uri: string,
  view: { width: number; height: number },
  frame: Rect,
  fit: 'cover' | 'contain',
  margin = 0.04,
): Promise<string> {
  const probe = await ImageManipulator.manipulate(uri).renderAsync();
  const viewPortrait = view.height >= view.width;
  const photoPortrait = probe.height >= probe.width;
  const turn = viewPortrait !== photoPortrait;
  const photo = turn ? { width: probe.height, height: probe.width } : { width: probe.width, height: probe.height };

  const scale = fit === 'cover'
    ? Math.max(view.width / photo.width, view.height / photo.height)
    : Math.min(view.width / photo.width, view.height / photo.height);
  // Where the photo's top-left corner sits on screen (negative when "cover" cuts it off).
  const left = (view.width - photo.width * scale) / 2;
  const top = (view.height - photo.height * scale) / 2;
  const mx = frame.width * margin;
  const my = frame.height * margin;
  const clamp = (v: number, max: number) => Math.min(Math.max(v, 0), max);
  const x0 = clamp((frame.x - mx - left) / scale, photo.width);
  const y0 = clamp((frame.y - my - top) / scale, photo.height);
  const x1 = clamp((frame.x + frame.width + mx - left) / scale, photo.width);
  const y1 = clamp((frame.y + frame.height + my - top) / scale, photo.height);
  const width = Math.max(16, Math.floor(x1 - x0));
  const height = Math.max(16, Math.floor(y1 - y0));

  const ctx = ImageManipulator.manipulate(uri);
  if (turn) ctx.rotate(90);
  ctx.crop({ originX: Math.floor(x0), originY: Math.floor(y0), width: Math.min(width, photo.width - Math.floor(x0)), height: Math.min(height, photo.height - Math.floor(y0)) });
  if (Math.max(width, height) > MAX_EDGE) {
    ctx.resize(width >= height ? { width: MAX_EDGE } : { height: MAX_EDGE });
  }
  const ref = await ctx.renderAsync();
  const saved = await ref.saveAsync({ format: SaveFormat.JPEG, compress: JPEG_QUALITY });
  return saved.uri;
}
