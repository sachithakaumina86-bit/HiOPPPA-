import { NextRequest, NextResponse } from 'next/server';
import {
  authenticateInvoiceActor,
  verifyInvoiceReferencesAndNormalize,
} from '@/lib/invoice-server';
import { InvoiceValidationInput } from '@/lib/invoice-validation';

export async function POST(req: NextRequest) {
  const auth = await authenticateInvoiceActor(req, 'create_or_edit');
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = (await req.json()) as InvoiceValidationInput & { excludeInvoiceId?: string };
    const excludeInvoiceId =
      typeof body?.excludeInvoiceId === 'string' &&
      /^[a-zA-Z0-9_-]{4,128}$/.test(body.excludeInvoiceId.trim())
        ? body.excludeInvoiceId.trim()
        : undefined;
    const outcome = await verifyInvoiceReferencesAndNormalize({
      payload: body,
      actor: auth.actor,
      excludeInvoiceId,
    });

    if (!outcome.ok) {
      return NextResponse.json(
        {
          validated: false,
          error: outcome.error,
          errors: outcome.errors || [outcome.error],
        },
        { status: outcome.status }
      );
    }

    return NextResponse.json({
      validated: true,
      invoicePrefix: outcome.invoicePrefix,
      computed: outcome.data,
    });
  } catch (err) {
    console.error('Invoice validation API error:', err);
    return NextResponse.json(
      { validated: false, error: 'Unable to validate invoice right now.' },
      { status: 500 }
    );
  }
}
