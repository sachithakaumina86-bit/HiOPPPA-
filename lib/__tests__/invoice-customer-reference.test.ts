import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { describe, it } from 'node:test';
import { NextRequest } from 'next/server';
import { POST as saveInvoicePost } from '@/app/api/invoices/save/route';
import { POST as paymentPost } from '@/app/api/invoices/payments/route';
import { OWNER_EMAIL, OWNER_FIREBASE_UID } from '@/lib/cms-defaults';
import { encodeFirestoreValue } from '@/lib/firestore-rest';
import { buildInvoiceReports, matchesInvoiceReportFilters } from '@/lib/invoice-reports';
import {
  verifyInvoiceReferencesAndNormalize,
  VerifiedInvoiceActor,
} from '@/lib/invoice-server';
import {
  InvoiceValidationInput,
  isGuestCustomerIdentifier,
  normalizeRegisteredCustomerId,
  validateAndComputeInvoice,
} from '@/lib/invoice-validation';
import { InvoiceRecord } from '@/lib/types';
import firebaseConfig from '../../firebase-applet-config.json';

function makeBaseValidationInput(
  overrides: Partial<InvoiceValidationInput> = {}
): InvoiceValidationInput {
  return {
    issueDate: '2026-12-17',
    dueDate: '2026-12-24',
    paymentTerms: 'Due on Receipt',
    currency: 'LKR',
    customerSnapshot: {
      customerType: 'manual',
      name: 'Kavindi Perera',
      phone: '0771234567',
      email: 'kavindi@example.com',
      addressLine: '42 Galle Road',
      city: 'Matara',
      district: 'Matara',
    },
    items: [
      {
        id: 'line_1',
        itemType: 'manual_item',
        title: 'COSRX Advanced Snail 96 Mucin Power Essence',
        unitPriceLkr: 5500,
        quantity: 2,
        lineDiscountLkr: 0,
      },
    ],
    invoiceDiscountType: 'fixed',
    invoiceDiscountValue: 0,
    taxRatePercent: 0,
    additionalChargeLkr: 0,
    ...overrides,
  };
}

function makeOwnerActor(idToken = 'test-owner-token'): VerifiedInvoiceActor {
  return {
    uid: OWNER_FIREBASE_UID,
    email: OWNER_EMAIL,
    role: 'owner',
    idToken,
    canCreate: true,
    canEdit: true,
    canApprove: true,
    canExport: true,
    canUseNonRetailPricing: true,
    canReadOrders: true,
    canReadWalkInSales: true,
  };
}

function makeDirectorActor(overrides: Partial<VerifiedInvoiceActor> = {}): VerifiedInvoiceActor {
  return {
    uid: 'dir_ops_01',
    email: 'director@hioppa.lk',
    role: 'director',
    idToken: 'test-director-token',
    canCreate: true,
    canEdit: true,
    canApprove: false,
    canExport: true,
    canUseNonRetailPricing: true,
    canReadOrders: true,
    canReadWalkInSales: true,
    ...overrides,
  };
}

function makeDocJson(relativePath: string, data: Record<string, unknown>, updateTime = '2026-12-17T02:00:00.000Z') {
  const encoded = encodeFirestoreValue(data);
  return {
    name: `projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents/${relativePath}`,
    fields: encoded.mapValue?.fields || {},
    createTime: updateTime,
    updateTime,
  };
}

function signTestFirebaseJwt(
  uid: string,
  email: string,
  kid = 'test-kid-1'
): {
  jwt: string;
  publicCertPem: string;
  kid: string;
} {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
  });
  const cert = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const nowSec = Math.floor(Date.now() / 1000);
  const headerB64 = Buffer.from(
    JSON.stringify({ alg: 'RS256', kid, typ: 'JWT' })
  ).toString('base64url');
  const payloadB64 = Buffer.from(
    JSON.stringify({
      sub: uid,
      email,
      aud: firebaseConfig.projectId,
      iss: `https://securetoken.google.com/${firebaseConfig.projectId}`,
      iat: nowSec - 60,
      auth_time: nowSec - 60,
      exp: nowSec + 3600,
    })
  ).toString('base64url');

  const signer = crypto.createSign('RSA-SHA256');
  signer.update(`${headerB64}.${payloadB64}`);
  signer.end();
  const signatureB64 = signer.sign(privateKey).toString('base64url');

  return {
    jwt: `${headerB64}.${payloadB64}.${signatureB64}`,
    publicCertPem: cert,
    kid,
  };
}

