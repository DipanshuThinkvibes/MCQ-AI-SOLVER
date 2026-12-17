import type { ParsedMcq } from '../../services/ocrParser.js';

export type OcrProviderId = 'mock' | 'google-vision' | 'gemini-vision' | 'python';
export const OCR_PROVIDER_IDS: OcrProviderId[] = ['mock', 'google-vision', 'gemini-vision', 'python'];

export interface OcrExtraction {
  /** Full transcription of the visible text. */
  rawText: string;
  /** Structured questions when the provider can produce them; otherwise rawText is parsed. */
  questions?: ParsedMcq[];
}

export interface OcrInput {
  filePath: string;
  /** Mime type detected from the file signature, e.g. image/jpeg. */
  mimeType: string;
  signal: AbortSignal;
}

/** Interchangeable OCR backend. Add new providers by implementing this interface. */
export interface OcrProvider {
  readonly id: OcrProviderId;
  readonly isMock: boolean;
  readonly label: string;
  isConfigured(): boolean;
  configurationHint(): string | undefined;
  extract(input: OcrInput): Promise<OcrExtraction>;
}
