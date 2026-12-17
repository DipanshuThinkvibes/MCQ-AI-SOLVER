import { expectedAnswerCount, isMultiAnswer } from './ocrParser.js';
import { RawAiResponseSchema } from '../schemas/aiResponse.schema.js';
import type { McqQuestion, NormalizedAnswer } from '../types/index.js';

export type NormalizeOutcome =
  | { ok: true; answer: NormalizedAnswer }
  | { ok: false; reason: string };

const normalizeWhitespace = (s: string) => s.replace(/\s+/g, ' ').trim();
const comparable = (s: string) =>
  normalizeWhitespace(s)
    .toLowerCase()
    .replace(/[.,;:!?'"`()[\]]/g, '')
    .trim();

/**
 * Extracts the first JSON object from model output, tolerating markdown
 * code fences and leading/trailing prose.
 */
export function extractJsonObject(text: string): unknown {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced?.[1] ?? trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    // fall through to brace scanning
  }
  const start = candidate.indexOf('{');
  if (start === -1) throw new Error('No JSON object found');
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < candidate.length; i++) {
    const ch = candidate[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return JSON.parse(candidate.slice(start, i + 1));
    }
  }
  throw new Error('Unterminated JSON object');
}

/**
 * Maps a raw selection ("b", "B)", "Option B", "(b)", or the option text)
 * to a valid option label. Returns null when no option matches.
 */
export function resolveOptionLabel(raw: string, q: McqQuestion): string | null {
  const value = normalizeWhitespace(raw);
  if (!value) return null;
  const labels = q.options.map((o) => o.label.toUpperCase());

  const direct = value.toUpperCase();
  if (labels.includes(direct)) return direct;

  const text = comparable(value);

  // "Option B", "(b)", "B)", "B. Some text"
  const letterMatch = value.match(/^(?:option|choice|answer)?\s*[([]?\s*([A-Za-z0-9]{1,2})\s*[)\].:-]?(?=\s|$)/i);
  if (letterMatch?.[1]) {
    const letter = letterMatch[1].toUpperCase();
    const opt = q.options.find((o) => o.label.toUpperCase() === letter);
    if (opt) {
      const rest = comparable(value.slice(letterMatch[0].length));
      if (!rest || comparable(opt.text) === rest || comparable(opt.text).startsWith(rest)) return letter;
    }
  }

  const byText = q.options.find((o) => comparable(o.text) === text);
  if (byText) return byText.label.toUpperCase();

  return null;
}

/** Validates, coerces and normalizes a parsed AI response against the question. */
export function normalizeAiResponse(parsed: unknown, q: McqQuestion): NormalizeOutcome {
  const result = RawAiResponseSchema.safeParse(parsed);
  if (!result.success) {
    const first = result.error.issues[0];
    return { ok: false, reason: `schema validation failed at "${first?.path.join('.') ?? '?'}": ${first?.message ?? 'invalid'}` };
  }
  const raw = result.data;

  const selections = raw.selectedOptions.map((s) => s.trim()).filter((s) => s.length > 0);
  const resolved: string[] = [];
  const invalid: string[] = [];
  for (const s of selections) {
    const label = resolveOptionLabel(s, q);
    if (label) {
      if (!resolved.includes(label)) resolved.push(label);
    } else invalid.push(s);
  }
  if (invalid.length > 0) {
    return { ok: false, reason: `selected option(s) not present in the question: ${invalid.join(', ')}` };
  }
  const wanted = expectedAnswerCount(q);
  if (wanted && resolved.length > 0 && resolved.length !== wanted) {
    return { ok: false, reason: `the question asks for exactly ${wanted} options but ${resolved.length} were selected` };
  }
  if (!isMultiAnswer(q) && !wanted && resolved.length > 1) {
    return { ok: false, reason: 'multiple options selected for a single-answer question' };
  }

  const order = q.options.map((o) => o.label.toUpperCase());
  resolved.sort((a, b) => order.indexOf(a) - order.indexOf(b));

  const answerText =
    resolved.length > 0
      ? resolved.map((l) => q.options.find((o) => o.label.toUpperCase() === l)?.text ?? '').join('; ')
      : normalizeWhitespace(raw.answerText);

  const confidence = Math.round(Math.min(100, Math.max(0, raw.confidence <= 1 && raw.confidence > 0 ? raw.confidence * 100 : raw.confidence)));

  return {
    ok: true,
    answer: {
      selectedOptions: resolved,
      answerText,
      confidence,
      explanation: normalizeWhitespace(raw.explanation).slice(0, 2000),
      isAmbiguous: raw.isAmbiguous || resolved.length === 0,
    },
  };
}

/** Parses raw model text and normalizes it. */
export function parseAndNormalize(text: string, q: McqQuestion): NormalizeOutcome {
  let parsed: unknown;
  try {
    parsed = extractJsonObject(text);
  } catch (e) {
    return { ok: false, reason: `invalid JSON: ${(e as Error).message}` };
  }
  return normalizeAiResponse(parsed, q);
}
