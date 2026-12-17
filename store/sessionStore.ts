import { create } from 'zustand';
import type { AnalysisResult, McqQuestion, OcrResponse, ProgressStatus, ProviderId, ProviderResult } from '@/types';
import { emptyQuestion } from '@/utils/question';

export interface ProviderProgress {
  status: ProgressStatus;
  result?: ProviderResult;
  startedAt?: number;
}

interface SessionState {
  imageUri: string | null;
  ocr: OcrResponse | null;
  draft: McqQuestion;
  progress: Partial<Record<ProviderId, ProviderProgress>>;
  currentResult: AnalysisResult | null;
  setImage: (uri: string | null) => void;
  setOcr: (ocr: OcrResponse | null) => void;
  setDraft: (draft: McqQuestion) => void;
  updateDraft: (patch: Partial<McqQuestion>) => void;
  setProgress: (id: ProviderId, p: ProviderProgress) => void;
  resetProgress: (p: Partial<Record<ProviderId, ProviderProgress>>) => void;
  setCurrentResult: (r: AnalysisResult | null) => void;
  startManual: () => void;
}

export const useSessionStore = create<SessionState>()((set) => ({
  imageUri: null,
  ocr: null,
  draft: emptyQuestion(),
  progress: {},
  currentResult: null,
  setImage: (imageUri) => set({ imageUri }),
  setOcr: (ocr) => set({ ocr }),
  setDraft: (draft) => set({ draft }),
  updateDraft: (patch) => set((s) => ({ draft: { ...s.draft, ...patch } })),
  setProgress: (id, p) => set((s) => ({ progress: { ...s.progress, [id]: p } })),
  resetProgress: (progress) => set({ progress }),
  setCurrentResult: (currentResult) => set({ currentResult }),
  startManual: () => set({ imageUri: null, ocr: null, draft: emptyQuestion() }),
}));
