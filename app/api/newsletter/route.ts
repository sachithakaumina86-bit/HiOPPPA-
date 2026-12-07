import { NextRequest, NextResponse } from 'next/server';
import { isValidEmail, sanitizeSingleLine } from '@/lib/security';

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { email?: string; source?: string };
    const email = sanitizeSingleLine(body.email, 254).toLowerCase();
    const source = sanitizeSingleLine(body.source || 'storefront', 60) || 'storefront';

    if (!isValidEmail(email)) {
      return NextResponse.json(
        { error: 'Please enter a valid email address.' },
        { status: 400 }
      );
    }

    return NextResponse.json({
      ok: true,
      email,
      source,
    });
  } catch {
    return NextResponse.json(
      { error: 'Could not validate newsletter subscription.' },
      { status: 400 }
    );
  }
}
