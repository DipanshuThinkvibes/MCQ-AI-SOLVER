import type { OcrInput, OcrProvider, OcrProviderId } from '../providers/ocr/OcrProvider.js';
import { ApiError, describeError, TimeoutError } from '../utils/errors.js';
import { logger, redact } from '../utils/logger.js';
import { withTimeout } from '../utils/timeout.js';
import type { GeminiTextStructurer } from './GeminiTextStructurer.js';
import { parseMcqDocument, type ParsedMcq } from './ocrParser.js';

/** The offline parser is "unsure" when no question has 2+ options or confidence is low. */
function looksUnsure(questions: ParsedMcq[]): boolean {
  return !questions.some((q) => q.options.length >= 2 && q.question.trim() && q.parseConfidence >= 0.7);
}

export interface OcrResult {
  provider: OcrProviderId;
  providerLabel: string;
  mock: boolean;
  rawText: string;
  /** Every MCQ found in the image (at least one entry). */
  questions: ParsedMcq[];
  /** First question, kept for backwards compatibility. */
  parsed: ParsedMcq;
  processingTimeMs: number;
}

export class OcrService {
  constructor(
    private readonly providers: Record<OcrProviderId, OcrProvider>,
    private readonly defaultProvider: OcrProviderId,
    private readonly timeoutMs = 45000,
    private readonly structurer?: GeminiTextStructurer,
  ) {}

  get defaultProviderId(): OcrProviderId {
    return this.defaultProvider;
  }

  get defaultIsMock(): boolean {
    return this.providers[this.defaultProvider].isMock;
  }

  listProviders() {
    return Object.values(this.providers).map((p) => ({
      id: p.id,
      label: p.label,
      configured: p.isConfigured(),
      mock: p.isMock,
      isDefault: p.id === this.defaultProvider,
      hint: p.configurationHint() ?? null,
    }));
  }

  /**
   * Runs the requested OCR provider. There is deliberately NO fallback to mock OCR:
   * a real-provider failure is reported to the client with its reason.
   */
  async extract(
    input: Omit<OcrInput, 'signal'>,
    requested: OcrProviderId | 'default' = 'default',
    requestId?: string,
  ): Promise<OcrResult> {
    const id = requested === 'default' ? this.defaultProvider : requested;
    const provider = this.providers[id];
    if (!provider.isConfigured()) {
      throw new ApiError(
        503,
        'OCR_PROVIDER_NOT_CONFIGURED',
        `OCR provider "${provider.label}" is not configured on the server. ${provider.configurationHint() ?? ''}`.trim(),
      );
    }
    const started = Date.now();
    logger.info('ocr start', { requestId, provider: id, mimeType: input.mimeType });
    let extraction;
    try {
      extraction = await withTimeout((signal) => provider.extract({ ...input, signal }), this.timeoutMs);
    } catch (err) {
      const reason = redact(describeError(err)).slice(0, 300);
      logger.warn('ocr failed', { requestId, provider: id, ms: Date.now() - started, error: reason });
      if (err instanceof TimeoutError) {
        throw new ApiError(504, 'OCR_TIMEOUT', `${provider.label} did not respond within ${Math.round(this.timeoutMs / 1000)} s.`);
      }
      const status = (err as { status?: number }).status;
      throw new ApiError(502, 'OCR_FAILED', `${provider.label} OCR failed: ${reason}`, { providerStatus: status ?? null });
    }

    const rawText = extraction.rawText ?? '';
    let questions = extraction.questions?.length ? extraction.questions : rawText.trim() ? parseMcqDocument(rawText) : [];
    // Unusual layout the offline parser could not untangle: let Gemini structure the text (text only, cheap).
    if (id !== 'gemini-vision' && !provider.isMock && rawText.trim() && looksUnsure(questions) && this.structurer?.isConfigured()) {
      try {
        const better = await withTimeout((signal) => this.structurer!.structure(rawText, signal), 20000);
        if (better.length && !looksUnsure(better)) {
          questions = better;
          logger.info('ocr structured by gemini', { requestId, questions: better.length });
        }
      } catch (err) {
        logger.warn(`ocr gemini structuring failed: ${redact(describeError(err)).slice(0, 200)}`);
      }
    }
    if (!rawText.trim() && questions.length === 0) {
      throw new ApiError(422, 'OCR_NO_TEXT', 'No text was detected in the image. Try a sharper, well-lit photo.');
    }
    if (questions.length === 0) {
      throw new ApiError(422, 'OCR_NO_QUESTION', 'Text was found, but no multiple-choice question could be identified.', {
        rawText: rawText.slice(0, 2000),
      });
    }
    const processingTimeMs = Date.now() - started;
    logger.info('ocr done', { requestId, provider: id, ms: processingTimeMs, questions: questions.length, chars: rawText.length });
    return {
      provider: id,
      providerLabel: provider.label,
      mock: provider.isMock,
      rawText,
      questions,
      parsed: questions[0]!,
      processingTimeMs,
    };
  }
}
