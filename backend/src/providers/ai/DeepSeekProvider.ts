import { OpenAICompatibleProvider } from './OpenAICompatibleProvider.js';

/** DeepSeek exposes an OpenAI-compatible REST API (https://api-docs.deepseek.com). */
export class DeepSeekProvider extends OpenAICompatibleProvider {
  readonly id = 'deepseek' as const;
  readonly label = 'DeepSeek';

  constructor(
    apiKey: string | undefined,
    model: string | undefined,
    protected readonly baseURL: string,
  ) {
    super(apiKey, model, 'DEEPSEEK');
  }
}
