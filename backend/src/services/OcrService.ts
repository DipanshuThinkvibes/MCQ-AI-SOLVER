import type { OcrProvider, OcrProviderId } from '../providers/ocr/OcrProvider.js';
import { ApiError, describeError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';
import { parseMcqText, type ParsedMcq } from './ocrParser.js';

export interface OcrResult {
  provider: OcrProviderId;
  mock: boolean;
  rawText: string;
  parsed: ParsedMcq;
  processingTimeMs: number;
}

export class OcrService {
  constructor(
    private readonly providers: Record<OcrProviderId, OcrProvider>,
    private readonly defaultProvider: OcrProviderId,
  ) {}

  get defaultProviderId(): OcrProviderId {
    return this.defaultProvider;
  }

  listProviders() {
    return Object.values(this.providers).map((p) => ({
      id: p.id,
      configured: p.isConfigured(),
      mock: p.isMock,
      isDefault: p.id === this.defaultProvider,
    }));
  }

  async extract(filePath: string, requested: OcrProviderId | 'default' = 'default'): Promise<OcrResult> {
    const id = requested === 'default' ? this.defaultProvider : requested;
    const provider = this.providers[id];
    if (!provider.isConfigured()) {
      throw new ApiError(503, 'OCR_PROVIDER_NOT_CONFIGURED', `OCR provider "${id}" is not configured on the server.`);
    }
    const started = Date.now();
    let rawText: string;
    try {
      rawText = await provider.extractText(filePath);
    } catch (err) {
      logger.warn('ocr failed', { provider: id, error: describeError(err) });
      throw new ApiError(502, 'OCR_FAILED', 'Text extraction failed. Try again with a clearer image.');
    }
    if (!rawText.trim()) {
      throw new ApiError(422, 'OCR_NO_TEXT', 'No text was detected in the image.');
    }
    return {
      provider: id,
      mock: provider.isMock,
      rawText,
      parsed: parseMcqText(rawText),
      processingTimeMs: Date.now() - started,
    };
  }
}
