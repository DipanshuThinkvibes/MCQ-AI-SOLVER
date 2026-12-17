import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { DEFAULT_TIMEOUT_MS, DEFAULT_WEIGHTS } from '@/constants/providers';
import type { MockScenario, OcrProviderChoice, ProviderId, ThemePreference } from '@/types';
import { asyncJsonStorage } from './storage';

export interface SettingsState {
  enabledProviders: Record<ProviderId, boolean>;
  weights: Record<ProviderId, number>;
  timeoutMs: number;
  ocrProvider: OcrProviderChoice;
  theme: ThemePreference;
  mockScenario: MockScenario;
  autoSave: boolean;
  /** Show the edit screen after OCR even when one clean question was found. */
  reviewBeforeAnalyze: boolean;
  setProviderEnabled: (id: ProviderId, enabled: boolean) => void;
  setWeight: (id: ProviderId, weight: number) => void;
  setTimeoutMs: (ms: number) => void;
  setOcrProvider: (p: OcrProviderChoice) => void;
  setTheme: (t: ThemePreference) => void;
  setMockScenario: (s: MockScenario) => void;
  setAutoSave: (v: boolean) => void;
  setReviewBeforeAnalyze: (v: boolean) => void;
  resetDefaults: () => void;
}

const defaults = {
  enabledProviders: { openai: true, gemini: true, claude: true, deepseek: true },
  weights: { ...DEFAULT_WEIGHTS },
  timeoutMs: DEFAULT_TIMEOUT_MS,
  ocrProvider: 'default' as OcrProviderChoice,
  theme: 'system' as ThemePreference,
  mockScenario: 'auto' as MockScenario,
  autoSave: true,
  reviewBeforeAnalyze: false,
};

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      ...defaults,
      setProviderEnabled: (id, enabled) => set((s) => ({ enabledProviders: { ...s.enabledProviders, [id]: enabled } })),
      setWeight: (id, weight) =>
        set((s) => ({ weights: { ...s.weights, [id]: Math.max(0, Math.min(5, Math.round(weight * 10) / 10)) } })),
      setTimeoutMs: (ms) => set({ timeoutMs: Math.max(5000, Math.min(120000, ms)) }),
      setOcrProvider: (ocrProvider) => set({ ocrProvider }),
      setTheme: (theme) => set({ theme }),
      setMockScenario: (mockScenario) => set({ mockScenario }),
      setAutoSave: (autoSave) => set({ autoSave }),
      setReviewBeforeAnalyze: (reviewBeforeAnalyze) => set({ reviewBeforeAnalyze }),
      resetDefaults: () => set({ ...defaults, enabledProviders: { ...defaults.enabledProviders }, weights: { ...DEFAULT_WEIGHTS } }),
    }),
    {
      name: 'mcq-settings-v1',
      storage: asyncJsonStorage,
      version: 2,
      // v2: answers are now double-checked, which needs more time than the old 30 s default.
      migrate: (state, version) => {
        const s = state as Partial<SettingsState>;
        if (version < 2 && (s.timeoutMs ?? 0) < DEFAULT_TIMEOUT_MS) s.timeoutMs = DEFAULT_TIMEOUT_MS;
        return s as SettingsState;
      },
    },
  ),
);
