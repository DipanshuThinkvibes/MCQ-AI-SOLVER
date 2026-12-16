import { OpenAICompatibleProvider } from './OpenAICompatibleProvider.js';

export class OpenAIProvider extends OpenAICompatibleProvider {
  readonly id = 'openai' as const;
  readonly label = 'OpenAI';
  protected readonly baseURL = undefined;

  constructor(apiKey: string | undefined, model: string | undefined) {
    super(apiKey, model, 'OPENAI');
  }
}
