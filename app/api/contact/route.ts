import { NextRequest, NextResponse } from 'next/server';
import {
  isValidEmail,
  isValidPhone,
  sanitizePhone,
  sanitizePlainText,
  sanitizeSingleLine,
} from '@/lib/security';

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      name?: string;
      email?: string;
      phone?: string;
      subject?: string;
      message?: string;
    };

    const name = sanitizeSingleLine(body.name, 120);
    const email = sanitizeSingleLine(body.email, 254).toLowerCase();
    const phone = sanitizePhone(body.phone || '');
    const subject = sanitizeSingleLine(body.subject, 160);
    const message = sanitizePlainText(body.message, 2000);

    if (name.length < 2 || name.length > 120) {
      return NextResponse.json({ error: 'Name must be between 2 and 120 characters.' }, { status: 400 });
    }
    if (!isValidEmail(email)) {
      return NextResponse.json({ error: 'Please provide a valid email address.' }, { status: 400 });
    }
    if (body.phone && body.phone.trim() && !isValidPhone(phone)) {
      return NextResponse.json({ error: 'Please provide a valid contact phone number.' }, { status: 400 });
    }
    if (subject.length < 2 || subject.length > 160) {
      return NextResponse.json({ error: 'Please enter a valid subject.' }, { status: 400 });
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
        phone,
        subject,
        message,
      },
    });
  } catch {
    return NextResponse.json({ error: 'Unable to validate contact form payload.' }, { status: 400 });
  }
}
