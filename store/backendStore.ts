import { create } from 'zustand';
import { api } from '@/services/api';
import type { HealthResponse, ProvidersResponse } from '@/types';

interface BackendState {
  status: 'unknown' | 'checking' | 'online' | 'offline';
  health: HealthResponse | null;
  providers: ProvidersResponse | null;
  latencyMs: number | null;
  error: string | null;
  lastChecked: number | null;
  refresh: () => Promise<void>;
}

export const useBackendStore = create<BackendState>()((set, get) => ({
  status: 'unknown',
  health: null,
  providers: null,
  latencyMs: null,
  error: null,
  lastChecked: null,
  refresh: async () => {
    if (get().status === 'checking') return;
    set({ status: 'checking', error: null });
    const started = Date.now();
    try {
      const health = await api.health();
      const latencyMs = Date.now() - started;
      const providers = await api.providers().catch(() => null);
      set({ status: 'online', health, providers, latencyMs, lastChecked: Date.now() });
    } catch (e) {
      set({ status: 'offline', error: (e as Error).message, latencyMs: null, lastChecked: Date.now() });
    }
  },
}));
