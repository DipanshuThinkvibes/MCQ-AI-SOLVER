import { z } from 'zod';

/**
 * Shape that AI providers are asked to return. Coerces common deviations
 * (string confidence, single string instead of array, "true" strings).
 */
export const RawAiResponseSchema = z.object({
  selectedOptions: z.preprocess(
    (v) => (typeof v === 'string' ? v.split(/[,;/&]|\band\b/i) : v),
    z.array(z.union([z.string(), z.number()]).transform(String)),
  ),
  answerText: z.preprocess((v) => (v == null ? '' : v), z.string()),
  confidence: z.preprocess((v) => {
    if (typeof v === 'string') return Number(v.replace('%', '').trim());
    return v ?? 0;
  }, z.number().finite()),
  explanation: z.preprocess((v) => (v == null ? '' : v), z.string()),
  isAmbiguous: z.preprocess((v) => {
    if (typeof v === 'string') return v.trim().toLowerCase() === 'true';
    return v ?? false;
  }, z.boolean()),
});
export type RawAiResponse = z.infer<typeof RawAiResponseSchema>;

/** JSON schema (draft-07 compatible) describing the expected response, embedded in prompts. */
export const AI_RESPONSE_JSON_TEMPLATE = `{
  "selectedOptions": ["B"],
  "answerText": "Selected answer text",
  "confidence": 90,
  "explanation": "Concise explanation of the answer.",
  "isAmbiguous": false
}`;
