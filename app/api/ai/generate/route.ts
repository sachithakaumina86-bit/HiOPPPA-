import { NextRequest, NextResponse } from 'next/server';
import { getGeminiClient } from '@/lib/gemini';

const ALLOWED_RATIOS = new Set(['1:1', '2:3', '3:2', '3:4', '4:3', '9:16', '16:9', '21:9']);
const ALLOWED_IMAGE_MODELS = new Set(['gemini-nano-banana-2.1', 'gemini-3-pro-image']);

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      prompt?: string;
      aspectRatio?: string;
      model?: string;
    };

    const prompt = (body.prompt || '').trim();
    const aspectRatio = body.aspectRatio && ALLOWED_RATIOS.has(body.aspectRatio)
      ? body.aspectRatio
      : '1:1';
    const model = body.model && ALLOWED_IMAGE_MODELS.has(body.model)
      ? body.model
      : 'gemini-nano-banana-2.1';

    if (prompt.length < 4 || prompt.length > 800) {
      return NextResponse.json(
        { error: 'Please provide a descriptive prompt between 4 and 800 characters.' },
        { status: 400 }
      );
    }

    const ai = getGeminiClient();
    const response = await ai.models.generateContent({
      model,
      contents: [
        {
          text: `${prompt}. Aesthetic: clean botanical Korean editorial studio lighting, crisp green/ivory accents, commercial beauty & lifestyle flatlay photography, no overlaid text.`,
        },
      ],
      config: {
        imageConfig: {
          aspectRatio,
        },
      },
    });

    const parts = response.candidates?.[0]?.content?.parts || [];
    for (const part of parts) {
      if (part.inlineData?.data) {
        const mimeType = part.inlineData.mimeType || 'image/png';
        return NextResponse.json({
          ok: true,
          modelUsed: model,
          aspectRatio,
          imageDataUrl: `data:${mimeType};base64,${part.inlineData.data}`,
        });
      }
    }

    return NextResponse.json(
      { error: 'The model responded without image bytes. Please refine your prompt and try again.' },
      { status: 502 }
    );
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
            'Image generation with this model requires a billing-enabled GEMINI_API_KEY configured in Settings > Secrets.',
          details: msg,
        },
        { status: 402 }
      );
    }

    return NextResponse.json(
      { error: 'Unable to generate image at this moment.', details: msg },
      { status: 500 }
    );
  }
}
