import type { AppSettings } from '../types';
import type { AiProvider } from './types';
import { createGeminiProvider } from './providers/gemini';

const GEMINI_MODELS: Partial<Record<AppSettings['aiProvider'], string>> = {
  'gemini-1-5-pro': 'gemini-1.5-pro',
};

export function getAiProvider(providerId: AppSettings['aiProvider'], apiKey: string): AiProvider | null {
  if (!apiKey) return null;
  const geminiModel = GEMINI_MODELS[providerId];
  if (geminiModel) return createGeminiProvider(apiKey, geminiModel);
  return null;
}

export type { AiProvider, AiGenerateOptions } from './types';
export { AiProviderError } from './types';
