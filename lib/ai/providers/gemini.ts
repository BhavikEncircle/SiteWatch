import type { AiGenerateOptions, AiProvider } from '../types';
import { AiProviderError } from '../types';

const DEFAULT_MODEL = 'gemini-1.5-pro';
const DEFAULT_TIMEOUT_MS = 15_000;
const DEFAULT_MAX_RETRIES = 2;

interface GeminiResponse {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string }> };
  }>;
}

interface GeminiModel {
  name: string;
  supportedGenerationMethods?: string[];
}

// Google renames/retires Gemini model ids over time, and free-tier keys often
// can't use "pro" models at all (near-zero quota) even though ListModels
// lists them as supported. So auto-detection: (1) always prefers cheaper
// "flash" models first since those have real free-tier quota, and (2) if a
// picked model 404s or 429s, blacklists it for this key and re-resolves to
// the next-best candidate instead of failing outright.
const resolvedModelCache = new Map<string, string>();
const blacklistedModels = new Map<string, Set<string>>();

async function listGenerateContentModels(apiKey: string): Promise<string[]> {
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`);
  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new AiProviderError(`Listing Gemini models failed with HTTP ${response.status}: ${body.slice(0, 300)}`);
  }
  const data = (await response.json()) as { models?: GeminiModel[] };
  return (data.models ?? [])
    .filter((model) => model.supportedGenerationMethods?.includes('generateContent'))
    .map((model) => model.name.replace(/^models\//, ''));
}

function pickBestModel(models: string[], exclude: Set<string>): string | null {
  const candidates = models.filter((id) => !exclude.has(id) && !/vision|embedding|aqa|tuning|image|tts/i.test(id));
  if (!candidates.length) return null;

  // Flash tiers ranked ahead of pro tiers: pro models routinely quota-429 on
  // free-tier keys, flash models are the ones actually usable for free.
  const rank = (id: string): number => {
    if (/^gemini-2\.\d+-flash/.test(id)) return 0;
    if (/^gemini-1\.5-flash/.test(id)) return 1;
    if (/^gemini-2\.\d+-pro/.test(id)) return 2;
    if (/^gemini-1\.5-pro/.test(id)) return 3;
    if (/^gemini-/.test(id)) return 4;
    return 5;
  };
  return [...candidates].sort((a, b) => rank(a) - rank(b))[0];
}

async function resolveModel(apiKey: string): Promise<string> {
  const cached = resolvedModelCache.get(apiKey);
  if (cached) return cached;

  const exclude = blacklistedModels.get(apiKey) ?? new Set<string>();
  const available = await listGenerateContentModels(apiKey);
  const resolved = pickBestModel(available, exclude);
  if (!resolved) {
    throw new AiProviderError('No usable Gemini models are available for this API key (all known models are unavailable or over quota).');
  }
  resolvedModelCache.set(apiKey, resolved);
  return resolved;
}

function blacklistModel(apiKey: string, model: string) {
  resolvedModelCache.delete(apiKey);
  const set = blacklistedModels.get(apiKey) ?? new Set<string>();
  set.add(model);
  blacklistedModels.set(apiKey, set);
}

export function createGeminiProvider(apiKey: string, model: string = DEFAULT_MODEL): AiProvider {
  void model; // model selection is fully automatic now; kept for API compatibility
  return {
    id: 'gemini',
    async generateText(prompt: string, options: AiGenerateOptions = {}): Promise<string> {
      const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
      const maxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES;
      let lastError: unknown;

      for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
        let resolvedModel: string | undefined;
        try {
          resolvedModel = await resolveModel(apiKey);
          const response = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${resolvedModel}:generateContent?key=${apiKey}`,
            {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({
                contents: [{ role: 'user', parts: [{ text: prompt }] }],
                generationConfig: {
                  temperature: options.temperature ?? 0.4,
                  maxOutputTokens: options.maxOutputTokens ?? 1024,
                },
              }),
              signal: AbortSignal.timeout(timeoutMs),
            },
          );

          if (!response.ok) {
            const body = await response.text().catch(() => '');
            if (response.status === 404 || response.status === 429) blacklistModel(apiKey, resolvedModel);
            throw new AiProviderError(`Gemini request failed with HTTP ${response.status}: ${body.slice(0, 300)}`);
          }

          const data = (await response.json()) as GeminiResponse;
          const text = data.candidates?.[0]?.content?.parts?.map((part) => part.text ?? '').join('') ?? '';
          if (!text) throw new AiProviderError('Gemini returned an empty response.');
          return text;
        } catch (error) {
          lastError = error;
          if (attempt === maxRetries) break;
        }
      }

      throw new AiProviderError(
        lastError instanceof Error ? lastError.message : 'Gemini request failed.',
        lastError,
      );
    },
  };
}
