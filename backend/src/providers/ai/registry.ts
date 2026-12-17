import type { AppConfig } from '../../config/env.js';
import type { ProviderId } from '../../types/index.js';
import type { AIProvider } from './AIProvider.js';
import { ClaudeProvider } from './ClaudeProvider.js';
import { DeepSeekProvider } from './DeepSeekProvider.js';
import { GeminiProvider } from './GeminiProvider.js';
import { MockAIProvider } from './MockAIProvider.js';
import { OpenAIProvider } from './OpenAIProvider.js';

export type ProviderMap = Record<ProviderId, AIProvider>;

export function createAiProviders(config: AppConfig, opts: { mockDelayScale?: number } = {}): ProviderMap {
  if (config.MOCK_AI_ENABLED) {
    const scale = opts.mockDelayScale ?? 1;
    return {
      openai: new MockAIProvider('openai', scale),
      gemini: new MockAIProvider('gemini', scale),
      claude: new MockAIProvider('claude', scale),
      deepseek: new MockAIProvider('deepseek', scale),
    };
  }
  return {
    openai: new OpenAIProvider(config.OPENAI_API_KEY, config.OPENAI_MODEL),
    gemini: new GeminiProvider(config.GEMINI_API_KEY, config.GEMINI_MODEL, config.GEMINI_FALLBACK_MODEL),
    claude: new ClaudeProvider(config.ANTHROPIC_API_KEY, config.ANTHROPIC_MODEL),
    deepseek: new DeepSeekProvider(config.DEEPSEEK_API_KEY, config.DEEPSEEK_MODEL, config.DEEPSEEK_BASE_URL),
  };
}