describe('Invoice Customer Reference Separation & guest_session Fix', () => {
  it('1. Distinguishes guest sentinel IDs from valid registered CRM customer document IDs', () => {
    assert.equal(isGuestCustomerIdentifier('guest_session'), true);
    assert.equal(isGuestCustomerIdentifier('GUEST_SESSION'), true);
    assert.equal(isGuestCustomerIdentifier('guest_session_99'), true);
    assert.equal(isGuestCustomerIdentifier('guest'), true);
    assert.equal(isGuestCustomerIdentifier('anonymous'), true);
    assert.equal(isGuestCustomerIdentifier('walkin_guest'), true);
    assert.equal(isGuestCustomerIdentifier('cust_94771234567'), false);
    assert.equal(isGuestCustomerIdentifier(''), false);

    assert.equal(normalizeRegisteredCustomerId('guest_session'), undefined);
    assert.equal(normalizeRegisteredCustomerId('  guest_session  '), undefined);
    assert.equal(normalizeRegisteredCustomerId('guest'), undefined);
    assert.equal(normalizeRegisteredCustomerId(''), undefined);
    assert.equal(normalizeRegisteredCustomerId('cust_94771234567'), 'cust_94771234567');
  });

  it('2. validateAndComputeInvoice strips guest_session and stores guest/manual snapshots without fake customerId', () => {
    const guestWithPollutedRegisteredFlag = validateAndComputeInvoice(
      makeBaseValidationInput({
        linkedOrderId: 'HO-WEB-1001',
        customerSource: 'Instagram',
        customerId: 'guest_session',
        customerSnapshot: {
          customerId: 'guest_session',
          customerType: 'registered',
          name: 'Website Guest Buyer',
          phone: '0775551234',
        },
      })
    );

    assert.equal(guestWithPollutedRegisteredFlag.valid, true);
    if (guestWithPollutedRegisteredFlag.valid) {
      assert.equal(guestWithPollutedRegisteredFlag.data.customerId, undefined);
      assert.equal(guestWithPollutedRegisteredFlag.data.customerSnapshot.customerId, undefined);
      assert.equal(guestWithPollutedRegisteredFlag.data.customerSnapshot.customerType, 'manual');
      assert.equal(guestWithPollutedRegisteredFlag.data.linkedOrderId, 'HO-WEB-1001');
      assert.equal(guestWithPollutedRegisteredFlag.data.customerSource, 'Instagram');
    }

    const registeredOutcome = validateAndComputeInvoice(
      makeBaseValidationInput({
        customerId: 'cust_94771234567',
        customerSnapshot: {
          customerId: 'cust_94771234567',
          customerType: 'registered',
          name: 'Registered Salon Partner',
          phone: '0771234567',
        },
      })
    );

    assert.equal(registeredOutcome.valid, true);
    if (registeredOutcome.valid) {
      assert.equal(registeredOutcome.data.customerId, 'cust_94771234567');
      assert.equal(registeredOutcome.data.customerSnapshot.customerId, 'cust_94771234567');
      assert.equal(registeredOutcome.data.customerSnapshot.customerType, 'registered');
    }
  });

  it('3. Server reference verification skips Firestore customer lookup for guest_session Website Orders while validating real registered customers', async () => {
    const requestedUrls: string[] = [];
    const originalFetch = globalThis.fetch;

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      requestedUrls.push(url);

      if (url.includes('/documents/businessSettings/main')) {
        return new Response(
          JSON.stringify(
            makeDocJson('businessSettings/main', {
              invoicePrefix: 'HI-INV-',
              defaultCurrency: 'LKR',
            })
          ),
          { status: 200 }
        );
      }

      if (url.includes('/documents/orders/HO-GUEST-101')) {
        return new Response(
          JSON.stringify(
            makeDocJson('orders/HO-GUEST-101', {
              orderId: 'HO-GUEST-101',
              customerId: 'guest_session',
              customerName: 'Website Guest Buyer',
              customerPhone: '0775551234',
              orderStatus: 'confirmed',
              items: [],
            })
          ),
          { status: 200 }
        );
      }

      if (url.includes('/documents:runQuery')) {
        return new Response(JSON.stringify([]), { status: 200 });
      }

      if (url.includes('/documents/customers/cust_94771234567')) {
        return new Response(
          JSON.stringify(
            makeDocJson('customers/cust_94771234567', {
              id: 'cust_94771234567',
              name: 'Registered Salon Partner',
              phone: '0771234567',
              customerClassification: 'wholesale',
            })
          ),
          { status: 200 }
        );
      }

      if (url.includes('/documents/customers/')) {
        return new Response(
          JSON.stringify({ error: { code: 404, message: 'NOT_FOUND' } }),
          { status: 404 }
        );
      }

      if (url.includes('/documents/walkInSales/WI-GUEST-201')) {
        return new Response(
          JSON.stringify(
            makeDocJson('walkInSales/WI-GUEST-201', {
              saleId: 'WI-GUEST-201',
              customerType: 'guest',
              customerName: 'Walk-in Guest',
              customerPhone: '0712223344',
              saleStatus: 'completed',
              items: [],
            })
          ),
          { status: 200 }
        );
      }

      return new Response(JSON.stringify({ error: { code: 404, message: 'NOT_FOUND' } }), {
        status: 404,
      });
    }) as typeof fetch;

    try {
      // A. Guest Website Order even if incoming payload had stale guest_session + registered flag
      requestedUrls.length = 0;
      const guestOrderResult = await verifyInvoiceReferencesAndNormalize({
        actor: makeOwnerActor(),
        payload: makeBaseValidationInput({
          linkedOrderId: 'HO-GUEST-101',
          customerId: 'guest_session',
          customerSnapshot: {
            customerId: 'guest_session',
            customerType: 'registered',
            name: 'Website Guest Buyer',
            phone: '0775551234',
          },
        }),
      });
      assert.equal(guestOrderResult.ok, true);
      if (guestOrderResult.ok) {
        assert.equal(guestOrderResult.data.customerId, undefined);
        assert.equal(guestOrderResult.data.customerSnapshot.customerType, 'manual');
        assert.equal(guestOrderResult.data.linkedOrderId, 'HO-GUEST-101');
      }
      assert.equal(
        requestedUrls.some((u) => u.includes('/documents/customers/')),
        false,
        'Must never query customers/guest_session in Firestore'
      );

      // B. Valid registered CRM customer verifies customers/{id} and passes
      requestedUrls.length = 0;
      const regResult = await verifyInvoiceReferencesAndNormalize({
        actor: makeDirectorActor(),
        payload: makeBaseValidationInput({
          customerId: 'cust_94771234567',
          customerSnapshot: {
            customerId: 'cust_94771234567',
            customerType: 'registered',
            name: 'Registered Salon Partner',
            phone: '0771234567',
          },
        }),
      });
      assert.equal(regResult.ok, true);
      if (regResult.ok) {
        assert.equal(regResult.data.customerId, 'cust_94771234567');
        assert.equal(regResult.data.customerSnapshot.customerType, 'registered');
      }
      assert.equal(
        requestedUrls.some((u) => u.includes('/documents/customers/cust_94771234567')),
        true
      );

      // C. Missing REAL non-guest registered customer still enforces strict 404
      const missingRegResult = await verifyInvoiceReferencesAndNormalize({
        actor: makeOwnerActor(),
        payload: makeBaseValidationInput({
          customerId: 'cust_nonexistent_999',
          customerSnapshot: {
            customerId: 'cust_nonexistent_999',
            customerType: 'registered',
            name: 'Ghost Account',
            phone: '0779998888',
          },
        }),
      });
      assert.equal(missingRegResult.ok, false);
      if (!missingRegResult.ok) {
        assert.equal(missingRegResult.status, 404);
        assert.match(missingRegResult.error, /cust_nonexistent_999/);
      }

      // D. Walk-in guest sale link works cleanly without querying customers/
      requestedUrls.length = 0;
      const walkInResult = await verifyInvoiceReferencesAndNormalize({
        actor: makeDirectorActor(),
        payload: makeBaseValidationInput({
          linkedWalkInSaleId: 'WI-GUEST-201',
          customerSnapshot: {
            customerType: 'manual',
            name: 'Walk-in Guest',
            phone: '0712223344',
          },
        }),
      });
      assert.equal(walkInResult.ok, true);
      assert.equal(
        requestedUrls.some((u) => u.includes('/documents/customers/')),
        false
      );

      // E. Director without Orders View permission is still denied when linking an order
      const deniedDirResult = await verifyInvoiceReferencesAndNormalize({
        actor: makeDirectorActor({ canReadOrders: false }),
        payload: makeBaseValidationInput({
          linkedOrderId: 'HO-GUEST-101',
        }),
      });
      assert.equal(deniedDirResult.ok, false);
      if (!deniedDirResult.ok) {
        assert.equal(deniedDirResult.status, 403);
      }
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('4. POST /api/invoices/save & /api/invoices/payments succeed for Owner and authorized Director on guest invoices (draft, update, finalise, payment)', async () => {
    const ownerAuth = signTestFirebaseJwt(OWNER_FIREBASE_UID, OWNER_EMAIL, 'owner-kid-1');
    const directorUid = 'dir_invoice_tester';
    const directorEmail = 'director.test@hioppa.lk';
    const directorAuth = signTestFirebaseJwt(directorUid, directorEmail, 'director-kid-1');

    const commits: Array<{ writes: Array<Record<string, unknown>> }> = [];
    const storedInvoices = new Map<string, Record<string, unknown>>();
    const originalFetch = globalThis.fetch;

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);

      if (url.includes('robot/v1/metadata/x509')) {
        return new Response(
          JSON.stringify({
            [ownerAuth.kid]: ownerAuth.publicCertPem,
            [directorAuth.kid]: directorAuth.publicCertPem,
          }),
          {
            status: 200,
            headers: { 'cache-control': 'public, max-age=3600' },
          }
        );
      }

      if (url.includes('identitytoolkit.googleapis.com/v1/accounts:lookup')) {
        const parsed = JSON.parse(String(init?.body || '{}')) as { idToken?: string };
        if (parsed.idToken === ownerAuth.jwt) {
          return new Response(
            JSON.stringify({
              users: [{ localId: OWNER_FIREBASE_UID, email: OWNER_EMAIL }],
            }),
            { status: 200 }
          );
        }
        if (parsed.idToken === directorAuth.jwt) {
          return new Response(
            JSON.stringify({
              users: [{ localId: directorUid, email: directorEmail }],
            }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify({ error: { code: 400 } }), { status: 400 });
      }

      if (url.includes(`/documents/directorProfiles/${directorUid}`)) {
        return new Response(
          JSON.stringify(
            makeDocJson(`directorProfiles/${directorUid}`, {
              uid: directorUid,
              email: directorEmail,
              role: 'director',
              active: true,
              displayName: 'Test Director',
              permissions: {
                invoices: {
                  view: true,
                  create: true,
                  edit: true,
                  delete: false,
                  approve: true,
                  export: true,
                },
                orders: { view: true },
                walkInSales: { view: true },
                pricing: { view: true },
              },
            })
          ),
          { status: 200 }
        );
      }

      if (url.includes('/documents/businessSettings/main')) {
        return new Response(
          JSON.stringify(
            makeDocJson('businessSettings/main', {
              invoicePrefix: 'HI-INV-',
              defaultCurrency: 'LKR',
            })
          ),
          { status: 200 }
        );
      }

      if (url.includes('/documents/orders/HO-GUEST-102')) {
        return new Response(
          JSON.stringify(
            makeDocJson('orders/HO-GUEST-102', {
              orderId: 'HO-GUEST-102',
              customerId: 'guest_session',
              customerName: 'Guest Checkout Shopper',
              customerPhone: '0772223344',
              orderStatus: 'confirmed',
              items: [],
            })
          ),
          { status: 200 }
        );
      }

      if (url.includes('/documents/customers/')) {
        throw new Error(`Unexpected registered customer lookup: ${url}`);
      }

      if (url.includes('/documents:runQuery')) {
        return new Response(JSON.stringify([]), { status: 200 });
      }

      if (url.includes('/documents:beginTransaction')) {
        return new Response(JSON.stringify({ transaction: 'tx_mock_123' }), { status: 200 });
      }

      if (url.includes('/documents:rollback')) {
        return new Response(JSON.stringify({}), { status: 200 });
      }

      if (url.includes('/documents/invoiceCounters/main')) {
        return new Response(
          JSON.stringify(
            makeDocJson('invoiceCounters/main', {
              id: 'main',
              prefix: 'HI-INV-',
              lastSequence: 12,
              lastInvoiceId: 'inv_prev_12',
            })
          ),
          { status: 200 }
        );
      }

      const invMatch = url.match(/\/documents\/invoices\/([^/?]+)/);
      if (invMatch) {
        const invId = decodeURIComponent(invMatch[1]);
        const existing = storedInvoices.get(invId);
        if (!existing) {
          return new Response(JSON.stringify({ error: { code: 404, message: 'NOT_FOUND' } }), {
            status: 404,
          });
        }
        return new Response(JSON.stringify(makeDocJson(`invoices/${invId}`, existing)), {
          status: 200,
        });
      }

      if (url.includes('/documents/payments/')) {
        return new Response(JSON.stringify({ error: { code: 404, message: 'NOT_FOUND' } }), {
          status: 404,
        });
      }

      if (url.includes('/documents:commit')) {
        const body = JSON.parse(String(init?.body || '{}')) as {
          writes?: Array<Record<string, unknown>>;
        };
        commits.push({ writes: body.writes || [] });
        return new Response(JSON.stringify({ commitTime: '2026-12-17T03:00:00.000Z' }), {
          status: 200,
        });
      }

      return new Response(JSON.stringify({ error: { code: 404, message: 'NOT_FOUND' } }), {
        status: 404,
      });
    }) as typeof fetch;

    try {
      // 1. Owner saves a draft from a guest Website Order (even if caller sends guest_session)
      const ownerDraftReq = new NextRequest('http://localhost:3000/api/invoices/save', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${ownerAuth.jwt}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          action: 'save_draft',
          payload: makeBaseValidationInput({
            linkedOrderId: 'HO-GUEST-102',
            customerSource: 'Facebook',
            customerId: 'guest_session',
            customerSnapshot: {
              customerId: 'guest_session',
              customerType: 'registered',
              name: 'Guest Checkout Shopper',
              phone: '0772223344',
            },
          }),
        }),
      });
      const ownerDraftRes = await saveInvoicePost(ownerDraftReq);
      const ownerDraftJson = (await ownerDraftRes.json()) as {
        ok: boolean;
        invoiceId: string;
        computed: { customerId?: string; customerSnapshot: { customerType: string; customerId?: string } };
      };
      assert.equal(ownerDraftRes.status, 200);
      assert.equal(ownerDraftJson.ok, true);
      assert.equal(ownerDraftJson.computed.customerId, undefined);
      assert.equal(ownerDraftJson.computed.customerSnapshot.customerId, undefined);
      assert.equal(ownerDraftJson.computed.customerSnapshot.customerType, 'manual');

      // Ensure Firestore write omitted customerId field
      const draftCommitWrite = commits[0]?.writes?.[0] as {
        update?: { fields?: Record<string, unknown> };
      };
      assert.equal('customerId' in (draftCommitWrite?.update?.fields || {}), false);

      // 2. Director updates & finalises an existing draft with guest_session sanitized cleanly
      storedInvoices.set('inv_draft_dir_01', {
        id: 'inv_draft_dir_01',
        invoiceNumber: 'HI-DRAFT-20261217-ABCD12',
        isDraftNumber: true,
        status: 'draft',
        grandTotalLkr: 11000,
        createdByUid: directorUid,
        createdByEmail: directorEmail,
        createdByRole: 'director',
        createdAt: '2026-12-17T01:00:00.000Z',
      });

      const dirFinaliseReq = new NextRequest('http://localhost:3000/api/invoices/save', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${directorAuth.jwt}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          action: 'finalise',
          invoiceId: 'inv_draft_dir_01',
          payload: makeBaseValidationInput({
            linkedOrderId: 'HO-GUEST-102',
            customerSource: 'WhatsApp',
            customerId: 'guest_session',
            customerSnapshot: {
              customerId: 'guest_session',
              customerType: 'registered',
              name: 'Guest Checkout Shopper',
              phone: '0772223344',
            },
          }),
        }),
      });
      const dirFinaliseRes = await saveInvoicePost(dirFinaliseReq);
      const dirFinaliseJson = (await dirFinaliseRes.json()) as {
        ok: boolean;
        invoiceNumber: string;
        status: string;
        computed: { customerId?: string; customerSnapshot: { customerType: string } };
      };
      assert.equal(dirFinaliseRes.status, 200);
      assert.equal(dirFinaliseJson.ok, true);
      assert.equal(dirFinaliseJson.status, 'issued');
      assert.equal(dirFinaliseJson.invoiceNumber, 'HI-INV-000013');
      assert.equal(dirFinaliseJson.computed.customerId, undefined);
      assert.equal(dirFinaliseJson.computed.customerSnapshot.customerType, 'manual');

      // 3. Payment recorded against a historical guest invoice does NOT copy guest_session to payments.customerId
      storedInvoices.set('inv_issued_legacy_guest', {
        id: 'inv_issued_legacy_guest',
        invoiceNumber: 'HI-INV-000013',
        status: 'issued',
        currency: 'LKR',
        customerId: 'guest_session',
        customerSnapshot: {
          customerId: 'guest_session',
          customerType: 'manual',
          name: 'Guest Checkout Shopper',
          phone: '0772223344',
        },
        grandTotalLkr: 11000,
        amountPaidLkr: 0,
        outstandingBalanceLkr: 11000,
        paymentCount: 0,
      });

      const payReq = new NextRequest('http://localhost:3000/api/invoices/payments', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${directorAuth.jwt}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          action: 'record',
          invoiceId: 'inv_issued_legacy_guest',
          amountLkr: 5000,
          method: 'bank_transfer',
          paymentDate: '2026-12-17',
          referenceNumber: 'SLIP-8899',
          idempotencyKey: 'idem_guest_pay_1234',
        }),
      });
      const payRes = await paymentPost(payReq);
      const payJson = (await payRes.json()) as {
        ok: boolean;
        payment: { customerId?: string; status: string };
      };
      assert.equal(payRes.status, 200);
      assert.equal(payJson.ok, true);
      assert.equal(payJson.payment.customerId, undefined);
      assert.equal(payJson.payment.status, 'verified');
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('5. Invoice reports group distinct guest customers by phone/name without merging under guest_session', () => {
    const baseItem = {
      id: 'i1',
      itemType: 'manual_item' as const,
      title: 'Toner',
      unitPriceLkr: 3000,
      quantity: 1,
      lineDiscountLkr: 0,
      lineTotalLkr: 3000,
    };
    const guestA: InvoiceRecord = {
      id: 'inv-guest-a',
      invoiceNumber: 'HI-INV-000101',
      isDraftNumber: false,
      sequenceNumber: 101,
      status: 'issued',
      issueDate: '2026-12-17',
      dueDate: '2026-12-24',
      paymentTerms: 'Net 7 Days',
      currency: 'LKR',
      customerId: 'guest_session',
      customerSnapshot: {
        customerId: 'guest_session',
        customerType: 'manual',
        name: 'Guest One',
        phone: '0771112222',
      },
      items: [baseItem],
      itemCount: 1,
      subtotalLkr: 3000,
      lineDiscountTotalLkr: 0,
      invoiceDiscountType: 'fixed',
      invoiceDiscountValue: 0,
      invoiceDiscountAmountLkr: 0,
      taxRatePercent: 0,
      taxAmountLkr: 0,
      additionalChargeLkr: 0,
      grandTotalLkr: 3000,
      amountPaidLkr: 0,
      outstandingBalanceLkr: 3000,
      createdByUid: 'owner',
      createdByEmail: 'owner@hioppa.lk',
      createdByRole: 'owner',
    };
    const guestB: InvoiceRecord = {
      ...guestA,
      id: 'inv-guest-b',
      invoiceNumber: 'HI-INV-000102',
      sequenceNumber: 102,
      customerSnapshot: {
        customerId: 'guest_session',
        customerType: 'manual',
        name: 'Guest Two',
        phone: '0773334444',
      },
    };

    const reports = buildInvoiceReports({
      invoices: [guestA, guestB],
      payments: [],
      filter: {
        datePreset: 'all',
        startDate: '',
        endDate: '',
        dateBasis: 'issueDate',
        customerId: 'all',
        customerQuery: '',
        invoiceStatus: 'all',
        paymentStatus: 'all',
      },
      now: new Date('2026-12-17T00:00:00Z'),
    });

    assert.equal(reports.customerWiseRows.length, 2);
    assert.deepEqual(
      reports.customerWiseRows.map((r) => r.customerKey).sort(),
      ['phone:0771112222', 'phone:0773334444']
    );
    assert.equal(reports.customerWiseRows.every((r) => r.customerId === undefined), true);
    assert.equal(
      matchesInvoiceReportFilters(
        guestA,
        {
          datePreset: 'all',
          startDate: '',
          endDate: '',
          dateBasis: 'issueDate',
          customerId: 'guest_session',
          customerQuery: '',
          invoiceStatus: 'all',
          paymentStatus: 'all',
        },
        { startIso: null, endIso: null },
        '2026-12-17'
      ),
      false
    );
  });
});
