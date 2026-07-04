export interface AiGenerateOptions {
  timeoutMs?: number;
  maxRetries?: number;
  temperature?: number;
  maxOutputTokens?: number;
}

export interface AiProvider {
  id: string;
  generateText(prompt: string, options?: AiGenerateOptions): Promise<string>;
}

export class AiProviderError extends Error {
  constructor(message: string, public readonly cause?: unknown) {
    super(message);
    this.name = 'AiProviderError';
  }
}
