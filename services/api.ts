import { File as FsFile } from 'expo-file-system';
import { API_ACCESS_TOKEN, API_BASE_URL } from '@/constants/config';
import type {
  AnalysisResult,
  HealthResponse,
  McqQuestion,
  MockScenario,
  OcrProviderChoice,
  OcrResponse,
  ParsedMcq,
  ProviderId,
  ProviderResult,
  ProvidersResponse,
} from '@/types';

export class ApiRequestError extends Error {
  constructor(
    message: string,
    public readonly status: number | null,
    public readonly code: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiRequestError';
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST';
  body?: unknown;
  formData?: FormData;
  timeoutMs?: number;
  signal?: AbortSignal;
}

const log = (...args: unknown[]) => {
  if (__DEV__) console.log('[api]', ...args);
};

const errorText = (e: unknown) => {
  if (!(e instanceof Error)) return String(e);
  const cause = (e as { cause?: unknown }).cause;
  const causeText = cause instanceof Error ? cause.message : cause ? String(cause) : '';
  return causeText && !e.message.includes(causeText) ? `${e.message} (${causeText})` : e.message;
};

/** Network-level failures (DNS, refused, unreachable) as opposed to bugs while building the request. */
const looksLikeNetworkFailure = (msg: string) =>
  /network request failed|failed to connect|unable to resolve|connection (refused|reset)|econnrefused|ehostunreach|enetunreach|timed? ?out|unreachable|cleartext|socket|could not connect|no route/i.test(
    msg,
  );

async function request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const url = `${API_BASE_URL}${path}`;
  const method = opts.method ?? 'GET';
  const controller = new AbortController();
  const timeoutMs = opts.timeoutMs ?? 15000;
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const onAbort = () => controller.abort();
  opts.signal?.addEventListener('abort', onAbort);

  // Never set Content-Type for FormData: fetch adds the multipart boundary itself.
  // ngrok shows a browser warning page instead of the API unless this header is sent.
  const headers: Record<string, string> = { Accept: 'application/json', 'ngrok-skip-browser-warning': 'true' };
  if (API_ACCESS_TOKEN) headers.Authorization = `Bearer ${API_ACCESS_TOKEN}`;
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';

  const started = Date.now();
  log(`→ ${method} ${url}${opts.formData ? ' (multipart)' : ''}`);
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers,
      body: opts.formData ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
      signal: controller.signal,
    });
  } catch (e) {
    const detail = errorText(e);
    log(`✕ ${method} ${url} after ${Date.now() - started} ms:`, detail);
    if (opts.signal?.aborted) throw new ApiRequestError('Request cancelled.', null, 'CANCELLED');
    if (timedOut) {
      throw new ApiRequestError(`No response from ${url} within ${Math.round(timeoutMs / 1000)} s.`, null, 'CLIENT_TIMEOUT');
    }
    if (looksLikeNetworkFailure(detail)) {
      throw new ApiRequestError(
        `Cannot reach the backend at ${API_BASE_URL} (${detail}). Check that it is running and the phone is on the same network.`,
        null,
        'NETWORK_ERROR',
      );
    }
    // Anything else is a problem building/sending the request, not connectivity. Show it as-is.
    throw new ApiRequestError(`Request to ${path} failed before reaching the server: ${detail}`, null, 'REQUEST_ERROR');
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener('abort', onAbort);
  }

  const text = await res.text();
  log(`← ${res.status} ${method} ${path} in ${Date.now() - started} ms`);
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    // non-JSON response
  }
  if (!res.ok) {
    const err = (data as { error?: { message?: string; code?: string; details?: unknown } } | null)?.error;
    const message = err?.message ?? `Request failed (HTTP ${res.status})${text ? `: ${text.slice(0, 200)}` : ''}`;
    log(`  error ${err?.code ?? 'HTTP_ERROR'}: ${message}`);
    throw new ApiRequestError(message, res.status, err?.code ?? 'HTTP_ERROR', err?.details);
  }
  return data as T;
}

