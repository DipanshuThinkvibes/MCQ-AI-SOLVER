import type { MockScenario } from '../../schemas/mcq.schema.js';
import type { McqQuestion, ProviderId } from '../../types/index.js';
import { PROVIDER_LABELS } from '../../types/index.js';
import { hashString } from '../../utils/hash.js';
import { sleep } from '../../utils/timeout.js';
import { parseMcqText } from '../../services/ocrParser.js';
import { MOCK_SAMPLES } from '../mockData.js';
import type { AIProvider, GenerationRequest } from './AIProvider.js';

type Behavior = 'correct' | 'alternate' | 'error' | 'malformed' | 'timeout' | 'repairable';

const AUTO_SCENARIOS: Exclude<MockScenario, 'auto' | 'all_fail'>[] = [
  'unanimous',
  'majority',
  'tie',
  'failures',
  'timeout',
];

const BEHAVIORS: Record<Exclude<MockScenario, 'auto'>, Record<ProviderId, Behavior>> = {
  unanimous: { openai: 'correct', gemini: 'correct', claude: 'correct', deepseek: 'correct' },
  majority: { openai: 'correct', gemini: 'correct', claude: 'repairable', deepseek: 'alternate' },
  tie: { openai: 'correct', gemini: 'alternate', claude: 'correct', deepseek: 'alternate' },
  failures: { openai: 'correct', gemini: 'correct', claude: 'error', deepseek: 'malformed' },
  timeout: { openai: 'correct', gemini: 'alternate', claude: 'correct', deepseek: 'timeout' },
  all_fail: { openai: 'error', gemini: 'timeout', claude: 'error', deepseek: 'malformed' },
};

const BASE_DELAY: Record<ProviderId, number> = { openai: 900, gemini: 1400, claude: 1900, deepseek: 2500 };

export function resolveScenario(scenario: MockScenario, q: McqQuestion): Exclude<MockScenario, 'auto'> {
  if (scenario !== 'auto') return scenario;
  return AUTO_SCENARIOS[hashString(q.question) % AUTO_SCENARIOS.length]!;
}

/** The simulated "correct" answer: known demo questions use their key, others a deterministic pick. */
export function mockCorrectAnswer(q: McqQuestion): string[] {
  const norm = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase();
  for (const sample of MOCK_SAMPLES) {
    if (norm(parseMcqText(sample.rawText).question) === norm(q.question)) {
      const valid = sample.answer.filter((a) => q.options.some((o) => o.label === a));
      if (valid.length) return valid;
    }
  }
  const n = q.options.length;
  const i = hashString(q.question + q.options.map((o) => o.text).join('|')) % n;
  if (q.multipleAnswer && n > 2) return [q.options[i]!.label, q.options[(i + 2) % n]!.label];
  return [q.options[i]!.label];
}

function alternateAnswer(q: McqQuestion, correct: string[]): string[] {
  const idx = q.options.findIndex((o) => o.label === correct[0]);
  const alt = q.options[(idx + 1) % q.options.length]!.label;
  return q.multipleAnswer ? [alt] : [alt];
}

/**
 * Simulates an AI provider so the full app can be exercised without API credits.
 * Every response it produces is flagged `mock: true` by the analysis service.
 */
export class MockAIProvider implements AIProvider {
  readonly isMock = true;
  readonly label: string;
  readonly model: string;

  constructor(
    readonly id: ProviderId,
    private readonly delayScale = 1,
  ) {
    this.label = PROVIDER_LABELS[id];
    this.model = `mock-${id}`;
  }

  isConfigured(): boolean {
    return true;
  }

  configurationHint(): undefined {
    return undefined;
  }

  async generate({ signal, context }: GenerationRequest): Promise<string> {
    const { question: q, mode } = context;
    const scenario = resolveScenario(context.scenario, q);
    let behavior = BEHAVIORS[scenario][this.id];

    // In a verification pass, simulated models converge on the correct candidate, except
    // hard failures, which still fail so the UI can show them.
    if (mode === 'verify' && (behavior === 'alternate' || behavior === 'repairable')) {
      behavior = this.id === 'deepseek' ? 'alternate' : 'correct';
    }

    const jitter = hashString(`${this.id}:${q.question}:${mode}`) % 800;
    const delay = mode === 'repair' ? 400 : BASE_DELAY[this.id] + jitter;

    if (behavior === 'timeout') {
      await sleep(context.timeoutMs + 60_000, signal);
      return '';
    }
    await sleep(Math.round(delay * this.delayScale), signal);

    const correct = mockCorrectAnswer(q);
    switch (behavior) {
      case 'error': {
        const err = new Error('Simulated provider outage (HTTP 503)') as Error & { status?: number };
        err.status = 503;
        throw err;
      }
      case 'malformed':
        return 'Sorry, I am unable to format that as JSON right now.';
      case 'repairable':
        if (mode !== 'repair') return `I believe the answer is ${correct.join(' and ')} because it fits best.`;
        return this.answerJson(q, correct, 78);
      case 'alternate':
        // Lowercase letters inside a markdown fence exercise normalization.
        return '```json\n' + this.answerJson(q, alternateAnswer(q, correct).map((l) => l.toLowerCase()), 64) + '\n```';
      case 'correct':
      default:
        return this.answerJson(q, correct, 85 + (hashString(this.id) % 12));
    }
  }

  private answerJson(q: McqQuestion, selected: string[], confidence: number): string {
    const texts = selected
      .map((l) => q.options.find((o) => o.label.toUpperCase() === l.toUpperCase())?.text ?? l)
      .join('; ');
    return JSON.stringify({
      selectedOptions: selected,
      answerText: texts,
      confidence,
      explanation: `[Demo] The simulated ${this.label} model selected ${selected
        .map((s) => s.toUpperCase())
        .join(', ')} ("${texts}"). This is mock data for testing the app, not a real AI answer.`,
      isAmbiguous: false,
    });
  }
}
