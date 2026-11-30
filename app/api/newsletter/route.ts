import { NextRequest, NextResponse } from 'next/server';

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { email?: string; source?: string };
    const email = (body.email || '').trim().toLowerCase();

    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 254) {
      return NextResponse.json(
        { error: 'Please enter a valid email address.' },
        { status: 400 }
      );
    }

    return NextResponse.json({
      ok: true,
      email,
      source: (body.source || 'storefront').slice(0, 60),
    });
  } catch {
    return NextResponse.json(
      { error: 'Could not validate newsletter subscription.' },
      { status: 400 }
    );
  }
}
