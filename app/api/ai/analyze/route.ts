import { NextRequest, NextResponse } from 'next/server';
import { getGeminiClient } from '@/lib/gemini';
import { PRODUCTS } from '@/lib/catalog';

const ALLOWED_MODELS = new Set(['gemini-4-neon', 'gemini-4-hydrogen']);

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      imageBase64?: string;
      mimeType?: string;
      prompt?: string;
      model?: string;
    };

    const imageBase64 = body.imageBase64 || '';
    const mimeType = body.mimeType || 'image/jpeg';
    const userPrompt = (body.prompt || '').trim();
    const requestedModel = body.model && ALLOWED_MODELS.has(body.model)
      ? body.model
      : 'gemini-4-neon';

    if (!imageBase64) {
      return NextResponse.json(
        { error: 'Please upload a photo before running analysis.' },
        { status: 400 }
      );
    }

    const catalogSummary = PRODUCTS.map(
      (p) => `${p.id}: ${p.name} (${p.brand}, ${p.mainCategoryLabel}) - ${p.shortDescription}`
    ).join('\n');

    const ai = getGeminiClient();
    const response = await ai.models.generateContent({
      model: requestedModel,
      contents: [
        {
          inlineData: {
            mimeType,
            data: imageBase64,
          },
        },
        {
          text: `You are a Korean beauty & consumer lifestyle specialist for HI OPPA (Sri Lanka).
Analyze the uploaded image carefully.
If it shows skincare, cosmetics, food packaging, or skin concerns:
1. Summarize key visual observations clearly and concisely (max 4 bullet points).
2. Recommend up to 3 relevant products ONLY from the HI OPPA catalog below using their exact IDs.
3. Add a brief humidity-friendly tip for Sri Lanka.
Do NOT make medical diagnoses or guarantee clinical cures.

User Question / Focus: ${userPrompt || 'Analyze this product or skincare photo and suggest matching HI OPPA Korean items.'}

Available HI OPPA Catalog:
${catalogSummary}`,
        },
      ],
    });

    const text = response.text || '';
    const matchedIds = PRODUCTS.filter((p) => text.includes(p.id)).map((p) => p.id);

    return NextResponse.json({
      ok: true,
      modelUsed: requestedModel,
      analysis: text,
      recommendedProductIds: matchedIds,
    });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error);
    const needsPaidKey =
      msg.includes('403') ||
      msg.includes('PERMISSION_DENIED') ||
      msg.includes('429') ||
      msg.includes('RESOURCE_EXHAUSTED') ||
      msg.includes('billing') ||
      msg.includes('not found');

    if (needsPaidKey) {
      return NextResponse.json(
        {
          error:
            'The selected Gemini model requires a paid or billing-enabled GEMINI_API_KEY in Settings > Secrets (or select Standard Tier gemini-4-hydrogen if available).',
          details: msg,
        },
        { status: 402 }
      );
    }

    return NextResponse.json(
      { error: 'Photo analysis could not be completed.', details: msg },
      { status: 500 }
    );
  }
}
