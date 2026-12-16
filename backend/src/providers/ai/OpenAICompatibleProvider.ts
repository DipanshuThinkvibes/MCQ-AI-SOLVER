import OpenAI from 'openai';
import { BaseRealProvider, type GenerationRequest } from './AIProvider.js';

/** Shared adapter for providers that expose the OpenAI Chat Completions API. */
export abstract class OpenAICompatibleProvider extends BaseRealProvider {
  private client?: OpenAI;
  protected abstract readonly baseURL: string | undefined;

  private getClient(): OpenAI {
    if (!this.client) {
      // Retries are disabled: the analysis service owns timeouts and repair attempts.
      this.client = new OpenAI({ apiKey: this.apiKey, baseURL: this.baseURL, maxRetries: 0 });
    }
    return this.client;
  }

  async generate({ system, user, signal }: GenerationRequest): Promise<string> {
    const completion = await this.getClient().chat.completions.create(
      {
        model: this.model!,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        response_format: { type: 'json_object' },
      },
      { signal },
    );
    return completion.choices[0]?.message?.content ?? '';
  }
}
