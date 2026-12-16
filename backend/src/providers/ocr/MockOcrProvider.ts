import { stat } from 'node:fs/promises';
import { sleep } from '../../utils/timeout.js';
import { MOCK_SAMPLES } from '../mockData.js';
import type { OcrProvider } from './OcrProvider.js';

/** Returns one of several demo questions (chosen from the image size) after a short delay. */
export class MockOcrProvider implements OcrProvider {
  readonly id = 'mock' as const;
  readonly isMock = true;

  constructor(private readonly delayMs = 900) {}

  isConfigured(): boolean {
    return true;
  }

  async extractText(filePath: string): Promise<string> {
    const { size } = await stat(filePath);
    await sleep(this.delayMs);
    return MOCK_SAMPLES[size % MOCK_SAMPLES.length]!.rawText;
  }
}
