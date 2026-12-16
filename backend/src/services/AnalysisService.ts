import { randomUUID } from 'node:crypto';
import type { AIProvider, GenerationContext } from '../providers/ai/AIProvider.js';
import type { ProviderMap } from '../providers/ai/registry.js';
import type { MockScenario } from '../schemas/mcq.schema.js';
import {
  PROVIDER_IDS,
  type AnalysisResult,
  type McqQuestion,
  type ProviderId,
  type ProviderResult,
  type ProviderWeights,
} from '../types/index.js';
import { describeError, TimeoutError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';
import { withTimeout } from '../utils/timeout.js';
import { AnswerConsensusService } from './AnswerConsensusService.js';
import {
  SOLVER_SYSTEM_PROMPT,
  buildRepairPrompt,
  buildSolverUserPrompt,
  buildVerifyUserPrompt,
  type VerificationCandidate,
} from './prompt.js';
import { parseAndNormalize } from './responseNormalizer.js';

export interface RunOptions {
  providers?: ProviderId[];
  weights?: ProviderWeights;
  timeoutMs?: number;
  mockScenario?: MockScenario;
}

export class AnalysisService {
  constructor(
    private readonly providers: ProviderMap,
    private readonly consensus: AnswerConsensusService,
    private readonly defaultTimeoutMs: number,
  ) {}

  get isMock(): boolean {
    return Object.values(this.providers).every((p) => p.isMock);
  }

  getProvider(id: ProviderId): AIProvider {
    return this.providers[id];
  }

  listProviders() {
    return PROVIDER_IDS.map((id) => {
      const p = this.providers[id];
      return {
        id,
        label: p.label,
        model: p.model ?? null,
        configured: p.isConfigured(),
        mock: p.isMock,
        hint: p.configurationHint() ?? null,
      };
    });
  }

  /**
   * Runs one provider with an independent timeout. Never throws: every failure is
   * captured as a status so one provider cannot break the whole analysis.
   */
  async runProvider(
    provider: AIProvider,
    question: McqQuestion,
    opts: { timeoutMs?: number; mockScenario?: MockScenario; candidates?: VerificationCandidate[] } = {},
  ): Promise<ProviderResult> {
    const timeoutMs = opts.timeoutMs ?? this.defaultTimeoutMs;
    const base = { provider: provider.id, label: provider.label, model: provider.model, mock: provider.isMock };
    if (!provider.isConfigured()) {
      return { ...base, status: 'not_configured', error: provider.configurationHint(), responseTimeMs: 0 };
    }

    const started = Date.now();
    const mode = opts.candidates ? 'verify' : 'solve';
    const context: Omit<GenerationContext, 'mode'> = {
      question,
      scenario: opts.mockScenario ?? 'auto',
      candidates: opts.candidates,
      timeoutMs,
    };
    const userPrompt = opts.candidates
      ? buildVerifyUserPrompt(question, opts.candidates)
      : buildSolverUserPrompt(question);

    try {
      const outcome = await withTimeout(async (signal) => {
        const first = await provider.generate({
          system: SOLVER_SYSTEM_PROMPT,
          user: userPrompt,
          signal,
          context: { ...context, mode },
        });
        const parsed = parseAndNormalize(first, question);
        if (parsed.ok) return { parsed, repaired: false };

        // One controlled repair attempt.
        logger.info('provider response invalid, attempting repair', { provider: provider.id, reason: parsed.reason });
        const second = await provider.generate({
          system: SOLVER_SYSTEM_PROMPT,
          user: buildRepairPrompt(question, first, parsed.reason),
          signal,
          context: { ...context, mode: 'repair' },
        });
        return { parsed: parseAndNormalize(second, question), repaired: true, firstReason: parsed.reason };
      }, timeoutMs);

      const responseTimeMs = Date.now() - started;
      if (!outcome.parsed.ok) {
        return { ...base, status: 'malformed', error: `Invalid response after repair: ${outcome.parsed.reason}`, responseTimeMs, repaired: true };
      }
      return { ...base, status: 'completed', answer: outcome.parsed.answer, responseTimeMs, repaired: outcome.repaired };
    } catch (err) {
      const responseTimeMs = Date.now() - started;
      if (err instanceof TimeoutError) {
        return { ...base, status: 'timed_out', error: `No response within ${timeoutMs} ms`, responseTimeMs };
      }
      logger.warn('provider call failed', { provider: provider.id, error: describeError(err) });
      return { ...base, status: 'failed', error: describeError(err), responseTimeMs };
    }
  }

  private async runAll(
    question: McqQuestion,
    opts: RunOptions & { candidates?: VerificationCandidate[] },
  ): Promise<ProviderResult[]> {
    const enabled = new Set(opts.providers ?? PROVIDER_IDS);
    const settled = await Promise.allSettled(
      PROVIDER_IDS.map((id) => {
        const p = this.providers[id];
        if (!enabled.has(id)) {
          return Promise.resolve<ProviderResult>({
            provider: id, label: p.label, model: p.model, status: 'disabled', responseTimeMs: 0, mock: p.isMock,
          });
        }
        return this.runProvider(p, question, opts);
      }),
    );
    return settled.map((s, i) => {
      if (s.status === 'fulfilled') return s.value;
      const id = PROVIDER_IDS[i]!;
      return {
        provider: id, label: this.providers[id].label, status: 'failed', error: describeError(s.reason), responseTimeMs: 0, mock: this.providers[id].isMock,
      };
    });
  }

  async analyze(question: McqQuestion, opts: RunOptions = {}): Promise<AnalysisResult> {
    const results = await this.runAll(question, opts);
    return this.buildResult(question, results, opts.weights);
  }

  async verify(question: McqQuestion, candidates: VerificationCandidate[], opts: RunOptions = {}): Promise<AnalysisResult> {
    const labels = new Set(question.options.map((o) => o.label));
    const cleaned = candidates.map((c) => ({
      options: [...new Set(c.options.map((o) => o.trim().toUpperCase()))].filter((o) => labels.has(o)),
      explanations: c.explanations,
    }));
    const results = await this.runAll(question, { ...opts, candidates: cleaned });
    return this.buildResult(question, results, opts.weights);
  }

  buildResult(question: McqQuestion, results: ProviderResult[], weights?: ProviderWeights): AnalysisResult {
    return {
      id: randomUUID(),
      question,
      results,
      consensus: this.consensus.compute(question, results, weights),
      mock: results.some((r) => r.mock && r.status !== 'disabled'),
      createdAt: new Date().toISOString(),
    };
  }
}
