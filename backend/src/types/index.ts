export const PROVIDER_IDS = ['openai', 'gemini', 'claude', 'deepseek'] as const;
export type ProviderId = (typeof PROVIDER_IDS)[number];

export const PROVIDER_LABELS: Record<ProviderId, string> = {
  openai: 'OpenAI',
  gemini: 'Gemini',
  claude: 'Claude',
  deepseek: 'DeepSeek',
};

export interface McqOption {
  /** Normalized option label, e.g. "A". */
  label: string;
  text: string;
}

export interface McqQuestion {
  question: string;
  options: McqOption[];
  /** true when more than one option may be correct. */
  multipleAnswer: boolean;
}

/** The normalized answer every provider adapter must produce. */
export interface NormalizedAnswer {
  selectedOptions: string[];
  answerText: string;
  /** Provider self-reported confidence 0-100. NOT a verified probability. */
  confidence: number;
  explanation: string;
  isAmbiguous: boolean;
}

export type ProviderStatus =
  | 'completed'
  | 'failed'
  | 'timed_out'
  | 'malformed'
  | 'not_configured'
  | 'disabled';

export interface ProviderResult {
  provider: ProviderId;
  label: string;
  status: ProviderStatus;
  model?: string;
  answer?: NormalizedAnswer;
  error?: string;
  responseTimeMs: number;
  /** true when the result came from the simulated mock provider. */
  mock: boolean;
  /** true when a controlled repair attempt was needed to obtain valid JSON. */
  repaired?: boolean;
}

export type ConsensusCategory = 'strong' | 'moderate' | 'low' | 'insufficient';

export interface AnswerGroup {
  /** Normalized key, e.g. "B" or "A,C". */
  key: string;
  options: string[];
  answerText: string;
  weightedScore: number;
  voteCount: number;
  providers: ProviderId[];
}

export interface ConsensusResult {
  category: ConsensusCategory;
  /** null when no answer can be recommended (tie, no majority, insufficient evidence). */
  recommended: AnswerGroup | null;
  /** The highest scoring group even when it is not recommended. */
  leading: AnswerGroup | null;
  groups: AnswerGroup[];
  weightedConsensusPercent: number;
  modelAgreementPercent: number;
  totalEligibleWeight: number;
  validResponses: number;
  totalProviders: number;
  isTie: boolean;
  hasDisagreement: boolean;
  isUncertain: boolean;
  explanation: string | null;
  summary: string;
}

export interface AnalysisResult {
  id: string;
  question: McqQuestion;
  results: ProviderResult[];
  consensus: ConsensusResult;
  mock: boolean;
  createdAt: string;
}

export type ProviderWeights = Partial<Record<ProviderId, number>>;
