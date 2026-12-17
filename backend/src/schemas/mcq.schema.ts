import { z } from 'zod';
import { PROVIDER_IDS } from '../types/index.js';

export const ProviderIdSchema = z.enum(PROVIDER_IDS);

export const MockScenarioSchema = z.enum([
  'auto',
  'unanimous',
  'majority',
  'tie',
  'failures',
  'timeout',
  'all_fail',
]);
export type MockScenario = z.infer<typeof MockScenarioSchema>;

export const McqOptionSchema = z.object({
  label: z
    .string()
    .trim()
    .min(1)
    .max(3)
    .transform((s) => s.toUpperCase()),
  text: z.string().trim().min(1, 'Option text cannot be empty').max(1000),
});

export const McqQuestionSchema = z
  .object({
    question: z.string().trim().min(3, 'Question text is too short').max(4000),
    options: z.array(McqOptionSchema).min(2, 'At least two options are required').max(10),
    multipleAnswer: z.boolean().default(false),
  })
  .superRefine((q, ctx) => {
    const labels = q.options.map((o) => o.label);
    if (new Set(labels).size !== labels.length) {
      ctx.addIssue({ code: 'custom', message: 'Option labels must be unique', path: ['options'] });
    }
  });

const WeightsSchema = z
  .object({
    openai: z.number().min(0).max(10),
    gemini: z.number().min(0).max(10),
    claude: z.number().min(0).max(10),
    deepseek: z.number().min(0).max(10),
  })
  .partial();

const AnalyzeOptionsShape = {
  providers: z.array(ProviderIdSchema).min(1).optional(),
  weights: WeightsSchema.optional(),
  timeoutMs: z.number().int().min(1000).max(180000).optional(),
  mockScenario: MockScenarioSchema.optional(),
};

export const AnalyzeRequestSchema = z.object({
  question: McqQuestionSchema,
  ...AnalyzeOptionsShape,
});
export type AnalyzeRequest = z.infer<typeof AnalyzeRequestSchema>;

export const SingleProviderRequestSchema = z.object({
  question: McqQuestionSchema,
  timeoutMs: AnalyzeOptionsShape.timeoutMs,
  mockScenario: AnalyzeOptionsShape.mockScenario,
});

const NormalizedAnswerSchema = z.object({
  selectedOptions: z.array(z.string()),
  answerText: z.string(),
  confidence: z.number(),
  explanation: z.string(),
  isAmbiguous: z.boolean(),
});

export const ProviderResultSchema = z.object({
  provider: ProviderIdSchema,
  label: z.string(),
  status: z.enum(['completed', 'failed', 'timed_out', 'malformed', 'not_configured', 'disabled']),
  model: z.string().optional(),
  answer: NormalizedAnswerSchema.optional(),
  error: z.string().optional(),
  responseTimeMs: z.number(),
  mock: z.boolean(),
  repaired: z.boolean().optional(),
});

export const ConsensusRequestSchema = z.object({
  question: McqQuestionSchema,
  results: z.array(ProviderResultSchema).min(1).max(PROVIDER_IDS.length),
  weights: WeightsSchema.optional(),
});

export const VerifyRequestSchema = z.object({
  question: McqQuestionSchema,
  candidates: z
    .array(
      z.object({
        options: z.array(z.string().trim().min(1)).min(1),
        explanations: z.array(z.string().max(4000)).max(10).default([]),
      }),
    )
    .min(2, 'Verification needs at least two competing answers')
    .max(10),
  ...AnalyzeOptionsShape,
});
export type VerifyRequest = z.infer<typeof VerifyRequestSchema>;

export const OcrRequestFieldsSchema = z.object({
  provider: z.enum(['default', 'mock', 'google-vision', 'gemini-vision', 'python']).optional().default('default'),
});
