import { NextRequest, NextResponse } from 'next/server';

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      name?: string;
      email?: string;
      phone?: string;
      subject?: string;
      message?: string;
    };

    const name = (body.name || '').trim();
    const email = (body.email || '').trim();
    const phone = (body.phone || '').trim();
    const subject = (body.subject || '').trim();
    const message = (body.message || '').trim();

    if (name.length < 2 || name.length > 120) {
      return NextResponse.json({ error: 'Name must be between 2 and 120 characters.' }, { status: 400 });
    }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 254) {
      return NextResponse.json({ error: 'Please provide a valid email address.' }, { status: 400 });
    }
    if (subject.length < 2 || subject.length > 160) {
      return NextResponse.json({ error: 'Please enter a short subject.' }, { status: 400 });
    }
    if (message.length < 10 || message.length > 2000) {
      return NextResponse.json(
        { error: 'Message must be between 10 and 2000 characters.' },
        { status: 400 }
      );
    }

    return NextResponse.json({
      ok: true,
      sanitized: {
        name,
        email,
        phone: phone.slice(0, 30),
        subject,
        message,
      },
    });
  } catch {
    return NextResponse.json({ error: 'Unable to validate contact form payload.' }, { status: 400 });
  }
}
