import Constants from 'expo-constants';

const BACKEND_PORT = process.env.EXPO_PUBLIC_API_PORT?.trim() || '3000';
const PRIVATE_HOST = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.)/;

const hostOf = (url: string) => url.replace(/^\w+:\/\//, '').split(/[/:]/)[0] ?? '';

/**
 * The PC running Expo (Metro) is the same PC running the backend, so its address is known:
 * Expo Go connected to it. Using that address means the app follows whatever Wi-Fi you are on,
 * with no IP to edit. Only plain IP / LAN hosts are used (not Expo tunnel addresses).
 */
function devServerUrl(): string | null {
  const hostUri = Constants.expoConfig?.hostUri ?? (Constants as unknown as { expoGoConfig?: { debuggerHost?: string } }).expoGoConfig?.debuggerHost;
  const host = hostUri ? hostUri.split(':')[0] : '';
  if (!host || !(/^\d+\.\d+\.\d+\.\d+$/.test(host) || host === 'localhost' || host.endsWith('.local'))) return null;
  return `http://${host}:${BACKEND_PORT}`;
}

/**
 * Backend URL, chosen in this order:
 * 1. EXPO_PUBLIC_API_BASE_URL when it points to a real server on the internet (not a home/office IP).
 * 2. The PC that Expo is running on (automatic, follows Wi-Fi changes).
 * 3. EXPO_PUBLIC_API_BASE_URL as written (for builds that run without Expo), else localhost.
 * A LAN IP in .env is ignored while Expo is running, because it goes stale when the Wi-Fi changes.
 */
function resolveBaseUrl(): { url: string; source: 'env' | 'auto' | 'default' } {
  // A public https address (for example an ngrok static domain) always wins: it works on any network.
  const publicUrl = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '') || '';
  if (/^https:\/\//i.test(publicUrl) && !PRIVATE_HOST.test(hostOf(publicUrl))) return { url: publicUrl, source: 'env' };
  const envUrl = process.env.EXPO_PUBLIC_API_BASE_URL?.trim().replace(/\/+$/, '') || '';
  const envIsPublic = !!envUrl && !/YOUR_LOCAL_IP/i.test(envUrl) && !PRIVATE_HOST.test(hostOf(envUrl));
  if (envIsPublic) return { url: envUrl, source: 'env' };
  const auto = devServerUrl();
  if (auto) return { url: auto, source: 'auto' };
  if (envUrl) return { url: envUrl, source: 'env' };
  return { url: 'http://localhost:3000', source: 'default' };
}

const resolved = resolveBaseUrl();
export const API_BASE_URL = resolved.url;
/** How the URL was chosen, shown in Settings. */
export const API_BASE_URL_SOURCE = resolved.source;

/** Optional client access token (matches backend API_ACCESS_TOKEN). Never an AI provider key. */
export const API_ACCESS_TOKEN = process.env.EXPO_PUBLIC_API_ACCESS_TOKEN ?? '';

export const API_URL_LOOKS_UNSET = /YOUR_LOCAL_IP/i.test(API_BASE_URL);