/**
 * Builds the multipart body for /api/ocr.
 *
 * Expo SDK 58 replaces the global fetch with expo/fetch, which does NOT accept React Native's
 * `{ uri, name, type }` FormData parts (it throws "Unsupported FormDataPart implementation").
 * An expo-file-system File is a Blob-compatible object that expo/fetch can read.
 */
export function buildImageFormData(imageUri: string, provider: OcrProviderChoice): FormData {
  const file = new FsFile(imageUri);
  if (!file.exists) {
    throw new ApiRequestError(`The captured image file was not found on the device (${imageUri}).`, null, 'IMAGE_MISSING');
  }
  const size = file.size ?? 0;
  log('ocr upload file', { uri: imageUri, name: file.name, type: file.type || '(none)', bytes: size });
  if (size === 0) throw new ApiRequestError('The captured image file is empty (0 bytes). Please retake the photo.', null, 'IMAGE_EMPTY');

  const form = new FormData();
  form.append('provider', provider);
  // Field name must match the backend Multer field: upload.single('image').
  form.append('image', file as unknown as Blob);
  return form;
}

export interface VoiceResponse {
  transcript: string;
  question: ParsedMcq | null;
}

/** Multipart body for /api/transcribe (same expo/fetch rule as images: send an expo-file-system File). */
export function buildAudioFormData(audioUri: string): FormData {
  const file = new FsFile(audioUri);
  if (!file.exists || !(file.size ?? 0)) {
    throw new ApiRequestError('The voice recording is empty. Please try again.', null, 'AUDIO_EMPTY');
  }
  const form = new FormData();
  // Field name must match the backend Multer field: single('audio').
  form.append('audio', file as unknown as Blob);
  return form;
}

export const api = {
  baseUrl: API_BASE_URL,

  health: () => request<HealthResponse>('/api/health', { timeoutMs: 6000 }),

  providers: () => request<ProvidersResponse>('/api/providers', { timeoutMs: 6000 }),

  ocr: (imageUri: string, provider: OcrProviderChoice, signal?: AbortSignal) =>
    request<OcrResponse>('/api/ocr', {
      method: 'POST',
      formData: buildImageFormData(imageUri, provider),
      // Real vision OCR can take a while on slow networks; backend OCR timeout is 45 s by default.
      timeoutMs: 90000,
      signal,
    }),

  transcribe: (audioUri: string) =>
    request<VoiceResponse>('/api/transcribe', { method: 'POST', formData: buildAudioFormData(audioUri), timeoutMs: 60000 }),

  analyzeProvider: (
    provider: ProviderId,
    question: McqQuestion,
    opts: { timeoutMs: number; mockScenario?: MockScenario; signal?: AbortSignal },
  ) =>
    request<ProviderResult>(`/api/analyze/${provider}`, {
      method: 'POST',
      body: { question, timeoutMs: opts.timeoutMs, mockScenario: opts.mockScenario },
      // Allow the backend's own provider timeout plus a possible repair round-trip to finish first.
      timeoutMs: opts.timeoutMs + 10000,
      signal: opts.signal,
    }),

  consensus: (question: McqQuestion, results: ProviderResult[], weights: Record<ProviderId, number>) =>
    request<AnalysisResult>('/api/consensus', { method: 'POST', body: { question, results, weights } }),

  analyze: (
    question: McqQuestion,
    opts: { providers: ProviderId[]; weights: Record<ProviderId, number>; timeoutMs: number; mockScenario?: MockScenario },
  ) => request<AnalysisResult>('/api/analyze', { method: 'POST', body: { question, ...opts }, timeoutMs: opts.timeoutMs + 15000 }),

  verify: (
    question: McqQuestion,
    candidates: { options: string[]; explanations: string[] }[],
    opts: { providers: ProviderId[]; weights: Record<ProviderId, number>; timeoutMs: number; mockScenario?: MockScenario },
  ) =>
    request<AnalysisResult>('/api/verify', {
      method: 'POST',
      body: { question, candidates, ...opts },
      timeoutMs: opts.timeoutMs + 15000,
    }),
};
