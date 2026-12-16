import type { MockScenario } from '../../schemas/mcq.schema.js';
import type { McqQuestion, ProviderId } from '../../types/index.js';
import type { VerificationCandidate } from '../../services/prompt.js';

/** Extra context. Real providers ignore it; the mock provider uses it to simulate behaviour. */
export interface GenerationContext {
  question: McqQuestion;
  mode: 'solve' | 'repair' | 'verify';
  scenario: MockScenario;
  candidates?: VerificationCandidate[];
  timeoutMs: number;
}

export interface GenerationRequest {
  system: string;
  user: string;
  signal: AbortSignal;
  context: GenerationContext;
}

/**
 * Common interface for every AI provider adapter. Adapters only transport
 * prompts and return raw text; validation and normalization are shared.
 */
export interface AIProvider {
  readonly id: ProviderId;
  readonly label: string;
  readonly model: string | undefined;
  readonly isMock: boolean;
  /** true when the API key and model are present (or the provider is a mock). */
  isConfigured(): boolean;
  /** Human-readable reason when not configured (never contains secrets). */
  configurationHint(): string | undefined;
  generate(req: GenerationRequest): Promise<string>;
}

export abstract class BaseRealProvider implements AIProvider {
  abstract readonly id: ProviderId;
  abstract readonly label: string;
  readonly isMock = false;

  constructor(
    protected readonly apiKey: string | undefined,
    readonly model: string | undefined,
    protected readonly envPrefix: string,
  ) {}

  isConfigured(): boolean {
    return !!this.apiKey && !!this.model;
  }

  configurationHint(): string | undefined {
    if (this.isConfigured()) return undefined;
    const missing = [!this.apiKey && `${this.envPrefix}_API_KEY`, !this.model && `${this.envPrefix}_MODEL`].filter(Boolean);
    return `Missing ${missing.join(' and ')} in backend .env`;
  }

  abstract generate(req: GenerationRequest): Promise<string>;
}
