// Mirrors backend/src/types. Keep in sync when the API changes.
export const PROVIDER_IDS = ['openai', 'gemini', 'claude', 'deepseek'] as const;
export type ProviderId = (typeof PROVIDER_IDS)[number];

export interface McqOption {
  label: string;
  text: string;
}

export interface McqQuestion {
  question: string;
  options: McqOption[];
  multipleAnswer: boolean;
}

export interface NormalizedAnswer {
  selectedOptions: string[];
  answerText: string;
  confidence: number;
  explanation: string;
  isAmbiguous: boolean;
}

export type ProviderStatus = 'completed' | 'failed' | 'timed_out' | 'malformed' | 'not_configured' | 'disabled';
/** Client-side progress status shown on the processing screen. */
export type ProgressStatus = 'waiting' | 'processing' | ProviderStatus;

export interface ProviderResult {
  provider: ProviderId;
  label: string;
  status: ProviderStatus;
  model?: string;
  answer?: NormalizedAnswer;
  error?: string;
  responseTimeMs: number;
  mock: boolean;
  repaired?: boolean;
}

export type ConsensusCategory = 'strong' | 'moderate' | 'low' | 'insufficient';

export interface AnswerGroup {
  key: string;
  options: string[];
  answerText: string;
  weightedScore: number;
  voteCount: number;
  providers: ProviderId[];
}

export interface ConsensusResult {
  category: ConsensusCategory;
  recommended: AnswerGroup | null;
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
  /** Set when the result came from a second-pass verification. */
  verification?: boolean;
}

export interface HistoryItem extends AnalysisResult {
  imageUri?: string;
  savedAt: string;
}

export interface ParsedMcq {
  question: string;
  options: McqOption[];
  multipleAnswer: boolean;
  parseConfidence: number;
  warnings: string[];
}

export type OcrProviderChoice = 'default' | 'mock' | 'google-vision' | 'gemini-vision' | 'python';

export interface OcrResponse {
  provider: 'mock' | 'google-vision' | 'gemini-vision' | 'python';
  providerLabel: string;
  mock: boolean;
  rawText: string;
  /** Every MCQ detected in the image (at least one). */
  questions: ParsedMcq[];
  /** Same as questions[0]. */
  parsed: ParsedMcq;
  processingTimeMs: number;
}

export interface HealthResponse {
  status: 'ok';
  mockAi: boolean;
  ocrProvider: string;
  mockOcr: boolean;
  authRequired: boolean;
  uptimeSec: number;
  time: string;
}

export interface ProviderInfo {
  id: ProviderId;
  label: string;
  model: string | null;
  configured: boolean;
  mock: boolean;
  hint: string | null;
}

export interface ProvidersResponse {
  mock: boolean;
  providers: ProviderInfo[];
  ocrProviders: { id: string; label: string; configured: boolean; mock: boolean; isDefault: boolean; hint: string | null }[];
  defaults: { weights: Record<ProviderId, number>; timeoutMs: number };
}

export type MockScenario = 'auto' | 'unanimous' | 'majority' | 'tie' | 'failures' | 'timeout' | 'all_fail';
export type ThemePreference = 'system' | 'light' | 'dark';
