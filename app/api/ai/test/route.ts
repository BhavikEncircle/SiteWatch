import { NextResponse } from 'next/server';
import { getAiProvider, AiProviderError } from '@/lib/ai';
import type { AppSettings } from '@/lib/types';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  let body: { prompt?: string; apiKey?: string; providerId?: AppSettings['aiProvider'] };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Request body must be valid JSON.' }, { status: 400 });
  }

  const apiKey = body.apiKey || process.env.GEMINI_API_KEY || '';
  const prompt = body.prompt || 'Reply with exactly: SiteWatch AI provider works.';
  const providerId = body.providerId || 'gemini-1-5-pro';

  const provider = getAiProvider(providerId, apiKey);
  if (!provider) {
    const reason = apiKey ? `"${providerId}" is not wired up yet — only Gemini is supported so far.` : 'No API key provided.';
    return NextResponse.json({ error: reason }, { status: 400 });
  }

  try {
    const text = await provider.generateText(prompt);
    return NextResponse.json({ provider: provider.id, text });
  } catch (error) {
    const message = error instanceof AiProviderError ? error.message : 'AI request failed.';
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
