import Anthropic from '@anthropic-ai/sdk';
import { BaseRealProvider, type GenerationRequest } from './AIProvider.js';

export class ClaudeProvider extends BaseRealProvider {
  readonly id = 'claude' as const;
  readonly label = 'Claude';
  private client?: Anthropic;

  constructor(apiKey: string | undefined, model: string | undefined) {
    super(apiKey, model, 'ANTHROPIC');
  }

  async generate({ system, user, signal }: GenerationRequest): Promise<string> {
    this.client ??= new Anthropic({ apiKey: this.apiKey, maxRetries: 0 });
    const message = await this.client.messages.create(
      {
        model: this.model!,
        max_tokens: 1024,
        system,
        messages: [{ role: 'user', content: user }],
      },
      { signal },
    );
    return message.content
      .map((block) => (block.type === 'text' ? block.text : ''))
      .join('')
      .trim();
  }
}
