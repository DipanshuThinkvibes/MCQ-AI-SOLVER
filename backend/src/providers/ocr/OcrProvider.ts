export type OcrProviderId = 'mock' | 'google-vision';

/** Interchangeable OCR backend. Add new providers by implementing this interface. */
export interface OcrProvider {
  readonly id: OcrProviderId;
  readonly isMock: boolean;
  isConfigured(): boolean;
  extractText(filePath: string): Promise<string>;
}
