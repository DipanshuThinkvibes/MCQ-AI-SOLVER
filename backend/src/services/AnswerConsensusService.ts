import type {
  AnswerGroup,
  ConsensusCategory,
  ConsensusResult,
  McqQuestion,
  ProviderId,
  ProviderResult,
  ProviderWeights,
} from '../types/index.js';
import { PROVIDER_LABELS } from '../types/index.js';

export const DEFAULT_WEIGHTS: Record<ProviderId, number> = {
  openai: 1.0,
  gemini: 1.0,
  claude: 1.0,
  deepseek: 1.0,
};

const EPSILON = 1e-9;
const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * Weighted-vote consensus across provider answers.
 *
 * - Only `completed` responses that select at least one option are votes.
 *   Failed, timed-out, malformed, not-configured and abstaining responses are ignored.
 * - Multiple-answer questions are compared as normalized sets ("A,C").
 * - Ties and "no majority" never yield a recommended answer.
 * - Provider confidence is reported but never used as a probability of correctness.
 */
export class AnswerConsensusService {
  constructor(private readonly defaultWeights: Record<ProviderId, number> = DEFAULT_WEIGHTS) {}

  resolveWeights(overrides?: ProviderWeights): Record<ProviderId, number> {
    const w = { ...this.defaultWeights };
    for (const [k, v] of Object.entries(overrides ?? {}) as [ProviderId, number | undefined][]) {
      if (typeof v === 'number' && Number.isFinite(v) && v >= 0) w[k] = v;
    }
    return w;
  }

  static answerKey(options: string[], q?: McqQuestion): string {
    const normalized = [...new Set(options.map((o) => o.trim().toUpperCase()).filter(Boolean))];
    if (q) {
      const order = q.options.map((o) => o.label.toUpperCase());
      normalized.sort((a, b) => order.indexOf(a) - order.indexOf(b));
    } else normalized.sort();
    return normalized.join(',');
  }

  static isValidVote(r: ProviderResult): boolean {
    return r.status === 'completed' && !!r.answer && r.answer.selectedOptions.length > 0;
  }

  compute(question: McqQuestion, results: ProviderResult[], weightOverrides?: ProviderWeights): ConsensusResult {
    const weights = this.resolveWeights(weightOverrides);
    const voters = results.filter(
      (r) => AnswerConsensusService.isValidVote(r) && (weights[r.provider] ?? 0) > 0,
    );
    const totalProviders = results.filter((r) => r.status !== 'disabled').length;

    const groupsByKey = new Map<string, AnswerGroup>();
    for (const r of voters) {
      const answer = r.answer!;
      const key = AnswerConsensusService.answerKey(answer.selectedOptions, question);
      const g =
        groupsByKey.get(key) ??
        ({
          key,
          options: key.split(','),
          answerText: key
            .split(',')
            .map((l) => question.options.find((o) => o.label.toUpperCase() === l)?.text ?? l)
            .join('; '),
          weightedScore: 0,
          voteCount: 0,
          providers: [],
        } satisfies AnswerGroup);
      g.weightedScore += weights[r.provider] ?? 0;
      g.voteCount += 1;
      g.providers.push(r.provider);
      groupsByKey.set(key, g);
    }

    const groups = [...groupsByKey.values()]
      .map((g) => ({ ...g, weightedScore: Math.round(g.weightedScore * 1000) / 1000 }))
      .sort((a, b) => b.weightedScore - a.weightedScore || b.voteCount - a.voteCount);

    const totalEligibleWeight = voters.reduce((s, r) => s + (weights[r.provider] ?? 0), 0);
    const validResponses = voters.length;
    const leading = groups[0] ?? null;
    const runnerUp = groups[1];
    const isTie = !!leading && !!runnerUp && Math.abs(leading.weightedScore - runnerUp.weightedScore) < EPSILON;

    const weightedConsensusPercent =
      leading && totalEligibleWeight > 0 ? round1((leading.weightedScore / totalEligibleWeight) * 100) : 0;
    const modelAgreementPercent = leading && validResponses > 0 ? round1((leading.voteCount / validResponses) * 100) : 0;

    let category: ConsensusCategory;
    if (validResponses < 2) category = 'insufficient';
    else if (isTie) category = 'low';
    else if (weightedConsensusPercent >= 75 && validResponses >= 3) category = 'strong';
    else if (weightedConsensusPercent > 50 && validResponses >= 2) category = 'moderate';
    else category = 'low';

    const recommended = category === 'strong' || category === 'moderate' ? leading : null;
    const hasDisagreement = groups.length > 1;
    const isUncertain =
      category === 'low' ||
      category === 'insufficient' ||
      (recommended !== null &&
        voters.some((r) => recommended.providers.includes(r.provider) && r.answer?.isAmbiguous));

    let explanation: string | null = null;
    if (recommended) {
      const best = voters
        .filter((r) => recommended.providers.includes(r.provider) && r.answer?.explanation)
        .sort((a, b) => (b.answer?.confidence ?? 0) - (a.answer?.confidence ?? 0))[0];
      explanation = best?.answer?.explanation ?? null;
    }

    return {
      category,
      recommended,
      leading,
      groups,
      weightedConsensusPercent,
      modelAgreementPercent,
      totalEligibleWeight: Math.round(totalEligibleWeight * 1000) / 1000,
      validResponses,
      totalProviders,
      isTie,
      hasDisagreement,
      isUncertain,
      explanation,
      summary: this.summarize(category, recommended, leading, groups, isTie, validResponses),
    };
  }

  private summarize(
    category: ConsensusCategory,
    recommended: AnswerGroup | null,
    leading: AnswerGroup | null,
    groups: AnswerGroup[],
    isTie: boolean,
    valid: number,
  ): string {
    const names = (g: AnswerGroup) => g.providers.map((p) => PROVIDER_LABELS[p]).join(', ');
    if (valid === 0) return 'No AI provider returned a valid answer. No recommendation can be made.';
    if (category === 'insufficient' && leading)
      return `Only one valid response (${names(leading)} chose ${leading.key}). Not enough evidence to recommend an answer.`;
    if (isTie)
      return `Models are tied between ${groups
        .filter((g) => g.weightedScore === leading?.weightedScore)
        .map((g) => g.key)
        .join(' and ')}. The result is uncertain; consider running a verification pass.`;
    if (!recommended)
      return 'No answer reached a weighted majority. The result is uncertain; review the competing answers.';
    const prefix = category === 'strong' ? 'Strong agreement' : 'Moderate agreement';
    return `${prefix} on ${recommended.key} (${names(recommended)}). Consensus indicates agreement between models, not guaranteed accuracy.`;
  }
}
