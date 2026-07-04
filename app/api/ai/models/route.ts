import { NextResponse } from 'next/server';

export const runtime = 'nodejs';

interface GeminiModel {
  name: string;
  supportedGenerationMethods?: string[];
}

export async function POST(request: Request) {
  let body: { apiKey?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Request body must be valid JSON.' }, { status: 400 });
  }

  const apiKey = body.apiKey || process.env.GEMINI_API_KEY || '';
  if (!apiKey) {
    return NextResponse.json({ error: 'No API key provided.' }, { status: 400 });
  }

  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`);
  if (!response.ok) {
    const text = await response.text().catch(() => '');
    return NextResponse.json({ error: `ListModels failed with HTTP ${response.status}: ${text.slice(0, 300)}` }, { status: 502 });
  }

  const data = (await response.json()) as { models?: GeminiModel[] };
  const supportsGenerateContent = (data.models ?? [])
    .filter((model) => model.supportedGenerationMethods?.includes('generateContent'))
    .map((model) => model.name.replace(/^models\//, ''));

  return NextResponse.json({ models: supportsGenerateContent });
}
