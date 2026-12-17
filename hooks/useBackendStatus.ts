import { useEffect } from 'react';
import { useBackendStore } from '@/store/backendStore';

/** Returns backend connectivity and refreshes it once when first used (or when stale). */
export function useBackendStatus(maxAgeMs = 30000) {
  const state = useBackendStore();
  const { lastChecked, refresh } = state;
  useEffect(() => {
    if (!lastChecked || Date.now() - lastChecked > maxAgeMs) void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return state;
}
