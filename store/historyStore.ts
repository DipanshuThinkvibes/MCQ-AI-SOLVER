import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { AnalysisResult, HistoryItem } from '@/types';
import { asyncJsonStorage } from './storage';

const MAX_ITEMS = 200;

interface HistoryState {
  items: HistoryItem[];
  hydrated: boolean;
  save: (result: AnalysisResult, imageUri?: string) => void;
  remove: (id: string) => void;
  clear: () => void;
  isSaved: (id: string) => boolean;
}

export const useHistoryStore = create<HistoryState>()(
  persist(
    (set, get) => ({
      items: [],
      hydrated: false,
      save: (result, imageUri) =>
        set((s) => {
          const item: HistoryItem = { ...result, imageUri, savedAt: new Date().toISOString() };
          const rest = s.items.filter((i) => i.id !== result.id);
          return { items: [item, ...rest].slice(0, MAX_ITEMS) };
        }),
      remove: (id) => set((s) => ({ items: s.items.filter((i) => i.id !== id) })),
      clear: () => set({ items: [] }),
      isSaved: (id) => get().items.some((i) => i.id === id),
    }),
    {
      name: 'mcq-history-v1',
      storage: asyncJsonStorage,
      version: 1,
      partialize: (s) => ({ items: s.items }),
      onRehydrateStorage: () => () => useHistoryStore.setState({ hydrated: true }),
    },
  ),
);
