import { GoogleGenAI, ThinkingLevel, type GenerateContentConfig } from '@google/genai';
import { extractJsonObject } from '../../services/responseNormalizer.js';
import { logger } from '../../utils/logger.js';
import { BaseRealProvider, type GenerationRequest } from './AIProvider.js';

/** The JSON answer is ~60-120 tokens; 600 leaves room so it is never cut off mid-way. */
const MAX_OUTPUT_TOKENS = 600;
/** Waits between attempts on the same model (free tier often answers 429/503 for a moment). */
const BACKOFF_MS = [1000, 3000];

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(new Error('aborted'));
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => (clearTimeout(t), reject(new Error('aborted'))), { once: true });
  });

/** Errors worth trying again: rate limit, overload, server hiccups, empty or broken output. */
function isRetryable(e: unknown): boolean {
  const status = (e as { status?: number }).status;
  if (status && [408, 429, 500, 502, 503, 504].includes(status)) return true;
  return /RESOURCE_EXHAUSTED|UNAVAILABLE|overloaded|rate limit|quota|empty answer|not valid JSON|MAX_TOKENS|fetch failed|ECONNRESET|timed? ?out/i.test(
    String((e as Error).message),
  );
}

export class GeminiProvider extends BaseRealProvider {
  readonly id = 'gemini' as const;
  readonly label = 'Gemini';
  private client?: GoogleGenAI;
  /** Models that rejected our thinking setting, so later calls skip it. */
  private noThinking = new Set<string>();

  constructor(
    apiKey: string | undefined,
    model: string | undefined,
    private readonly fallbackModel?: string,
  ) {
    super(apiKey, model, 'GEMINI');
  }

  /**
   * Newer Gemini models "think" first, and thinking tokens count against maxOutputTokens, which can
   * leave an EMPTY answer. Gemini 2.x: thinkingBudget 0 turns it off. Others: lowest thinking level.
   */
  private thinkingConfig(model: string): GenerateContentConfig['thinkingConfig'] {
    if (this.noThinking.has(model)) return undefined;
    return /gemini-2\./.test(model) ? { thinkingBudget: 0 } : { thinkingLevel: ThinkingLevel.MINIMAL };
  }

  private async once(model: string, system: string, user: string, signal?: AbortSignal, careful = false): Promise<string> {
    this.client ??= new GoogleGenAI({ apiKey: this.apiKey, apiVersion: process.env.GEMINI_API_VERSION?.trim() || 'v1beta' });
    const call = (thinkingConfig: GenerateContentConfig['thinkingConfig']) =>
      this.client!.models.generateContent({
        model,
        contents: user,
        config: {
          systemInstruction: system,
          responseMimeType: 'application/json',
          // The check step thinks a little, and thinking tokens count against this limit.
          maxOutputTokens: careful ? 2048 : MAX_OUTPUT_TOKENS,
          temperature: 0,
          ...(thinkingConfig ? { thinkingConfig } : {}),
          abortSignal: signal,
        },
      });

    let response;
    const thinking = careful && !this.noThinking.has(model)
      ? (/gemini-2\./.test(model) ? { thinkingBudget: 1024 } : { thinkingLevel: ThinkingLevel.LOW })
      : this.thinkingConfig(model);
    try {
      response = await call(thinking);
    } catch (e) {
      // Some models reject a thinking setting they do not support: retry once without it.
      if (thinking && /think/i.test(String((e as Error).message))) {
        this.noThinking.add(model);
        response = await call(undefined);
      } else {
        throw e;
      }
    }

    const text = response.text ?? '';
    if (!text.trim()) {
      const finish = response.candidates?.[0]?.finishReason ?? 'unknown';
      const blocked = response.promptFeedback?.blockReason;
      throw new Error(blocked ? `Gemini blocked the request (${blocked}).` : `Gemini returned an empty answer (finish reason ${finish}).`);
    }
    try {
      extractJsonObject(text);
    } catch {
      throw new Error(`Gemini reply was not valid JSON (finish reason ${response.candidates?.[0]?.finishReason ?? 'unknown'}).`);
    }
    return text;
  }

  /**
   * Second look at the first answer: the model checks every option against the question with a bit
   * more thinking, and keeps or corrects the answer. Short output, so token use stays low.
   * Turn off with GEMINI_DOUBLE_CHECK=false.
   */
  async generate(req: GenerationRequest): Promise<string> {
    const first = await this.generateWithRetry(req);
    if (req.context.mode !== 'solve' || /^(false|0|no)$/i.test(process.env.GEMINI_DOUBLE_CHECK?.trim() ?? '')) return first;
    const checkPrompt = [
      req.user,
      '',
      `A first attempt answered: ${first.trim().slice(0, 600)}`,
      'Check that answer: test every option against the question one by one (silently), then give the FINAL answer in the same JSON format.',
      'Keep the first answer if it is right; change it only if it is wrong. Keep "explanation" to one sentence.',
    ].join('\n');
    try {
      return await this.generateWithRetry({ ...req, user: checkPrompt }, true);
    } catch (e) {
      logger.warn(`Gemini double-check failed, using first answer: ${String((e as Error).message).slice(0, 150)}`);
      return first;
    }
  }

  /** Tries the main model (with short waits on temporary errors), then the fallback model. */
  private async generateWithRetry({ system, user, signal }: GenerationRequest, careful = false): Promise<string> {
    const models = [this.model!, ...(this.fallbackModel && this.fallbackModel !== this.model ? [this.fallbackModel] : [])];
    let lastError: unknown;
    for (const model of models) {
      for (let attempt = 0; attempt <= BACKOFF_MS.length; attempt++) {
        try {
          return await this.once(model, system, user, signal, careful);
        } catch (e) {
          lastError = e;
          if (signal?.aborted) throw e;
          const retry = isRetryable(e) && attempt < BACKOFF_MS.length;
          logger.warn(
            `Gemini ${model} attempt ${attempt + 1} failed: ${String((e as Error).message).slice(0, 200)}` +
              (retry ? ` - retrying in ${BACKOFF_MS[attempt]} ms` : ''),
          );
          if (!retry) break;
          await sleep(BACKOFF_MS[attempt]!, signal);
        }
      }
    }
    throw lastError instanceof Error ? lastError : new Error(String(lastError));
  }
}
