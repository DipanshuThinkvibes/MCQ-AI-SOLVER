import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import type { ParsedMcq } from '../../services/ocrParser.js';
import type { OcrExtraction, OcrInput, OcrProvider } from './OcrProvider.js';

const ServiceResponseSchema = z.object({
  rawText: z.string().default(''),
  questions: z
    .array(
      z.object({
        question: z.string().default(''),
        options: z.array(z.object({ label: z.string(), text: z.string() })).default([]),
        multipleAnswer: z.boolean().default(false),
        parseConfidence: z.number().default(1),
        warnings: z.array(z.string()).default([]),
      }),
    )
    .default([]),
});

const EXT: Record<string, string> = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/heic': '.heic' };

/**
 * Free, offline OCR via the local Python service in /ocr-service (RapidOCR / PaddleOCR models).
 * No API key. Start it with: .\.venv\Scripts\python app.py  (listens on http://127.0.0.1:8000)
 */
export class PythonOcrProvider implements OcrProvider {
  readonly id = 'python' as const;
  readonly label = 'Python OCR (free, offline)';
  readonly isMock = false;
  private readonly baseUrl: string;

  constructor(
    baseUrl: string | undefined,
    /** Shared secret for a deployed OCR service (matches its OCR_ACCESS_TOKEN). */
    private readonly token?: string,
  ) {
    this.baseUrl = (baseUrl || 'http://127.0.0.1:8000').replace(/\/+$/, '');
  }

  isConfigured(): boolean {
    return true;
  }

  configurationHint(): undefined {
    return undefined;
  }

  async extract({ filePath, mimeType, signal }: OcrInput): Promise<OcrExtraction> {
    const bytes = await readFile(filePath);
    const form = new FormData();
    form.append('image', new Blob([bytes], { type: mimeType }), `upload${EXT[mimeType] ?? '.jpg'}`);

    let res: Response;
    try {
      res = await fetch(`${this.baseUrl}/ocr`, {
        method: 'POST',
        body: form,
        headers: this.token ? { 'X-OCR-Token': this.token } : undefined,
        signal,
      });
    } catch (err) {
      if (signal.aborted) throw err;
      const cause = (err as { cause?: { code?: string } }).cause?.code;
      throw new Error(
        `Python OCR service is not reachable at ${this.baseUrl}${cause ? ` (${cause})` : ''}. ` +
          'Start it in a separate window: cd ocr-service; .\\.venv\\Scripts\\python app.py',
        { cause: err },
      );
    }
    const body = (await res.json().catch(() => null)) as unknown;
    if (!res.ok) {
      const message = (body as { error?: { message?: string } } | null)?.error?.message ?? `HTTP ${res.status}`;
      throw Object.assign(new Error(message), { status: res.status });
    }
    const data = ServiceResponseSchema.parse(body);
    const questions: ParsedMcq[] = data.questions.map((q) => ({
      question: q.question,
      options: q.options,
      multipleAnswer: q.multipleAnswer,
      parseConfidence: q.parseConfidence,
      warnings: q.warnings,
    }));
    return { rawText: data.rawText, questions };
  }
}
