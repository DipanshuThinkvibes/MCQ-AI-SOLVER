import type { ProviderId } from '@/types';

export const PROVIDER_META: Record<ProviderId, { label: string; color: string; icon: string }> = {
  openai: { label: 'OpenAI', color: '#10A37F', icon: 'flash' },
  gemini: { label: 'Gemini', color: '#4285F4', icon: 'diamond' },
  claude: { label: 'Claude', color: '#D97757', icon: 'leaf' },
  deepseek: { label: 'DeepSeek', color: '#4D6BFE', icon: 'water' },
};

export const DEFAULT_WEIGHTS: Record<ProviderId, number> = { openai: 1, gemini: 1, claude: 1, deepseek: 1 };
export const DEFAULT_TIMEOUT_MS = 60000;
