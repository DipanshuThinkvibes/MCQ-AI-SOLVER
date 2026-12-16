import { GoogleGenAI } from '@google/genai';
import { BaseRealProvider, type GenerationRequest } from './AIProvider.js';

export class GeminiProvider extends BaseRealProvider {
  readonly id = 'gemini' as const;
  readonly label = 'Gemini';
  private client?: GoogleGenAI;

  constructor(apiKey: string | undefined, model: string | undefined) {
    super(apiKey, model, 'GEMINI');
  }

  async generate({ system, user, signal }: GenerationRequest): Promise<string> {
    this.client ??= new GoogleGenAI({ apiKey: this.apiKey });
    const response = await this.client.models.generateContent({
      model: this.model!,
      contents: user,
      config: {
        systemInstruction: system,
        responseMimeType: 'application/json',
        abortSignal: signal,
      },
    });
    return response.text ?? '';
  }
}
