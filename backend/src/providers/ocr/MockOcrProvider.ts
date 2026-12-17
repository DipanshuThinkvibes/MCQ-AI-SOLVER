import { stat } from 'node:fs/promises';
import { sleep } from '../../utils/timeout.js';
import { MOCK_SAMPLES } from '../mockData.js';
import type { OcrExtraction, OcrInput, OcrProvider } from './OcrProvider.js';

/**
 * Returns one of several demo questions (chosen from the image size) after a short delay.
 * It never reads the image content. Only used when OCR_PROVIDER=mock or the app picks "Mock".
 */
export class MockOcrProvider implements OcrProvider {
  readonly id = 'mock' as const;
  readonly label = 'Mock OCR (demo)';
  readonly isMock = true;

  constructor(private readonly delayMs = 900) {}

  isConfigured(): boolean {
    return true;
  }

  configurationHint(): undefined {
    return undefined;
  }

  async extract({ filePath, signal }: OcrInput): Promise<OcrExtraction> {
    const { size } = await stat(filePath);
    await sleep(this.delayMs, signal);
    return { rawText: MOCK_SAMPLES[size % MOCK_SAMPLES.length]!.rawText };
  }
}
