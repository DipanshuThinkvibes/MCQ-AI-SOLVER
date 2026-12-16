import type { AIProvider, GenerationRequest } from '../providers/ai/AIProvider.js';
import type { McqQuestion, NormalizedAnswer, ProviderId, ProviderResult } from '../types/index.js';
import { PROVIDER_LABELS } from '../types/index.js';
import { sleep } from '../utils/timeout.js';

export const sampleQuestion: McqQuestion = {
  question: 'Which planet in our solar system is known as the Red Planet?',
  options: [
    { label: 'A', text: 'Venus' },
    { label: 'B', text: 'Mars' },
    { label: 'C', text: 'Jupiter' },
    { label: 'D', text: 'Mercury' },
  ],
  multipleAnswer: false,
};

export const multiQuestion: McqQuestion = {
  question: 'Which of the following are prime numbers? Select all that apply.',
  options: [
    { label: 'A', text: '2' },
    { label: 'B', text: '9' },
    { label: 'C', text: '13' },
    { label: 'D', text: '21' },
  ],
  multipleAnswer: true,
};

export function answer(selected: string[], overrides: Partial<NormalizedAnswer> = {}): NormalizedAnswer {
  return { selectedOptions: selected, answerText: '', confidence: 80, explanation: `Chose ${selected.join(',')}`, isAmbiguous: false, ...overrides };
}

export function completed(provider: ProviderId, selected: string[], extra: Partial<NormalizedAnswer> = {}): ProviderResult {
  return { provider, label: PROVIDER_LABELS[provider], status: 'completed', answer: answer(selected, extra), responseTimeMs: 100, mock: false };
}

export function failed(provider: ProviderId, status: ProviderResult['status'] = 'failed'): ProviderResult {
  return { provider, label: PROVIDER_LABELS[provider], status, error: 'boom', responseTimeMs: 100, mock: false };
}

/** Scriptable fake provider for service tests. */
export class FakeProvider implements AIProvider {
  readonly label: string;
  readonly isMock = false;
  calls = 0;
  constructor(
    readonly id: ProviderId,
    private readonly script: (call: number, req: GenerationRequest) => Promise<string> | string,
    readonly model: string | undefined = 'fake-model',
    private readonly configured = true,
  ) {
    this.label = PROVIDER_LABELS[id];
  }
  isConfigured() {
    return this.configured;
  }
  configurationHint() {
    return this.configured ? undefined : `Missing ${this.id.toUpperCase()}_API_KEY in backend .env`;
  }
  async generate(req: GenerationRequest) {
    this.calls++;
    return this.script(this.calls, req);
  }
}

export const json = (selected: string[], confidence = 90) =>
  JSON.stringify({ selectedOptions: selected, answerText: 'x', confidence, explanation: 'because', isAmbiguous: false });

export const hang = (req: GenerationRequest) => sleep(60_000, req.signal).then(() => '');
