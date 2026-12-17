import { PROVIDER_META } from '@/constants/providers';
import type { AnalysisResult, McqQuestion, MockScenario, ProviderId, ProviderResult } from '@/types';
import { PROVIDER_IDS } from '@/types';
import { api, ApiRequestError } from './api';
import type { ProviderProgress } from '@/store/sessionStore';

export interface RunConfig {
  enabled: Record<ProviderId, boolean>;
  weights: Record<ProviderId, number>;
  timeoutMs: number;
  mockScenario?: MockScenario;
  signal?: AbortSignal;
}

/**
 * Calls every enabled provider concurrently (one request each) so the UI can show
 * results as they arrive, then asks the backend to compute the weighted consensus.
 * A failing provider never stops the others.
 */
export async function runAnalysis(
  question: McqQuestion,
  cfg: RunConfig,
  onProgress: (id: ProviderId, p: ProviderProgress) => void,
): Promise<AnalysisResult> {
  // Models switched off in Settings are not called and not shown anywhere.
  const ids = PROVIDER_IDS.filter((id) => cfg.enabled[id]);
  if (ids.length === 0) throw new ApiRequestError('All AI models are switched off. Turn at least one on in Settings.', null, 'NO_PROVIDERS');
  const tasks = ids.map(async (id): Promise<ProviderResult> => {
    const label = PROVIDER_META[id].label;
    const startedAt = Date.now();
    onProgress(id, { status: 'processing', startedAt });
    try {
      const r = await api.analyzeProvider(id, question, {
        timeoutMs: cfg.timeoutMs,
        mockScenario: cfg.mockScenario,
        signal: cfg.signal,
      });
      onProgress(id, { status: r.status, result: r, startedAt });
      return r;
    } catch (e) {
      if (e instanceof ApiRequestError && e.code === 'CANCELLED') throw e;
      const timedOut = e instanceof ApiRequestError && e.code === 'CLIENT_TIMEOUT';
      const r: ProviderResult = {
        provider: id,
        label,
        status: timedOut ? 'timed_out' : 'failed',
        error: (e as Error).message,
        responseTimeMs: Date.now() - startedAt,
        mock: false,
      };
      onProgress(id, { status: r.status, result: r, startedAt });
      return r;
    }
  });

  const settled = await Promise.allSettled(tasks);
  if (cfg.signal?.aborted) throw new ApiRequestError('Request cancelled.', null, 'CANCELLED');
  const results = settled.map((s, i) =>
    s.status === 'fulfilled'
      ? s.value
      : ({
          provider: ids[i]!,
          label: PROVIDER_META[ids[i]!].label,
          status: 'failed',
          error: String(s.reason),
          responseTimeMs: 0,
          mock: false,
        } satisfies ProviderResult),
  );
  return api.consensus(question, results, cfg.weights);
}
