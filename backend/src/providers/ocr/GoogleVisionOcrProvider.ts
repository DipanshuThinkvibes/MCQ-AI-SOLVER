import { ImageAnnotatorClient } from '@google-cloud/vision';
import type { OcrProvider } from './OcrProvider.js';

/**
 * Google Cloud Vision document text detection.
 * Authenticates with the service-account file in GOOGLE_APPLICATION_CREDENTIALS.
 */
export class GoogleVisionOcrProvider implements OcrProvider {
  readonly id = 'google-vision' as const;
  readonly isMock = false;
  private client?: ImageAnnotatorClient;

  constructor(private readonly credentialsPath: string | undefined) {}

  isConfigured(): boolean {
    return !!this.credentialsPath;
  }

  async extractText(filePath: string): Promise<string> {
    this.client ??= new ImageAnnotatorClient({ keyFilename: this.credentialsPath });
    const [result] = await this.client.documentTextDetection(filePath);
    if (result.error?.message) throw new Error(`Vision API error: ${result.error.message}`);
    return result.fullTextAnnotation?.text ?? result.textAnnotations?.[0]?.description ?? '';
  }
}
